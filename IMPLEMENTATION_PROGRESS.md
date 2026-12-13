# Implementation progress

Baseline on `develop` at `64df65e`. The working tree was clean at the start.

- [x] Startup recovery and browser regression
- [x] Meeting notes keyboard behavior and accessible completion
- [x] Build revision and runtime validation before remote migration
- [x] Campaign setting and maintenance behavior
- [x] Durable office event delivery and retry validation
- [x] Loopback browser checks in CI
- [x] Shop layout and responsive regression
- [x] Snapshot read cost and maintenance signals
- [x] Dependency audit, operating baseline, and recovery documentation
- [x] Full checks, build, and diff review

## Verification log

- Preflight inspected git status, build paths, and shared symbols. Chromium initially lacked system libraries. Extracting the missing libraries into a temporary directory made local browser testing possible.
- Startup and meeting-notes tests both reproduced the failures and passed after the fixes on Chromium with locally extracted Ubuntu libraries.
- Build provenance validation passed its focused fixture test. The deploy guard requires a clean Git checkout to avoid stamping uncommitted assets or Worker code as a release.
- Campaign delivery flag, durable office-event outbox, and the read-only snapshot path are implemented and undergoing Worker verification.
- The shop test reproduced the clipped purchase action at 1280×800. The updated layout passed that assertion on its first run, then the browser timed out restoring the office after the final reload while other checks ran. The isolated rerun passed and confirmed a single debit after reopening, reloading, and retrying checkout.
- The first outbox run exposed that the wire validator requires the current protocol version. Stored events now receive that version at validation time. The outbox insert follows the revision guard inside the atomic batch.
- The local release browser suite passed all four journeys. Checkout coverage includes desktop at 1280×800, tablet-width at 768×1024, and a 640×400 viewport representative of a desktop zoomed to 200%. The shop keeps the purchase action visible at desktop size and keyboard-reachable in the narrow layouts.

- The Worker integration test now forces room publication to fail after a desk claim, retries the original operation key, and verifies the same committed revision reaches both connected clients. The isolated integration suite passed.
- The campaign maintenance fixture exercises a 22-entry due set across two bounded passes. The disabled flag left a due campaign pending. The existing sweep limits are preserved because Cloudflare D1 has plan-specific query budgets. [D1 platform limits](https://developers.cloudflare.com/d1/platform/limits/)
- A disposable loopback baseline with 20 warm snapshot requests per role reported p95 of 16.0 ms for guests, 16.7 ms for employees, and 17.3 ms for administrators. JSON response sizes were 1,644, 2,593, and 2,963 bytes respectively. Sequential guest joins reached 60 concurrent connections, with a cumulative p95 join time of 75.0 ms. The next guest received HTTP 503. These are local measurements on sparse synthetic data, with heartbeat traffic.
- A clean temporary Git checkout exercised the actual release script with a stub Wrangler. Stale and wrong-runtime stamps stopped before migration. The matching stamp reached both simulated commands.
- The loopback Acceptance Preview guard passed, including named and alias hosts, static assets, API routing, and a Durable Object upgrade.
- Three fresh Chromium contexts loaded the welcome form in 788–961 ms against the static local production build at 1280×800. This is a loopback startup baseline using software WebGL.
- Frozen installation passed after removing unused direct dependencies. The audit found no vulnerabilities in 151 production packages or 482 packages at the workflow's high-severity threshold.

- `bun run check:ci` passed with 240 application tests, four offline QA tests, and 24 Worker tests, and built both targets. After batching outbox acknowledgments and restoring the original backend sweep limits, both TypeScript checks, the affected Worker integration and commerce suites, and the Worker dry run passed again.
- Both builds passed again after preserving the startup error heading semantics. The focused Chromium test passed against the rebuilt Cloudflare assets. Final formatting, shell syntax, and Git diff checks passed.
- GitNexus index refresh and change detection ran. The graph could not map the top-level entry-point hunk in `src/main.tsx`. That hunk was reviewed directly and exercised with Chromium.

## External verification and deferred scope

- Production telemetry, deployed branch protections, and real Cloudflare rollback and D1 Time Travel require an operator and an isolated Cloudflare target. This execution used local disposable D1 only. The recovery procedure is in [AGENTS.md](AGENTS.md#cloudflare-deployment).
- Representative device frame-time targets and sustained peak traffic require hardware, expected office occupancy, and a workload representative of actual use. The loopback measurements characterize admission and warm snapshot cost. Rendering changes, shared caching, and multi-room routing are deferred until measurements justify them.
- Cloudflare preview and production deployment were outside this implementation's authorization.
