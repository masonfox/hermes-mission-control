// Reply-field contrast measurement (design D4, task 4.2). For the dark, light and skin themes it loads the harness
// (scenario live-fallback, the fallback card t_4853ea09 expanded) in headless Chromium and measures the reply field:
//
//   boundary     the border pixel (border colour over the field fill over the ancestors' backgrounds) against BOTH
//                sides of it: the surface the field sits on and the field's own fill. Lower of the two. A border
//                that is not painted (width 0 or fully transparent) counts as 0. Pass: >= 3:1 (WCAG 1.4.11).
//   placeholder  the ::placeholder colour (times its opacity) over the field fill. Pass: >= 4.5:1 (WCAG 1.4.3).
//                Boundary and placeholder are each measured at rest AND focused, with that state's own colours.
//   focus        the focused field against the resting one. Pass when EITHER the focused border pixel differs from
//                the resting border pixel by >= 1.3:1 contrast, OR focus adds an outline at least 1px wide whose colour
//                is >= 3:1 against the surface. (1.3:1 is a visible step between two states of the same edge; the
//                kit's own hover step, 4% -> 8% alpha, is about 1.05:1 and is not meant to read as a state change.)
//
// Colours are read with getComputedStyle and resolved to sRGB through a canvas, so any CSS colour syntax works
// (rgb(), color(srgb …) from color-mix(), named colours). Alpha is composited over the computed backgrounds of the
// field's ancestors, from the opaque page background down. Contrast is WCAG 2.x relative luminance.
// Prints a table and exits 1 if any theme misses any threshold. No network; uses the committed desktop/plugin.js.

import { CLOCK, launch, openHarness, startHarness } from './browser.mjs'

export const THRESHOLDS = { boundary: 3, placeholder: 4.5, focusStep: 1.3, focusOutline: 3 }
const THEMES = ['dark', 'light', 'skin']
const CARD = 't_4853ea09'

// ── Colour maths (WCAG 2.x) ──
const channel = c => {
  const s = c / 255
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
}
const luminance = ([r, g, b]) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}
/** `top` [r,g,b,a(0..1)] composited over opaque `bottom` [r,g,b]. */
export const over = (top, bottom) => bottom.map((c, i) => top[i] * top[3] + c * (1 - top[3]))
const hex = rgb => `#${rgb.map(c => Math.round(c).toString(16).padStart(2, '0')).join('')}`

/** Runs in the page: reads the reply field's colours at rest and focused. */
async function readField(card) {
  const toRgba = css => {
    // Exact parse of the computed forms Chromium returns (color-mix() in srgb computes to color(srgb …)), so low
    // alphas such as 4% keep full precision; anything else goes through a canvas.
    const nums = s =>
      s
        .split(/[\s,/]+/)
        .filter(Boolean)
        .map(Number)
    let m = /^rgba?\(([^)]*)\)$/.exec(css)
    if (m) {
      const [r, g, b, a = 1] = nums(m[1])
      return [r, g, b, a]
    }
    m = /^color\(srgb ([^)]*)\)$/.exec(css)
    if (m) {
      const [r, g, b, a = 1] = nums(m[1])
      return [r * 255, g * 255, b * 255, a]
    }
    const cv = document.createElement('canvas')
    cv.width = cv.height = 1
    const g = cv.getContext('2d', { willReadFrequently: true })
    g.clearRect(0, 0, 1, 1)
    g.fillStyle = '#000'
    g.fillStyle = css
    g.fillRect(0, 0, 1, 1)
    const d = g.getImageData(0, 0, 1, 1).data
    // getImageData is premultiplied-then-unpremultiplied; alpha 0 means "nothing painted".
    return [d[0], d[1], d[2], d[3] / 255]
  }
  // The reply field: [data-mc-field] once the page marks it, else the textarea inside the expanded item for `card`
  // (the nearest ancestor that names a card id names this one).
  const fields = [...document.querySelectorAll('.pane textarea')]
  const inCard = el => {
    for (let a = el.parentElement; a; a = a.parentElement) {
      const ids = a.textContent.match(/t_[0-9a-f]{8}/g)
      if (ids) return ids.includes(card)
    }
    return false
  }
  const field = fields.find(f => f.matches('[data-mc-field]') && inCard(f)) ?? fields.find(inCard)
  if (!field) return { error: `no reply field for ${card}` }
  field.blur()
  // Backgrounds from the root down: the first is made opaque against white (browsers paint the canvas white).
  const chain = []
  for (let a = field.parentElement; a; a = a.parentElement) chain.unshift(getComputedStyle(a).backgroundColor)
  const read = () => {
    const cs = getComputedStyle(field)
    const ph = getComputedStyle(field, '::placeholder')
    return {
      border: toRgba(cs.borderTopColor),
      borderWidth: Number.parseFloat(cs.borderTopWidth),
      fill: toRgba(cs.backgroundColor),
      placeholder: toRgba(ph.color),
      placeholderOpacity: Number.parseFloat(ph.opacity || '1'),
      outline: toRgba(cs.outlineColor),
      outlineWidth: cs.outlineStyle === 'none' ? 0 : Number.parseFloat(cs.outlineWidth)
    }
  }
  const rest = read()
  field.focus()
  await new Promise(r => setTimeout(r, 500)) // the kit animates border-color for 200 ms
  const focus = read()
  field.blur()
  return { chain: chain.map(toRgba), rest, focus, placeholderText: field.placeholder }
}

