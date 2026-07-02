import { test, expect } from '@playwright/test';
import { gql } from './utils/graphql.js';

test('fetch a post by id with nested posts', async ({ request }) => {
    const query = `query {
        post(id: 1) {
            id
            title
            body
        }
    }`;

    const body = await gql(request, query)
    console.log(JSON.stringify(body, null, 2))
});
