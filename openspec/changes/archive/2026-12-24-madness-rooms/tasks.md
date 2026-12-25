## 1. Replace invitations with room codes and automatic characters
Jira: DND-6
Depends: none


- [x] 1.1 Add the tracker-only Prisma migration, unique room and character keys, credential generation and hashed DM password verification. Retire legacy access and document backup and restore.
- [x] 1.2 Implement create, join and return with role-bound sessions, exclusive active names and disconnect cleanup. Preserve DM writes and player read restrictions.
- [x] 1.3 Replace invitations and manual character creation with copyable credentials, shared links, remembered names, privacy warnings and retryable errors. Update the README.
- [x] 1.4 Test credential rules, real PostgreSQL migration, concurrent joins, invalid access, role isolation and restart persistence. Exercise creation, sharing and return in Playwright and run the tracker build and suites.

## 2. Show live effects and player presence
Jira: DND-7
Depends: DND-6


- [x] 2.1 Replace polling with authenticated event streams, initial and post-commit snapshots, heartbeat cleanup and reconnect handling. Integrate session ownership with stream lifetime.
- [x] 2.2 Display presence to the DM and refresh authorized views without losing drafts. Show reconnect status and document live behavior.
- [x] 2.3 Test multiple browser sessions against real PostgreSQL for immediate updates, cross-room and character isolation, disconnects, missed changes and duplicate prevention. Run the tracker build and suites.
