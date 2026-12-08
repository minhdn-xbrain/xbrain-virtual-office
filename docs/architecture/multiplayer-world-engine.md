# XBrain multiplayer world engine

`src/app/runtimeNetwork.ts` creates one `MultiplayerEngine` for either runtime. Cloudflare mode uses PartySocket to reach the existing `office` Durable Object and can add an SFU visual stream. Local mode uses the same protocol, schema decoder, and ECS through `InProcessTransport`. The local endpoint preserves the demo's chairs, NPC routines, filtered chat, and gift responses.

## Libraries

| Package                             | Version  | Role and selection                                                                                                                                                                                                                         |
| ----------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `partyserver`                       | `0.5.10` | Supplies the Durable Object WebSocket lifecycle and hibernating connection attachments. [PartyServer source and documentation](https://github.com/cloudflare/partykit)                                                                     |
| `partysocket`                       | `1.3.0`  | Supplies client WebSocket lifecycle and automatic reconnect with backoff. [PartySocket API](https://docs.partykit.io/reference/partysocket-api/)                                                                                           |
| `@colyseus/schema`                  | `5.0.52` | Encodes the shared schema and generates binary component deltas. The standalone package supports TypeScript 7, and its `schema()` API avoids build-specific decorator configuration. [Colyseus Schema](https://github.com/colyseus/schema) |
| `@geckos.io/snapshot-interpolation` | `1.1.1`  | Supplies snapshot history and pose interpolation, including angular interpolation. [Snapshot Interpolation](https://github.com/geckosio/snapshot-interpolation)                                                                            |
| `koota`                             | `0.6.6`  | Stores client entity traits and supplies lifecycle and queries independently of React. [Koota](https://github.com/pmndrs/koota)                                                                                                            |

Bun pins these versions in `bun.lock`. The existing Zod dependency validates command envelopes and visual packets.

## Code ownership

| Location                      | Responsibility                                                                                                                                    |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `shared/multiplayer/protocol` | Protocol version, room limits, signaling and office messages                                                                                      |
| `shared/multiplayer/schema`   | Colyseus player, transform, entity, prop-slot, block, chunk, and room schemas                                                                     |
| `shared/multiplayer/types`    | Runtime-neutral motion, world, and action shapes                                                                                                  |
| `src/kernel/ports`            | Reliable command, movement checkpoint, and visual stream contracts, plus the composed office facade                                               |
| `src/multiplayer`             | Session recovery, transport routing, client prediction, interpolation, ECS projection, diagnostics, and configuration profiles                    |
| `src/world`                   | Input, local movement, NPC and pet behavior, collision, interaction, and Three.js presentation                                                    |
| `worker/realtime`             | Authentication boundary, PartyServer room, authoritative movement and world actions, room NPC and prop state, SFU authorization, and quota policy |

The Worker keeps inventory and purchases in the existing inventory and economy modules. D1 profile reads and the existing office command transaction guard handle persistence. The existing identity policy supplies permissions, the social module filters room chat, and desk layouts, gifts, and community events still originate from committed office commands. PartyServer attachments hold session-specific room state. Koota owns client components only.

## Protocol and data flow

The [room protocol](../../shared/multiplayer/protocol/version.ts) uses Zod-validated JSON for client commands and discrete server events. The room sends a `ROOM_SNAPSHOT` envelope with the authenticated player ID and connection epoch, followed by a Colyseus binary full state. A five-byte header identifies full state versus patch and carries a patch sequence. The decoder ignores duplicate and older patches and requests a fresh connection after a gap. Colyseus owns the payload and delta generation. The snapshot contains players, entities, mutable voxel chunks, shared prop slots, and the current NPC setting. Both runtimes load static office geometry from application code.

1. The Worker checks the existing same-origin cookie session and guest policy before forwarding the upgrade to `OFFICE_ROOM.getByName('office')`.
2. PartyServer manages socket lifetimes and hibernation. On wake, it restores connection attachments while the room loads durable world data and rebuilds its Colyseus encoder. It sends an updated full state to establish the new encoder references.
3. The client applies full state before sending normal commands. PartySocket reconnects, the engine rejoins, and a fresh snapshot replaces its ECS replica. Recent disconnects retain the validated player location for the same authenticated session for up to 150 seconds. Seats and temporarily held office props are released on disconnect. A replacement socket takes over after it joins. Human presence counts joined, authenticated room members by account ID. The room removes closed, expired, and stale sessions. Spatial visibility only controls presentation. Pending commands fail locally so callers can retry durable actions with the same idempotency key.
4. Koota stores transform, orientation, velocity, animation, appearance, equipment, ownership, and interaction traits. The existing frame loop reads interpolated poses for avatars, nameplates, pets, and interaction targets. React receives membership, presentation metadata, and world changes. Remote speech bubbles use the same recipient-filtered chat events as the chat panel.

The office profile sends changed checkpoints up to **40 Hz** over the WebSocket, including when SFU visuals are unavailable. The room batches motion patches on a 25 ms interval and flushes membership, seats, and other reliable actions immediately. A quiet moving checkpoint expires into idle after 850 ms. The office profile requests up to **40 Hz** of SFU visual updates when admitted. Exploration and Combat presets configure cadence and interpolation through the same engine. The Worker uses the current office movement speed, collision map, seat constraints, and checkpoint sequence. The browser predicts movement through the existing controller and reconciles rejected or clamped movement after an acknowledgment. Receivers reject stale or implausible SFU poses and use the room checkpoint stream when visual delivery is unavailable.

Diagnostics are available through `MultiplayerEngine.getDiagnostics()`. They report RTT, jitter, snapshot age, correction error, transport, SFU connection state, and message and application-byte rates. The visual gap ratio is estimated from observed stream sequence gaps and can include delayed or rejected packets.

## World authority

- Players replicate position, velocity, body and head orientation, look direction, pose, working status, held props, equipped pet metadata, and emotes. Chair occupancy, travel, workstation prop pickup and placement, and coffee interactions use reliable commands.
- Inventory drops spawn catalog items. Pickup checks ownership, authoritative distance, and current entity presence. Item changes and their idempotency receipts commit in the same D1 batch as inventory and the world revision. Drops keep their owner until pickup. Desk items and pet equipment reserve the copies they still use.
- Desk lamps and the A03 meeting door persist and replicate through the world authority. A closed door participates in player collision. Office blocks use 32-cell XZ chunks with independent revisions. Admin actions place, rotate, update, and remove nearby blocks. The existing scene renders them on the office voxel grid.
- The room owns the four NPC routines. While NPCs are enabled and humans are connected, a 200 ms room timer advances bounded 50 ms movement steps and publishes changed actor fields. Route planning runs on routine deadlines with backoff after obstruction. The demo uses its own in-process clock. Both renderers consume interpolated actor transforms and project nameplates from the animated head rig.
- The Admin Console sends an absolute ON/OFF command. The Durable Object rechecks the authenticated D1 session and admin role, serializes changes, and stores the setting in its existing SQLite storage. OFF cancels the NPC clock and removes actors and their seat reservations. ON recreates the four routines using current seat occupancy. NPC runtime checkpoints are stored periodically and when the last human leaves. The online room defaults to ON.
- Connected rooms with active NPCs incur Durable Object duration while the timer runs. An empty room or one with NPCs disabled can hibernate between gameplay and maintenance events. Pet transforms use bounded owner checkpoints with server-owned loadout and membership.
- The generic entity schema accommodates moving objects. A dedicated moving-object producer, vehicles, and further simulation systems can use the same entity shapes and authority boundary.

## Cloudflare Realtime SFU

The room authorizes a single SFU session for each admitted browser. The Worker creates the session with `POST /sessions/new`, obtains the DataChannel transport offer with `POST /datachannels/establish`, and forwards the browser's SDP answer with `PUT /renegotiate`. After ICE connects, it allocates a named publisher channel and subscriptions with `POST /datachannels/new`. The browser uses the negotiated IDs on one PeerConnection. The API and browser both use unordered delivery with zero retransmissions. The room closes channels it revokes or no longer needs. [Cloudflare connection patterns](https://developers.cloudflare.com/realtime/sfu/get-started/connection-patterns/), [DataChannel delivery and cleanup](https://developers.cloudflare.com/realtime/sfu/features/datachannels/).

The SFU relays replaceable player visuals. Durable Objects receive authoritative checkpoints and gameplay commands through PartySocket. A disabled or unavailable SFU leaves those paths active, and the client attempts SFU recovery while authorized and online.

The quota controller reserves conservative room egress estimates in minute windows and persists estimates across hibernation. It admits rooms with 2–15 players and selects 40 Hz, 20 Hz, or WebSocket-only operation from the remaining daily budget. The room estimate uses 512 bytes per broadcast, worst-case fan-out to 14 recipients per publisher, and a UTC day reset. It is an application control, so use Cloudflare billing for account-level usage. Cloudflare currently includes 1,000 GB of monthly shared Realtime SFU and TURN egress and prices additional egress at $0.05/GB. Workers, Durable Objects, and D1 have separate limits. [Realtime pricing](https://developers.cloudflare.com/realtime/sfu/platform/pricing/), [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/).

| Setting                    | Use                                                                                              |
| -------------------------- | ------------------------------------------------------------------------------------------------ |
| `REALTIME_SFU_ENABLED`     | Set to `true` to enable negotiation when the remaining settings are provided                     |
| `REALTIME_SFU_APP_ID`      | App ID for a Cloudflare Realtime SFU application                                                 |
| `REALTIME_SFU_APP_SECRET`  | App secret stored in a Worker secret or the local ignored `.dev.vars` file                       |
| `REALTIME_SFU_DAILY_BYTES` | Positive room egress estimate budget in bytes per UTC day. Omission leaves the room on WebSocket |
| `ROOM_VISIBILITY_RADIUS`   | Optional avatar presentation radius in meters. Defaults to 14                                    |

The implementation uses the existing Worker and Cloudflare services. The local Wrangler checks run with SFU disabled, and the Worker adapter test verifies the endpoint and request shapes with a mocked provider. Live WebRTC verification requires the SFU application and its Worker configuration.

## Migration and review boundaries

Apply additive D1 migration `0009_multiplayer_world.sql` with the existing migration workflow. It adds entity, block, chunk revision, and action receipt tables. The `OFFICE_ROOM` binding, Durable Object class name, SQLite migration tag, room name, cookie session, and existing application data remain in place. Refresh older client builds after deploying the protocol change.

The room sends authorized world state to its occupants. Spatial visibility controls avatar presentation, and proximity and meeting chat remain server-filtered. The office allows 60 room connections and bounds persistent drops and voxel edits. Blocks are decorative world edits. The desk inventory UI exposes drop and scene pickup, while block edits use the reliable action port. The local demo keeps its existing local persistence and office simulation. Persistent Cloudflare world actions require the Cloudflare runtime.

The office keeps its existing walking controls. The replication shape includes running and additional animation states for extensions. Combat can add reliable input commands, its own server-side simulation, and authoritative outcomes without changing the transport or trusting relayed state. Latency, frame rates, sustained room capacity, billed egress, and adverse network behavior remain topics for measurement.

## Basic verification

Run `bun run check:ci` for source checks, builds, and the Wrangler integration suite. Run `bun run test:cloudflare` to build the Cloudflare client and run the Cloudflare tests separately. The Wrangler tests apply migrations to temporary local D1 databases. They exercise authentication, two-way room replication, item ownership and retry, chunks, seating, session revocation, PartySocket reconnect, and WebSocket-only movement. Unit tests cover Colyseus snapshots and patches, Koota components and lifecycle, Geckos interpolation, and visual transport fallback.

The browser regression uses two independent Chromium contexts with the built Cloudflare app and a fresh local Wrangler database. Start Wrangler on port 4391 with the local-only `FIRST_ADMIN_SECRET` value `xbrain-local-browser-test-secret` (or pass the same value to the test). With Playwright and Chromium installed, run `node --import tsx --test scripts/qa/browser/test-office-browser.ts`. Set `XBRAIN_PLAYWRIGHT_MODULE` to use a separate Playwright installation, and `XBRAIN_CHROME` to select its Chromium executable.

## Upgrade file index

| Area                                     | Changed or added files                                                                                                                                                                                             |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Shared protocol                          | `shared/multiplayer/protocol/messages.ts`, `shared/multiplayer/protocol/version.ts`, `shared/multiplayer/schema/WorldState.ts`                                                                                     |
| Room authority and authorization         | `worker/realtime/OfficeRoomDurableObject.ts`, `worker/realtime/MovementAuthority.ts`, `worker/realtime/RoomNpcs.ts`, `worker/realtime/roomConstants.ts`, `worker/realtime/roomTypes.ts`, `worker/services/auth.ts` |
| Client replication and session lifecycle | `src/multiplayer/MultiplayerEngine.ts`, `src/multiplayer/replication/EntityReplicationAdapter.ts`, `src/kernel/ports/NetworkPort.ts`, `src/app/sessionLifecycle.ts`, `src/app/localNetwork.ts`                     |
| Simulation and player state              | `src/world/engine/officeNpcSimulation.ts`, `src/world/engine/LocalOfficeSimulation.ts`, `src/world/engine/playerRuntime.ts`, `src/world/store/useWorldStore.ts`, `src/world/store/useWorldProjection.ts`           |
| Avatar and camera rendering              | `src/world/scene/NpcAvatars.tsx`, `src/world/scene/OfficeScene.tsx`, `src/world/scene/IsometricCameraRig.tsx`, `src/world/scene/PlayerController.tsx`, `src/world/scene/VoxelAvatar.tsx`                           |
| HUD and administration                   | `src/modules/identity/ui/AdminConsoleModal.tsx`, `src/modules/social/store/useSocialStore.ts`, `src/ui/modals/WorldModals.tsx`, `src/ui/hud/GameHud.tsx`, `src/ui/overlays/RemoteNameplatesOverlay.tsx`            |
| Verification                             | `src/tests/multiplayer.test.ts`, **new** `src/tests/officeNpcSimulation.test.ts`, `worker/tests/integration.test.ts`, **new** `scripts/qa/browser/test-office-browser.ts`                                          |
| Architecture                             | `docs/architecture/multiplayer-world-engine.md`                                                                                                                                                                    |
