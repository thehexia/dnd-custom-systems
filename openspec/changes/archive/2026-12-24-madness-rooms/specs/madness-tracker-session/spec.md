## MODIFIED Requirements

### Requirement: Private room access
The system SHALL replace invitations with account-free room access, reserve the creator's name for the DM and enforce room and character permissions on the server.

#### Scenario: Create and share
- **WHEN** a creator submits a username
- **THEN** they become DM of an empty room and can copy a unique six-character code, a code-only join link and a ten-character password displayed only once

#### Scenario: Join and remember
- **WHEN** a player opens the link or enters the code and submits a new username
- **THEN** the tracker creates exactly one matching character without a password and remembers the last successful username per room in that browser
- **AND** opening the link prefills the code and any remembered name

#### Scenario: Return after restart
- **WHEN** an offline player submits the same room code and exact name after a server restart
- **THEN** they regain read-only access to their character's active effects and resolved history without a password

#### Scenario: DM returns
- **WHEN** a user submits the reserved DM name
- **THEN** only the correct room password restores DM access and no player character is created

#### Scenario: Reject conflicts
- **WHEN** a name is already connected or two clients claim it simultaneously
- **THEN** only one connection succeeds and the other receives a visible error without altering the character

#### Scenario: Player joins with a character invitation
- **WHEN** a player opens a retired invitation
- **THEN** the tracker explains that the link expired and directs the player to request a new room code
 
#### Scenario: Invalid access
- **WHEN** someone uses an unknown code, blank name, legacy link or old session
- **THEN** access fails with a visible error and no new room or character

#### Scenario: Player attempts to access another character
- **WHEN** a player requests another character's data or a DM action
- **THEN** the server denies access without leaking data or changing state

## ADDED Requirements

### Requirement: Live room updates
The tracker SHALL push committed changes to authorized viewers and show connection status to the DM.

#### Scenario: Record or resolve an effect
- **WHEN** the DM records, cures or expires an effect
- **THEN** the affected player's active list and history update without polling or reload and other players receive no details

#### Scenario: Disconnect and resume
- **WHEN** a player disconnects and later reconnects
- **THEN** the DM sees offline then online status and the player receives the latest state including missed changes without duplicate effects
