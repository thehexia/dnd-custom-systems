# 5e Madness Tracker

Epic: DND-2

## Why

At a shared table, the DM needs one place to track which characters have madness effects, what those effects do, and how they resolved across sessions.

## What Changes

- Add a standalone multiplayer tracker for the DM and players.
- Let the DM roll or manually record short-term, long-term, and indefinite madness.
- Show recorded durations and let the DM mark effects expired or cured.
- Persist active effects and resolved history across sessions.

## Capabilities

### New Capabilities

- `madness-tracker-session` — Shared rooms, character access, and persistent madness tracking.

### Modified Capabilities

None.

## Impact

Adds a game under `games/madness-tracker/` with its own browser client, server, and persistent data.

## Non-goals

Saving throws, an in-game clock, and automatic enforcement of effect mechanics.

## Decisions

- Who uses the game? The DM manages a shared room and players see their own characters’ effects.
- How does the DM record madness? Roll the effect and applicable duration or enter them manually.
- How do timed effects end? The DM marks them expired or cured manually.
- Is history retained? Yes, per character across sessions.

## Assumptions

- Use private, account-free rooms with separate credentials for the DM and each character.
- The DM can view all characters, and players have read-only access to their own active effects and history.
- Use the 2014 rules for roll ranges and durations and write original summaries of effects.
- Use a TypeScript web client and server with Prisma and Postgres, scoped to the new game.
