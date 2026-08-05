import { test, expect } from '../fixtures.js';
import { GET_POST, CREATE_POST } from '../operations/post.ops.js';
import { sendAttack, aliasedOperation } from '../utils/security.js';

// Aliasing lets a client request the same field many times in one request.
// It's a legitimate feature — and the primary lever for amplification attacks,
// because it multiplies work per request while a request-count limiter still
// sees "1".

test.describe('aliasing', () => {
    // --- Technique demos: these pass, they establish how aliasing behaves. ---

    test('duplicate field with differing args is rejected — this is *why* aliases exist', async ({ request }) => {
        // Two `post` fields with different ids collide on one response key. The
        // server refuses before execution (HTTP 400, a validation error) and
        // tells you to disambiguate with aliases.
        const query = `query { post(id: 1) { title } post(id: 2) { title } }`;
        const result = await sendAttack(request, query);
        expect(result.rejected).toBe(true);
        expect(result.status).toBe(400);
        expect(result.errorCodes).toContain('GRAPHQL_VALIDATION_FAILED');
        expect(result.messages.join(' ')).toContain('alias');
    });

    test('aliases resolve independently and the response is keyed by alias name', async ({ request }) => {
        const query = aliasedOperation({
            field: 'post',
            count: 3,
            argsFor: (i) => `id: ${i}`,
            selection: '{ id title }',
        });
        const result = await sendAttack<Record<string, { id: string }>>(request, query);
        expect(result.rejected).toBe(false);
        // Keys are the aliases (a0, a1, a2), not the field name "post".
        expect(Object.keys(result.data!)).toEqual(['a0', 'a1', 'a2']);
        expect(result.data!.a0.id).toBe('1');
        expect(result.data!.a2.id).toBe('3');
    });

    // --- Security controls: MISSING on this target. Marked expected-to-fail so
    //     the suite stays green while documenting the gap; add an alias/cost
    //     limit and these flip to passing (remove the test.fail then). ---

    test('a single request packed with 100 aliased reads should be rejected', async ({ request }, testInfo) => {
        test.fail(true, 'Target enforces no alias/complexity limit — this documents the missing control.');

        const count = 100;
        const query = aliasedOperation({
            field: 'post',
            count,
            argsFor: (i) => `id: ${i}`,
            selection: '{ id title }',
        });
        const result = await sendAttack<Record<string, unknown>>(request, query);

        const served = result.data ? Object.keys(result.data).length : 0;
        testInfo.annotations.push({
            type: 'amplification',
            description: `${served} lookups executed by 1 HTTP request in ${result.timeMs.toFixed(0)}ms — a request-count limiter tallies 1.`,
        });

        // Desired: an alias/complexity limit refuses the abusive breadth.
        expect(result.rejected).toBe(true);
    });

    test('50 aliased mutations in one request should be rejected — the auth brute-force shape', async ({ request }) => {
        test.fail(true, 'No per-operation write throttle — swap createPost for login and this is credential stuffing in one request.');

        // Fifty writes, one HTTP request. Point createPost at a real login
        // mutation and a "5 attempts/minute" lockout that counts *requests*
        // never fires.
        const query = aliasedOperation({
            field: 'createPost',
            count: 50,
            argsFor: (i) => `input: { title: "guess-${i}", body: "x" }`,
            selection: '{ id }',
            operation: 'mutation',
            name: 'BruteForce',
        });
        const result = await sendAttack(request, query);

        expect(result.rejected).toBe(true);
    });
});
