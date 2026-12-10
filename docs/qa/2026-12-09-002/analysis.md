# XBrain Office product quality audit — 2026-12-09

## Executive Summary

The local demo loads and a fresh guest can enter the rendered office and restore their session on reload. Source checks pass, and the code has substantive boundary, economy, persistence and synchronization tests. The audit identified four source-backed concerns: expired authentication throttles can remain active under backlog, the hidden-object radar can disagree with office time, custom modal focus behavior needs verification, and fixed character-based movement bindings limit keyboard-layout flexibility. The continuation confirmed the Missions dialog focus defect, a confusing desk instance label, and misleading admin announcement copy; other initial concerns retain their original evidence limits. Address the first two with targeted regression tests, then validate modal focus in a browser and profile on representative devices.

This is a bounded audit, not evidence that all product journeys or production security are sound. The previous report at `docs/qa/2026-12-09-001/analysis.md` is historical and has not been treated as a current-run observation.

The remediation pass fixed QA-001, QA-002, QA-003, QA-005, QA-006, and the two-client guest reload failure reproduced under software rendering. [Remediation results](#backlog-remediation--2026-12-10)

## QA Scope and Environment

- Repository root: `/home/dangnhatminh/orca/workspaces/xbrain-virtual-office/develop`; branch `develop`, commit `d80b57e3912f795e9c491e437c01396ae8ff1d9c`; working tree clean before the run.
- Date: 2026-12-09, environment timezone Asia/Bangkok. Bun and Node available; Vite local demo at `http://127.0.0.1:3000/` on loopback. Chromium from the local Playwright cache, headless with SwiftShader; 1440×900 desktop viewport. Missing Chromium libraries were downloaded as Ubuntu packages and extracted under `/tmp`, without installing system packages.
- The initial pass used a synthetic guest. The continuation used additional isolated synthetic employee and admin accounts; no production credentials or accounts were used.
- No hosted service, real users, physical devices, real GPU, SFU, or production data was touched. Screenshots are unedited browser captures. Software WebGL is not representative performance evidence.
- GitNexus query could not select the intended workspace because registered repositories were ambiguous; reviewers checked source and tests directly. No index was rebuilt.

## Skills Utilized

Recursive enumeration found 25 repository `SKILL.md` files; their catalog scope was evaluated against the project, not all 25 instruction files were read in full. Seven skills were read completely and applied:

| Skill | Documented scope and use |
| --- | --- |
| `game-ui-ux` | Game menus, focus, scaling and accessibility; guided modal and role-oriented UX inspection. |
| `input-systems` | Input architecture, deadzones, buffering and rebinding; guided movement binding review. |
| `performance-optimization` | Measurement-first game performance; guided the refusal to infer frame-rate defects without target-device profiling. |
| `threejs-scene-setup` | Three.js scene, renderer and lifecycle; guided renderer and cleanup inspection. |
| `threejs-materials-lighting` | Lighting, materials and shadows; guided inspection of rendering configuration. |
| `threejs-react-three-fiber` | React Three Fiber rendering and lifecycle; guided DPR, frame loop and disposal inspection. Skill examples target a different Three.js release, so installed versions control. |
| `codebase-design` | Module interfaces and ownership; guided shared command and adapter boundary inspection. |

Relevant game UI, input, profiling, scene and material references were consulted. Game skills are attributed in local notices to Abhishek Barali and contributors ([upstream](https://github.com/gamedev-skills/awesome-gamedev-agent-skills)); Three.js skills to [CloudAI-X](https://github.com/CloudAI-X/threejs-skills). `diagnosing-bugs` was evaluated but its complete fix-and-retest workflow was not performed in this QA-only task. Phaser skills were excluded because the project uses Three.js and React Three Fiber rather than Phaser. UI-focused skill candidates were considered, but their full instructions were not consulted and they are not claimed as used. External skill instructions were treated as reference material, subordinate to the QA-only mandate.

## Product and Feature Coverage (original pass)

The product is a shared voxel office for guests, employees and administrators. Guests can explore and use nearby chat and practice games; employees gain profile, economy, inventory, desks, pets and activities; administrators manage office configuration and personnel. The frontend composes local or Cloudflare adapters around shared domain commands; Worker routes, D1 and Durable Objects provide authoritative deployed state. The scene presents world state; shared rules govern operations.

| Area | This run |
| --- | --- |
| Welcome, guest entry, rendered office, guest session reload | Browser exercised; entry and restored identity observed. |
| Movement and proximity interaction | Keys sent; no independent position or interaction outcome assertion, therefore inconclusive. |
| Inventory, purchases, customization, building, pets, rewards, employee and admin CRUD | Source, tests and product documentation reviewed; end-to-end journeys not executed. |
| Authentication, permissions, D1, realtime | Source and automated tests inspected; no interactive employee/admin or two-client synchronization test. |
| Rendering and performance | Scene configuration inspected; no frame-time, memory or network profiling. |
| Tablet, phone, accessibility and visual consistency | No current-run responsive or assistive-technology exercise. Phone is intentionally unsupported according to project historical QA. |

## Screen and interaction inventory — expanded pass

This is a bounded inventory of distinct user-facing screens and important states discovered in this audit; XBrain is a single-page world and most paths below are modal or tab navigation rather than URL routes. Screens discovered solely from source are explicitly **NOT TESTED**. Of these 38 enumerated screen entries, 33 were visited (86.8%) and five were not visited; this is not a count of every possible state. A visit means the named screen or panel was actually displayed; it does not imply every control or workflow passed. Further conditional states may exist, so these are measured coverage ratios for this enumerated list, not a percentage of all possible product screens.

| ID | Screen / entry path | Role | Discovered | Visited | Screenshot | Status |
| --- | --- | --- | --- | --- | --- | --- |
| S01 | Welcome → guest | Signed out | Yes | Yes | [welcome](screenshots/01-welcome.png) | PASS entry |
| S02 | Welcome → employee login | Employee | Yes | Yes | [employee office](screenshots/04-employee-office.png) | PASS login; login form not separately captured |
| S03 | Office reception | Guest / employee | Yes | Yes | [world](screenshots/guest-ui-world.png) | PASS rendered |
| S04 | Zone selector → A02 | Guest | Yes | Yes | [A02](screenshots/guest-zone-a02-retest.png) | PASS travel and coordinates |
| S05 | Camera / third person | Guest | Yes | Yes | [camera](screenshots/guest-extra-camera.png) | PASS mode label changed |
| S06 | Settings popover | Guest | Yes | Yes | [settings](screenshots/guest-ui-settings.png) | PASS open and two toggles |
| S07 | Controls help | Guest | Yes | Yes | [help](screenshots/guest-ui-help.png) | PASS open / close |
| S08 | Profile / avatar | Guest / employee | Yes | Yes | [profile](screenshots/guest-ui-profile.png) | PASS glasses state and reload for guest |
| S09 | Emote picker | Guest | Yes | Yes | [emotes](screenshots/guest-ui-emote.png) | PARTIAL picker and close observed; animation not verified |
| S10 | Chat composer | Guest | Yes | Yes | [sent](screenshots/guest-extra-chat-sent.png) | PASS local echo; receiver unverified |
| S11 | Workspace menu | Guest | Yes | Yes | [workspace](screenshots/guest-ui-workspace.png) | PASS menu opens |
| S12 | Inventory | Employee | Yes | Yes | [inventory](screenshots/employee-browse-inventory.png) | PASS destination; controls separately tracked |
| S13 | Shop / item details / checkout | Employee | Yes | Yes | [shop](screenshots/employee-browse-shop.png), [checkout](screenshots/05-employee-cart-review.png) | PASS purchase and persistence |
| S14 | Pets manager | Employee | Yes | Yes | [pets](screenshots/employee-browse-pets.png) | PASS destination and duck equip; behaviors untested |
| S15 | Collection book | Employee | Yes | Yes | [collections](screenshots/employee-browse-collections.png) | PASS destination only |
| S16 | Crafting | Employee | Yes | Yes | [crafting](screenshots/employee-browse-crafting.png) | PASS destination only |
| S17 | Gifts | Employee | Yes | Yes | [gifts](screenshots/employee-browse-gifts.png) | PASS destination only |
| S18 | Marketplace | Employee | Yes | Yes | [market](screenshots/employee-browse-market.png) | PASS destination only |
| S19 | Transaction history | Employee | Yes | Yes | [history](screenshots/employee-browse-history.png) | PASS destination only |
| S20 | My Desk editor | Employee | Yes | Yes | [desk](screenshots/08-employee-desk-assigned.png) | PASS claim, assign and reload; QA-005 |
| S21 | Desk showcase gallery | Employee | Yes | Yes | [showcase](screenshots/employee-browse-showcase.png) | PARTIAL open; gallery actions untested |
| S22 | Missions & Events | Employee | Yes | Yes | [missions](screenshots/10-employee-missions-focus.png) | FAIL focus; quest claim passed |
| S23 | Game Center → Gomoku | Guest | Yes | Yes | [move](screenshots/sweep-game-gomoku-move.png) | PASS move / restart |
| S24 | Game Center → Memory | Guest | Yes | Yes | [card](screenshots/sweep-game-memory-revealed.png) | PASS reveal |
| S25 | Game Center → Snake | Guest | Yes | Yes | [snake](screenshots/sweep-game-snake-running.png) | PARTIAL start/end; motion not measured |
| S26 | Game Center → Tetris | Guest | Yes | Yes | [Tetris](screenshots/sweep-game-tetris-running.png) | PASS keyboard and touch scenarios |
| S27 | Game Center → leaderboard | Guest | Yes | Yes | [leaderboard](screenshots/sweep-game-leaderboard-default.png) | PASS game and period filter states |
| S28 | Admin → General | Admin | Yes | Yes | [general](screenshots/11-admin-console.png) | PASS open; QA-006 |
| S29 | Admin → People / employee editor | Admin | Yes | Yes | [created](screenshots/17-admin-created-employee.png) | PASS create, edit, suspend, restore |
| S30 | Admin → Assets / economy tools | Admin | Yes | Yes | [assets](screenshots/15-admin-assets.png) | PARTIAL viewed, mutations not tested |
| S31 | Admin → Events / audit | Admin | Yes | Yes | [events](screenshots/16-admin-events.png) | PARTIAL viewed, event mutations untested |
| S32 | A01 announcement / office info | Guest / employee | Yes | No | — | NOT TESTED in continuation |
| S33 | Meeting notes | Employee | Yes | No | — | NOT TESTED |
| S34 | Building placement / rotation / removal | Employee / admin | Yes | No | — | NOT TESTED; desk editor is separate |
| S35 | Secret Santa and campaign management | Employee / admin | Yes | No | — | NOT TESTED; related controls may appear under other screens |
| S36 | NPC / remote colleague profile | Guest / employee | Yes | No | — | BLOCKED: automation timed out, no product defect inferred |
| S37 | Phone unsupported screen | Touch phone | Yes | Yes | [notice](screenshots/continue-phone-unsupported.png) | PASS emulation; physical phone untested |
| S38 | A04 coffee station | Guest | Yes | Yes | [coffee before](screenshots/resume-guest-coffee-before.png), [coffee after](screenshots/resume-guest-coffee-after.png) | PASS pickup; sync not checked |

The existing run contains **109 screenshots** across its screenshot directory and subdirectories, including the original captures and the 2026-12-10 continuation. They cover screen states and selected transitions; the count is not a count of unique screens.

### Interactive element inventory and coverage

The [full control inventory](control-inventory.md) assigns a C-ID, label, type, expected behavior, observed result and status to each captured control instance. [Admin-specific action detail](evidence/admin-control-coverage.md), [employee destinations and exclusions](evidence/employee-coverage.md), and the raw JSON/text logs preserve the fuller screen observations. State-change attempts and results are summarized below. Unexercised or disabled controls remain in the inventory; neither navigation nor the mere presence of a control counts as a successful action.

The fixed inventory includes 25 captured screen snapshots and **723 control instances**. Because shared chrome occurs in multiple screen snapshots, board cells are individual controls, and employee/admin snapshots can include hidden DOM, the denominator is not a count of unique controls across the app. A conservative one-to-one mapping marks **16 PASS (2.2%)**, **34 BLOCKED (4.7%)**, **673 NOT TESTED (93.1%)**, and **0 FAIL/PARTIAL** in that particular inventory. It deliberately does not map every independently verified action to a captured element, so it is a lower bound, not an overall action success rate. Additional attempts and partial outcomes are listed below and in the linked logs. Disabled or inaccessible controls are not defects by themselves.

| Action ID | Screen / control | Type and expected result | Actual outcome | Status |
| --- | --- | --- | --- | --- |
| A01 | Guest movement W/A/S/D | Keyboard; coordinates change | Each changed x/z after the scene settled; ArrowUp was inconclusive | PASS for W/A/S/D |
| A02 | Zone A02 | Menu item; travel | HUD A01→A02 and runtime x/z changed | PASS |
| A03 | Guest restricted Shop / inventory | Buttons; explain restriction | Each produced employee-only explanation on pointer activation | PASS for UI explanation; authority not inferred |
| A04 | Settings audio / graphics | Switch and button; update selected state | Audio true→false; Low selected | PASS |
| A05 | Profile glasses | Toggle; change and persist | true→false and remained false after same-context reload | PASS |
| A06 | Guest chat send | Text input / submit; display sent text | Local message shown in chat; no independent receiver | PARTIAL |
| A07 | Gomoku cell / new game | Board button / restart; update then clear cell | `trống`→`đã đánh X`→`trống` | PASS |
| A08 | Memory card | Board button; reveal card | `Úp thẻ số 1`→`Thẻ Cà phê` | PASS |
| A09 | Snake start | Button; start moving game | End state and restart visible; movement not measured | PARTIAL |
| A10 | Tetris controls | Keyboard / touch; move piece and finish | Left/right position verified; tablet round completed and restarted | PASS for tested controls |
| A11 | Leaderboard game and period filters | Buttons; update active filter and results | All four games and three periods reported pressed state and changed results | PASS |
| A12 | Coffee checkout | Buttons; debit and grant once | 500→465 OC, quantity 1→2 and persisted after reload | PASS |
| A13 | Desk claim / cactus slot | Buttons; save placement | Cactus in slot 01 remained after reload | PASS |
| A14 | Desk quest claim | Button; award currency | Claimed changed false→true, balance 465→510 | PASS |
| A15 | Duck purchase / equip | Buttons; debit and equip companion | 510→290 OC; equipped pet ID set; marked in use after fresh login | PASS for purchase/equip; reload session anomaly remains unverified |
| A16 | Admin create employee | Form; create and persist synthetic account | 201, listed after reload | PASS |
| A17 | Admin edit, suspend, reactivate | Form; enforce status | PATCH 200; suspended login 401, restored login 200 | PASS |
| A18 | Employee admin directory | Request; deny non-admin | 403 in independent employee session | PASS |
| A19 | Missions keyboard focus | Tab; keep focus in dialog | Focus visited background controls while open | FAIL — QA-003 |
| A20 | Admin dialog focus | Shift+Tab / Escape; wrap and restore | Wrapped to footer and returned to opener | PASS for this sequence |
| A21 | Multiplayer movement and seating | Two clients; remote state follows | Membership, remote movement and seat replicated | PASS for preceding assertions; nameplate assertion failed later |
| A22 | Multiplayer nameplate | Projected position versus DOM; within test tolerance | Original assertion timed out; bounded retry passed. Cause of earlier failure not established | PARTIAL / intermittent investigation |
| A23 | Phone unsupported notice | Emulated touch phone; show notice, no scene | Notice visible, no canvas or office dock | PASS in emulation |
| A24 | Guest NPC profile | Pointer; open character card | Automation timed out; no outcome established | BLOCKED |
| A25 | World chair / guest build | Walk to chair, E to sit and stand; try restricted building | Runtime reported `sitting=true` with chair ID, then false after E; build stayed inactive and showed employee-only feedback | PASS for these local outcomes |
| A26 | A04 coffee machine | Travel to coffee zone and press E at the machine; acquire coffee | Before: held item null and coffee prompt visible; after: held item `coffee` and prompt disappeared. [Before](screenshots/resume-guest-coffee-before.png), [after](screenshots/resume-guest-coffee-after.png), [state trace](evidence/resume-guest-coffee.json) | PASS in local demo |


| A27 | Inventory search | Enter no-match text, clear; filtered count updates | 2→0→2 items | PASS |
| A28 | Inventory category and sort | Select desk decor and A–Z | Category exclusion and displayed ordering observed | PASS |
| A29 | Favorite cactus | Toggle favorite; verify persisted projection | UI false→true and Worker snapshot included cactus; UI toggled back | PASS for forward change; server reversal unverified |
| A30 | Protect cactus | Toggle protection; verify persisted projection | UI false→true and Worker snapshot included cactus; UI toggled back | PASS for forward change; server reversal unverified |
| A31 | Shop filter / search / detail | Select pet category, inspect duck, search nonexistent item | Duck details and empty search observed | PASS |
| A32 | Collection missing item | Open related catalog item | Shop opened from collection link | PASS |
| A33 | Craft unavailable recipes | Inspect controls without ingredients or blueprint | Four relevant actions disabled | PASS for displayed disabled states; no craft transaction |
| A34 | Market own listings / refresh | Toggle mine and refresh | Filter aria-pressed became true; refresh clicked without independent response assertion | PARTIAL |
| A35 | History | Open transaction history | Screen displayed starter +500 OC row; script did not assert row | PARTIAL |
| A36 | Two-client reload and reconnect | Reload guest/admin; freeze/resume; force guest socket close | Both rejoined with new epochs; presence and positions converged; NPC toggle visible on both | PASS in focused local retry; preceding reload test timed out once |

The 36 rows above group attempted actions: 29 PASS, five PARTIAL, one FAIL and one BLOCKED. They are a selected action sample, not a substitute for the control-instance denominator; the many unattempted controls are listed separately. See [guest probe actions](evidence/guest-ui-inventory.json), [guest secondary actions](evidence/guest-extra-inventory.json), [zone and reload](evidence/guest-profile-zone.json), [game actions](evidence/game-sweep.json), [leaderboard observations](evidence/leaderboard-sweep.json), [employee outcomes](evidence/employee-browser-results.txt), [quest/pet outcomes](evidence/employee-extra-results.txt), and [admin and multiplayer commands](evidence/admin-multiplayer-commands.md). The resumed [employee control log](evidence/resume-employee-controls-results.txt) and [screenshots](screenshots/resume-employee-controls/inventory-empty-search.png) record A27–A35. Marketplace refresh and server-side reversal of favorite/protection were not independently verified. Other discovered actions, including canvas interactions and forms behind unvisited states, are **NOT TESTED**. No product-wide numerator or exhaustive completeness percentage can be established from this sample.

## Continuation — repository-grounded coverage matrix

The continuation began on 2026-12-09 and resumed on 2026-12-10 after an environment restart. It retains the original run and adds browser evidence. **PASS** applies only to the stated scenario; it does not imply all behavior in a feature passes. **BLOCKED** includes not executed during this bounded run and states why; it is not a defect. The original scope and coverage tables below describe the earlier pass, not the continuation. References identify implementation ownership; automated tests and static inspection are not counted as browser passes.

| Feature and role | Scenario and expected outcome | Actual behavior and status | Evidence / source |
| --- | --- | --- | --- |
| Guest entry / session | Guest enters and reloads in same context; identity returns | **PASS** for this scenario; not a browser-restart test | [Office](screenshots/02-guest-office.png); [AppShell](../../../src/app/AppShell.tsx) |
| Employee authentication / persistence | Sign in synthetic employee through isolated Worker; reload | **PASS**: office opened and authenticated state survived reload | [Employee](screenshots/04-employee-office.png); [results](evidence/employee-browser-results.txt); [auth](../../../worker/routes/auth.ts) |
| Admin authentication | Sign in provisioned administrator and open admin console | **PASS** for opening console | [Console](screenshots/11-admin-console.png); [policy](../../../src/modules/identity/domain/permissionPolicy.ts) |
| Guest movement | Hold W/A/S/D, measure local x/z | **PASS**: each key changed runtime position after render settled. ArrowUp unchanged in one uncontrolled trial; no defect concluded | [coordinates](evidence/guest-results.md); [input](../../../src/world/engine/input/InputManager.ts) |
| Navigation, camera, collision and objects | Travel to another zone; interact, sit and test obstacles | **PASS** for A01→A02 zone travel with HUD and coordinates verified. A guest approached an A02 chair and E changed runtime state to seated, then standing; seating also replicated in the two-client test. Other object and collision interactions not fully tested | [zone menu](screenshots/guest-zone-menu-desktop.png), [A02 arrival](screenshots/guest-zone-a02-retest.png); [movement](../../../src/world/engine/movement) |
| Proximity chat / social | Guest sees greeting; sign out and reenter | **PASS** for greeting only in local demo. Message delivery, emotes and profiles require separate checks | [regression results](guest-regression-results.txt); [chat](../../../src/modules/social/ui/OfficeChatPanel.tsx) |
| Shop / wallet, employee | Review 35 OC purchase, check balance, inventory and reload | **PASS**: 500→465 OC, coffee 1→2, one order, persisted after reload | [cart](screenshots/05-employee-cart-review.png), [result](screenshots/06-employee-purchase-result.png), [snapshots](evidence/employee-browser-results.txt); [shop](../../../src/ui/modals/ShopInventoryModal.tsx) |
| Inventory and equipment | Equip item, inspect actual equipped state and reload | **PASS** for duck companion equipment after purchase and fresh sign-in, search, filtering, sorting, and forward favorite/protection changes; other equipment and hotbar flow not exercised | [inventory](../../../src/modules/inventory/ui) |
| Desk customization | Claim desk, assign cactus, reload | **PASS**: slot 01 retained cactus after reload; selector label issue QA-005 | [before](screenshots/07-employee-desk-before.png), [assigned](screenshots/08-employee-desk-assigned.png), [reloaded](screenshots/09-employee-desk-after-reload.png); [desk editor](../../../src/modules/customization/ui/DeskEditorModal.tsx) |
| Missions and hidden collectibles | Open Missions, pick up object, confirm removal and reward | **BLOCKED**: dialog and focus tested; pickup and reward not executed | [missions](screenshots/10-employee-missions-focus.png); [quests](../../../src/modules/activities/quests/services/commands.ts) |
| Building and shared world | Place, move, rotate, remove furniture, reload and observe second client | **PARTIAL**: guest build stayed inactive and displayed an employee-only explanation; no authorized interactive placement or shared-world assertion. Desk decor above is a different feature | [guest build feedback](screenshots/guest-world-guest-build.png), [sit/stand trace](evidence/guest-world-action.json); [build bar](../../../src/ui/hud/BuildModeBar.tsx) |
| Avatar / character customization | Change appearance and verify reload/other client | **BLOCKED**: no appearance change executed | [loadout](../../../src/modules/customization/ui/AvatarLoadoutPanel.tsx) |
| Pets and companions | Equip, interact, observe behavior and reload | **PASS** for duck purchase and equip: balance 510→290 OC and equipped pet persisted after fresh sign-in; pet play/behavior not exercised | [inventory UI](../../../src/modules/inventory/ui) |
| Gifts, crafting, marketplace, collection, history | Complete transaction and check authoritative effect | **BLOCKED**: not exercised in continuation; no transaction outcome assumed | [commerce](../../../src/modules/commerce/ui), [gift center](../../../src/modules/social/ui/GiftCenter.tsx) |
| Quests, achievements, community goals and seasons | Complete and claim, verify rewards | **PASS** for one completed desk quest: reward claim changed 465→510 OC; other quests and community claims untested | [quests](../../../src/modules/activities/quests/ui) |
| Game Center: Tetris | Desktop keyboard move/drop; emulated tablet move, complete and restart | **PASS** for listed Tetris scenarios; grid state checked | [desktop](screenshots/game-center-tetris--keyboard-drop--laptop-1440x900.jpg), [tablet](screenshots/game-center-tetris--touch-controls-active--tablet-1024x768.jpg), [completed](screenshots/game-center-tetris--round-complete--tablet-1024x768.jpg), [test output](guest-regression-results.txt) |
| Game Center: Gomoku, Memory, Snake, leaderboard | Open tabs, move and reset Gomoku, reveal Memory card, start Snake | **PASS** for Gomoku move/reset and Memory reveal; **PARTIAL** Snake starts and ended, movement not measured; leaderboard opened, filters not verified. | [game control evidence](evidence/game-sweep.json), [Gomoku move](screenshots/sweep-game-gomoku-move.png), [Memory](screenshots/sweep-game-memory-revealed.png); [minigames](../../../src/modules/activities/minigames/ui) |
| Admin employee management | Create account, verify it in People | **PASS** for UI creation (201), list after reload, job-title edit, suspension and restoration; suspended login rejected and restored login succeeded | [People](screenshots/14-admin-employees.png); [employees](../../../src/modules/identity/ui/EmployeeManagementPanel.tsx) |
| Admin office, assets and events | Inspect controls and audit | **PASS** for opening config, People, Assets and Events/Audit and seeing create/desk audit entries; configuration changes and employee effects not verified | [console](screenshots/11-admin-console.png), [assets](screenshots/15-admin-assets.png), [events](screenshots/16-admin-events.png); [admin](../../../src/modules/identity/ui/AdminConsoleModal.tsx) |
| Role boundaries | Verify guest and employee cannot perform admin operations | **PASS** for employee admin-directory denial (403) and administrator directory access in isolated Worker; other permission operations untested | [policy](../../../src/modules/identity/domain/permissionPolicy.ts), [API](../../../shared/http/officeEndpoints.ts) |
| Announcements, notes and notifications | Publish and observe another employee | **BLOCKED**: no end-to-end publish/receive operation executed | [office info](../../../src/ui/modals/OfficeInfoModal.tsx) |
| Responsive / device support | Touch-emulated phone 390×844; tablet welcome 768×1024 | **PASS** for phone notice with no canvas/dock; tablet document has no horizontal overflow. Physical-device interactions and broader layouts **BLOCKED** | [phone](screenshots/continue-phone-unsupported.png), [tablet](screenshots/continue-tablet-welcome.png); [probe results](browser-guest-evidence.json) |
| Focus / accessibility | Tab through Missions; admin console focus wrap and Escape | **FAIL** for Missions initial focus and containment (QA-003); **PASS** for tested admin dialog sequence. Screen reader, contrast and other dialogs **BLOCKED** | [focus trace](evidence/employee-browser-results.txt), [Missions](screenshots/10-employee-missions-focus.png), [admin](screenshots/11-admin-console.png) |
| Multiplayer presence, movement and seating | Two independent local Worker browser contexts; compare membership, movement and seating | **PASS** for membership, bidirectional remote pose and seating replication. **FAIL** in the test harness for a later nameplate alignment assertion; impact and cause need reproduction. | [multiplayer output](evidence/multiplayer-browser-results.txt); [room route](../../../worker/routes/room.ts) |
| Network failure and recovery | Reload clients, force WebSocket close, observe presence and rejoin | **PASS** in focused local Worker retry: both reloads, freeze/resume and forced disconnect/reconnect converged; prior combined guest reload test timed out once. | [recovery log](evidence/resume3-multiplayer-recovery-results.txt), [reconnected](screenshots/resume3-multiplayer-reconnected.png); [room route](../../../worker/routes/room.ts) |
| Performance / assets | Measure on representative hardware and inspect asset errors | **BLOCKED** for representative profiling; local guest probe logged no page errors, failed requests, or HTTP ≥400. One SwiftShader sample showed 412 draw calls / 197,722 triangles, 59 geometries, 6 textures, 15 programs; 22.471 s entry includes loading and concurrent software-renderer contention, not a benchmark | [raw sample](browser-guest-evidence.json); [scene](../../../src/world/scene/OfficeScene.tsx) |
| Hosted Cloudflare, D1 and SFU | Hosted deployment parity and real-world synchronization | **BLOCKED**: no hosted or production access; disposable local Worker/D1 and automated integration suite only | [endpoints](../../../shared/http/officeEndpoints.ts) |
| Other roles | moderator, event manager, HR manager | **NOT APPLICABLE** as distinct exercised personas: current permission sets are empty; reassess if roles gain capabilities | [role policy](../../../src/modules/identity/domain/permissionPolicy.ts) |

### Reassessment of earlier evidence

The first three screenshots show welcome, guest office, and a later office state; none proves movement or a successful object interaction. The earlier guest reload demonstrates identity restoration within a browser context, not browser-restart persistence. QA-001 remains a copied-SQL SQLite reproduction, not an actual D1 429 reproduction; QA-002 remains a source-traced calendar mismatch, not a browser test. QA-003 is now confirmed for Missions only. QA-004 describes fixed bindings; physical non-QWERTY usability remains untested. No feature is considered complete merely because a UI exists or an automated test passes.

### Multiplayer follow-up concern

The independent two-context Worker regression failed while polling for DOM nameplate alignment within eight CSS pixels of the rendered actor. The test had already verified matching membership, remote movement and seating; it did not reach its later NPC-toggle, reload or reconnection assertions. This is a **test failure, not yet a confirmed product defect**: concurrent SwiftShader load, projection visibility and timing require a controlled reproduction. Retain the exact test output and rerun with screenshots and recorded projected/DOM coordinates on a less contended renderer before assigning severity.

The first resumed two-client test stopped on an immediate comparison of asynchronously delivered seat IDs: the observer had received the seat while the actor's latest sampled snapshot had not. That run did not reach reload or reconnect. This result is retained as a test failure, with no persistent sync defect established. A separate bounded convergence retry passed seating, standing, movement and nameplate alignment and observed an NPC-off update on both clients, but timed out waiting for the guest reload/rejoin predicate; the failed predicate combines epoch and presence, so its cause is not established. A focused third retry subsequently passed guest and admin reloads, freeze/resume, NPC off/on synchronization and forced WebSocket reconnect with matching membership and position. [Focused recovery log](evidence/resume3-multiplayer-recovery-results.txt) and [reconnected state](screenshots/resume3-multiplayer-reconnected.png). [First retry](evidence/resume-multiplayer-recovery-results.txt); [bounded retry](evidence/resume2-multiplayer-recovery-results.txt). One employee reload and an admin setup reload also returned to Welcome unexpectedly after prior successful sign-in; fresh sign-in worked, and the cause has not been established. Investigate restoration with timestamps and cookie/session evidence before assigning a finding.

### New confirmed finding

#### QA-005 — Desk item selector displays an opaque identifier fragment

- **Category / severity:** UX / Low. **Role / screen:** Employee, My Desk instance selector.
- **Actual:** After assigning the starter cactus, the selected option showed `+0 · 12",0,0]`, a fragment with no understandable meaning to a user.
- **Expected:** The selector distinguishes instances using a human-readable label and relevant enhancement information.
- **Impact:** Employees cannot confidently distinguish copies, particularly when they own multiple instances. The single-instance flow still works.
- **Reproduction:** Sign in as an employee with a starter cactus, open My Desk, claim a desk, and assign the cactus to slot 01. Inspect the instance selector.
- **Evidence:** [Assigned desk](screenshots/08-employee-desk-assigned.png), [browser trace](evidence/employee-browser-results.txt), [selector implementation](../../../src/modules/customization/ui/DeskEditorModal.tsx#L785). **Root cause:** UI renders the final eight characters of `assetId`.
- **Recommendation / benefit:** Use a stable, readable instance label or ordinal alongside enhancement, while preserving internal asset IDs as values. This makes item selection understandable without changing identity semantics.
- **Confidence:** Confirmed in local Cloudflare Chromium.

#### QA-006 — Announcement copy describes Cloudflare storage as local

- **Category / severity:** UX / Low. **Role / screen:** Administrator, General settings / Office announcement.
- **Actual:** The admin screen says the announcement is saved to “Shared Local World” even while connected to the local Cloudflare Worker runtime.
- **Expected:** Describe the shared office and bulletin without implying a local-only persistence location in the Cloudflare runtime.
- **Impact:** An administrator can misunderstand where an office-wide announcement is stored and who will see it.
- **Reproduction:** Sign in to the local Cloudflare Worker as administrator, open the admin console, and read the Office announcement description.
- **Evidence:** [Admin console](screenshots/11-admin-console.png); [unconditional copy](../../../src/modules/identity/ui/AdminConsoleModal.tsx#L292). **Root cause:** Runtime-specific wording is hardcoded in shared UI.
- **Recommendation / benefit:** Use runtime-neutral wording describing the office bulletin and its audience; improves clarity without changing behavior.
- **Confidence:** Confirmed for the local Worker screen; no hosted deployment tested.

### Continuation methods and skill use

The seven prior skills were reassessed: game UI/input and Three.js/performance guidance help target focus, controls and measurement but did not themselves constitute browser tests. The `ui-ux-pro-max` skill was read completely and its bundled UX search was run for keyboard focus and error recovery; it guided focus checks. Impeccable's audit and critique guidance was consulted for rendered, responsive and keyboard checks, but its launcher, detector and separate report-storage workflow were not run; it is not claimed as fully applied. No unsupported score, contrast result or WCAG conformance claim is made.

- Local demo: `bun run dev --host 127.0.0.1 --port 4391`. Guest probe: `LD_LIBRARY_PATH=/tmp/xbrain-browser-libs/root/usr/lib/x86_64-linux-gnu node docs/qa/2026-12-09-002/browser-guest.mjs`, with cached Chromium and Playwright paths recorded in that script. It logged no browser console/page errors, failed requests or HTTP errors in that probe. Menu opening was observed; its JSON label is not a claim of completed travel.
- Tetris and greeting: `LD_LIBRARY_PATH=/tmp/xbrain-browser-libs/root/usr/lib/x86_64-linux-gnu XBRAIN_PLAYWRIGHT_MODULE=<local Playwright index.mjs> XBRAIN_CHROME=<cached Chromium> XBRAIN_BROWSER_ORIGIN=http://127.0.0.1:4391 XBRAIN_BROWSER_SCREENSHOTS=docs/qa/2026-12-09-002/screenshots node --import tsx --test --test-name-pattern='QA-02|QA-04' scripts/qa/browser/test-qa-findings-browser.ts`. Three passed in 117.3 s on a contended SwiftShader host; despite the test's name the greeting was exercised only against local demo in this invocation. [Output](guest-regression-results.txt).
- Guest movement: [commands and coordinate log](evidence/guest-results.md). Employee purchase, reload, desk, focus and network observations: [sanitized script](evidence/employee-browser.mjs) and [results](evidence/employee-browser-results.txt), against isolated local Worker on 4392. No employee-journey page errors, console errors, failed requests or HTTP ≥400 were recorded. This does not prove absence of errors elsewhere.
- Local graphics measurements are a single snapshot under software rendering and concurrent load. No p95 frame time, GPU profile, heap trend, long-duration stability, physical-device test, or production asset cache measurement was collected. Three.Clock deprecation was observed as a warning; no severity claim is made.

## Detailed Findings

### Strong evidence and technical risks

#### QA-001 — Expired authentication buckets may continue rejecting sign-in

- **Category / severity:** FUNCTIONAL / Medium. **Role / screen:** Employees and admins, Cloudflare sign-in.
- **Observation:** `throttleAuth` deletes at most 32 expired rate-limit rows before its upsert; if the current expired key is not deleted, conflict handling increments its existing count without resetting its expiration. The response tells users to retry in one minute, but a retained over-limit bucket can still return 429.
- **Expected:** A request after its own window expires starts a fresh window independent of unrelated expired rows.
- **Impact:** Users can be locked out longer than promised after sufficient expired-bucket backlog. This is load-dependent, not a demonstrated widespread outage.
- **Reproduction:** In an isolated SQLite database create more than 32 expired rows preceding an expired target at or above limit; execute the cleanup and upsert in `worker/services/auth.ts`. A copied-statement SQLite reproduction returned the old expiration and a still-over-limit count. Actual D1 and browser behavior were not reproduced.
- **Evidence:** No screenshot; [auth implementation](../../../worker/services/auth.ts#L222). **Root cause:** The conflict clause does not conditionally reset expired target rows.
- **Recommendation / benefit:** Atomically reset the target bucket when expired while retaining bounded cleanup for other rows; add a D1 regression with more than 32 expired buckets. Restores predictable recovery without weakening limits.
- **Confidence:** Strong Evidence; SQLite reproduction of the relevant statements, not end-to-end D1 confirmation.

#### QA-002 — Hidden-object radar uses a different calendar from the office

- **Category / severity:** GAMEPLAY / Medium. **Role / screen:** Employees, Missions & Events hidden-object radar.
- **Observation:** The radar memoizes a list from the browser clock and default time zone for the modal lifetime. World targets use office business time and the command validates the transaction's office date. Different configured time zones, skewed clocks, or an open modal crossing midnight can leave the list out of sync.
- **Expected:** Radar, world objects and authoritative collection agree on the active office day and update at rollover.
- **Impact:** Employees may search for objects that are not present or miss current objects and rewards.
- **Reproduction:** Configure a non-default office time zone near a date boundary, or keep the radar open over office midnight, then compare its list with world targets. This scenario was not executed in a browser.
- **Evidence:** No screenshot; [radar](../../../src/ui/modals/LivingOfficeModal.tsx#L31), [world selector](../../../src/modules/activities/quests/store/useQuestsStore.ts#L45), [authority](../../../src/modules/activities/quests/services/commands.ts#L6). **Root cause:** Independent date source and mount-lifetime memoization.
- **Recommendation / benefit:** Derive the list and collected set from the authoritative office business date and refresh on rollover; test timezone boundaries and a continuously open modal. Aligns guidance with collectible state.
- **Confidence:** Strong Evidence from source trace; runtime effect unverified.

### Unverified accessibility concerns and product opportunities

#### QA-003 — Missions modal keyboard focus escapes the dialog

- **Category / severity:** UX / Medium. **Role / screen:** Keyboard and screen-reader users, Missions & Events and desk editor.
- **Observation:** In the Missions dialog, focus opened on the body outside the dialog. Tab reached HUD and remote-character controls, entered the modal, then returned to background controls while the modal remained open. The desk editor was not independently tested for focus. The native admin dialog did contain focus in its tested scenario.
- **Expected:** Focus enters an opened modal, remains within it while open, and returns to the initiating control on close.
- **Impact:** Users may interact with or navigate background controls while a modal is presented, or miss the dialog.
- **Reproduction:** Sign in as an employee, open Missions from the office menu and press Tab repeatedly while inspecting the active element. In this run focus visited outside controls both before and after dialog controls. Screen-reader behavior was not tested.
- **Evidence:** [Missions open](screenshots/10-employee-missions-focus.png), [focus sequence](evidence/employee-browser-results.txt); [Missions dialog](../../../src/ui/modals/LivingOfficeModal.tsx#L37), [desk editor](../../../src/modules/customization/ui/DeskEditorModal.tsx#L234), [overlay manager](../../../src/ui/overlay/OverlayManager.ts#L110). **Root cause:** The custom Missions modal lacks effective initial focus and focus containment; source inspection indicates the shared overlay manager records/restores focus but does not itself trap it.
- **Recommendation / benefit:** Verify actual focus behavior, then provide shared initial focus, containment and restoration for affected custom dialogs, with keyboard regression coverage. Improves usable and predictable modal navigation.
- **Confidence:** Confirmed for the Missions dialog in Chromium; desk editor remains unverified.

#### QA-004 — Movement bindings have limited keyboard-layout flexibility

- **Category / severity:** UX / Low. **Role / screen:** Guests and employees, world navigation.
- **Observation:** Movement uses character keys W/A/S/D and arrow keys; no exposed remapping was found. On layouts such as AZERTY the physical WASD cluster differs.
- **Expected:** Users can choose comfortable movement bindings or have an alternative clearly discoverable.
- **Impact:** Some keyboard users must use less convenient keys; arrow-key fallback reduces impact.
- **Reproduction:** Use a non-QWERTY layout and compare the physical position of movement keys; not tested on physical hardware.
- **Evidence:** No screenshot; [bindings](../../../src/world/engine/input/inputBindings.ts#L27), [input handling](../../../src/world/engine/input/InputManager.ts#L265). **Root cause:** Fixed character-based bindings.
- **Recommendation / benefit:** Research demand, document arrow keys, and consider configurable bindings with conflict checks. Makes movement more adaptable without changing world authority.
- **Confidence:** Strong Evidence for the fixed mapping; practical impact remains unverified.

## Improvement Backlog

| Priority | Recommendation | Users, impact and scope |
| --- | --- | --- |
| P0 | None established. | No critical issue was verified. |
| P1 | Correct expired authentication bucket handling (QA-001). | Employees/admins regain reliable sign-in; change D1 upsert and test stale-row backlog and concurrency. |
| P1 | Unify radar with office business date (QA-002). | Employees get reliable daily collection guidance; coordinate shared time projection, rollover and UI tests. |
| P2 | Repair Missions modal focus and check related custom dialogs (QA-003). | Keyboard and assistive-technology users; shared focus behavior must coexist with overlay stack and native dialogs. |
| P2 | Fix the two-client guest reload failure and profile target devices. | The guest reload fix is covered below. Target-device frame time, memory and recovery profiling remain open. |
| P3 | Replace opaque desk instance labels (QA-005). | Employees can distinguish items using understandable names; preserve asset IDs internally. |
| P3 | Clarify announcement storage copy (QA-006). | Administrators get accurate runtime-neutral guidance. |
| P3 | Improve keyboard binding flexibility after user research (QA-004). | Non-QWERTY users; start with documented fallback, then consider remapping and conflict handling. |

## Backlog remediation — 2026-12-10

- **QA-001 · Fixed.** The Worker throttle service returned `429 AUTH_RATE_LIMIT` on the first attempt against expired IP and account buckets in local D1 with 40 older expired rows. The upsert now renews each expired bucket atomically. The regression verifies that the first attempt succeeds, cleanup removes 32 unrelated rows, and seven of the next eight concurrent attempts succeed before the account limit rejects the last one. [D1 regression](../../../worker/tests/authThrottle.test.ts)
- **QA-002 · Fixed.** With the local office configured for UTC, Chromium reproduced the wrong radar list and a missing collected item before midnight. The radar also retained the original list after the office advanced to December 9. The radar now derives the list and collected count from the projected office clock. The local regression passed with Missions open across two UTC midnights. The Wrangler browser regression passed with a browser clock two days ahead of the Worker. [Browser regression](../../../scripts/qa/browser/test-hidden-object-radar-browser.ts)
- **QA-003 · Fixed in Missions and My Desk.** Both dialogs opened with focus outside in Chromium, including the previously unverified My Desk case. Both passed initial focus on Close, forward and reverse Tab wrapping, and restoration to the workspace launcher on Escape or Close in the local demo and Wrangler. [Browser regression](../../../scripts/qa/browser/test-workspace-modal-focus-browser.ts)
- **P2 · Guest reload fixed.** A two-client Chromium trace with SwiftShader showed both session and office snapshot responses parsed by 4.285 s after navigation. The Welcome scene started creating its WebGL context at 4.288 s. Two consecutive main-thread tasks occupied 11.728 s. The new socket was constructed at 16.019 s, and the client closed it 4 ms later with code 1000 and reason `Leaving office` while it was still connecting. The scene initialization had consumed the app's 10-second initial room deadline, leaving the guest on Welcome without a new epoch. AppShell now waits for session restoration before mounting the scene. Representative device profiling remains open. [AppShell](../../../src/app/AppShell.tsx) [Focused browser regression](../../../scripts/qa/browser/test-session-restore-browser.ts) [Original two-client test](../../../scripts/qa/browser/test-office-browser.ts)
- **QA-005 · Fixed.** Chromium reproduced the truncated IDs with two copies of the same item. The selector now shows numbered instances in acquisition order with the enhancement level. A tie on acquisition time sorts by asset ID. The local demo regression verified that the selected instance stayed assigned after reload. [Browser regression](../../../scripts/qa/browser/test-workspace-copy-browser.ts)
- **QA-006 · Fixed.** Chromium reproduced the “Shared Local World” description. The administrator form now tells users that the announcement appears on the A01 bulletin for everyone in the office. The updated text passed in the local demo and Wrangler. [Browser regression](../../../scripts/qa/browser/test-workspace-copy-browser.ts)
- **QA-004 · Product research pending.** Source and input tests confirmed character-based WASD bindings, functional arrow-key bindings, and an existing “W A S D / Mũi tên” entry in Controls Help. Physical keyboard-layout impact and demand for remapping remain unverified. [Key bindings and Controls Help](../../../src/world/engine/input/inputBindings.ts) [Input regression](../../../src/tests/interaction/inputManager.test.ts)

Browser verification used Chromium 156 with SwiftShader, the Vite demo on loopback port 4391, and Wrangler with disposable D1 on loopback port 4392. The local radar regression requires `VITE_OFFICE_BUSINESS_TIME_ZONE=UTC` on Vite. For Wrangler, set `XBRAIN_BROWSER_RUNTIME=cloudflare`, `XBRAIN_BROWSER_ORIGIN`, and the local fixture credentials `XBRAIN_BROWSER_USERNAME` and `XBRAIN_BROWSER_PASSWORD` before running the focused scripts with `node --import tsx --test`.

The guest reload regression holds the office snapshot request during a real reload. It reproduced the mounted scene while restoration was pending on the original build. With the fix, the scene stayed unmounted while the request was held. After release, the same guest returned with a new room epoch, both browser contexts showed two people online, and the scene initialized. Both focused session restore tests passed. The original two-client test also passed against Wrangler in 118 s, including guest and administrator reload, freeze and resume, and forced WebSocket reconnection with matching presence. The local demo's disabled-WebGL regression passed. [Session restore tests](../../../scripts/qa/browser/test-session-restore-browser.ts) [Original two-client test](../../../scripts/qa/browser/test-office-browser.ts) [Disabled-WebGL test](../../../scripts/qa/browser/test-office-webgl-browser.ts)

The reload follow-up passed `bun run check:source`, the Cloudflare frontend build and asset validation, all four Cloudflare adapter tests, and all 24 Worker tests.

`bun run check:ci` passed on rerun with 234 app tests, three offline QA tests, 24 Worker tests, both frontend builds, and the Worker dry run. The first parallel run timed out while preparing fixtures for the runtime-parity test. The auth regression now applies only the identity and session migrations in its disposable D1. Prettier passed for the changed TypeScript files and the remediation section. The report's original tables already failed a whole-file Prettier check at `HEAD`.

### Session response body after HTTP 200

The earlier reload trace recorded `GET /api/auth/session` returning HTTP 200 and `cloudApi` throwing `INVALID_RESPONSE` from the `response.json()` catch before the office snapshot request. The trace preserved the replacement error message but omitted the original exception, response body and request timing. The Worker normally serializes the session as JSON with `Cache-Control: no-store`. The browser's 10-second fetch deadline also applies during body consumption. [Worker route](../../../worker/routes/auth.ts#L116) [JSON response helper](../../../worker/middleware/http.ts#L11) [Browser adapter](../../../src/infrastructure/cloudflare/api.ts#L35)

Five ordinary guest reloads with two independent Chromium 156 contexts on the current local Wrangler build received `application/json`, decoded the session in 1–3 ms once `response.json()` started, and returned to two-person presence in both contexts. A separate loopback proxy applied controlled faults to the session response while preserving HTTP 200. Malformed JSON raised `SyntaxError`, a partial body followed by connection close raised `TypeError`, and holding a partial body until the 10-second fetch deadline raised `TimeoutError`. Valid JSON with an invalid `user` field reached schema validation. Each produced the same generic restore error on Welcome. A subsequent reload with the original session cookie restored the room once the proxy stopped altering the response. The earlier event remains unclassified because its raw exception was discarded. [Session validation](../../../src/infrastructure/cloudflare/auth/CloudflareAuthAdapter.ts#L71) [Restore error handling](../../../src/app/AppShell.tsx#L28)

A comparison build restored the previous AppShell startup order. Its traced reload received session headers in 28 ms and decoded the body in 1 ms, then timed out waiting for room presence. The fetch signal fired later with `TimeoutError`, after the body had already decoded successfully. A timeout signal on its own therefore cannot identify the original body-read failure.

## Initial-pass Testing Evidence

- `bun run dev --host 127.0.0.1`: Vite ready; `curl` returned HTTP 200 for the document. This does not by itself prove functional application behavior.
- `bun run check:source`: passed both TypeScript projects, 234 application tests, and three offline QA harness tests. These are automated tests, not substitutes for real user workflows.
- `bun run test:cloudflare`: Cloudflare frontend build and asset validation passed; four adapter tests and 23 Worker tests passed with disposable local state, including commerce and world-object integration. This is not an interactive cross-runtime comparison.
- Fresh desktop Chromium: loaded welcome; filled guest display name and clicked guest entry; office rendered with guest identity and nearby NPCs. Sent W and E, but did not measure a position change or verify a successful interaction. Reload displayed the same guest identity. No assertion of multiplayer delivery, storage durability across browser restarts, purchase or administration is made.
- [Welcome](screenshots/01-welcome.png): guest entry screen and available controls. [Guest office](screenshots/02-guest-office.png): rendered reception after entry. [After keyboard input](screenshots/03-guest-interaction.png): state after W and E; no successful interaction is asserted. These screenshots document coverage, not QA-001–004.
- A reviewer reproduced the rate-limit SQL condition in isolated SQLite with synthetic rows; this is a model of the SQL, not a D1 integration test.

## Limitations and Unknowns (initial and continuation)

Synthetic employee and administrator accounts were provisioned in disposable local Cloudflare state for the continuation. Purchases and desk persistence were verified; other scenarios remain limited as detailed in the continuation matrix. Duplicate submissions, hosted Cloudflare parity, and production asset delivery remain open; multiplayer results are scoped in the continuation evidence. No physical-device accessibility testing, representative performance profiling, or security penetration testing was performed. Authorized building placement, rotation and removal, collectible pickup, gift and marketplace transactions, and many individual controls remain untested. The Missions focus test confirmed QA-003; office-time boundary testing remains a direct follow-up for QA-002. Historical QA evidence covers additional journeys at an earlier snapshot but does not establish their current behavior.

## Final Quality Assessment (initial and continuation)

The local guest entry is operational in this environment and the automated suite offers useful protection across domain and boundary rules. The highest practical risks identified by inspection are recovery from throttling and daily activity calendar consistency. The remaining untested employee, administrator, multiplayer and deployment journeys still limit any release-wide quality conclusion; run those journeys on isolated Cloudflare state and representative devices before relying on this assessment for release readiness.
