import { test, expect } from '@playwright/test';
import { gql } from './utils/graphql.js';

test('fetch a user by id with nested posts', async ({ request }) => {
    const query = `query {
        user(id: 2) {
            id
            username
            email
            address {
            geo {
                lat
                lng
            }
            }
        }
    }`;

    const data = await gql(request, query)
    console.log(JSON.stringify(data, null, 2))
});
