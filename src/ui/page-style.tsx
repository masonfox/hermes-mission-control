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

const PA = `[${PHONE_ACTIONS_ATTR}][${PHONE_ACTIONS_ATTR}]`

const F = `textarea[${FIELD_ATTR}][${FIELD_ATTR}]`

export const PAGE_CSS = [
  `${F}{background:var(--ui-bg-elevated);border:1px solid var(--ui-text-tertiary);color:var(--ui-text-primary);box-shadow:none}`,
  `${F}:hover{border-color:var(--ui-text-secondary)}`,
  `${F}:focus,${F}:focus-visible{border-color:var(--ui-accent);outline:1px solid var(--ui-accent);outline-offset:0;box-shadow:none}`,
  `${F}::placeholder{color:var(--ui-text-secondary);opacity:1}`,
  `${F}:disabled{opacity:.6}`,
  `[${BOX_ATTR}]>[${ROW_ATTR}]:last-child{border-bottom:0}`,
  `${PA} button{min-height:44px;min-width:44px;justify-content:center}`,
  `${PA}>button{width:100%}`
].join('\n')

/** Rendered once by the page. */
export function PageStyle() {
  return <style>{PAGE_CSS}</style>
}
