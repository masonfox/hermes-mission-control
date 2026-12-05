// The page's one scoped <style> element (design D4). Inline styles cannot express these rules:
// - the reply field's resting, hover and focus boundary (an inline border-color would also override the kit's
//   :focus rule and erase the focus state), and its ::placeholder color;
// - the last row of a section container dropping its separator;
// - the phone action row's 44 x 44 px minimum tap targets (improve-mobile-layout design D3). Kit buttons size
//   themselves through their own classes, so the minimum is a scoped rule rather than an inline style; the
//   attribute is repeated to outrank the kit's class rules. It matches only inside the phone action row.
// Theme variables only, so light, dark and custom skins all apply. The selectors repeat [data-mc-field] so they
// outrank Hermes's unlayered `.desktop-input-chrome` rules (specificity 0,2,1 against 0,1,0 / 0,2,0 for :focus).
// The mix values were tuned against scripts/visual/contrast.mjs (boundary >= 3:1 against the surface it sits on,
// placeholder >= 4.5:1 against the field, focus visibly different) in dark, light and the preset skin.

export const FIELD_ATTR = 'data-mc-field'
export const BOX_ATTR = 'data-mc-box'
export const ROW_ATTR = 'data-mc-row'
export const PHONE_ACTIONS_ATTR = 'data-mc-phone-actions'
export const MD_ATTR = 'data-mc-md'
export const POPUP_ATTR = 'data-mc-popup'
export const RAIL_ATTR = 'data-mc-rail'
export const VPHONE_ATTR = 'data-mc-vphone'
/** Marks <main> on a phone: the rules below that start with it apply only there (the desktop layout is untouched). */
export const NARROW_ATTR = 'data-mc-narrow'
/** The expanded card panel (question, actions, reply); the header's link row, toolbar and search field. */
export const XPANEL_ATTR = 'data-mc-xpanel'
export const EYEBROW_ATTR = 'data-mc-eyebrow'
export const TOOLBAR_ATTR = 'data-mc-toolbar'
/** A row's clickable head; the In-flight "N waiting on you" link; the "Show archived / Show snoozed" toggle row. */
export const ROWHEAD_ATTR = 'data-mc-rowhead'
export const WAITLINK_ATTR = 'data-mc-waitlink'
export const TOGGLE_ATTR = 'data-mc-toggle'
export const KBDHINT_ATTR = 'data-mc-kbdhint'

import {
  ICON_ATTR,
  MARKALL_ATTR,
  RUN_ATTR,
  SHEET_ACTIONS_ATTR,
  VACTIONS_ATTR,
  VBODY_ATTR,
  VCLOSE_ATTR,
  VHEAD_ATTR,
  VHINT_ATTR,
  VIEWER_ATTR,
  VNARROW_ATTR,
  VSTEP_ATTR
} from './viewer-style.ts'

const PA = `[${PHONE_ACTIONS_ATTR}][${PHONE_ACTIONS_ATTR}]`

const SA = `[${SHEET_ACTIONS_ATTR}]`

const M = `[${MD_ATTR}]`

const F = `textarea[${FIELD_ATTR}][${FIELD_ATTR}]`

