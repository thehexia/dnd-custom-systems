## Context

Madness Tracker uses Express, Prisma and PostgreSQL with bearer invitations and five-second browser polling. Its DM writes effects through HTTP. Road to Survival supplies the room access conventions.

## Goals / Non-Goals

Match the room experience while preserving existing madness rules, history and DM controls. Exclude accounts, password recovery, legacy imports and changes to Road to Survival.

## Decisions

- Back up the tracker database before rollout. Apply a tracker-only Prisma migration retiring legacy records and invite digests. Rollback requires restoring that backup with the previous build.
- Mirror Road to Survival's random alphabets and lengths. Retry unique code collisions and store only salted password hashes. Return the password once, outside logs, links and browser storage.
- Reserve the DM identity on creation. Use a unique room/name constraint and transactional character creation. Bind opaque sessions to one role and room. Validate permissions for every operation. Keep only the last username per room in local storage.
- Use authenticated server-sent events with existing HTTP writes. This supports one-way updates without replacing Express. Subscribe before sending a current snapshot. After commit send refreshed role-filtered snapshots, never a full roster to players. Preserve unsaved DM input when rendering.
- Track live sessions in the single server process. Acquire names atomically, release on close or heartbeat timeout, and reject competing sessions. Reconnect with the same session and refresh state. If the server restarts, return to the prefilled join form.

## Risks / Trade-offs

- Anyone knowing the code and an offline name can resume that character. Explain this on the join screen.
- A lost DM password locks out the DM. Prompt the creator to save it before dismissing credentials.
- Network loss may briefly reserve a name. Display reconnect status and allow retry. Multiple server replicas would require shared presence and event delivery.
