# Live rooms for Madness Tracker
Epic: DND-5

## Why

DMs currently distribute a separate secret link per character. One shared room link lets players join on their own and follow effects as the DM resolves them.

## What Changes

- **BREAKING** Retire old rooms and invitation links without migrating history.
- Match Road to Survival’s create, join, copy, remember and return flows.
- Create a character on first player join. Stream personal updates and show the DM who is connected.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `madness-tracker-session`: Replace invitation access and add live synchronization.

## Impact

Changes the Madness Tracker database, server, browser, tests and setup guide. Road to Survival stays unchanged.

## Decisions

- How do players return? Room code and exact username suffice for offline players. Only the DM needs a password.
- Who creates characters? Each new player automatically gets a character named after their username.
- What happens to old rooms? Start fresh and invalidate old links.
- How do updates arrive? Immediately, with connected players visible to the DM.

## Assumptions

- The DM has no character and alone controls effects. Players see only their own effects and history.
- A second connection using an active name is rejected. A dropped session can resume after disconnect detection.
- The DM password appears once and has no recovery flow.
