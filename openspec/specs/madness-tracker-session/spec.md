# madness-tracker-session Specification

## Purpose
Give tabletop groups a private shared tracker for active and resolved D&D 5e madness effects.

## Requirements

### Requirement: Private room access
The system SHALL let a DM create and reopen a private room, add named characters, and grant players read-only access to their own characters without accounts.

#### Scenario: Player joins with a character invitation
- **WHEN** a player opens a valid character invitation
- **THEN** the player sees that character’s active effects and history

#### Scenario: Player attempts to access another character
- **WHEN** a player tries to read another character or submit a DM action
- **THEN** the system rejects the request without disclosing private data or changing room state

### Requirement: Record madness
The system SHALL let the DM select a character and madness category, roll on its 2014 d100 table or enter the table result manually, and roll or enter any applicable duration independently.

#### Scenario: Roll a timed effect
- **WHEN** the DM rolls short-term or long-term madness
- **THEN** the system uses the chosen table and rolls a duration of 1d10 minutes or 1d10 × 10 hours respectively
- **AND** the confirmed record shows the effect and its duration to the DM and the affected player

#### Scenario: Record indefinite madness
- **WHEN** the DM records an indefinite result
- **THEN** the system displays the resulting flaw as active until cured and stores no timed duration

#### Scenario: Invalid manual result
- **WHEN** the DM submits an out-of-range result or a duration incompatible with the category
- **THEN** the system explains the error and saves no effect

### Requirement: Manual resolution and persistent history
The system SHALL keep effects active until the DM resolves them, preserve resolved records per character, and restore active effects and history when the group returns.

#### Scenario: Mark a timed effect expired or cured
- **WHEN** the DM resolves an active timed effect
- **THEN** it moves into history with its details and resolution status

#### Scenario: Return after a session
- **WHEN** the group reopens a room after a server restart
- **THEN** active and resolved effects remain available and elapsed wall-clock time has not expired any effect
