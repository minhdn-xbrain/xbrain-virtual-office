# AGENTS.md — XBrain Office

XBrain Office runs locally and on Cloudflare. See [README.md](README.md) for setup and [package.json](package.json) for scripts. Update existing documentation in place.

## Workflow

1. Read the affected code and tests. For unfamiliar flows or changes across modules, start with `bun run gitnexus query "<keywords>"`, then `bun run gitnexus context <symbol>`. Before changing or removing a shared symbol, run `bun run gitnexus impact <symbol> --include-tests`.
2. Rebuild a missing or stale index with `bun run gitnexus analyze --index-only`. Verify results in source and tests. Before moving or deleting code, use `git grep` to check importers, fixtures and configuration references, and inspect the TypeScript AST boundary tests.
3. For a bug, first add or tighten a test that fails on the reported behavior. Preserve existing assertions and keep the fix focused. Ask when a product rule is unclear or a change could break compatibility.
4. For local architecture maintenance, work on `develop` unless the maintainer requests isolation. Record the current owner, destination, callers, compatibility requirements and smallest useful check. Get approval before merging.

For architecture reviews, use [GitNexus](https://github.com/abhigyanpatwari/GitNexus/blob/main/gitnexus-claude-plugin/skills/gitnexus-impact-analysis/SKILL.md) for impact, [codebase-design](https://github.com/mattpocock/skills/blob/main/skills/engineering/README.md) for ownership, [source-driven development](https://github.com/addyosmani/agent-skills/blob/main/skills/source-driven-development/SKILL.md) for framework conventions and [Superpowers](https://github.com/obra/superpowers) for verification. Consult only the relevant guidance.

## Engineering principles

- **SOLID.** Give each module one responsibility. Use the existing ports when a feature needs runtime-specific I/O.
- **DRY.** Define each business rule once in its owning module. Both runtimes should call the same implementation when the rule is identical.
- **KISS.** Prefer the simplest implementation that meets the requirement. Add an abstraction when it supports actual reuse, a clear module boundary or a test.

## Architecture boundaries

- **Frontend.** `src/app/` wires runtime adapters to ports in `src/kernel/`. Feature rules belong in `src/modules/`. Keep authored geometry in `src/world/map/`. The scene and UI render state and request actions. The server enforces security, economy and multiplayer rules.
- **Shared rules.** Keep local and Cloudflare behavior consistent. Use `shared/http/` for paths, `shared/multiplayer/` for wire types and sync schemas, `shared/world/` for world commands and `shared/minigames/` for minigame adapters. Office command policy and cross-feature operations belong in `shared/office/`. Import browser-free feature implementations directly.
- **I/O and persistence.** Frontend adapters live in `src/infrastructure/`. The Worker owns routing and Durable Objects. D1 persistence lives in `worker/database/` and schema changes in `migrations/`. Keep Worker modules independent of frontend composition and UI. Validate HTTP, WebSocket and storage inputs, avoid `any`, and handle errors and rollback explicitly.
- **Office commands.** Both runtimes use [profile and world defaults](shared/world/persistenceDefaults.ts) and [progress moments](shared/world/officeMoments.ts). Keep persistence and event dispatch in the command executors. Local checks the active actor session. The Worker checks revisions and commits durable world changes with their idempotency receipts in one D1 batch. Retries reuse the original operation key.
- **Multiplayer.** Both runtimes use one room protocol. Local runs it in process. Cloudflare authenticates the WebSocket upgrade and routes the `office` room to `OFFICE_ROOM`. The room authorizes movement, interactions and chat recipients. The client in `src/multiplayer/` predicts and interpolates movement. On reconnect, apply a fresh snapshot before sending commands. Keep gameplay and movement checkpoints working over WebSocket when the optional Realtime SFU visual stream is unavailable.
- **Acceptance Preview.** Keep its Worker entry point and host guard in `worker/acceptance/`. Preparation and loopback verification live in `scripts/qa/acceptance/`.

## Compatibility

- Use **XBrain Office** and the slug `xbrain-office`. Import brand values from `BRAND` in `src/kernel/config/brand.ts`.
- Get explicit confirmation before changing package version `0.1.0`, `SCHEMA_VERSION` or `xbrain_office.*` browser storage keys. Fall back to defaults for missing, malformed or incompatible local saves.
- Use stable domain names across files, symbols and docs. Omit iteration suffixes such as `v2`, `new` or `final`.
- Check Three.js and React Three Fiber examples against the installed versions. Keep the project's versions when examples target an older release.

## Cloudflare deployment

- **Environments.** In [wrangler.jsonc](wrangler.jsonc), production uses the top-level bindings and the `develop` Preview uses `previews`. Keep separate D1 databases, Durable Object namespaces and secrets. Use synthetic Preview data. Preserve the `DB` and `OFFICE_ROOM` bindings, the Durable Object class and its SQLite migration history.
- **Build and release.** Run `bun run build:cloudflare` to produce `dist/`. Then use `bun run deploy:cloudflare dev` for the `develop` Preview or `bun run deploy:cloudflare prod` for production. Omitting the target selects production. The [deploy script](scripts/deploy/deploy-cloudflare.ts) checks the build revision and runtime before migrating the target database, then publishes and tags the Worker with the same Git SHA. Build and deploy from a clean checkout.
- **Git deployment.** Point the production Workers Builds trigger at `main` and disable non-production branch builds on that trigger. Set `SKIP_DEPENDENCY_INSTALL=1`, build with `bun install --frozen-lockfile && bun run build:cloudflare`, and deploy with `bun run deploy:cloudflare prod`. Protect `main` with pull requests and the `checks`, `browser` and `audit` jobs.
- **First administrator.** Verify the target account and D1 binding before the first deploy. Set a random `FIRST_ADMIN_SECRET` with `bunx wrangler secret put FIRST_ADMIN_SECRET` for production or in ignored `.dev.vars` for local Wrangler. Send a same-origin `POST /api/auth/bootstrap-admin` with the matching `Origin`, bearer secret and JSON fields `username`, `displayName`, `password` (14+ characters), `avatarPresetId` and `clothingColorId`. A `201` confirms the account and permanent D1 bootstrap flag. Remove the production secret with `bunx wrangler secret delete FIRST_ADMIN_SECRET`, verify sign-in, then manage employees through **Quản trị → Nhân sự & Quyền**.
- **Rollback.** Add schema changes compatible with the previous Worker, backfill separately and defer destructive cleanup until its rollback window closes. Select a compatible version with `bunx wrangler deployments list`, restore it with `bunx wrangler rollback <VERSION_ID>` and revert the faulty Git change. A Worker rollback retains D1 and Durable Object state. D1 data recovery uses Time Travel. On an isolated synthetic database, record a recovery bookmark, apply a known test mutation, restore to the bookmark, and verify the earlier state plus the applicable balance and inventory invariants. Record elapsed time and recovered data separately from the Worker rollback drill.
- **Maintenance.** Inspect the Worker’s `commerce_maintenance` events for the oldest due age, processed and failed counts, and whether a sweep hit its limit. Look for `Undelivered office world update` when clients report stale shared office state. Match the revision to the command log and verify recovery before replaying an operation.
- **Runtime settings.** Use `OFFICE_BUSINESS_TIME_ZONE` for Cloudflare and `VITE_OFFICE_BUSINESS_TIME_ZONE` for local builds. The default is `Asia/Ho_Chi_Minh`. See [.dev.vars.example](.dev.vars.example) for optional SFU settings. Keep deployed credentials in Worker or Preview secrets.

## Verification

Run `bun run format:check <files>` on changed files. For Markdown-only edits, this is sufficient. For code changes, choose the checks that cover the affected scope.

| Change                    | Checks                                                                                                                                                                                  |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| App or frontend           | `bun run check:source`                                                                                                                                                                  |
| Multiplayer, Worker or D1 | `bun run check:source` and `bun run test:cloudflare`. With a current Cloudflare build, use `bun run test:worker` to rerun Worker tests.                                                 |
| Larger change or pre-PR   | `bun run check` covers source checks, the Cloudflare build and Worker packaging. Use `bun run check:ci` for full CI coverage, including the default build and Worker integration tests. |
