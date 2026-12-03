# Spec Delta

## Purpose
A lightweight convention that lets a bot attach a structured question, options, and recommendation to the block reason of a card it needs Mason to answer, so Needs-you items are decision-ready while free-text reasons keep working.

## ADDED Requirements

### Requirement: Ask block format
A bot blocking a card with kind needs_input SHALL begin the block reason with an ask block of labeled lines (a reason without one still works through the fallback below): `ASK:` (one-line question), optional `OPTIONS:` (options separated by ` | `, each `key=Label`), optional `RECOMMEND:` (an option key, or yes/no), optional `WHY:` (one sentence), then a blank line and free-text detail. Labels are case-insensitive and keys are lowercase kebab-case.

#### Scenario: Either/or ask
- **WHEN** the reason starts with `ASK: Merge or keep both editions?`, `OPTIONS: keep-both=Keep both, link as related | merge=Merge editions`, `RECOMMEND: keep-both`
- **THEN** the card parses as an either/or decision with two options and keep-both recommended

#### Scenario: Yes/no ask
- **WHEN** the reason has `ASK:` and `RECOMMEND: yes` but no `OPTIONS:`
- **THEN** it parses as a yes/no decision recommending yes

### Requirement: Parser contract
The parser SHALL be pure and deterministic, read only the leading labeled lines, ignore unknown labels, trim whitespace, and cap field lengths (question 200, option label 60, option count 4, why 240 characters). Anything invalid SHALL fall back to free text rather than failing.

#### Scenario: Malformed options
- **WHEN** `RECOMMEND` names a key not in `OPTIONS`
- **THEN** the options display with no recommendation and the item is marked "recommendation unclear" in the detail

#### Scenario: Too many options
- **WHEN** more than four options are given
- **THEN** the item shows no option buttons and falls back to reply and Open thread

### Requirement: Free-text fallback
A blocked card (needs_input, capability, or untyped) whose reason has no ask block SHALL still appear in Needs you, showing the first sentence of the reason as the question, no recommendation, no decision buttons, and a reply box and "Open thread". It MUST NOT guess options from prose.

#### Scenario: Legacy reason
- **WHEN** the reason is "Preview done, nothing merged. Awaiting Mason's approval per group."
- **THEN** the item shows that sentence, the full reason on expand, a reply box, and Open thread

### Requirement: Decision record written back
When Mason chooses an option, the plugin SHALL add a comment on the card of the form `DECISION: <key> (<Label>)` followed by any typed note, authored as the user, and then unblock the card, so the bot receives an unambiguous machine-readable answer. A yes/no answer SHALL use `DECISION: yes` or `DECISION: no`.

#### Scenario: Option chosen with note
- **WHEN** Mason chooses "Keep both" and types a note
- **THEN** the card gets a comment `DECISION: keep-both (Keep both, link as related)` plus the note, and is unblocked once

### Requirement: Bot adoption
The format SHALL be documented in this repository as the parser contract. Rolling it out (writing it into the shared instructions each bot loads when blocking a card, and making bots read the latest `DECISION:` comment on resume) is owned by the chief of staff (default profile) and is outside this repository's tasks. Adoption MUST NOT require any change to the kanban schema or hermes-agent.

#### Scenario: Bot resumes
- **WHEN** a bot is respawned on an unblocked card with a `DECISION:` comment
- **THEN** it acts on the chosen key without re-asking
