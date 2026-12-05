# Phone polish follow-ups (0.3.6)

`node scripts/visual/mobile-polish.mjs [--base <rev>] [--out <dir>] [--no-assert]` runs the QA audit (`scripts/visual/qa-audit.js`,
the kit attached to the QA card) and the item checks at 360 / 390 / 430 px and at 844 x 390 landscape, writes `results.json`
and screenshots, and fails if an item regresses. `before/` is e0d452a (the report-viewer PR this stacks on), `after/` is this
change. The QA baseline (d41ed44) was rerun the same way: list small=9/9/11, expanded small=15/15/17, landscape header/body/footer
107/92/191.
