# Payroll and administrator grants

## Purpose

Run monthly Office Coin payroll with an attendance multiplier and support audited administrator grants and deductions.

## Owned state

Pay periods, attendance summaries, grant and deduction reasons, and processed pay runs.

## Kernel ports

Use IdentityPort for SystemRole checks, EconomyPort for ledger mutations, and ClockPort for pay periods.

## Domain events

Consume authoritative attendance records. Proposed events are `payroll.cycleSettled` and `payroll.adminAdjustmentRecorded`.

## Cloudflare authority

A Worker derives actor roles from the authenticated session and commits entries in D1 with a unique pay period and employee key.
