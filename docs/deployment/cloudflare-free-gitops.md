# Deploy XBrain Office on Cloudflare Free

XBrain Office uses one Worker on `workers.dev`, Workers Static Assets, D1, and a SQLite-backed Durable Object. Select Workers Free and register a `workers.dev` subdomain. This setup uses Free allocations without payment details. [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) · [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) · [Durable Object pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)

## Local development

Use Bun 1.4.5 and Node.js 24.22.1. Local is the default runtime and uses browser storage and a mock room. Cloudflare uses a separate browser build with Wrangler's local D1 and Durable Object simulations.

```sh
bun install --frozen-lockfile
bun run dev
```

```sh
bun run dev:cloudflare
```

Open the address printed by Wrangler, normally `http://localhost:8787`. Local migrations and room storage live under `.wrangler/`. To test employee sign-in, copy `.dev.vars.example` to `.dev.vars`, set a fresh `FIRST_ADMIN_SECRET` using `openssl rand -hex 32`, restart Wrangler, and use the bootstrap procedure below with the local origin. A Cloudflare account is unnecessary for local tests.

```sh
bun run check:ci
```

`bun run build:cloudflare` writes to `dist/`, the assets directory Wrangler serves. `bun run build` writes to `dist-local/`, which `bun run preview` serves. The Cloudflare build selects its runtime through Vite's `cloudflare` mode. Outside that mode the public `VITE_RUNTIME_MODE` setting can select the frontend runtime.

