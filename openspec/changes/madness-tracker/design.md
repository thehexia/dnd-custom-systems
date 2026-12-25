## Context

The monorepo isolates games under `games/`. The tracker needs durable rooms and character-specific access.

## Goals / Non-Goals

Keep the new game independently runnable. See the proposal for tabletop mechanics outside the app’s scope.

## Decisions

- Use a TypeScript browser client and HTTP server under `games/madness-tracker/`. Periodic refresh keeps views current across browsers without a dedicated real-time service.
- Use private room links with separate DM and character credentials. Scope server-side reads and writes to the role and character. Store credential digests and keep credentials out of logs.
- Store rooms, characters, and effects in Postgres via Prisma. Resolve effects with a conditional update from active to resolved so repeated or concurrent requests cannot create duplicate history.
- Keep effect definitions in a versioned rules module with original wording. Persist the selected effect and duration with each record so revisions to the rules data do not change history.

## Risks / Trade-offs

- Anyone holding a private invitation can use its privileges. Use unguessable credentials and avoid exposing them to unrelated clients.
- Incorrect roll boundaries can silently assign the wrong effect. Test full d100 coverage and each range boundary.

## Migration Plan

Initialize a separate database schema for the game and document local startup. Roll back by stopping the new app and retaining its data for restoration.
