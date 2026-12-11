# Employee browser coverage detail

The loopback-only scripts use synthetic employee credentials provided via environment, a disposable Worker and fresh browser contexts. Each screen was opened at 1280×800; controls were enumerated in `employee-browse-results.txt` (counts include common dialog chrome, including hidden DOM controls, so are inventory counts rather than a measure of controls tested). Navigation PASS means only that the expected destination heading appeared. No claim is made that every inventoried control worked.

| Destination | Open result | DOM controls enumerated / disabled | Evidence | Untested or partial |
| --- | --- | --- | --- | --- |
| Inventory | PASS, expected heading | 41 / 2 | `../screenshots/employee-browse-inventory.png` | Filters, upgrade, recycle, favorites, protection, quickbar, drop and their persistence. Visible duck and cactus marked in use. |
| Shop | PASS, expected heading | 90 / 0 | `../screenshots/employee-browse-shop.png` | Search, sort, pagination, other catalog and error states; coffee and pet cart purchases separately verified. |
| Pets | PASS, expected heading | 13 / 0 | `../screenshots/employee-browse-pets.png` | Nickname, accessories, companion commands, movement and unequip; duck equip verified separately. |
| Collections | PASS, expected heading | 89 / 18 | `../screenshots/employee-browse-collections.png` | Claims, showcase and individual collection interactions. |
| Crafting | PASS, expected heading | 12 / 4 | `../screenshots/employee-browse-crafting.png` | Craft transactions and insufficient ingredients. |
| Gifts | PASS, expected heading | 21 / 2 | `../screenshots/employee-browse-gifts.png` | Sending, receiving, rejecting, expiration and role boundaries. |
| Marketplace | PASS, expected heading | 17 / 1 | `../screenshots/employee-browse-market.png` | Listing, purchasing, cancellation, escrow and concurrent changes. |
| History | PASS, expected heading | 6 / 0 | `../screenshots/employee-browse-history.png` | Filtering, pagination and reconciliation of specific ledger rows. |
| Profile | Opened and visually inspected | Not enumerated | `../screenshots/employee-browse-profile.png` | Appearance, status changes and persistence. |
| Desk showcase | Opened and visually inspected | Not enumerated | `../screenshots/employee-browse-showcase.png` | Publication, voting, visiting and moments. |
| Game center | Opened and visually inspected | Not enumerated | `../screenshots/employee-browse-gamecenter.png` | All gameplay and reward outcomes. |

Additional verified actions are captured in `employee-browser-results.txt` and `employee-extra-results.txt`: coffee purchase, desktop cactus assignment and reload, 45 OC desk quest reward, duck purchase and companion equip. A later page reload reached the welcome screen instead of restoring the employee session; no cause was established. A fresh login succeeded and the inventory showed the duck in use; its continued active state was observed in that screen, while a post-reload snapshot assertion did not execute. No page errors, console errors or failed requests were recorded in the extra or breadth journeys. The initial journey additionally monitored HTTP errors and recorded none. The screenshots are unedited.

The captured inventory is limited to `button`, `input`, and `select` elements; it does not enumerate every link, canvas interaction, keyboard shortcut, or control behind unvisited states. The log records labels and disabled states, not successful operation for each control. Reproduction requires the documented disposable Worker fixture, a fresh employee with starter inventory, and a new output directory; the scripts enforce loopback and obtain fixture credentials and Playwright paths from environment variables.
