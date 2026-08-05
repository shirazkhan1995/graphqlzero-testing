import { test, expect } from '../fixtures.js';
import { sendAttack, aliasedOperation } from '../utils/security.js';

// The crux of GraphQL rate limiting: you must limit *cost*, not *requests*.
// Aliasing decouples the two — one request can do the work of a hundred — so a
// limiter that counts requests is measuring the wrong noun.

test.describe('rate limiting on cost', () => {
    test('one request doing 100 lookups should exceed a cost budget', async ({ request }, testInfo) => {
        test.fail(true, 'Target enforces no cost-based limit — a request-count limiter cannot see this abuse.');

        const count = 100;
        const query = aliasedOperation({
            field: 'post',
            count,
            argsFor: (i) => `id: ${i}`,
            selection: '{ id title body }',
        });
        const result = await sendAttack<Record<string, unknown>>(request, query);

        const served = result.data ? Object.keys(result.data).length : 0;
        testInfo.annotations.push({
            type: 'cost-vs-count',
            description: `1 HTTP request performed ${served} resolutions. Request-count limiter charge: 1. Cost limiter charge: ${served}.`,
        });

        // Desired: a per-request cost budget refuses this even though it is a
        // single HTTP request.
        expect(result.rejected).toBe(true);
    });

    test('a rapid burst of single requests should eventually be throttled', async ({ request }, testInfo) => {
        test.fail(true, 'Target enforces no request-rate limit either — even the naive control is absent.');

        // The simplest limiter — count requests per window — is also missing.
        // Twelve back-to-back single-post reads; a limiter should 429 at least one.
        const query = `query { post(id: 1) { id } }`;
        const statuses: number[] = [];
        for (let i = 0; i < 12; i++) {
            const result = await sendAttack(request, query);
            statuses.push(result.status);
        }

        const throttled = statuses.filter((s) => s === 429).length;
        testInfo.annotations.push({
            type: 'throttle',
            description: `${statuses.length} requests, ${throttled} throttled (429). Statuses: ${[...new Set(statuses)].join(', ')}.`,
        });

        // Desired: at least one request in the burst is throttled.
        expect(throttled).toBeGreaterThan(0);
    });
});
