# Spec Delta

## MODIFIED Requirements

### Requirement: Ask block format
The parser SHALL recognize an ask block at the start of a block reason on a card blocked with kind needs_input, capability, or no kind. The labeled lines are `ASK:`, optional `OPTIONS:`, optional `RECOMMEND:`, optional `WHY:`, then a blank line and free-text detail. `OPTIONS:` SHALL accept either the key=label form or the lettered form `(A) text (B) text`.

#### Scenario: Label syntax
- **WHEN** a reason uses `OPTIONS: key=Label | key=Label`, `RECOMMEND:` with an option key or yes/no, and `WHY:` with one sentence
- **THEN** labels match case-insensitively, keys are lowercase kebab-case, and a reason without an ask block uses the free-text fallback

#### Scenario: Either/or ask
- **WHEN** the reason starts with `ASK: Merge or keep both editions?`, `OPTIONS: keep-both=Keep both, link as related | merge=Merge editions`, `RECOMMEND: keep-both`
- **THEN** the card parses as an either/or decision with two options and keep-both recommended

#### Scenario: Yes/no ask
- **WHEN** the reason has `ASK:` and `RECOMMEND: yes` but no `OPTIONS:`
- **THEN** it parses as a yes/no decision recommending yes

#### Scenario: Lettered ask from the live board
- **WHEN** the reason is the block reason of t_4853ea09 (block event 3061: `OPTIONS: (A) Upload the EPUB as a new Dock file, … (B) Fallback: … (C) Do nothing; leave mobi 244 in the Dock.` and `RECOMMEND: A. Upload leaves 244 …`)
- **THEN** it parses as an either/or decision with keys a, b, c and a recommended

### Requirement: Parser contract
The parser SHALL be pure and deterministic, read only the leading labeled lines, ignore unknown labels, trim whitespace, and cap field lengths: question 200, option label 60, option text 240, option count 4, recommendation rationale 240, why 2000 characters. Display clamping of long text is the page's concern, not the parser's. Anything invalid SHALL fall back to free text rather than failing.

#### Scenario: Malformed options
- **WHEN** `RECOMMEND` names a key not in `OPTIONS`
- **THEN** the options display with no recommendation and the item is marked "recommendation unclear" in the detail

#### Scenario: Too many options
- **WHEN** more than four options are given
- **THEN** the item shows no option buttons and falls back to reply and Open thread

#### Scenario: Long WHY kept
- **WHEN** a WHY line is 650 characters long
- **THEN** the parsed why holds all 650 characters

## ADDED Requirements

### Requirement: Lettered options
The lettered form SHALL be used when the trimmed `OPTIONS:` value starts with `(A)` or `(a)` and contains no `=` before that marker. A marker is `(X)` at the start or after whitespace, where X is the next letter of the alphabet after the previous marker (any case); other parenthesised text belongs to the current option. Key is the lowercase letter. Label is the text through its first sentence break (`.`, `?`, `!` before whitespace or end), minus a final `.`, capped at 60.

#### Scenario: Live labels
- **WHEN** the t_4853ea09 options are parsed
- **THEN** the labels are "Upload the EPUB as a new Dock file, finalize it, then disca…", "Fallback: drop the EPUB in a fresh /Volumes/book-ingest fol…" and "Do nothing; leave mobi 244 in the Dock", each with its full option text kept

#### Scenario: Out-of-sequence marker
- **WHEN** the value is `(A) Keep it (see (C) below) (B) Drop it`
- **THEN** there are two options, a = "Keep it (see (C) below)" and b = "Drop it"

#### Scenario: Gap in the letters
- **WHEN** the value is `(A) Keep (C) Drop`
- **THEN** only one option is found, the options are invalid, and the item shows the question with a reply box and no buttons

#### Scenario: Empty option text
- **WHEN** the value is `(A) (B) Drop`
- **THEN** the options are invalid and no buttons are shown

#### Scenario: Five letters
- **WHEN** the value has markers (A) to (E)
- **THEN** five options are found, which is too many, and no option buttons are shown

#### Scenario: Other list styles are not guessed
- **WHEN** the value is `A) Keep  B) Drop` or `1. Keep 2. Drop`
- **THEN** it is not the lettered form, it is not key=label either, and the options are invalid

### Requirement: Lettered recommendation
With lettered options, `RECOMMEND:` SHALL name an option when its value matches `^\(?([A-Za-z])\)?` followed by whitespace, `.`, `,`, `:`, `;`, `)` or the end. The lowercase letter is the recommended key. The rest of the value, after the letter and its punctuation and trimmed, is the recommendation rationale. Any other value, or a letter with no parsed option, SHALL be "recommendation unclear".

#### Scenario: Letter with rationale
- **WHEN** the value is `A. Upload leaves 244 and request 143 untouched until the new copy is verified in the library, and B is the fallback if upload fails.`
- **THEN** a is recommended and the rationale starts "Upload leaves 244"

#### Scenario: Bare letter
- **WHEN** the value is `b` or `(B)`
- **THEN** b is recommended with no rationale

#### Scenario: Letter with no option
- **WHEN** the value is `D` and only a to c exist
- **THEN** no option is recommended and the item is marked "recommendation unclear"

#### Scenario: Word starting with a letter
- **WHEN** the value is `Approve it`
- **THEN** it is not read as option a, and the item is marked "recommendation unclear"

### Requirement: Lettered decision record
Choosing a lettered option SHALL write the same decision record as any option: `DECISION: <letter> (<label>)` plus any note, then unblock.

#### Scenario: Live card answered
- **WHEN** Mason chooses option a on t_4853ea09
- **THEN** the comment is `DECISION: a (Upload the EPUB as a new Dock file, finalize it, then disca…)` and the card is unblocked once