export const PAGE_CSS = [
  `${F}{background:var(--ui-bg-elevated);border:1px solid var(--ui-text-tertiary);color:var(--ui-text-primary);box-shadow:none}`,
  `${F}:hover{border-color:var(--ui-text-secondary)}`,
  `${F}:focus,${F}:focus-visible{border-color:var(--ui-accent);outline:1px solid var(--ui-accent);outline-offset:0;box-shadow:none}`,
  `${F}::placeholder{color:var(--ui-text-secondary);opacity:1}`,
  `${F}:disabled{opacity:.6}`,
  `[${BOX_ATTR}]>[${ROW_ATTR}]:last-child{border-bottom:0}`,
  `${PA} button{min-height:44px;min-width:44px;justify-content:center}`,
  `${PA}>button{width:100%}`,
  // Report markdown (render-report-markdown): theme variables only; blocks shrink and wrap, tables and code scroll sideways.
  `${M}{overflow-wrap:anywhere;min-width:0;line-height:1.5}`,
  `${M}>:first-child{margin-top:0}${M}>:last-child{margin-bottom:0}`,
  `${M} p,${M} ul,${M} ol,${M} blockquote,${M} pre,${M} [data-mc-md-table]{margin:0 0 10px}`,
  `${M} h1,${M} h2,${M} h3,${M} h4,${M} h5,${M} h6{color:var(--ui-text-primary);font-weight:600;line-height:1.3;margin:14px 0 6px}`,
  `${M} h1{font-size:17px}${M} h2{font-size:15px}${M} h3{font-size:14px}${M} h4,${M} h5,${M} h6{font-size:13px}`,
  `${M} strong{color:var(--ui-text-primary);font-weight:600}`,
  `${M} a{color:var(--ui-accent);text-decoration:underline;text-underline-offset:2px}`,
  `${M} ul,${M} ol{padding-left:22px}${M} li{margin:2px 0}${M} li>ul,${M} li>ol{margin:2px 0}`,
  `${M} li[data-mc-task]{list-style:none;margin-left:-20px}${M} li[data-mc-task]>input{margin:0 6px 0 0;vertical-align:-1px}`,
  `${M} blockquote{border-left:3px solid var(--ui-stroke-secondary);padding:2px 0 2px 12px;color:var(--ui-text-secondary)}`,
  `${M} code{font-family:var(--font-mono,ui-monospace,monospace);font-size:12px;background:var(--ui-bg-quaternary);border-radius:4px;padding:1px 4px;color:var(--ui-text-primary)}`,
  `${M} pre{background:var(--ui-bg-quaternary);border-radius:6px;padding:8px 10px;overflow-x:auto;overflow-wrap:normal}`,
  `${M} pre code{background:none;padding:0;white-space:pre}`,
  `${M} hr{border:0;border-top:1px solid var(--ui-stroke-tertiary);margin:12px 0}`,
  `${M} [data-mc-md-table]{overflow-x:auto;max-width:100%}`,
  `${M} table{border-collapse:collapse;font-size:12px}`,
  `${M} th,${M} td{border:1px solid var(--ui-stroke-tertiary);padding:4px 8px;text-align:left;vertical-align:top;overflow-wrap:normal}`,
  `${M} th{background:var(--ui-bg-quaternary);color:var(--ui-text-primary);font-weight:600}`,
  // Report viewer (reports-modal): hover and focus-visible states, the table frame, and the phone footer's 44 px targets.
  `[${POPUP_ATTR}]:hover{background:var(--ui-row-hover-background)}`,
  `[${ICON_ATTR}]:hover:not(:disabled){background:var(--ui-row-hover-background)}`,
  `[${ICON_ATTR}]:disabled{opacity:.35;cursor:default}`,
  `[${ICON_ATTR}]:focus-visible,[${RUN_ATTR}]:focus-visible,[${VIEWER_ATTR}] button:focus-visible{outline:1px solid var(--ui-accent);outline-offset:0}`,
  `[${RUN_ATTR}]:hover{background:var(--ui-row-hover-background)}`,
  `[${RUN_ATTR}][aria-current=true]{background:var(--ui-row-active-background)}`,
  `[${VBODY_ATTR}]:focus-visible{box-shadow:inset 0 0 0 1px var(--ui-stroke-secondary)}`,
  `[${VBODY_ATTR}],[${RAIL_ATTR}]{scrollbar-width:thin;scrollbar-color:var(--ui-stroke-secondary) transparent}`,
  `[${VBODY_ATTR}] ${M}{font-size:14px;line-height:1.55}`,
  `[${VBODY_ATTR}] ${M} [data-mc-md-table]{border:1px solid var(--ui-stroke-secondary);border-radius:6px}`,
  `[${VBODY_ATTR}] ${M} table,[${VBODY_ATTR}] ${M} th,[${VBODY_ATTR}] ${M} td{font-size:12.5px}`,
  `[${VBODY_ATTR}] ${M} th:first-child,[${VBODY_ATTR}] ${M} td:first-child{border-left:0}`,
  `[${VBODY_ATTR}] ${M} th:last-child,[${VBODY_ATTR}] ${M} td:last-child{border-right:0}`,
  `[${VBODY_ATTR}] ${M} tr:first-child th{border-top:0}[${VBODY_ATTR}] ${M} tr:last-child td{border-bottom:0}`,
  `[${VPHONE_ATTR}][${VPHONE_ATTR}] button{min-height:44px;min-width:44px;justify-content:center;white-space:nowrap}`,
  // Phone sheet's pinned action area (needs-you-queue "Phone sheet actions are pinned, full-width and touch-sized"):\n  // 44 px targets, 15 px labels, and a disabled look that stays legible (readable secondary text on a visible\n  // outline, not the kit's faded fill).
  `${SA} button{min-height:44px;box-sizing:border-box;justify-content:center;font-size:15px}`,
  `${SA} button:disabled{opacity:1 !important;background:transparent !important;color:var(--ui-text-secondary) !important;border:1px solid var(--ui-stroke-secondary) !important}`,
  `[${VNARROW_ATTR}] textarea{font-size:16px}`,
  // Phone only. 44 px tap targets for the expanded card's actions, the header links and the toolbar; 16 px text in every
  // field, because iOS Safari zooms the page when it focuses a field under 16 px.
  `[${NARROW_ATTR}] [${XPANEL_ATTR}] button{min-height:44px;min-width:44px;justify-content:center}`,
  `[${NARROW_ATTR}] [${EYEBROW_ATTR}]{align-items:center}`,
  `[${NARROW_ATTR}] [${EYEBROW_ATTR}] button{min-height:44px;display:inline-flex;align-items:center;padding:0 2px}`,
  `[${NARROW_ATTR}] [${TOOLBAR_ATTR}] button{min-height:44px;min-width:44px;justify-content:center}`,
  `[${NARROW_ATTR}] [${TOOLBAR_ATTR}] input{min-height:44px;box-sizing:border-box}`,
  `[${NARROW_ATTR}] input,[${NARROW_ATTR}] textarea,[${VPHONE_ATTR}] textarea{font-size:16px}`,
  // Phone only (mobile-polish). Row heads (In-flight bot rows) and the Show archived / Show snoozed toggles are 44 px
  // targets; the In-flight "N waiting on you" link and the totals' "N snoozed" chip grow their tap area to 44 px
  // without moving the text around them (padding out, the same amount of negative margin back); the Snoozed rows'
  // Unsnooze button is 44 px. The long main-action label (a recommended option, shown whole) wraps instead of clipping.
  `[${NARROW_ATTR}] [${ROWHEAD_ATTR}]{min-height:44px;box-sizing:border-box}`,
  `[${NARROW_ATTR}] [${TOGGLE_ATTR}] button,[${NARROW_ATTR}] [data-mc-snoozed-row] button,[${NARROW_ATTR}] [data-mc-chip-action]{min-height:44px;justify-content:center}`,
  `[${NARROW_ATTR}] [${WAITLINK_ATTR}]{display:inline-block;padding:13px 6px !important;margin:-13px -6px !important;vertical-align:baseline}`,
  `${PA}>button{white-space:normal;height:auto;overflow-wrap:anywhere;line-height:1.3;padding-top:8px;padding-bottom:8px}`,
  // Phone, short viewport (landscape, ~390 px tall). The report viewer's header collapses to one row (title | stepper |
  // close) and its footer drops the keyboard hint and shows a 2-line reply box. While the reply box is open the footer
  // is no longer pinned under the report: the dialog scrolls as one column (header stays on top), so the report text
  // and the reply box share the screen instead of the box taking half of it (and the on-screen keyboard the rest).
  `@media (max-height:500px){`,
  `[${VNARROW_ATTR}] [${VHEAD_ATTR}]{grid-template-columns:minmax(0,1fr) auto auto !important}`,
  `[${VNARROW_ATTR}] [${VSTEP_ATTR}]{grid-column:2 !important;grid-row:1 !important;margin:0 !important}`,
  `[${VNARROW_ATTR}] [${VCLOSE_ATTR}]{grid-column:3 !important;grid-row:1 !important}`,
  `[${VNARROW_ATTR}] footer{padding-top:6px !important;gap:6px !important}`,
  `[${VNARROW_ATTR}] footer textarea[${FIELD_ATTR}][${FIELD_ATTR}]{height:52px;min-height:0;resize:none}`,
  `[${VNARROW_ATTR}] [${VACTIONS_ATTR}]{display:grid !important;grid-template-columns:none !important;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr)}`,
  `[${VNARROW_ATTR}] [${VACTIONS_ATTR}]>button:first-child{grid-column:auto !important}`,
  `[${VNARROW_ATTR}] [${VACTIONS_ATTR}]>button[${MARKALL_ATTR}]{grid-column:auto !important}`,
  `[${VNARROW_ATTR}] [${VHINT_ATTR}]{display:none}`,
  // The Needs-you sheet in landscape: one scrolling column (the header stays on top); the pinned actions and the
  // footer flow after the body instead of taking half of a ~390 px screen.
  `[${VNARROW_ATTR}] [role=dialog]:has(${SA}){display:block !important;overflow-y:auto !important;overscroll-behavior:contain}`,
  `[${VNARROW_ATTR}] [role=dialog]:has(${SA}) [${VHEAD_ATTR}]{position:sticky;top:0;z-index:2;background:var(--ui-bg-chrome)}`,
  `[${VNARROW_ATTR}] [role=dialog]:has(${SA}) [${VBODY_ATTR}]{overflow:visible !important;padding-bottom:16px !important}`,
  `[${VNARROW_ATTR}] [role=dialog]:has(${SA}) ${SA}{max-height:none !important;overflow:visible !important}`,
  `[${VNARROW_ATTR}] [role=dialog]:has(${SA}) footer{position:static !important;box-shadow:none !important}`,
  `[${VNARROW_ATTR}] [role=dialog]:has(${SA}) textarea[${FIELD_ATTR}]{max-height:96px !important}`,
  `[${VNARROW_ATTR}] [role=dialog]:has(footer textarea){display:block !important;overflow-y:auto !important;overscroll-behavior:contain}`,
  `[${VNARROW_ATTR}] [role=dialog]:has(footer textarea) [${VHEAD_ATTR}]{position:sticky;top:0;z-index:2;background:var(--ui-bg-chrome)}`,
  `[${VNARROW_ATTR}] [role=dialog]:has(footer textarea) [${VBODY_ATTR}]{overflow:visible !important;padding-bottom:14px !important}`,
  `[${VNARROW_ATTR}] [role=dialog]:has(footer textarea) footer{position:static !important;box-shadow:none !important}`,
  `}`,
  // Touch devices have no j/k/Enter: the shortcut hint is not shown there.
  `@media (hover:none) and (pointer:coarse){[${KBDHINT_ATTR}]{display:none}}`
].join('\n')

/** Rendered once by the page. */
export function PageStyle() {
  return <style>{PAGE_CSS}</style>
}