/** One state (rest or focus) of the field, measured with its own sampled colours over `surface`. */
function measureState(st, surface) {
  const fill = over(st.fill, surface)
  const edge = over(st.border, fill)
  const painted = st.borderWidth > 0 && st.border[3] > 0
  const boundary = painted ? Math.min(contrast(edge, surface), contrast(edge, fill)) : 0
  const ph = st.placeholder
  const placeholder = over([ph[0], ph[1], ph[2], ph[3] * st.placeholderOpacity], fill)
  const placeholderContrast = contrast(placeholder, fill)
  return {
    fill,
    edge,
    painted,
    placeholder: hex(placeholder),
    boundary,
    placeholderContrast,
    pass: {
      boundary: boundary >= THRESHOLDS.boundary,
      placeholder: placeholderContrast >= THRESHOLDS.placeholder
    }
  }
}

function measure(raw) {
  let surface = [255, 255, 255]
  for (const bg of raw.chain) surface = over(bg, surface)
  const rest = measureState(raw.rest, surface)
  const focus = measureState(raw.focus, surface)
  const focusStep = contrast(focus.edge, rest.edge)
  const outlineAdded = raw.focus.outlineWidth >= 1 && raw.rest.outlineWidth < 1
  const outlineContrast = outlineAdded ? contrast(over(raw.focus.outline, surface), surface) : 0
  return {
    surface: hex(surface),
    fill: hex(rest.fill),
    rest: { ...rest, edge: hex(rest.edge) },
    focus: { ...focus, edge: hex(focus.edge) },
    focusStep,
    outlineContrast,
    pass: {
      boundary: rest.pass.boundary && focus.pass.boundary,
      placeholder: rest.pass.placeholder && focus.pass.placeholder,
      focus: focusStep >= THRESHOLDS.focusStep || outlineContrast >= THRESHOLDS.focusOutline
    }
  }
}

async function main() {
  const harness = await startHarness()
  // Each resource is released even if a later one fails to start or to close.
  let browser
  try {
    browser = await launch()
  } catch (e) {
    harness.stop()
    throw e
  }
  const rows = []
  try {
    for (const theme of THEMES) {
      const { page, close } = await openHarness(browser, harness.origin, {
        scenario: 'live-fallback',
        theme,
        w: 'desktop',
        open: CARD,
        clock: CLOCK.morning
      })
      await page.mouse.move(0, 0) // never hovering the field
      const raw = await page.evaluate(readField, CARD)
      await close()
      if (raw.error) throw new Error(`${theme}: ${raw.error}`)
      rows.push({ theme, ...measure(raw) })
    }
  } finally {
    try {
      await browser.close()
    } finally {
      harness.stop()
    }
  }

  const r2 = n => `${n.toFixed(2)}:1`
  const mark = ok => (ok ? 'ok  ' : 'FAIL')
  console.log(
    `Reply field contrast (harness live-fallback, ${CARD} expanded). Thresholds, at rest and focused: ` +
      `boundary >= ${THRESHOLDS.boundary}:1, placeholder >= ${THRESHOLDS.placeholder}:1; focus step >= ${THRESHOLDS.focusStep}:1 or an added outline >= ${THRESHOLDS.focusOutline}:1.`
  )
  console.log('')
  console.log(
    'theme  state  surface  field    edge     placeholder | boundary         | placeholder      | focus step       | outline'
  )
  for (const r of rows) {
    for (const state of ['rest', 'focus']) {
      const st = r[state]
      const focusCols =
        state === 'focus'
          ? [
              `| ${mark(r.pass.focus)} ${r2(r.focusStep).padEnd(11)}`,
              `| ${r.outlineContrast ? r2(r.outlineContrast) : 'none'}`
            ]
          : []
      console.log(
        [
          (state === 'rest' ? r.theme : '').padEnd(6),
          state.padEnd(6),
          r.surface,
          hex(st.fill),
          st.edge.padEnd(8),
          st.placeholder.padEnd(11),
          `| ${mark(st.pass.boundary)} ${(st.painted ? r2(st.boundary) : 'no border').padEnd(11)}`,
          `| ${mark(st.pass.placeholder)} ${r2(st.placeholderContrast).padEnd(11)}`,
          ...focusCols
        ]
          .join(' ')
          .trimEnd()
      )
    }
  }
  const failed = rows.filter(r => !r.pass.boundary || !r.pass.placeholder || !r.pass.focus)
  console.log('')
  if (failed.length > 0) {
    console.log(`contrast: FAIL in ${failed.map(r => r.theme).join(', ')}`)
    process.exit(1)
  }
  console.log('contrast: ok in all themes')
}

await main()
