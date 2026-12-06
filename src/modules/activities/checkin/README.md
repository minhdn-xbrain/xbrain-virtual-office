# Daily check-in and streaks

## Purpose

Track a check-in by office calendar date and grant eligible streak rewards.

## Owned state

Latest daily check-in, streak length, and reward claim key by employee.

## Kernel ports

Use ClockPort and PersistencePort for calendar and streak state, then use RewardPort for eligible rewards.

## Domain events

Proposed events are `checkin.recorded` and `checkin.streakReached`. Consume the authenticated employee session.

## Cloudflare authority

Compute the office date on the Worker. D1 should enforce one check-in per employee and calendar date, with the reward granted in the same commit.
