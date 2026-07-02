import { test, expect } from '@playwright/test';
import { gql } from './utils/graphql.js';

test('fetch a post by id with nested posts', async ({ request }) => {
    const mutation = `mutation (
            $input: CreatePostInput!
        ) {
            createPost(input: $input) {
                id
                title
                body
            }
        }`;
    const variables = {
        "input": {
            "title": "This is my post",
            "body": "Some interesting content from my post"
        }
    }
    
    const body = await gql(request, mutation, variables)
    console.log(JSON.stringify(body, null, 2))
});