import { test as base } from '@playwright/test';
import { faker } from '@faker-js/faker';
import { gql } from './utils/graphql.js';
import { SEED } from './utils/test-run.js';
import { makePost, type PostInput } from './factories/post.factory.js';
import {
    CREATE_POST,
    DELETE_POST,
    type CreatePostResult,
    type DeletePostResult,
} from './operations/post.ops.js';

export interface SeededPost extends PostInput {
    id: string;
}

interface WorkerFixtures {
    seedFaker: void;
}

interface TestFixtures {
    /** A post created for the test and torn down afterwards. */
    seededPost: SeededPost;
}

export const test = base.extend<TestFixtures, WorkerFixtures>({
    // Same base seed across the run, offset per worker so parallel workers do
    // not generate identical data. `auto` applies it without specs opting in.
    seedFaker: [
        async ({ }, use, workerInfo) => {
            faker.seed(SEED + workerInfo.workerIndex);
            await use();
        },
        { scope: 'worker', auto: true },
    ],

    seededPost: async ({ request }, use) => {
        const input = makePost();
        const { createPost } = await gql<CreatePostResult>(request, CREATE_POST, { input });

        await use({ id: createPost.id, ...input });

        // Teardown runs even when the test fails. Against this fixture the
        // delete is a no-op; the shape is what carries to a stateful backend.
        await gql<DeletePostResult>(request, DELETE_POST, { id: createPost.id });
    },
});

export { expect } from '@playwright/test';
