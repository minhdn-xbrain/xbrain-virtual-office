# AGENTS.md — XBrain Office

Welcome to **XBrain Office** (`xbrain-office`), a browser-based voxel office running on both local dev mode and Cloudflare runtime (Workers, Durable Objects, D1).

Treat `README.md`, `package.json`, and `docs/` as the live source of truth for setup, scripts, and architecture. Aim for clean, proportional changes that are easy to review and verify.

## Codebase Map

- `src/app/` — Frontend composition: choose and wire the local or Cloudflare runtime through kernel ports.
- `src/kernel/` and `src/modules/` — Pure types and ports, and feature rules behind each module's public interface.
- `src/world/map/` and `src/world/scene/` — Authored map geometry, and Three.js presentation such as footprint meshes and visual effects. The scene renders state; it does not authorize commands.
- `src/ui/` — Shared interface and feature composition for the frontend. Keep rendering and interaction affordances separate from command authority.
- `src/infrastructure/` — Local and Cloudflare adapters implement the frontend ports. Keep their I/O separate from shared command rules.
- `shared/http/`, `shared/multiplayer/`, and `shared/world/` — Browser-free HTTP paths, wire protocol and sync schemas, and cross-runtime placement and world command rules, respectively.
- `shared/office/` — Cross-runtime Office command policy, evidence, dispatch, and multi-feature operations. Import browser-free feature implementations, not UI-bearing feature barrels. Adapters own I/O and persistence.
- `worker/` — Cloudflare request routing and authoritative Durable Object lifecycle; `worker/database/` and `migrations/` own D1 persistence and schema.
- `shared/minigames/` owns cross-runtime minigame adapters; `shared/world/persistenceDefaults.ts` owns portable profile/world initial values. New Worker modules must not depend on frontend composition or UI.
- `docs/` and `scripts/` — Canonical docs and tooling.

## Engineering Principles

- **Clarity over cleverness (KISS / YAGNI):** Prefer straightforward, readable code. Introduce abstractions or interfaces only when there is real reuse, a clear boundary, or a testing need.
- **Pragmatic SOLID & boundaries:** Keep domain rules separate from UI rendering and I/O adapters; avoid growing god-files. Prefer small, focused modules with explicit dependencies.
- **Single source of truth (DRY where it matters):** Share protocol types and invariants via `shared/` rather than duplicating business logic across client and Worker. Prefer slight duplication over a premature, leaky abstraction.
- **Strict types & explicit failures:** Avoid `any` and silent `catch` blocks. Validate untrusted inputs at boundaries (WebSocket, HTTP, storage) and handle rollback/error states explicitly.
- **Authoritative state:** Enforce security, economy, and multiplayer invariants server-side; treat client state as optimistic or presentational.

## Working Style

- **Verify first:** Inspect relevant files and tests before editing; rely on codebase evidence over assumptions.
- **Keep scope proportional:** Make minimal, focused edits for bug fixes; avoid unrelated refactors.
- **Preserve runtime parity:** Keep multiplayer, state, and persistence behavior consistent across local mode and Cloudflare runtime.
- **Update docs in place:** Update existing canonical docs instead of creating duplicate files.
- **Pause on real ambiguity:** Ask briefly before guessing on unclear product rules or breaking trade-offs.

## GitNexus

Use GitNexus for unfamiliar flows or cross-module changes. Start with `bun run gitnexus query "<keywords>"` to find a flow and `bun run gitnexus context <symbol>` to trace it. Before changing or removing a shared symbol, run `bun run gitnexus impact <symbol> --include-tests` to find callers and regression tests.

If the index is missing or stale, run `bun run gitnexus analyze --index-only`. Verify findings in source and tests; fall back to `git grep` when results are missing or ambiguous. An empty result is not proof that code is unused.

## Architecture reviews

- For local architecture maintenance, work directly on `develop` unless the maintainer requests isolation. Record the current owner, destination, callers, compatibility surface, and smallest useful validation; do not merge without approval.
- Use the tracked tree and TypeScript AST boundary tests alongside GitNexus. Verify importers, test fixtures, and configuration-driven references before moving or deleting code. Treat the graph as supporting evidence, not proof of absence.
- Use a small review toolkit: [GitNexus impact analysis](https://github.com/abhigyanpatwari/GitNexus/blob/main/gitnexus-claude-plugin/skills/gitnexus-impact-analysis/SKILL.md) via the existing CLI; [Matt Pocock's codebase-design](https://github.com/mattpocock/skills/blob/main/skills/engineering/README.md) for ownership and seams; [Addy Osmani's source-driven development](https://github.com/addyosmani/agent-skills/blob/main/skills/source-driven-development/SKILL.md) when a framework convention matters; and [Superpowers](https://github.com/obra/superpowers) for verification before completion. Do not load whole skill packs merely to duplicate these steps.
- Keep progress-moment construction in `shared/world/officeMoments.ts`; the local and Worker command executors continue to own persistence and dispatch.

## Guardrails (Compatibility Contracts)

- **Brand:** Use _XBrain Office_ / `xbrain-office` and import brand values from `BRAND` in `src/kernel/config/brand.ts`.
- **Stable Contracts:** Do not change package version (`0.1.0`), `SCHEMA_VERSION`, or `xbrain_office.*` browser storage keys without explicit confirmation.
- **Three.js and React Three Fiber:** Verify APIs from skill examples against the versions installed in this project. Keep the project's dependency versions when a skill targets an older release.
- **Naming:** Use stable domain names across files, symbols, and docs—no iteration suffixes (`v2`, `new`, `final`).
- **Resilient Storage:** Missing or malformed local storage must fall back gracefully to defaults.

## Verification (Scale to What You Touched)

Formatting is enforced via Prettier (`.githooks` pre-commit). Run checks proportional to your change:

- **Small / UI / frontend changes:** `bun run format:check <files>` and `bun run check:source`
- **Multiplayer, Worker, or D1 changes:** Also run `bun run test:cloudflare` (or `bun run test:worker` if already built)
- **Larger changes / pre-PR wrap-up:** Run `bun run check` (or `bun run check:ci` for full CI parity)

For bug fixes, add or tighten a targeted test reproducing the issue first—never weaken existing assertions just to pass tests.
