# Multiplayer continuation, 2026-12-10

A fresh loopback Worker at port 4392 and D1/Durable Object state under `/tmp/xbrain-audit-recovery-yYTipd/state` were provisioned. The admin and employee are synthetic. The browser used Chromium 151 headless with SwiftShader, 1024×700 viewport, two independent browser contexts. Temporary shared-library dependencies were extracted under `/tmp` and no system packages installed. The 2026-12-09 result and screenshots remain unchanged.

`resume-multiplayer-recovery.test.ts` adapts the previously saved `multiplayer-browser.test.ts`: the already completed 60-second idle observation is omitted; it saves screenshots, and catches and records the previously failed nameplate alignment separately so subsequent recovery assertions may run. Therefore a successful test process on this adapted script alone would not prove the nameplate check passed; consult its own logged outcome. The first resume attempt failed before reaching the nameplate or recovery checks: the observer saw the seat while the actor's immediately sampled snapshot had not yet converged.

`resume2-multiplayer-recovery.test.ts` preserves the first attempt, its logs and images. It adds a bounded 12-second wait for the actor's seat ID to converge before retaining the same equality assertion. Screenshot filenames are different. This changes timing of that assertion and must be distinguished from the original regression.

To reproduce on the same setup, with the synthetic first admin already provisioned and no other client connected:

```sh
export LD_LIBRARY_PATH=/tmp/xbrain-audit-recovery-yYTipd/libs/root/usr/lib/x86_64-linux-gnu
export XBRAIN_PLAYWRIGHT_MODULE=/home/dangnhatminh/coding/spa-workspace/fix/ci-evidence-quota/apps/web/node_modules/playwright/index.mjs
export XBRAIN_CHROME=/home/dangnhatminh/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome
export XBRAIN_BROWSER_ORIGIN=http://127.0.0.1:4392
export XBRAIN_QA_ADMIN='<synthetic-admin-username>'
export XBRAIN_QA_PASSWORD='<synthetic-password>'
export FIRST_ADMIN_SECRET='<disposable-local-bootstrap-secret>'
node --import tsx --test docs/qa/2026-12-09-002/evidence/resume-multiplayer-recovery.test.ts
node --import tsx --test docs/qa/2026-12-09-002/evidence/resume2-multiplayer-recovery.test.ts
```

Each writes screenshots into the run directory and would overwrite the same-named evidence if run without first copying or renaming it. Logs are saved as the corresponding `*-results.txt` files.

The `resume2` result passed matching presence, movement, seating and stand convergence and the separate nameplate alignment check. Both clients observed NPCs disabled, after which the reloaded guest did not satisfy the combined new-epoch-and-two-human-presence predicate within 35 seconds. Because the predicate combined conditions, that output alone does not establish which one failed.

`resume3-multiplayer-recovery.test.ts` is a focused diagnostic derived from `resume2`: it skips the already observed movement and seating steps, logs guest reload state if the combined predicate fails, and saves a failure screenshot. All earlier results are retained. Its later assertions, including reconnection, run only if the guest reload succeeds. Run it with the same environment as above using:

```sh
node --import tsx --test docs/qa/2026-12-09-002/evidence/resume3-multiplayer-recovery.test.ts
```

The focused `resume3` run passed in 70.5 seconds: guest and administrator reload each rejoined with new epochs and two-person presence; disabled NPC state persisted through both reloads and re-enabling restored four NPCs on both clients; a frozen guest resumed and caught up; and a forced socket close removed and then restored guest presence with a new epoch and matching memberships. The post-reconnect screenshot is `../screenshots/resume3-multiplayer-reconnected.png`. The only logged browser notice was the known Three.js Clock deprecation. These passing results do not explain the earlier intermittent reload timeout.
