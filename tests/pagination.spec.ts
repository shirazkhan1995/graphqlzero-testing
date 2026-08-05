import { test, expect } from './fixtures.js';
import { gql } from './utils/graphql.js';
import { GET_POSTS_PAGE, type PostsPageResult } from './operations/post.ops.js';
import { expectDisjoint, expectSorted, idsOf, lastPageFor } from './utils/pagination.js';

const LIMIT = 3;
const atPage = (n: number) => ({ paginate: { page: n, limit: LIMIT } });

test.describe('posts pagination', () => {
    test('returns exactly `limit` items and reports the collection total', async ({ request }) => {
        const { posts } = await gql<PostsPageResult>(request, GET_POSTS_PAGE, { options: atPage(1) });

        expect(posts.data).toHaveLength(LIMIT);
        expect(posts.meta.totalCount).toBeGreaterThan(LIMIT);
    });

    test('consecutive pages return different items and a stable total', async ({ request }) => {
        const [first, second] = await Promise.all([
            gql<PostsPageResult>(request, GET_POSTS_PAGE, { options: atPage(1) }),
            gql<PostsPageResult>(request, GET_POSTS_PAGE, { options: atPage(2) }),
        ]);

        expectDisjoint(idsOf(first.posts), idsOf(second.posts));
        expect(second.posts.meta.totalCount).toBe(first.posts.meta.totalCount);
    });

    test('last page link is derived from totalCount and limit', async ({ request }) => {
        const { posts } = await gql<PostsPageResult>(request, GET_POSTS_PAGE, { options: atPage(1) });

        expect(posts.links!.last!.page).toBe(lastPageFor(posts.meta.totalCount, LIMIT));
    });

    test('sorting by id descending reverses the order', async ({ request }) => {
        const { posts } = await gql<PostsPageResult>(request, GET_POSTS_PAGE, {
            // Enum values travel as plain strings when passed through variables.
            options: { ...atPage(1), sort: { field: 'id', order: 'DESC' } },
        });

        expectSorted(idsOf(posts), 'DESC');
    });

    test('totalCount reflects the filtered set, not the whole collection', async ({ request }) => {
        const { posts } = await gql<PostsPageResult>(request, GET_POSTS_PAGE, {
            options: {
                paginate: { page: 1, limit: 5 },
                operators: { kind: 'GTE', field: 'id', value: '95' },
            },
        });

        // ids 95..100 match, so the filtered total is 6 while the page holds 5.
        expect(posts.meta.totalCount).toBe(6);
        expect(posts.data).toHaveLength(5);
        expect(idsOf(posts).every((id) => Number(id) >= 95)).toBe(true);
    });

    test('links stay an object when the page is past the end', async ({ request }) => {
        test.fail(true, 'DEFECT: links collapses to null past the last page, crashing clients on links.next');

        const { posts } = await gql<PostsPageResult>(request, GET_POSTS_PAGE, { options: atPage(999) });

        expect(posts.data).toHaveLength(0);
        expect(posts.links).not.toBeNull();
    });

    test('a negative page is rejected instead of silently serving page one', async ({ request }) => {
        test.fail(true, 'DEFECT: page:-1 returns page 1. Int accepts any integer; ranges need resolver validation');

        const [negative, first] = await Promise.all([
            gql<PostsPageResult>(request, GET_POSTS_PAGE, { options: atPage(-1) }),
            gql<PostsPageResult>(request, GET_POSTS_PAGE, { options: atPage(1) }),
        ]);

        expect(idsOf(negative.posts)).not.toEqual(idsOf(first.posts));
    });
});