`bun run test:cloudflare` rebuilds the Cloudflare frontend and runs the Cloudflare adapter and Worker tests. `bun run test:worker` reuses the Cloudflare build in `dist/`. The Worker integration suite uses a temporary database and room namespace. Credentials belong in Worker Secrets or the ignored local `.dev.vars`. [Local bindings](https://developers.cloudflare.com/workers/local-development/bindings-per-env/) · [Worker Secrets](https://developers.cloudflare.com/workers/configuration/secrets/)

## First production deployment

1. Authenticate with `bunx wrangler login`. Select the intended Cloudflare account if you have more than one.
2. Reuse the configured D1 database if it belongs to the intended account. To create a database, run `bunx wrangler d1 create xbrain-office-db` and copy the database name and returned ID into the `DB` binding in `wrangler.jsonc`.
3. Build and deploy once using the commands below. The deploy script applies the D1 migrations through the `DB` binding before it deploys the Worker. The first deploy registers the SQLite class through `new_sqlite_classes`.
4. Generate a fresh secret with `openssl rand -hex 32`. Run `bunx wrangler secret put FIRST_ADMIN_SECRET` and enter the value at the prompt.
5. Provision the administrator and verify employee sign-in before enabling Git deployment.

```sh
bun run build:cloudflare
bun run deploy:cloudflare
```

[Create a D1 database](https://developers.cloudflare.com/d1/get-started/) · [D1 migrations](https://developers.cloudflare.com/d1/reference/migrations/) · [Durable Object migrations](https://developers.cloudflare.com/durable-objects/reference/durable-objects-migrations/)

### Provision the first administrator

Run the following in Bash using your Worker origin, such as `https://xbrain-virtual-office.<your-subdomain>.workers.dev`. Use a unique password of at least 14 characters. The account has employee and administrator roles. D1 records the account and the permanent bootstrap flag in a single transaction.

```bash
read -rp 'Worker origin: ' XBRAIN_ORIGIN
read -rp 'Admin username: ' XBRAIN_ADMIN_USERNAME
read -rp 'Admin display name: ' XBRAIN_ADMIN_NAME
read -rsp 'Admin password: ' XBRAIN_ADMIN_PASSWORD; printf '\n'
read -rsp 'FIRST_ADMIN_SECRET: ' XBRAIN_BOOTSTRAP_SECRET; printf '\n'
export XBRAIN_ORIGIN XBRAIN_ADMIN_USERNAME XBRAIN_ADMIN_NAME XBRAIN_ADMIN_PASSWORD XBRAIN_BOOTSTRAP_SECRET
node --input-type=module <<'JS'
const origin = new URL(process.env.XBRAIN_ORIGIN).origin;
const response = await fetch(origin + '/api/auth/bootstrap-admin', {
  method: 'POST',
  headers: {
    Origin: origin,
    Authorization: 'Bearer ' + process.env.XBRAIN_BOOTSTRAP_SECRET,
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({
    username: process.env.XBRAIN_ADMIN_USERNAME,
    displayName: process.env.XBRAIN_ADMIN_NAME,
    password: process.env.XBRAIN_ADMIN_PASSWORD,
    avatarPresetId: 'minh',
    clothingColorId: 'sky',
  }),
});
console.log(response.status, await response.text());
if (response.status !== 201) process.exitCode = 1;
JS
unset XBRAIN_ORIGIN XBRAIN_ADMIN_USERNAME XBRAIN_ADMIN_NAME XBRAIN_ADMIN_PASSWORD XBRAIN_BOOTSTRAP_SECRET
```

After a successful `201`, remove the production bootstrap secret using `bunx wrangler secret delete FIRST_ADMIN_SECRET`. The D1 flag continues to prevent reuse. Password hashing uses Web Crypto PBKDF2-HMAC-SHA-256 with 100,000 iterations and a random 16-byte salt. Private Durable Object RPC executes the password KDF within the object's separate CPU budget. [Cloudflare Web Crypto](https://developers.cloudflare.com/workers/runtime-apis/web-crypto/) · [Durable Object limits](https://developers.cloudflare.com/durable-objects/platform/limits/) · [OWASP password storage](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)

Accounts with a `pbkdf2-sha256:600000:` hash require a password reset that replaces the hash in the existing D1 account row.

### Manage employee accounts

In Cloudflare mode, sign in as Admin and open **Quản trị → Nhân sự & Quyền**. Use **Thêm nhân viên** to create a username and initial password of at least 14 characters, set a department and job title, and choose the employee's default avatar. Share the initial password through a private channel. The employee signs in through the regular Employee tab and can use the account avatar or choose their own appearance for that session.

Search by username, display name, department, or title. Filter by role, status, and department. **Chỉnh sửa** updates account information and assigns either Employee or Admin. Both suspension and deactivation block sign-in and close existing office sessions. Reactivation preserves the account ID, profile, inventory, and desk ownership. Resetting a password or changing a role revokes existing sessions. Admins can edit their own profile and password while retaining their active Admin role.

Migration `0010_employee_management.sql` adds status, department, job title, and an edit revision to `employee_accounts`. Existing accounts default to active. The service reuses `auth_sessions`, `audit_logs`, and lazy initialization of `player_profiles`. Passwords use the existing hashing path and stay out of directory responses and audit records.

| API                                            | Operation                                                                                                                                                          |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /api/admin/employees?page=1&pageSize=15`  | List employees, with optional `q`, `role`, `status`, and `department` filters. The unfiltered legacy request without query parameters keeps its original response. |
| `POST /api/admin/employees`                    | Create a credential-based employee account.                                                                                                                        |
| `PATCH /api/admin/employees/:id`               | Update the supplied fields using the current account `revision`.                                                                                                   |
| `POST /api/admin/employees/:id/reset-password` | Reset a password using the current account `revision`.                                                                                                             |

All four operations require an authenticated Admin. The local demo continues to use its read-only fixture directory.

## Connect Workers Builds

Connect the repository in the Worker dashboard under **Settings → Builds**. Choose `main` as the production branch and the repository root as the build root. Set `SKIP_DEPENDENCY_INSTALL=1` to let the Build command run the frozen install. Choose a Workers Builds token authorized for Worker deployments and D1 migrations in the account.

| Setting                      | Value                                                       |
| ---------------------------- | ----------------------------------------------------------- |
| Build command                | `bun install --frozen-lockfile && bun run build:cloudflare` |
| Deploy command               | `bun run deploy:cloudflare`                                 |
| Non-production branch builds | Disabled until Preview bindings are configured              |

GitHub Actions runs CI. In GitHub, set branch protection or a ruleset on `main` that requires pull requests and passing CI `checks` and dependency `audit`, and restricts direct pushes and bypasses. [Workers Builds configuration](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/) · [Build image controls](https://developers.cloudflare.com/workers/ci-cd/builds/build-image/)

### Isolate Preview resources

Version URLs are unavailable for Workers that implement Durable Objects. The newer **Worker Previews** feature supports isolated Durable Object namespaces on Free. D1 isolation requires a separate binding. Enable automated Previews only after binding and migrating a separate test database. [Version URLs](https://developers.cloudflare.com/workers/versions-and-deployments/version-urls/) · [Worker Previews](https://developers.cloudflare.com/workers/previews/) · [Preview resource isolation](https://developers.cloudflare.com/workers/previews/resources/)

1. Run `bunx wrangler d1 create xbrain-office-preview-db` and record the returned ID. Use a distinct test database for each branch that needs its own D1 state.
2. Add this top-level block to the Preview branch's `wrangler.jsonc`. The absence of `script_name` gives the Preview its own `OFFICE_ROOM` namespace.

```jsonc
"previews": {
  "d1_databases": [{
    "binding": "DB",
    "database_name": "xbrain-office-preview-db",
    "database_id": "<PREVIEW_D1_ID>"
  }],
  "durable_objects": {
    "bindings": [{ "name": "OFFICE_ROOM", "class_name": "OfficeRoomDurableObject" }]
  }
}
```

3. Create `wrangler.preview-migrations.jsonc` at the repository root with the same Preview database name and ID. Verify the target before applying migrations.

```jsonc
{
  "d1_databases": [{
    "binding": "PREVIEW_DB",
    "database_name": "xbrain-office-preview-db",
    "database_id": "<PREVIEW_D1_ID>",
    "migrations_dir": "migrations"
  }]
}
```

```sh
bunx wrangler d1 migrations apply PREVIEW_DB --remote --config wrangler.preview-migrations.jsonc
bun run build:cloudflare
bunx wrangler preview --name xbrain-office-review
```

Use synthetic accounts and data for Previews. Once they are configured, set the Workers Builds Preview command to `bunx wrangler preview` and apply migrations only to the separately bound Preview D1 database. Local simulation remains available for pull requests. [Preview setup](https://developers.cloudflare.com/workers/previews/get-started/) · [Preview D1 migrations](https://developers.cloudflare.com/workers/previews/resources/#d1-migrations)

## Rollback and schema changes

The initial migrations are additive. For future changes, expand the schema first and deploy code compatible with the previous release. Backfill in a separate release when needed. Delay destructive cleanup until older Worker builds are outside the rollback window. If a migration would break the current production build, stage it separately and document the incompatibility before deploying it.

Find the last compatible version with `bunx wrangler deployments list` and restore it with `bunx wrangler rollback <VERSION_ID>`. A code rollback retains D1 data and Durable Object state. Review D1 Time Travel separately for data recovery. Revert the offending Git commit so the next Workers Build deploys the corrected state. [Rollbacks](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/) · [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/)

## Request paths and limits

`GET /api/rooms/:roomId/ws` accepts only `office`. The registry resolves `OFFICE_ROOM.getByName('office')` before the Worker checks the upgrade, origin, and session. Unsupported IDs including `main` and `unknown` get JSON `404 ROOM_NOT_FOUND` without a binding lookup.

D1 persists identity, sessions, and gameplay records. WebSocket attachments preserve live player identity, transforms, and chair occupancy across room hibernation. Workers Static Assets serves Vite output directly and falls back to `index.html` for SPA navigation. Add future assets under `public/assets/` with content-hashed filenames and versioned manifests. The validator enforces 20,000 files and 25 MiB per file, with warnings at 20 MiB. [Static Assets routing](https://developers.cloudflare.com/workers/static-assets/binding/) · [Static Assets limits](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/) · [WebSocket hibernation](https://developers.cloudflare.com/durable-objects/best-practices/websockets/)

Movement defaults to 1 Hz and is capped at 2 Hz. A planning scenario of 60 people for two hours yields 432,000 movement messages at 1 Hz, or about 21,600 request equivalents at the documented 20:1 ratio. Heartbeats, chat, reconnects, authentication, and other events use additional quota. Production CPU and concurrent capacity still require measurement. [Durable Object pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)

### Office command authority

Apply migration `0011_command_authority.sql` before deploying the corresponding Worker version. It adds command receipts, consumed entitlements and minigame sessions through additive schema changes. The deploy script tags each Worker version with the Git commit SHA. Structured command logs include the version ID, Git SHA, request ID, command ID and applicable interaction ID. Logs and traces are controlled by `observability` in Wrangler.

Set `OFFICE_BUSINESS_TIME_ZONE` to the office's IANA time zone before rollout. The default is `Asia/Ho_Chi_Minh`. Cloudflare sends the configured calendar and server time with office snapshots. Set `VITE_OFFICE_BUSINESS_TIME_ZONE` for standalone local builds that simulate a different office. The default overtime rule counts completed minutes of continuous room presence outside 08:00–18:00 office time.
