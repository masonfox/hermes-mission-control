## 1. Model
- [x] 1.1 `InflightEntry.hidden` + `inflight.reveal`; `buildPage({ hidden })` drops hidden Needs-you items before derived figures; unit tests.

## 2. Page
- [x] 2.1 Card writes: hide resolving actions at click, reveal on failure, toast the status on success; closed-page badge honours the overlay.
- [ ] 2.2 Approvals: Allow / Deny through the page with a gateway reconciler and the same overlay.

## 3. Tests
- [ ] 3.1 Page tests: optimistic removal (desktop and sheet), rollback on failure with draft restore, stale poll does not resurrect, only item -> empty state, Send note stays; update tests that read the row's sending state.

## 4. Verify and ship
- [ ] 4.1 Lint, typecheck, tests, bundle rebuilt; version bump 0.4.2 (plugin.yaml, package.json, package-lock.json, dashboard/manifest.json), README changelog.
