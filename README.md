# XBrain Office

XBrain Office is a browser-based voxel office with shared spaces, chat, desk customization, and mini-games. The project slug is `xbrain-office` and the early-development baseline is `0.1.0`.

[![First-person view of the XBrain Office workspace](docs/screenshots/first-person-office.png)](docs/screenshots/first-person-office.png)

| Office pet | Main menu |
| --- | --- |
| [![A voxel corgi accompanying an employee in the office](docs/screenshots/office-pet.png)](docs/screenshots/office-pet.png) | [![Welcome screen with avatar and outfit selection](docs/screenshots/main-menu.png)](docs/screenshots/main-menu.png) |

## Local development

Install dependencies using the checked-in Bun lockfile.

```sh
bun install --frozen-lockfile
bun run dev
```

Run the checks from the repository root.

```sh
bun run typecheck
bun run test
bun run build
```

## Cloudflare runtime

`bun run dev:cloudflare` builds the Cloudflare frontend, applies D1 migrations locally, and starts the Worker with its simulated D1 and SQLite-backed office room. Use `bun run check` for build validation and `bun run test:cloudflare` for the local Worker integration suite.

See the [Cloudflare Free deployment guide](docs/deployment/cloudflare-free-gitops.md) for account setup, administrator provisioning, CI/CD, and isolated previews.

## Browser storage

The local adapters use one schema marker, `schemaVersion: 1`. Employee profiles, office state, graphics settings, and employee sessions use localStorage. Guest sessions use sessionStorage and their profiles are ephemeral.

| Record | Storage key |
| --- | --- |
| Employee profile | `xbrain_office.profile.<employeeId>` |
| Shared office state | `xbrain_office.world` |
| Graphics settings | `xbrain_office.graphics` |
| Employee session | `xbrain_office.employee-session` |
| Guest session | `xbrain_office.guest-session` |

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
