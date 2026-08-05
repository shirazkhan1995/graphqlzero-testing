import { test, expect } from '../fixtures.js';
import { sendAttack, deeplyNestedQuery } from '../utils/security.js';

// One URL, one verb, but the client decides the shape — and therefore the cost.
// A cyclic schema (post → user → posts → user → …) lets a client nest a query
// arbitrarily deep. A depth limit is the defence; without one, a single request
// can force unbounded work.

test.describe('query depth', () => {
    test('a shallow query is served — baseline', async ({ request }) => {
        const result = await sendAttack(request, deeplyNestedQuery(1));
        expect(result.rejected).toBe(false);
    });

    test('a deeply nested query should be rejected by a depth limit', async ({ request }, testInfo) => {
        test.fail(true, 'Target enforces no maximum query depth — this documents the missing control.');

        const levels = 6; // ~24 nested selection sets; paginated to 1 row each to isolate depth from fan-out.
        console.log(deeplyNestedQuery(levels))
        const result = await sendAttack(request, deeplyNestedQuery(levels));
        console.log(JSON.stringify(result, null, 2))
        testInfo.annotations.push({
            type: 'depth',
            description: `${levels} post→user→posts cycles served in ${result.timeMs.toFixed(0)}ms with no depth ceiling.`,
        });

        // Desired: a max-depth rule refuses the query before executing it.
        expect(result.rejected).toBe(true);
    });
});
