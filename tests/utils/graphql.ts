import { APIRequestContext, expect } from "@playwright/test";

export async function gql<T = any>(
    request: APIRequestContext,
    query: string,
    variables: Record<string, unknown> = {}
): Promise<T> {
    const response = await request.post('/api', {
        data: {query, variables}
    });
    const body = await response.json()
    expect(response.ok(), `HTTP ${response.status()}, ${JSON.stringify(response, null, 2)}`).toBeTruthy();
    return body as T;
}