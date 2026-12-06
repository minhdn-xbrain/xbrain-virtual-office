# Loot tables and reward inbox

## Purpose

Choose a reward from a versioned loot table and record a claimable inbox entry.

## Owned state

Table versions, weighted rewards, inbox entries, and claim status.

## Kernel ports

Use RewardPort for coin grants, InventoryPort for items, and PersistencePort for claim records.

## Domain events

Proposed events are `rewards.inboxItemCreated` and `rewards.inboxItemClaimed`. Consume trusted activity completions.

## Cloudflare authority

Perform rolls in a Worker and persist the chosen reward and claim key in D1, making retries return the original outcome.
