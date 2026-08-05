import { test, expect } from '../fixtures.js';
import { sendAttack } from '../utils/security.js';

// Broader posture probes — the "etc." of GraphQL hardening. Two of these
// controls ARE present on the target (passing tests), two are absent
// (expected-to-fail). Together they show the suite reports both sides honestly.

test.describe('security posture', () => {
    // --- Present controls: normal passing assertions. ---

    test('operation batching is disabled (blocks array-of-queries amplification)', async ({ request }) => {
        // Array batching is another way to pack many operations into one HTTP
        // request. This target refuses it outright.
        const response = await request.post('/api', {
            data: [{ query: '{ post(id: 1) { id } }' }, { query: '{ post(id: 2) { id } }' }],
        });
        const body = await response.json();

        expect(response.status()).toBe(400);
        expect(JSON.stringify(body)).toContain('batching');
    });

    // --- Absent controls: expected-to-fail, documenting the info-disclosure gaps. ---

    test('GET requests should be rejected (queries over GET are CSRF-able and cacheable)', async ({ request }) => {
        test.fail(true, 'GET with a JSON content-type executes the query — a CSRF and cache/log-leak surface.');

        // A query sent over GET (with application/json) runs and returns data.
        const response = await request.get('/api?query=%7Bpost(id%3A1)%7Bid%7D%7D');

        // Desired: GET is refused; only POST executes operations.
        expect(response.status()).toBe(400);
    });

    test('introspection should be disabled in production', async ({ request }) => {
        test.fail(true, 'Introspection is enabled — it hands an attacker the full schema to find expensive fields.');

        const result = await sendAttack<{ __schema: unknown }>(
            request,
            '{ __schema { queryType { name } mutationType { name } } }'
        );

        // Desired: introspection is turned off (a refusal or null schema).
        expect(result.rejected || result.data?.__schema == null).toBe(true);
    });

    test('field-suggestion hints should be suppressed', async ({ request }, testInfo) => {
        test.fail(true, 'Validation errors leak "Did you mean …" — schema disclosure by fuzzing typos.');

        // A misspelled field returns a suggestion, revealing real field names
        // even with introspection off.
        const result = await sendAttack(request, '{ post(id: 1) { titel } }');
        const leaked = result.messages.some((m) => /did you mean/i.test(m));

        testInfo.annotations.push({
            type: 'info-leak',
            description: result.messages.join(' | ') || '(no error message)',
        });

        // Desired: the error names no real fields.
        expect(leaked).toBe(false);
    });
});
