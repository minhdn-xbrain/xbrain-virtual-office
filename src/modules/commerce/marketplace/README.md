# Marketplace and desk transfers

## Purpose

Support fixed-price P2P listings, trade offers, wishlists, and desk swap, transfer, or release requests.

## Owned state

Listings, offers, wishlist entries, and transfer requests.

## Kernel ports

Use EconomyPort for payment, InventoryPort with escrow for items, and CustomizationPort for desk ownership.

## Domain events

Proposed events are `commerce.listingPurchased`, `commerce.tradeSettled`, and `commerce.deskTransferred`. Consume asset lock events.

## Cloudflare authority

Verify both parties in a Worker and commit settlement with ledger and ownership updates in D1. Use a Durable Object for presence and broadcast.
