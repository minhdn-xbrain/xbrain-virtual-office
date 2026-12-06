# Combat and match lifecycle

## Purpose

Define PvE and PvP match lifecycle, participant stats, and skill references.

## Owned state

Match participants, authoritative stats, skill IDs, and match outcome.

## Kernel ports

Use IdentityPort for participant eligibility and RewardPort for verified completion rewards.

## Domain events

Emit `combat.matchCompleted` after a verified outcome. Proposed inputs include skill and match lifecycle commands.

## Cloudflare authority

A Durable Object serializes match actions and calculates outcomes. A Worker commits the match result and reward claim in D1.
