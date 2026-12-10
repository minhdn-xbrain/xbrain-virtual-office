# Admin and multiplayer evidence commands

These commands ran against a disposable Wrangler Worker on loopback port 4392 with local D1/Durable Object data under `/tmp/xbrain-continued-qa-state`. The test administrator and employee accounts are synthetic. Supply local test credentials in environment variables; never use production credentials. The administrator must already exist and `qa-ui-created` must be absent before the create test. `admin-edit.mjs` depends on that created employee. Tests change only the disposable local state. The executable paths shown are environment-specific and may be changed for another machine.

```sh
export LD_LIBRARY_PATH=/tmp/xbrain-browser-libs/root/usr/lib/x86_64-linux-gnu
export XBRAIN_QA_ADMIN='<synthetic-admin-username>'
export XBRAIN_QA_PASSWORD='<synthetic-test-password>'
node docs/qa/2026-12-09-002/evidence/admin-browser.mjs
node docs/qa/2026-12-09-002/evidence/admin-create.mjs
node docs/qa/2026-12-09-002/evidence/admin-edit.mjs
```

The multiplayer test is a copy of `scripts/qa/browser/test-office-browser.ts`, with import paths made absolute and its admin username/password read from environment variables to use the already provisioned fixture; assertions were unchanged. Bootstrap returns 409 for the existing admin, which the test permits. The source script uses its 300-second timeout and two independent Chromium contexts.

```sh
export XBRAIN_BROWSER_ORIGIN=http://127.0.0.1:4392
export XBRAIN_PLAYWRIGHT_MODULE=/home/dangnhatminh/coding/spa-workspace/fix/ci-evidence-quota/apps/web/node_modules/playwright/index.mjs
export XBRAIN_CHROME=/home/dangnhatminh/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome
export FIRST_ADMIN_SECRET='<disposable-local-bootstrap-secret>'
node --import tsx --test docs/qa/2026-12-09-002/evidence/multiplayer-browser.test.ts
```

See `admin-browser-results.txt`, `admin-create-results.txt`, `admin-edit-results.txt`, and `multiplayer-browser-results.txt` for observed outputs. The multiplayer run did not pass: it timed out at the DOM nameplate alignment assertion after passing preceding presence, NPC idle, movement and seating assertions. Later assertions were not reached. A first attempt used an insufficient bootstrap secret and returned 403 before a corrected rerun; that was fixture configuration, not an application failure.

The tab-control inventory used UI sign-in and then captured controls after opening each of four tabs:

```sh
node docs/qa/2026-12-09-002/evidence/admin-control-inventory.mjs
```

The resulting JSON records 9, 19, 30 and 11 DOM controls respectively, including repeated navigation controls and potentially hidden controls. `admin-control-coverage.md` distinguishes exercised controls from observed-only controls; an earlier request-login/reload attempt timed out before capture and is preserved separately as `admin-control-first-attempt.txt`.
