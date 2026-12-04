# Fix the "recommends" panel overflow and tighten the recommendation format

## Why
Long `RECOMMEND:` rationales and option labels (PR #6 card, t_fb7fb908) made the "<bot> recommends" panel cut its heading mid-sentence and push option buttons past the panel edge, over the card body. Two causes: the panel and its buttons could not shrink or wrap (no `min-width: 0`, the host Button does not wrap), and bots were writing paragraphs where the contract wants a short sentence.

## What changes
- UI: the panel gets `min-width: 0` and `overflow-wrap: anywhere`; decision and review buttons wrap (`white-space: normal`, auto height, no ellipsis); the recommendation line is clamped to two lines with "More". Narrow widths keep the existing stack (panel above the body).
- View model: `decisionButtons` clamps the button text to 40 characters (full label in `fullLabel`, shown as the tooltip; the DECISION comment still carries the full label), and `recommendationDisplay` clamps the recommendation line to 120.
- Contract: length guidance in the ask-block convention and the `ask-block` skill (below). Parser caps (label 60, rationale 240) are unchanged, so nothing that parses today stops parsing.
- Visual check: `long-rec` harness scenario plus `scripts/visual/long-rec.mjs` (part of `npm run visual`) asserts no overflow at 1100 and 390 px.

Non-goals: changing parser caps, the lettered form, or the decision record.
