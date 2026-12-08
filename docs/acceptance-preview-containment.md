# Isolated acceptance Preview containment

The existing exact hostname-based Cloudflare Access policy remains required. This optional
entry point additionally makes all other hostnames for the same uploaded artifact return a
bodyless, non-cacheable 404. Workers can still return an immutable deployment URL; the
guarded artifact cannot serve application content there. Older versions are not changed.

Do not use this entry point for the ordinary develop Preview or any other deployment. Do
not configure Worker-level Access, change Cloudflare URL/placement/region/billing settings,
or use `wrangler deploy` for this workflow. Exact hostname-based Access is required for the
named WebSocket ingress; Worker-level Access can reject upgrades. See [Cloudflare's Access
selection and WebSocket limitation](https://developers.cloudflare.com/workers/configuration/cloudflare-access/).

## Local verification and packaging

1. Run the Worker type check and focused tests:
   `bun run typecheck:worker`,
   `node --import tsx --test worker/tests/acceptancePreviewHostGuard.test.ts`,
   `node --import tsx scripts/qa/acceptance/test-acceptance-preview-local.mjs`.
   The last command only runs local Wrangler on 127.0.0.1 with throwaway HTTPS, assets, D1
   and Durable Object state. It verifies normal named assets/SPA/API and an actual local
   WebSocket 101. It also verifies different-host GET/HEAD/SPA/API requests and a signed-in
   WebSocket upgrade receive a bodyless 404. It is not live edge proof.
2. Start from the independently checked existing isolated Preview configuration, with its
   isolated DB and per-Preview OFFICE_ROOM under `previews`. The tracked production
   Wrangler config alone is not a valid input. Prepare, do not deploy:
   ```sh
   node scripts/qa/acceptance/prepare-acceptance-preview.mjs \
     <isolated-source-config> <sibling-.acceptance-preview-ID.jsonc> \
     develop-acceptance <confirmed-isolated-D1-UUID>
   ```
   The command writes only a new local scratch config, leaves its source untouched, and
   emits a digest plus a non-secret entrypoint/asset/scope checklist. Retain the config
   locally; do not add it to Git or share it. The upload diff must only select
   `worker/acceptance/previewWorker.ts` and set top-level `assets.run_worker_first` to the boolean
   `true`; it must preserve the existing asset binding and all isolated data/bindings.
   This is a required pair: a guard alone cannot prevent asset-first routing around the Worker.
   [Cloudflare Preview configuration](https://developers.cloudflare.com/workers/previews/configuration/)
   and [asset routing](https://developers.cloudflare.com/workers/static-assets/binding/)
   explain why the asset setting is top-level and why it must be unconditional.
3. Independently review the exact account, Worker, named Preview, Upload entrypoint,
   metadata/asset routing configuration, DB/DO isolation, and build/commit digest. If using
   an alternative uploader, check its effective artifact against the same invariant; making
   a local overlay is not proof the publisher consumed it. Enable only the authorized
   isolated named Preview. Never pass this overlay into production deployment, Preview-base
   config or URL settings commands. Do not publish if the exact scoped destination or
   protection is unverified.

The Preview-only runtime lives in `worker/acceptance/`: `previewWorker.ts` is the
entrypoint and `previewHostGuard.ts` checks the named HTTPS origin. Regenerate old local
overlays that point at the previous entrypoint before packaging.

The named HTTPS origin is a compile-time constant. The guard runs before app dispatch,
assets, DB or room upgrade. It does not trust forwarded host/origin headers or the
presence of identity/token headers. The request is not rebuilt; all original auth and
upgrade processing remain intact for the named host. The standard application entry point
is unchanged.

## Live proof required after scoped authorization

The named URL must independently deny unauthenticated clients through Access, and an
authorized browser must still see the expected build asset, authenticate as a synthetic
fixture, receive native 101 with room state/draw, and log out. The generated immutable
URL must serve no root/deep-link/assets/manifest bytes or redirects for GET and HEAD, including
after cache warm-up, route no app API, and never establish a WebSocket. No live writes are
needed to test the denied host. Do not use a broad provider change or unprotected earlier
version as rollback. Do not confuse deployment proof with acceptance-matrix coverage.
