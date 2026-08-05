import { test, expect } from './fixtures.js';
import { gql } from './utils/graphql.js';
import { GET_POST, type GetPostResult } from './operations/post.ops.js';

test.describe('query post(id)', () => {
    test('returns the requested post with ID serialised as a string', async ({ request }) => {
        const { post } = await gql<GetPostResult>(request, GET_POST, { id: 1 });

        // The ID scalar is a String on the wire, however numeric it looks.
        expect(post.id).toBe('1');
        expect(typeof post.title).toBe('string');
        expect(typeof post.body).toBe('string');
        expect(post.title!.length).toBeGreaterThan(0);
    });

    test('returns an object of nulls, not an error, for an unknown id', async ({ request }) => {
        const { post } = await gql<GetPostResult>(request, GET_POST, { id: 99999 });

        // `post` is truthy because the server echoes the selection set. Only the
        // field values reveal the miss, so a truthiness check proves nothing.
        expect(post).toBeTruthy();
        expect(post.id).toBeNull();
        expect(post.title).toBeNull();
        expect(post.body).toBeNull();
    });
});
