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

import { ICON_ATTR, RUN_ATTR, VBODY_ATTR, VIEWER_ATTR } from './viewer-style.ts'

const PA = `[${PHONE_ACTIONS_ATTR}][${PHONE_ACTIONS_ATTR}]`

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
  // Phone only. 44 px tap targets for the expanded card's actions, the header links and the toolbar; 16 px text in every
  // field, because iOS Safari zooms the page when it focuses a field under 16 px.
  `[${NARROW_ATTR}] [${XPANEL_ATTR}] button{min-height:44px;min-width:44px;justify-content:center}`,
  `[${NARROW_ATTR}] [${EYEBROW_ATTR}]{align-items:center}`,
  `[${NARROW_ATTR}] [${EYEBROW_ATTR}] button{min-height:44px;display:inline-flex;align-items:center;padding:0 2px}`,
  `[${NARROW_ATTR}] [${TOOLBAR_ATTR}] button{min-height:44px;min-width:44px;justify-content:center}`,
  `[${NARROW_ATTR}] [${TOOLBAR_ATTR}] input{min-height:44px;box-sizing:border-box}`,
  `[${NARROW_ATTR}] input,[${NARROW_ATTR}] textarea,[${VPHONE_ATTR}] textarea{font-size:16px}`
].join('\n')

/** Rendered once by the page. */
export function PageStyle() {
  return <style>{PAGE_CSS}</style>
}
