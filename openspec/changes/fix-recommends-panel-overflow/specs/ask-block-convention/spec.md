## ADDED Requirements

### Requirement: Display length guidance
Bots writing an ask block SHOULD keep `RECOMMEND:` to one short sentence of at most about 120 characters, and each option label to at most about 40 characters, moving steps, paths, sizes and caveats to the free-text detail after the blank line. The parser caps are unchanged (label 60, rationale 240). The page SHALL clamp defensively: option button text to 40 characters and the recommendation line to 120, each ending in "…" when cut, with the full option label kept as the button tooltip and in the `DECISION:` record.

#### Scenario: Long label
- **WHEN** an option label is 76 characters
- **THEN** the button shows its first 39 characters and "…", its tooltip shows all 76, and choosing it writes `DECISION: <key> (<all 76>)`

#### Scenario: Long recommendation and no overflow
- **WHEN** a recommendation, rationale and options far past the guidance render at 1100 px or 390 px wide
- **THEN** the panel and everything in it stay inside the panel, the panel stays inside the page and off the card body, and nothing is cut by a single-line ellipsis
