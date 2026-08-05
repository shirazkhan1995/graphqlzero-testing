import { test, expect } from './fixtures.js';
import { gql, gqlRaw } from './utils/graphql.js';
import {
    CREATE_POST,
    DELETE_POST,
    GET_POST,
    UPDATE_POST,
    type DeletePostResult,
    type GetPostResult,
    type UpdatePostResult,
} from './operations/post.ops.js';

// Part of the fixed 1..100 seed dataset. Safe to "mutate" precisely because
// the tests below prove writes never land — see the environment group.
const SEEDED_POST_ID = '1';

/**
 * These tests assert that writes do NOT persist. That is deliberate: they pin
 * the capability of the environment so nobody writes a create-then-read-back
 * test here that passes for the wrong reason and can never fail.
 */
test.describe('environment capability: writes are echoed, not stored', () => {
    test('updatePost reports a change it never persists', async ({ request }) => {
        const newTitle = 'rewritten by the test suite';

        const { updatePost } = await gql<UpdatePostResult>(request, UPDATE_POST, {
            id: SEEDED_POST_ID,
            input: { title: newTitle },
        });
        expect(updatePost.title).toBe(newTitle);

        const { post } = await gql<GetPostResult>(request, GET_POST, { id: SEEDED_POST_ID });
        expect(post.title).not.toBe(newTitle);
    });

    test('deletePost reports success and leaves the record in place', async ({ request }) => {
        const { deletePost } = await gql<DeletePostResult>(request, DELETE_POST, { id: SEEDED_POST_ID });
        expect(deletePost).toBe(true);

        const { post } = await gql<GetPostResult>(request, GET_POST, { id: SEEDED_POST_ID });
        expect(post.id).toBe(SEEDED_POST_ID);
    });

    test('a created post is not readable afterwards', async ({ request, seededPost }) => {
        const { post } = await gql<GetPostResult>(request, GET_POST, { id: seededPost.id });

        // The mutation returned an id; the read-back is empty. Only the read
        // proves anything — the mutation response proves acceptance, not effect.
        expect(post.id).toBeNull();
    });
});

test.describe('input contract', () => {
    test('rejects a missing required field with BAD_USER_INPUT', async ({ request }) => {
        const { body } = await gqlRaw(request, CREATE_POST, { input: { title: 'no body supplied' } });

        expect(body.errors?.[0]?.extensions?.code).toBe('BAD_USER_INPUT');
        expect(body.data).toBeUndefined();
    });

    test('rejects empty strings on required fields', async ({ request }) => {
        test.fail(true, 'DEFECT: String! forbids null, not "". Non-empty needs a custom scalar or resolver validation');

        const { body } = await gqlRaw(request, CREATE_POST, { input: { title: '', body: '' } });

        expect(body.errors?.[0]?.extensions?.code).toBe('BAD_USER_INPUT');
    });

    test('reports failure when deleting a post that does not exist', async ({ request }) => {
        test.fail(true, 'DEFECT: deletePost(99999) returns true. Boolean gives the caller no way to tell deleted from never-existed');

        const { deletePost } = await gql<DeletePostResult>(request, DELETE_POST, { id: 99999 });

        expect(deletePost).toBe(false);
    });
});

test.describe('CRUD round trip', () => {
    test('a post can be created, read, updated and deleted', async ({ request, seededPost }) => {
        test.skip(true, 'Not a defect: graphqlzero fakes writes. Runs unchanged against a stateful environment.');

        const updated = { title: 'updated title' };

        const created = await gql<GetPostResult>(request, GET_POST, { id: seededPost.id });
        expect(created.post.id).toBe(seededPost.id);
        expect(created.post.title).toBe(seededPost.title);

        await gql<UpdatePostResult>(request, UPDATE_POST, { id: seededPost.id, input: updated });
        const afterUpdate = await gql<GetPostResult>(request, GET_POST, { id: seededPost.id });
        expect(afterUpdate.post.title).toBe(updated.title);
        expect(afterUpdate.post.body).toBe(seededPost.body); // untouched field survives

        const { deletePost } = await gql<DeletePostResult>(request, DELETE_POST, { id: seededPost.id });
        expect(deletePost).toBe(true);

        const afterDelete = await gql<GetPostResult>(request, GET_POST, { id: seededPost.id });
        expect(afterDelete.post.id).toBeNull();
    });
});
