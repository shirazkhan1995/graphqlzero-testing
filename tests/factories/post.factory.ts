import { faker } from '@faker-js/faker';
import { RUN_ID } from '../utils/test-run.js';

export interface PostInput {
    title: string;
    body: string;
}

/**
 * Valid-by-construction random input. Titles carry the run id so records this
 * run creates can be identified and swept later, and the length is clamped so
 * a long lorem sentence can never trip a column limit at random.
 */
export function makePost(overrides: Partial<PostInput> = {}): PostInput {
    return {
        title: `[${RUN_ID}] ${faker.lorem.sentence()}`.slice(0, 255),
        body: faker.lorem.paragraph(),
        ...overrides,
    };
}
