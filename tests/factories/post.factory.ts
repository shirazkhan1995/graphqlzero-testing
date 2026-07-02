import { faker } from '@faker-js/faker';

export interface PostInput {
  title: string;
  body: string;
}

// A factory with sensible random defaults + overrides
export function makePost(overrides: Partial<PostInput> = {}): PostInput {
  return {
    title: faker.lorem.sentence(),
    body: faker.lorem.paragraph(),
    ...overrides,
  };
}
