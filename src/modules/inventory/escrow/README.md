# Asset escrow

## Purpose

Reserve an owned asset while it is placed, listed, or committed to a trade.

## Owned state

Asset locks, lock purpose, reservation owner, and release status.

## Kernel ports

Use InventoryPort to verify ownership and CustomizationPort to query a desk layout.

## Domain events

Proposed events are `inventory.assetLocked` and `inventory.assetReleased`. Consume desk placement and marketplace lifecycle events.

## Cloudflare authority

Use a D1 uniqueness constraint on the active asset lock and let a Worker validate the owner. A Durable Object can coordinate reservation expiry.
