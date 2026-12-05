# Spec Delta

## ADDED Requirements

### Requirement: Phone sheet
At the narrow (phone) breakpoint only, activating a Needs-you row SHALL open a full-height sheet instead of expanding the row in place. The sheet SHALL show the item's tag, bot, wait and title, and the same per-type panel the desktop expansion shows (question, context, the "<bot> recommends" panel, reply box, actions with their gating and status messages, Snooze, Open thread), reused rather than re-implemented. The sheet SHALL start below the host titlebar band, make the page behind it inert with its scroll locked, trap Tab, close on Esc, on the 44 px close target, on a press outside, and on Back, and return focus to the row that opened it. Its footer SHALL show Previous, "n of N" and Next, stepping through the visible Needs-you list without closing and wrapping at the ends. After an action is sent from the sheet, it SHALL move to the next item that is not itself sending, or close when none is left. At desktop width rows SHALL expand in place exactly as before.

#### Scenario: Tap on a phone
- **WHEN** Mason taps a Needs-you row at 390 px width
- **THEN** a sheet opens on that item with its panel, the row does not expand, and the page behind cannot be scrolled or tabbed to

#### Scenario: Stepping
- **WHEN** Mason taps Next on item 2 of 4
- **THEN** the sheet shows item 3 of 4 with its own panel, and any text typed on item 2 is kept for it

#### Scenario: Action advances
- **WHEN** Mason sends a decision from the sheet
- **THEN** exactly one write is sent and the sheet shows the next item still waiting; when it was the only item the sheet closes

#### Scenario: Desktop unchanged
- **WHEN** Mason clicks a Needs-you row at desktop width
- **THEN** it expands in place in two columns and no sheet opens

### Requirement: Phone rows carry no inline actions
At the narrow (phone) breakpoint a Needs-you list row SHALL show only the tag, bot and wait, the title, the id and meta line, and a chevron: it SHALL NOT render the one-tap main action (recommended option, Accept, Reply, Allow / Deny, Open thread) or the ⋯ menu. The row head SHALL remain one focusable 44 px-minimum control that opens the sheet, and keep the amber age tint. Every action a phone row used to carry SHALL be reachable in the sheet, which holds the full set. At desktop width rows keep their main action and ⋯ exactly as before; the Snoozed section's Unsnooze is unchanged.

#### Scenario: Phone list is quiet
- **WHEN** Mason views Needs you at 390 px width
- **THEN** no row holds a button or ⋯, and tapping anywhere on a row opens its sheet

#### Scenario: Former row actions in the sheet
- **WHEN** the sheet is open on a blocked decision, a review or a failed job
- **THEN** it offers the recommended option and Resume without reply, Accept, or Open thread respectively, plus Snooze

#### Scenario: Desktop rows keep actions
- **WHEN** Needs you is viewed at desktop width
- **THEN** each row still shows its main action and ⋯ (blocked cards)

### Requirement: Needs-you age
Each Needs-you row's wait SHALL turn amber (the stale color) once it exceeds 24 hours, and SHALL NOT be tinted red. The Needs-you section header SHALL show "oldest <age>" for the longest current wait among the visible items, amber when that wait exceeds 24 hours, and nothing when there are no items. The word "stale" and the list order keep the 48 hour rule.

#### Scenario: Aged item
- **WHEN** an item has waited 30 hours
- **THEN** its wait is amber and the header reads "oldest 1d" in amber

#### Scenario: Recent item
- **WHEN** the oldest item has waited 4 hours
- **THEN** the header reads "oldest 4h" in the normal color

### Requirement: Type pills are color-coded by kind
The Needs-you type tag (list rows on desktop and phone, the phone sheet header, and Snoozed rows) SHALL be a tinted pill whose color is set by the item's kind from one kind-to-token map. It SHALL use host theme variables only (no hex or named colors): a 12% tint of the token as background, a 1px border at 35%, label text in the token mixed toward the primary text color so it meets 4.5:1 on the tint in light and dark themes, and the same size and 4px radius as before. The label text SHALL always be shown (color is never the only signal). Red SHALL mark Failed only and amber (the stale token) SHALL NOT be used on any pill.

| Kind | Token | Meaning |
|---|---|---|
| Failed | `--ui-red` | a job broke |
| Approval | `--ui-accent` mixed 55% with `--ui-red` (violet; no host hue left) | permission, go or no-go |
| Decision | `--ui-accent` | pick an option |
| Review | `--ui-green` | accept finished work |
| Clarify | none: neutral secondary text on the stroke border | a question, lowest stakes |

#### Scenario: Five kinds, five styles
- **WHEN** Needs you holds a decision, an approval, a clarify, a review and a failed job
- **THEN** each pill has a different style, Failed is the only red one, and none is amber

#### Scenario: Same color everywhere
- **WHEN** a Decision item appears in a list row (desktop or phone), the phone sheet header and the Snoozed section
- **THEN** its pill carries the same kind color and the label "Decision" in each

### Requirement: Phone sheet actions are pinned, full-width and touch-sized
The phone Needs-you sheet SHALL be a column of header, a scrolling body, a pinned action area and the Previous / Next footer. The body SHALL show the whole item text (question, why, detail, error) with no line clamp and SHALL hold the reply box, which grows with its text from about two rows to 40% of the viewport height and then scrolls. Every action SHALL sit in the pinned area, which stays above the footer while the body scrolls and respects the bottom safe-area inset. Options and recommended choices SHALL be full-width stacked buttons of at least 48 px with the whole label wrapping and 12 px between them; the recommended one SHALL be the filled primary action with a "Recommended" marker and the others outlined. Approval Allow and Deny SHALL be an equal-width pair with a 12 px gap, Allow filled and Deny outlined. Send & resume and Send note SHALL be full-width 48 px buttons in two equal columns, and while disabled SHALL keep readable text on a visible outline, with the hint as a caption directly under them. Snooze and Open thread SHALL be an equal-width pair of outlined 44 px buttons with icons, and the blocked decision's "Resume without reply" SHALL be a visible labeled 44 px button, not an icon-only menu. Previous, "n of N" and Next SHALL be 44 px touch targets aligned to the content margins, with the counter centered. The sheet SHALL use one 16 px content margin, 12 px between buttons and 24 px between groups, and theme variables only. What each action sends, its gating and its status messages SHALL NOT change, and the desktop panels SHALL NOT change.

#### Scenario: Long body, actions stay put
- **WHEN** a blocked Decision with a very long body is open on a phone
- **THEN** the whole body is shown in the scrolling area, and the options, Send & resume, Send note, Snooze, Open thread and Resume without reply stay pinned above Previous / Next while the body scrolls

#### Scenario: Four options
- **WHEN** a Decision has four options with long labels
- **THEN** they are four full-width stacked buttons of at least 48 px with the whole label visible, the recommended one filled and marked, the rest outlined

#### Scenario: Empty reply
- **WHEN** the reply box is empty
- **THEN** Send & resume and Send note are disabled with readable text and a visible outline, and "Type a reply to enable" sits directly under them

