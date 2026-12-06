# Teams and community roles

## Purpose

Define team or guild ownership, membership roles, and shared objectives.

## Owned state

Teams, community roles, memberships, and shared goal progress.

## Kernel ports

Use IdentityPort for employee identity and PersistencePort for membership and shared progression.

## Domain events

Proposed events are `social.teamMembershipChanged` and `social.teamGoalCompleted`. Consume trusted activity events for team progress.

## Cloudflare authority

D1 owns membership and goal counters. A Worker checks community roles against the authenticated employee and a Durable Object broadcasts team presence.
