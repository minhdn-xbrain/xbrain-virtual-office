# XBrain Office

XBrain Office is a browser-based voxel office with shared spaces, chat, desk customization, and mini-games. The project slug is `xbrain-office` and the early-development baseline is `0.1.0`.

[![First-person view of the XBrain Office workspace](docs/screenshots/first-person-office.png)](docs/screenshots/first-person-office.png)

| Office pet                                                                                                                  | Main menu                                                                                                            |
| --------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| [![A voxel corgi accompanying an employee in the office](docs/screenshots/office-pet.png)](docs/screenshots/office-pet.png) | [![Welcome screen with avatar and outfit selection](docs/screenshots/main-menu.png)](docs/screenshots/main-menu.png) |

## Local development

Use Bun 1.4.5 and Node.js 24.22.1, as configured in CI. Install dependencies using the checked-in Bun lockfile.

```sh
bun install --frozen-lockfile
bun run dev
```

| Command                             | Purpose                                                                                                    |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `bun run format:check <file> [...]` | Check formatting for the given files.                                                                      |
| `bun run format <file> [...]`       | Apply Prettier to the given files.                                                                         |
| `bun run check:source`              | Type-check the app and Worker, then run app and offline QA tests.                                          |
| `bun run build`                     | Build the frontend with the default runtime into `dist-local/`.                                            |
| `bun run preview`                   | Serve the existing default build from `dist-local/` on your machine.                                       |
| `bun run check`                     | Run source checks, build the Cloudflare frontend, validate assets, and package the Worker in dry-run mode. |
| `bun run check:ci`                  | Run the same checks as GitHub Actions, including both builds and Worker integration tests.                 |
| `bun run clean`                     | Remove `dist/`, `dist-local/`, and the legacy `server.js` build output.                                    |

### Repository scripts

- `scripts/build/` contains build cleanup and asset validation.
- `scripts/deploy/` contains the Cloudflare deployment entry point.
- `scripts/qa/acceptance/` contains Preview setup and its loopback checks.
- `scripts/qa/browser/` contains browser regressions for a locally running app.
- `scripts/qa/live/` contains opt-in Preview checks and their artifact helper.

## Cloudflare runtime

`bun run build:cloudflare` builds and validates the Cloudflare frontend in `dist/`. `bun run dev:cloudflare` also applies D1 migrations locally via `bun run db:migrate:local` and starts Wrangler. Use `bun run test:cloudflare` to build the frontend and run the Cloudflare adapter and Worker tests. Use `bun run test:worker` to rerun the Worker tests with an existing Cloudflare build. Worker test files run serially to reduce contention among disposable Wrangler and D1 instances.

For production and Preview deployments, first-admin provisioning and rollback, see [Cloudflare deployment](AGENTS.md#cloudflare-deployment).

Desk edits sent by the editor include the displayed layout version. Both runtimes reject stale edits without changing the desk or its reserved items; the editor refreshes the layout for review before another save.

If a catalog price changes during checkout, the shop keeps the cart and requires a new review of the current quote before charging Office Coins. If the response is lost while the cart is open, checking again uses the original quote and operation key.

## Optional live browser smoke

This test is manual only. It does not run in CI, install a browser in the app, or target production.
Install Playwright separately (for example, `npm install --prefix "$HOME/.xbrain-qa" playwright` and
`"$HOME/.xbrain-qa/node_modules/.bin/playwright" install chromium`), then run from the repo:

```sh
RUN_LIVE=1 XBRAIN_LIVE_URL="https://develop-xbrain-virtual-office.dangnhatminh09032002.workers.dev/" \
  XBRAIN_PLAYWRIGHT_MODULE="$HOME/.xbrain-qa/node_modules/playwright/index.mjs" \
  node scripts/qa/live/test-live-preview.mjs
```

For the responsive HUD regression, set `XBRAIN_LIVE_CASE=hud`. It checks the top controls and
menus in desktop viewports at 320, 390, and 1280 CSS pixels and on an emulated 768-pixel tablet.
It also checks the phone message that directs users to a desktop or tablet. Set `XBRAIN_LIVE_IMAGES=1` to
keep visual-review screenshots from a passing HUD run in the same ignored artifacts folder.

The smoke uses two synthetic guest sessions and sends one test chat on the public Preview.
Use a runner with access to that URL and WebGL; set `XBRAIN_SOFTWARE_WEBGL=1` only on an isolated
runner when software WebGL is needed. Each run writes a small summary and captures screenshots
only on failure in the Git-ignored `artifacts/playwright-live/`. On subsequent runs it removes
expired output (seven days) and keeps at most five completed runs. The tracked reference images
in other `artifacts/` directories are unaffected. Review screenshots before sharing them.

## Browser storage

The local adapters use one schema marker, `schemaVersion: 1`. Employee profiles, office state, graphics settings, and employee sessions use localStorage. Guest sessions use sessionStorage and their profiles are ephemeral.

| Record              | Storage key                          |
| ------------------- | ------------------------------------ |
| Employee profile    | `xbrain_office.profile.<employeeId>` |
| Shared office state | `xbrain_office.world`                |
| Graphics settings   | `xbrain_office.graphics`             |
| Employee session    | `xbrain_office.employee-session`     |
| Guest session       | `xbrain_office.guest-session`        |

Missing, malformed, or incompatible saves fall back to defaults. If no valid session remains, the app starts signed out. On first access, compatible records from the previous naming scheme move to the `xbrain_office` namespace.

## Brand Policy

Use **XBrain Office** for the app name and `xbrain-office` for the project slug. Import display and storage brand values from `BRAND` in `src/kernel/config/brand.ts`. Keep static metadata aligned with that file.

## Versioning & Naming Policy

- Use SemVer for early development in the `0.x.y` series. The current baseline is `0.1.0`.
- Change the package version or `SCHEMA_VERSION` only with explicit human instruction.
- Use stable domain names. Keep iteration suffixes out of filenames, folders, symbols, and docs, and track their history in Git.
- Keep browser storage keys stable and use `SCHEMA_VERSION` to identify the payload format.
- Preserve meaningful identifiers such as room codes, standards, third-party versions, and desk layout revisions.
- Update canonical documentation in place so each topic has one current reference.
