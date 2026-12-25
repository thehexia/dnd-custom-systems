## 1. Private rooms and character views

Jira: DND-3
Depends: none

- [ ] 1.1 Scaffold the standalone game, configure Prisma and local Postgres, and document startup and verification.
- [ ] 1.2 Implement room creation, DM return access, character creation, and character invitations with server-side access checks.
- [ ] 1.3 Build the DM roster and player character view using separate browser sessions.
- [ ] 1.4 Add real-Postgres integration tests for reconnects, credential scope, and denial of unauthorized reads and writes.

## 2. Madness effects and history

Jira: DND-4
Depends: DND-3

- [ ] 2.1 Implement the three rules tables and duration validation, with unit tests for d100 coverage, boundaries, and all duration categories.
- [ ] 2.2 Add DM controls to roll or enter effects and durations, confirm assignments, and mark effects expired or cured.
- [ ] 2.3 Show active effects and resolved history in DM and player views and refresh across connected browsers.
- [ ] 2.4 Add real-Postgres integration tests for recording, resolution, repeated updates, room isolation, and persistence. Verify the full DM and player flow in separate browser sessions.
