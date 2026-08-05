import { APIRequestContext, expect } from '@playwright/test';

export interface GraphQLError {
    message: string;
    path?: (string | number)[];
    locations?: { line: number; column: number }[];
    extensions?: { code?: string };
}

export interface GraphQLBody<T> {
    data?: T | null;
    errors?: GraphQLError[];
}

export interface GqlOptions {
    operationName?: string;
    headers?: Record<string, string>;
}

/** Sends an operation and returns the envelope untouched, for negative tests. */
export async function gqlRaw<T = unknown>(
    request: APIRequestContext,
    query: string,
    variables: Record<string, unknown> = {},
    options: GqlOptions = {}
): Promise<{ status: number; body: GraphQLBody<T>; raw: string }> {
    const response = await request.post('/api', {
        headers: options.headers,
        data: {
            query,
            variables,
            ...(options.operationName ? { operationName: options.operationName } : {}),
        },
    });

    // Text first: an HTML 502 from a proxy would make .json() throw and hide the status.
    const raw = await response.text();
    const status = response.status();

    try {
        return { status, body: JSON.parse(raw), raw };
    } catch {
        throw new Error(`Non-JSON response. HTTP ${status}\n${raw.slice(0, 500)}`);
    }
}

/** Sends an operation expected to succeed. The gate is the body, not the HTTP status. */
export async function gql<T = unknown>(
    request: APIRequestContext,
    query: string,
    variables: Record<string, unknown> = {},
    options: GqlOptions = {}
): Promise<T> {
    const { status, body, raw } = await gqlRaw<T>(request, query, variables, options);

    expect(body.errors ?? [], `HTTP ${status}\n${formatErrors(body.errors)}`).toHaveLength(0);
    expect(body.data ?? null, `No "data" in response. HTTP ${status}\n${raw.slice(0, 500)}`).not.toBeNull();

    return body.data as T;
}

function formatErrors(errors: GraphQLError[] = []): string {
    return errors
        .map((e) => `[${e.extensions?.code ?? 'NO_CODE'}] ${e.message} (path: ${e.path?.join('.') ?? '-'})`)
        .join('\n');
}
