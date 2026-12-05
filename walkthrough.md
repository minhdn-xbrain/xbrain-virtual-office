# XBrain Office — Security & Quality Walkthrough

# Security Summary

During the full-stack quality and security review of XBrain Office, the following security-relevant issues were identified, fixed at the root cause, and locked down with automated regression tests:

1. **Replay & Duplicate-Consumption Protection on Zero-Bonus & Non-Wallet Commands (`DEF-01`)**
   - **Risk**: Replaying a `SEND_GIFT` request that granted `0 OC` bonus (such as gifting under the default `0 OC` gesture-reward policy, gifting an NPC, or gifting after the daily reward cap) did not record its idempotency key, allowing a duplicate request to consume an additional item from the sender's inventory. Five other state-mutating commands (`SET_COMMERCE_POLICY`, `SET_INVENTORY_FAVORITE`, `MANAGE_DESK_PRESET`, `SET_AVATAR_COSMETIC`, `MANAGE_AVATAR_LOADOUT`) also omitted idempotency key recording.
   - **Resolution**: Recorded `processedIdempotencyKeys` atomically across all six handlers in both local and Worker execution paths.

2. **Suspended Account Recipient Rejection on Worker Gifts (`DEF-02`)**
   - **Risk**: The Worker `SEND_GIFT` handler checked only that the recipient existed in `employee_accounts` without checking `status = 'active'`, allowing gifts to be dispatched to suspended accounts.
   - **Resolution**: Restricted the SQL lookup in `worker/services/officeCommands.ts` with `AND status = 'active'`, returning `400 INVALID_RECIPIENT` and leaving sender inventory untouched.

3. **Wallet Integrity Guardrails & Zero-OC Ledger Hygiene (`DEF-03`)**
   - **Risk**: The wallet port relied on callers to validate amounts and did not explicitly guard against negative numbers, decimals, overdrafts, or JavaScript safe-integer overflow; 0-OC shop/gift flows wrote redundant `0 OC` spend entries to the transaction ledger.
   - **Resolution**: Enforced strict `Number.isSafeInteger`, non-negative, non-overdraft, and non-overflow checks inside `src/modules/economy/services/walletPort.ts`, and guarded `economy.debit` calls to execute only when total cost is greater than `0`.

4. **Server-Side Capability Enforcement on Item Equip (`DEF-04`)**
   - **Risk**: `EQUIP_ITEM` validated item ownership but did not verify `item.capabilities.equip`, permitting non-equippable consumables, materials, or desk decor items to pass the command boundary.
   - **Resolution**: Added explicit `item.capabilities.equip` enforcement in `src/modules/inventory/services/commands.ts`.

5. **Concurrency & Double-Spend Verification (D1 Atomicity)**
   - Verified under real concurrent local D1 requests (`Promise.allSettled`) that competing wallet purchases cannot overdraft a balance, competing gift `claim` vs `cancel` calls conserve items with zero duplication, and competing marketplace `buy` calls settle to exactly one buyer and credit the seller once.

6. **RBAC, Input Bounds, and Static Hygiene**
   - Confirmed guest accounts are blocked from employee/economy commands, standard employees are blocked from admin asset/catalog/policy/campaign commands, self-gifting is rejected, and `bun audit` reports **0 known vulnerabilities** across all 402 installed dependencies.

---

## PoC Verification

All fixes and security invariants were verified with automated tests and live browser runs:

- **Idempotency Replay Proof (`DEF-01`)**:
  - `src/tests/qaRegressionAndEconomy.test.ts` and `worker/tests/qaSecurityAndConcurrency.test.ts` submit a `0 OC`-bonus `SEND_GIFT` command twice with the same `idempotencyKey`. The second call returns `deduplicated: true` and leaves the sender's `gift-milk-tea` stack untouched (quantity remains `2`, never decremented to `1`).
  - Replaying `SET_INVENTORY_FAVORITE`, `SET_AVATAR_COSMETIC`, `MANAGE_AVATAR_LOADOUT`, `MANAGE_DESK_PRESET`, and `SET_COMMERCE_POLICY` with the same `idempotencyKey` returns `deduplicated: true`.
- **Suspended Recipient Proof (`DEF-02`)**:
  - `worker/tests/qaSecurityAndConcurrency.test.ts` seeds a `status = 'suspended'` employee in local D1 and submits `SEND_GIFT` targeting that account. The Worker rejects the command with `INVALID_RECIPIENT` and leaves the sender's inventory unchanged.
- **Wallet Guardrails & Non-Minting Economy Proof (`DEF-03`)**:
  - `src/tests/qaRegressionAndEconomy.test.ts` verifies negative, fractional, `NaN`, `Infinity`, overdraft, and `MAX_SAFE_INTEGER + 10` wallet operations throw without modifying balances; confirms a `0 OC` custom shop item purchase leaves the spend ledger clean; verifies full ledger reconciliation (`sum(transactions) === walletBalance`) and proves no active crafting recipe or shop item can be recycled for a net value gain.
- **Capability & RBAC Boundary Proof (`DEF-04`)**:
  - `src/tests/qaRegressionAndEconomy.test.ts` confirms `EQUIP_ITEM` rejects owned `gift-milk-tea`, `decor-cactus-mini`, and `material-polishing-kit` while accepting `style-glasses-titan`, and confirms guest/non-admin callers are blocked from privileged commands.
- **Real D1 Concurrency Race Proofs**:
  - `worker/tests/qaSecurityAndConcurrency.test.ts` executes parallel `Promise.allSettled` races against local Wrangler D1:
    - Parallel `claim` vs `cancel` on an escrowed asset gift: exactly 1 succeeds; `aliceQty + bobQty === 1`.
    - Parallel `buy` by two buyers on the same marketplace listing: exactly 1 succeeds; seller credited once (`+29 OC` after 5% fee on `30 OC`).
    - Parallel `PURCHASE_ITEM` (`45 OC` each) against a `< 90 OC` wallet: exactly 1 succeeds; wallet balance never goes negative.
- **Database Migration Integrity Proof**:
  - `src/tests/qaRegressionAndEconomy.test.ts` executes all 29 SQL migrations (`0001_identity.sql` through `0029_partial_market_sales.sql`) against both a fresh SQLite database and an upgraded legacy (`0001..0016` -> seeded rows -> `0017..0029`) database with `PRAGMA foreign_keys = ON`, passing `PRAGMA integrity_check = 'ok'` and `PRAGMA foreign_key_check = []`.
- **Live Browser Verification (Round 2)**:
  - Verified in headless Chromium (`1440x900` desktop and `390x844` mobile) on `http://localhost:3000`: 0 console errors, 0 uncaught page errors, 0px horizontal mobile overflow, verified WAI-ARIA `tablist`/`tab` semantics, functional 3D preview panel & zoom readout, two-step purchase/cart confirmations showing remaining OC, clear-filters recovery, clean slate card styling across admin/commerce panels, and `Escape` modal dismissal.
