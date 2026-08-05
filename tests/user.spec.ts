import { test, expect } from './fixtures.js';
import { gql } from './utils/graphql.js';
import {
    GET_USER,
    GET_USER_POSTS,
    type GetUserResult,
    type GetUserPostsResult,
} from './operations/user.ops.js';

const USER_ID = '2';

test.describe('query user(id)', () => {
    test('returns scalars matching the types declared in the schema', async ({ request }) => {
        const { user } = await gql<GetUserResult>(request, GET_USER, { id: USER_ID });

        expect(user.id).toBe(USER_ID);
        expect(user.email).toMatch(/^[^@\s]+@[^@\s]+\.[^@\s]+$/);

        // Geo is declared Float, so these must be numbers rather than numeric strings.
        expect(typeof user.address!.geo!.lat).toBe('number');
        expect(typeof user.address!.geo!.lng).toBe('number');
    });

    test('every post reached through a user belongs to that user', async ({ request }) => {
        const { user } = await gql<GetUserPostsResult>(request, GET_USER_POSTS, {
            id: USER_ID,
            options: { paginate: { page: 1, limit: 5 } },
        });

        const posts = user.posts.data;
        expect(posts.length).toBeGreaterThan(0);

        // A set comparison names the offending owner on failure; `.every()` only reports false.
        expect([...new Set(posts.map((post) => post.user.id))]).toEqual([USER_ID]);
    });
});
