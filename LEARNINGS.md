# GraphQL API Testing — Learnings

Working notes from building this suite against `https://graphqlzero.almansi.me/api`.
Every claim below was verified against the live API; the evidence tables are real responses.

**Suite state:** 31 tests — 18 genuine passes, 12 documented gaps (`test.fail`), 1 environment skip. Exit code 0.

---

## Contents

1. [The error model](#1-the-error-model)
2. [What to assert](#2-what-to-assert)
3. [Test data strategy](#3-test-data-strategy)
4. [Security](#4-security)
5. [Framework decisions](#5-framework-decisions)
6. [Defect & gap register](#6-defect--gap-register)
7. [Interview quick reference](#7-interview-quick-reference)
8. [Not built yet](#8-not-built-yet)

---

## 1. The error model

> **The body is the contract, not the status.**

GraphQL splits failure into three categories that behave differently on the wire.

| | **Transport** | **Request** | **Field** |
|---|---|---|---|
| What happened | No GraphQL response exists | Valid HTTP, but **execution never started** | Execution began, a **resolver failed** |
| Causes | DNS, refused connection, TLS, timeout, proxy 502, WAF page | Malformed JSON, parse error, validation error, variable coercion failure | Resolver threw, downstream down, null returned for a `!` field |
| `data` key | not a GraphQL body | **absent entirely** | **present** |
| `errors` | — | present | present |
| HTTP status | 4xx/5xx or none | **400 *or* 200** — unreliable | **always 200** |
| Detect via | `JSON.parse` fails | `'data' in body === false` | `data` present **and** `errors.length > 0` |

**`data`'s presence is the discriminator, not the status code.** Request errors delete the key; field errors keep it. That is spec-guaranteed. Status codes are not.

### Evidence — the status code is unreliable within one server

| Sent | HTTP | Body |
|---|---|---|
| Typo'd field `titel` | **400** | `GRAPHQL_VALIDATION_FAILED` |
| Broken syntax `{post(id:1){id` | **400** | `GRAPHQL_PARSE_FAILED` |
| Omitted a required variable | **200** | `BAD_USER_INPUT`, **no `data` key at all** |
| Valid query | 200 | `data` populated |

All three failures are *request errors*. Two returned 400, one returned 200.

**Why:** the GraphQL-over-HTTP spec ties status to content-type negotiation. Under `application/graphql-response+json` a server *should* use 4xx for request errors; under legacy `application/json` (what this server serves) it *should* stay 200. Implementations are inconsistent, often internally. Hence: assert the body.

### Partial success

`data` and `errors` coexist — REST has no equivalent. A failed field becomes `null`; if that field is **non-null**, the error **propagates up to the nearest nullable ancestor**:

```
Query.post: Post!  →  Post.title: String!  →  title resolver throws
   data: null            post: null (can't)      title: null (can't)
```

That chain is the classic *"one field broke and the entire page went blank"* incident. This target makes every field nullable, so it never happens here — but the assertion that catches it is why `gql()` checks `data` separately.

### How this maps to the client

[`tests/utils/graphql.ts`](tests/utils/graphql.ts)

| Category | Where it lands |
|---|---|
| Transport (no response) | `request.post()` throws — nothing downstream runs |
| Transport (non-GraphQL body) | The `JSON.parse` try/catch. This is why the client reads `.text()` first, not `.json()` — a 502 HTML page would otherwise throw a parse error that hides the status |
| Request error | `expect(body.errors)`, and `expect(body.data)` would also catch it |
| Field error | **`expect(body.errors)` only** — `data` is present and non-null, so nothing else catches a silently degraded response |

**Two design decisions:**

- **`errors` is asserted before `data`.** Reverse them and a request error reports `No "data" in response` — the symptom. Checking `errors` first always surfaces the cause.
- **`body.data ?? null`** deliberately merges `undefined` (key absent → request error) and `null` (present but nulled → total field-error collapse). If you ever need to tell them apart, `'data' in body` is the test.

### Two entry points, not one

```ts
gql()     // strict  — fails if errors present or data missing, returns data
gqlRaw()  // raw     — returns { status, body, raw }, no assertions
```

Without `gqlRaw`, negative tests are impossible: a validation error returns **HTTP 400**, so any helper asserting `response.ok()` can never reach the body to check `extensions.code`. Most frameworks build only the strict client and then discover they cannot test their own error paths.

**Never assert on `errors[].message`** — messages are not a contract and change without notice. Assert `extensions.code`.

---

## 2. What to assert

> **GraphQL echoes your selection set — so key-presence assertions are tautological.**

You asked for `id`, `title`, `body`; those three keys come back whether or not the data exists. In REST the response shape is the server's decision, so structural assertions carry information. In GraphQL the shape is the *client's* decision.

### The truthiness trap

`post(id: 99999)` returns `{"id": null, "title": null}` — an object of nulls, **no error**:

```ts
expect(data.post).toBeTruthy()             // passes for a post that doesn't exist
expect(data.post).toHaveProperty('title')  // passes — you asked for it
expect(data.post.id).not.toBeNull()        // the only one that works
```

Combine this with a backend that fakes writes (§3) and you get a round-trip test that **can never fail** — worse than no test, because it occupies the slot where the real one belongs.

### Three classes of assertion

| Class | Question | Stability | Where bugs hide |
|---|---|---|---|
| Shape / conformance | Right types, right nullability? | High | Low — codegen catches most at compile time |
| Data correctness | Right values? | **Low** — brittle on shared data | Low, and usually the test's own fault |
| **Behavior** | Does the resolver *do its job*? | High | **This is where the bugs are** |

Most suites are 90% class 2. That is backwards.

### Schema guarantee vs business expectation

This schema declares **everything nullable** — not one `!` on `Post`. So `expect(post.title).not.toBeNull()` is a **business** assertion, not a schema one. The distinction drives triage:

- **Schema violation** (null in a `String!`, wrong scalar type) → backend bug, blocker.
- **Business expectation miss** (nullable field is null) → data issue, config issue, or a wrong test assumption.

Filing the second as the first wastes an engineer's day.

### Type facts

```json
{ "post": { "id": "1" }, "user": { "address": { "geo": { "lat": -43.9509 } } } }
```

- **`ID` always serializes as a String**, however numeric it looks. `expect(post.id).toBe(1)` fails; `toBe('1')` passes.
- `Float` comes back as a real number.

### Behavior assertions — verified

| Query | Result | Assertion it earns |
|---|---|---|
| `paginate:{page:1,limit:3}` | ids `1,2,3`, `totalCount:100`, `last.page:34` | `ceil(100/3) === 34` |
| `paginate:{page:2,limit:3}` | ids `4,5,6`, `totalCount:100` | pages **disjoint**; totalCount **stable** |
| `operators:{kind:GTE,field:"id",value:"95"}` + `limit:5` | 5 items, `totalCount:6` | totalCount reflects the **filtered set**, not the page |
| `sort:{field:"id",order:DESC}` | `100,99,98` | verify ordering, not just length |
| `user(id:2){posts{data{user{id}}}}` | every nested `user.id === "2"` | **relationship integrity** — the best resolver test there is |

### Anti-patterns

- `toBeTruthy()` on objects — always passes
- Asserting exact strings from shared mutable data
- Asserting `errors[].message` instead of `extensions.code`
- Snapshotting whole responses (fine for schema SDL, a flake generator for data)
- One test asserting 30 things — the first failure hides the other 29

### Scaling structural assertions

1. **graphql-codegen → `TypedDocumentNode`** — compile-time. A schema change breaks `tsc`, not your test run. Highest value.
2. **zod / ajv** per operation — runtime shape validation for the contracts that matter most.
3. **Snapshots** — schema SDL only.

---

## 3. Test data strategy

> **A mutation's response proves the request was accepted. Only a subsequent read proves it happened.**

### Evidence — this backend is an echo

| Probe | Response | Read-back |
|---|---|---|
| `updatePost(id:1,{title:"MUTATED"})` | `{id:"1", title:"MUTATED"}` ✅ | **original title** |
| `deletePost(id:1)` | `true` ✅ | **record still there** |
| `createPost` × 2 aliased | both return `id:"101"` | never readable |

Every mutation succeeds. Nothing changes. This is not just a demo-API quirk — optimistic responses, write-behind caches, async event handlers and CQRS read models all produce a truthful "success" that isn't yet (or ever) readable.

### Fixture taxonomy — ask this on day one

| Backend | You CAN test | You CANNOT test |
|---|---|---|
| **Echo** (this one) | Input validation, error codes, response shape, authz | Persistence, uniqueness, referential integrity, concurrency |
| **Shared mutable** | Everything | …reliably, without isolation work |
| **Isolated per-run** | Everything | — (the goal state) |

> *"The first question I ask about a test environment is what happens to state between runs."*

### Isolation on shared backends

1. **Namespace every write** with a run id — parallel runs never collide, orphans stay greppable during triage.
2. **Split read-only from read-write.** Reads share a seed and run fully parallel; writes get their own data. Tag them.
3. **Never share mutable fixtures across tests.** Test A deletes what test B reads — the biggest source of flake, and it only appears under parallelism.
4. **Cleanup, by robustness:** per-test teardown → create-fresh-in-setup → **periodic sweeper keyed on your namespace** → transactional rollback (in-process only).

### Factories: the two things people miss

**Seed your randomness.** Unseeded faker means a 2am CI failure is unreproducible. Here the seed is pinned in [`global-setup.ts`](tests/global-setup.ts) **before workers fork**, then offset per worker in [`fixtures.ts`](tests/fixtures.ts):

```ts
faker.seed(SEED + workerInfo.workerIndex);
```

That offset is the subtle part — seed every worker identically and six workers generate six identical records; seed them from `Date.now()` independently and nothing replays. Base-seed-plus-index gives both. Any failure replays with `SEED=… RUN_ID=… npm test`.

**Generate valid-by-construction data.** `faker.lorem.paragraph()` can exceed a `varchar(255)`. Constrain at the factory, not in each test.

### Mutation semantics worth knowing

- **Mutations in one document execute serially; queries execute in parallel.** The only ordering guarantee GraphQL gives you.
- **No HTTP verb semantics** — everything is `POST`, so zero idempotency from the protocol. Retries are dangerous by default; idempotency keys must be application-level.
- **Errors-as-data defeats a strict client.** Mature APIs return business rejections inside the payload, because top-level `errors` breaks typed clients:

  ```graphql
  createPost(input: $input) { post { id } userErrors { field message code } }
  ```

  `body.errors` is empty, so strict `gql()` **passes** while the operation was rejected. Tests against such an API must assert `userErrors` is empty explicitly.

---

## 4. Security

> **Rate limits must be cost-based, because aliasing defeats request counting.**

One endpoint, one verb, and the **client decides the shape — and therefore the cost.**

### Aliasing — the amplification lever

GraphQL forbids requesting the same field twice with different arguments (it would collide on one response key), which is *why* aliases exist. Verified: `{ post(id:1){title} post(id:2){title} }` → **HTTP 400, `GRAPHQL_VALIDATION_FAILED`**, message tells you to use an alias.

Aliases then let one request do unbounded work:

```graphql
query { a0: post(id: 1) { id title }  a1: post(id: 2) { id title }  … a99: post(id: 100) { id title } }
```

**100 lookups. One HTTP request.** A request-count limiter charges `1`. A cost limiter charges `100`. Point `createPost` at a `login` mutation and a "5 attempts per minute" lockout that counts requests **never fires** — that is credential stuffing in a single request.

### Depth — the other lever

The schema is cyclic: `post → user → posts → user → …`. [`deeplyNestedQuery()`](tests/utils/security.ts) builds arbitrary depth, paginating to one row per level so it isolates *depth* from fan-out. No depth ceiling exists on this target.

**Depth alone is an insufficient control**: `posts(limit: 1000)` at depth 2 is far more expensive than depth 10 at limit 1. You need **cost/complexity analysis** that weights fields and multiplies by pagination arguments.

### Posture findings

| Control | Status | Why it matters |
|---|---|---|
| Array batching | ✅ **disabled** (HTTP 400) | Another way to pack many operations into one request |
| Duplicate-field validation | ✅ present | Forces aliases, which is where the amplification story starts |
| Query depth limit | ❌ absent | Unbounded work per request |
| Cost / alias limit | ❌ absent | 100 lookups charged as 1 request |
| Request-rate limit | ❌ absent | Even the naive control is missing |
| Introspection in prod | ❌ enabled | Hands an attacker the full schema |
| Field suggestions | ❌ enabled | `"Did you mean \"title\"?"` — schema disclosure by typo fuzzing |
| GET rejected | ❌ GET executes queries | CSRF surface; queries land in access logs and caches |

**Disabling introspection is not enough on its own.** Tools like `clairvoyance` rebuild a schema purely from "Did you mean" suggestions. Both must be off.

### OWASP API Top 10 mapping

| | GraphQL manifestation |
|---|---|
| API1 BOLA | Nested resolver traversal reaches another tenant's objects |
| API3 Object Property Authz | Sensitive fields reachable via the selection set |
| API4 Resource Consumption | Depth / cost / alias / pagination limits |
| API5 Function Level Authz | Mutations reachable without role checks |
| API8 Misconfiguration | Introspection, suggestions, stack traces in `extensions` |
| API9 Inventory | The schema **is** the inventory; deprecated fields still served |

### The recurring lesson

**The type system validates types, never values.**

- `Int` accepts `-1` → `page: -1` silently serves page 1
- `String!` accepts `""` → empty title accepted
- `Int` accepts `999999` → no pagination ceiling

Every semantic rule — non-empty, max length, format, range — needs a custom scalar or explicit resolver validation. It is a test surface the schema will never generate for you.

---

## 5. Framework decisions

```
tests/
  fixtures.ts             extended `test` — the single entry point for all specs
  global-setup.ts         pins RUN_ID + SEED before workers fork
  operations/*.ops.ts     documents + result types, separate from specs
  factories/              valid-by-construction random input
  utils/graphql.ts        gql (strict) + gqlRaw (raw)
  utils/pagination.ts     expectDisjoint, expectSorted, idsOf, lastPageFor
  utils/security.ts       sendAttack, aliasedOperation, deeplyNestedQuery
  security/               depth, aliasing, cost, posture
```

| Decision | Why |
|---|---|
| **Documents out of specs** | Specs read as behavior; documents become lintable (graphql-eslint), codegen-able, and hashable as persisted queries |
| **Everything through variables** | Injection safety, server-side caching, persisted-query eligibility. String-building a query is the GraphQL equivalent of concatenating SQL |
| **Types encode schema nullability** | `title: string \| null` because the schema says `String`, not `String!`. Every `!` in a spec is a visible, reviewable business assertion |
| **One `test` export** | New fixtures (auth, tenant, flags) reach every spec with zero churn |
| **Worker-scoped `auto` fixtures** | Expensive idempotent setup runs once per worker, and no spec has to opt in |
| **`sendAttack` classifies refusals** | Security specs assert *why* a request was refused, not merely that it was |
| **Set comparison over `.every()`** | `[...new Set(...)]` names the offending value on failure; `.every()` reports `false` |

### `test.fail` vs `test.skip` — used precisely

| Annotation | Means | Count |
|---|---|---|
| `test.fail` | **The API is wrong / the control is missing.** Goes red when fixed, prompting removal | 12 |
| `test.skip` | **The environment can't run this.** No API defect | 1 |

A skipped test is invisible; an expected-failure runs every time. This is a self-maintaining known-defect register, and the annotation string carries the triage note into the HTML report. The CRUD round trip in [`mutation-semantics.spec.ts`](tests/mutation-semantics.spec.ts) is written in full and runs unchanged against a stateful backend.

Tests that assert writes *don't* work are deliberate: they pin a documented environment limitation so nobody ships a can't-fail round-trip test.

---

## 6. Defect & gap register

**API defects** — reproducible, each with a test:

| # | Defect | Severity |
|---|---|---|
| 1 | `links` collapses to `null` past the last page — clients crash on `links.next` | Medium |
| 2 | `deletePost(99999)` returns `true` — `Boolean` gives no way to tell deleted from never-existed | Medium |
| 3 | `page: -1` silently serves page 1 | Low |
| 4 | `createPost` accepts `""` for `String!` fields | Low |

**Missing security controls:**

| # | Gap | Severity |
|---|---|---|
| 5 | No query depth limit | High |
| 6 | No cost/complexity limit — 100 aliased lookups per request | High |
| 7 | No request-rate limit | High |
| 8 | Introspection enabled | Medium |
| 9 | Field suggestions leak schema | Medium |
| 10 | GET executes queries — CSRF and log/cache leakage | Medium |

---

## 7. Interview quick reference

**The five hooks:**

1. **"The body is the contract, not the status."**
2. **"Transport, request, field — `data`'s presence tells them apart."**
3. **"The schema is the contract, so I diff schemas rather than request/response pairs."**
4. **"Baseline per operation, not per endpoint."**
5. **"Rate limits must be cost-based, because aliasing defeats request counting."**

**Opener — how is GraphQL testing different from REST?**
> *"One endpoint, one verb, client-defined response shape, errors in the body."*

Four consequences: status codes stop being the pass/fail gate; structural assertions go tautological; per-endpoint perf baselines are meaningless when one URL has unbounded cost; request-count rate limiting is defeated by aliasing.

**Contract testing / "we use Pact"** — the trap.
> *"In GraphQL the schema **is** the contract, so I check schema diffs, not request/response pairs."*

Pact matches concrete request/response pairs; in GraphQL the request body is a query string, so every distinct selection set becomes a new interaction — combinatorial explosion, and it verifies transport rather than the type system. Use `graphql-inspector` / Apollo Rover `graph check` / GraphQL Hive, validated against **real consumer operations** — that is what makes it consumer-driven. Then be fair: Pact still earns its place at REST and gRPC boundaries.

**Breaking schema changes** — *outputs may tighten, inputs may loosen*:

| Change | Verdict |
|---|---|
| Output `String` → `String!` | Safe |
| Output `String!` → `String` | **Breaking** |
| Input arg `String!` → `String` | Safe |
| Input arg `String` → `String!` | **Breaking** |
| Remove field / enum value | **Breaking** |

**Coverage** → *schema coverage* (percent of schema fields exercised, via `graphql-inspector coverage`), not line coverage.

**Performance** → a naive k6 GraphQL test reports **100% success** because everything is HTTP 200. Parse the body and check `errors` inside the `check()`.

**N+1** → one list query, N follow-up resolver calls. Detect as non-linear latency against list size (p95 at `limit:10` vs `limit:100`). Fix with DataLoader.

**Pyramid** → most logic in-process against the executable schema; HTTP only for wiring. All-HTTP is an ice-cream cone.

**Flaky tests** → *"Quarantine, don't retry-and-forget."* Flake rate is a tracked metric with a budget.

**Questions to ask them:**
1. What's the service stack for the vertical? (If Python, resolver tests belong in pytest next to the code.)
2. Do you have persisted queries, or is the schema open to arbitrary client documents?
3. What's the current definition of a release-blocking test failure?

---

## 8. Not built yet

| Area | What's missing |
|---|---|
| **Contract testing** | Schema snapshot + breaking-change check in CI (graphql-inspector), persisted-query allowlist |
| **Performance** | k6 per-operation baselines, N+1 detection, degradation thresholds |
| **CI quality gates** | Blocking vs reporting lanes, schema-drift job, flake budget. The workflow still runs `npx playwright install --with-deps` and downloads three browsers for a suite that launches none |
| **Type safety** | graphql-codegen — the biggest single upgrade available; turns schema drift into a compile error |
| **Authz / BOLA** | Not testable on this target — no auth exists |

Also minor: `console.log` calls remain in [`tests/security/query-depth.spec.ts`](tests/security/query-depth.spec.ts).
