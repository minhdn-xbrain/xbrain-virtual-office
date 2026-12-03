# XBrain Virtual Office

XBrain Virtual Office is a browser-based voxel office with shared spaces, chat, desk customization, and mini-games. Its early-development baseline is `0.1.0`.

## Local development

Install dependencies using the checked-in Bun lockfile.

```sh
bun install --frozen-lockfile
npm run dev
```

Run the checks from the repository root.

```sh
npx tsc --noEmit
npm run build
node --import tsx --test src/tests/*.test.ts src/tests/interaction/*.test.ts
```

## Browser storage

The local adapters use one schema marker, `schemaVersion: 1`. Employee profiles, office state, graphics settings, and employee sessions use localStorage. Guest sessions use sessionStorage and their profiles are ephemeral.

| Record | Storage key |
| --- | --- |
| Employee profile | `xbrain.virtual-office.profile.<employeeId>` |
| Shared office state | `xbrain.virtual-office.world` |
| Graphics settings | `xbrain.virtual-office.graphics` |
| Employee session | `xbrain.identity.employee-session` |
| Guest session | `xbrain.identity.guest-session` |

Missing, malformed, or incompatible saves fall back to defaults. If no valid session remains, the app starts signed out. The baseline reads only the keys above, so earlier development saves and sessions are retired.

## Versioning & Naming Policy

- Use SemVer for early development in the `0.x.y` series. The current baseline is `0.1.0`.
- Change the package version or `SCHEMA_VERSION` only with explicit human instruction.
- Use stable domain names. Keep iteration suffixes out of filenames, folders, symbols, and docs, and track their history in Git.
- Keep browser storage keys stable and use `SCHEMA_VERSION` to identify the payload format.
- Preserve meaningful identifiers such as room codes, standards, third-party versions, and desk layout revisions.
- Update canonical documentation in place so each topic has one current reference.
