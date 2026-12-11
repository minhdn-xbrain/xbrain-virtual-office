# Guest browser probes

Runtime: Vite local demo, Chromium 151 headless, SwiftShader, desktop 1440×900 and emulated touch phone 390×844. Browser context is fresh. Node browser scripts are preserved alongside this record. Run with the Playwright path and Chromium executable adapted to the environment:

```sh
bun run dev --host 127.0.0.1 --port 4399
LD_LIBRARY_PATH=/tmp/xbrain-browser-libs/root/usr/lib/x86_64-linux-gnu node docs/qa/2026-12-09-002/evidence/guest-coverage.mjs
LD_LIBRARY_PATH=/tmp/xbrain-browser-libs/root/usr/lib/x86_64-linux-gnu node docs/qa/2026-12-09-002/evidence/guest-movement.mjs
```

The first script opened the A01 zone selector, showing A01 through A06, captured `guest-zone-menu-desktop.png`, and observed the Vietnamese unsupported-device notice at 390×844 (`guest-phone-unsupported.png`). It logged no page errors or console errors. Its initial W test returned unchanged coordinates; the scene had not settled, and the screenshot `guest-movement-outcome-desktop.png` must not be used as proof of movement.

After a further 15-second scene wait in a fresh guest context, the second script read the same running application's exported `playerRuntime` position before and after key holds (x, z):

```text
INIT    12,                  9.5
W       11.945450773694253,  9.161981604987194
A       11.79018266471894,   9.121078860908952
S       11.803873901040019,  9.648620486316004
D       11.958098165053373,  9.6943651932342
ArrowUp 11.958098165053373,  9.6943651932342
```

The observations support that W/A/S/D changed the player's runtime position in this local session. They do not establish collision behavior, responsiveness, frame rate, ArrowUp behavior, or multiplayer synchronization. The script then timed out waiting for the A02 option following a click; a completed zone transition was not observed, so the zone navigation outcome remains unverified. No `guest-a02-zone-arrival.png` was produced.
