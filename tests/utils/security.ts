// Helpers for the security specs under tests/security/. These build the
// "abusive" queries (breadth via aliases, depth via nesting) and send them
// through the same transport as the functional tests, then classify the
// outcome so a spec can assert on *why* a request was refused, not just that
// it was.

import { APIRequestContext } from '@playwright/test';
import { gqlRaw } from './graphql.js';

export interface AttackResult<T = unknown> {
    status: number;
    /** True when the server refused the operation: transport >=400 OR a GraphQL
     *  errors array. A refusal is what every security control here should produce. */
    rejected: boolean;
    /** extensions.code for each error, so a spec can assert the *reason* for refusal. */
    errorCodes: string[];
    messages: string[];
    /** Wall-clock time for the single round trip, for cost/perf observations. */
    timeMs: number;
    data: T | null;
}

/** Sends one operation and reports whether the server refused it, plus timing. */
export async function sendAttack<T = unknown>(
    request: APIRequestContext,
    query: string,
    variables: Record<string, unknown> = {}
): Promise<AttackResult<T>> {
    const start = performance.now();
    const { status, body } = await gqlRaw<T>(request, query, variables);
    const timeMs = performance.now() - start;

    const errors = body.errors ?? [];
    return {
        status,
        rejected: status >= 400 || errors.length > 0,
        errorCodes: errors.map((e) => e.extensions?.code ?? 'NO_CODE'),
        messages: errors.map((e) => e.message),
        timeMs,
        data: body.data ?? null,
    };
}

export interface AliasSpec {
    /** The field to repeat, e.g. "post" or "createPost". */
    field: string;
    /** How many aliased copies to pack into the single request. */
    count: number;
    /** Arguments for copy i (1-based), e.g. i => `id: ${i}`. Return '' for none. */
    argsFor: (i: number) => string;
    /** Selection set applied to every copy, e.g. "{ id title }". */
    selection: string;
    operation?: 'query' | 'mutation';
    name?: string;
}

/**
 * Builds one operation containing `count` aliased copies of a field — the
 * breadth attack. GraphQL forbids requesting the same field twice with
 * differing arguments, so each copy gets a unique alias (a0, a1, …); the
 * response comes back keyed by those alias names.
 */
export function aliasedOperation(spec: AliasSpec): string {
    const { field, count, argsFor, selection, operation = 'query', name = 'Aliased' } = spec;
    const lines = Array.from({ length: count }, (_, i) => {
        const args = argsFor(i + 1);
        return `  a${i}: ${field}${args ? `(${args})` : ''} ${selection}`;
    });
    return `${operation} ${name} {\n${lines.join('\n')}\n}`;
}

/**
 * Builds a query nested `levels` deep by alternating post → user → posts — the
 * depth attack. Each level paginates to a single row so the query exercises
 * *depth* (which a depth limit should reject) without fanning out into a large
 * response that would hammer the target.
 */
export function deeplyNestedQuery(levels: number): string {
    let inner = 'id';
    for (let i = 0; i < levels; i++) {
        inner = `user { posts(options: { paginate: { page: 1, limit: 1 } }) { data { ${inner} } } }`;
    }
    return `query DeepNest { post(id: 1) { ${inner} } }`;
}
