# Desk upgrades and room themes

## Purpose

Define visual upgrades for desk levels one through five and team or room theme decoration.

## Owned state

Desk level per owner, eligible upgrades, and active themes by room or team.

## Kernel ports

Use CustomizationPort for desk ownership, EconomyPort for permitted charges, and InventoryPort for owned decorations.

## Domain events

Consume `customization.deskUpdated` and proposed team ownership events. Proposed events include `customization.deskUpgraded` and `customization.themeChanged`.

## Cloudflare authority

A Worker validates ownership and progression. D1 stores level and theme choices, and a room Durable Object broadcasts their visual projections.
