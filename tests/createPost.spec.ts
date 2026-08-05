import { test, expect } from './fixtures.js';
import { gql } from './utils/graphql.js';
import { CREATE_POST, type CreatePostResult } from './operations/post.ops.js';
import { makePost } from './factories/post.factory.js';

test.describe('mutation createPost', () => {
    test('echoes the submitted input and assigns an id', async ({ request }) => {
        // Random input from the factory, so the assertion compares against what we
        // sent rather than a hardcoded string that rots with the fixture data.
        const input = makePost();

        const { createPost } = await gql<CreatePostResult>(request, CREATE_POST, { input });
        expect(createPost.title).toBe(input.title);
        expect(createPost.body).toBe(input.body);
        expect(createPost.id).toEqual(expect.any(String));
    });
});
