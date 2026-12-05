;(() => {
  const root = document.querySelector('.pane') || document.body
  const vw = document.documentElement.clientWidth
  const lum = c => {
    const [r, g, b] = c.map(v => {
      v /= 255
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const parse = s => {
    const m = s.match(/rgba?\(([^)]+)\)/)
    if (!m) return null
    const p = m[1]
      .split(/[ ,/]+/)
      .filter(Boolean)
      .map(Number)
    return { c: p.slice(0, 3), a: p[3] === undefined ? 1 : p[3] }
  }
  const bgOf = el => {
    let e = el
    while (e) {
      const p = parse(getComputedStyle(e).backgroundColor)
      if (p && p.a > 0.5) return p.c
      e = e.parentElement
    }
    return [23, 24, 27]
  }
  const ratio = (a, b) => {
    const l1 = lum(a),
      l2 = lum(b)
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
  }
  const out = {
    vw,
    hscroll: document.documentElement.scrollWidth > vw,
    small: [],
    overflow: [],
    contrast: [],
    clipped: [],
    overlaps: []
  }
  const vis = e => {
    const r = e.getBoundingClientRect()
    const cs = getComputedStyle(e)
    return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'
  }
  const label = e =>
    e.tagName.toLowerCase() +
    (e.id ? `#${e.id}` : '') +
    (e.className && typeof e.className === 'string' ? `.${e.className.split(' ').slice(0, 2).join('.')}` : '') +
    ' "' +
    (e.textContent || e.getAttribute('aria-label') || e.title || '').trim().replace(/\s+/g, ' ').slice(0, 40) +
    '"'
  const inter = [
    ...root.querySelectorAll(
      'a,button,input,select,textarea,[role=button],[role=menuitem],[tabindex]:not([tabindex="-1"]),summary'
    )
  ].filter(vis)
  for (const e of inter) {
    const r = e.getBoundingClientRect()
    if (r.width < 44 || r.height < 44)
      out.small.push({
        el: label(e),
        w: Math.round(r.width),
        h: Math.round(r.height),
        x: Math.round(r.x),
        y: Math.round(r.y)
      })
  }
  for (const e of root.querySelectorAll('*')) {
    if (!vis(e)) continue
    const r = e.getBoundingClientRect()
    if (r.right > vw + 1 || r.left < -1)
      out.overflow.push({ el: label(e), l: Math.round(r.left), r: Math.round(r.right) })
    const cs = getComputedStyle(e)
    if (e.scrollWidth > e.clientWidth + 1 && cs.overflowX !== 'visible' && e.clientWidth > 0)
      out.clipped.push({ el: label(e), sw: e.scrollWidth, cw: e.clientWidth, ox: cs.overflowX, ts: cs.textOverflow })
    if (e.children.length === 0 && (e.textContent || '').trim()) {
      const fg = parse(cs.color)
      if (!fg) continue
      const bg = bgOf(e)
      const cr = ratio(fg.c, bg)
      const fs = parseFloat(cs.fontSize)
      if (cr < 4.5) out.contrast.push({ el: label(e), cr: +cr.toFixed(2), fs })
    }
  }
  // overlap of interactive elements
  for (let i = 0; i < inter.length; i++)
    for (let j = i + 1; j < inter.length; j++) {
      if (inter[i].contains(inter[j]) || inter[j].contains(inter[i])) continue
      const a = inter[i].getBoundingClientRect(),
        b = inter[j].getBoundingClientRect()
      const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left),
        oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
      if (ox > 2 && oy > 2)
        out.overlaps.push({ a: label(inter[i]), b: label(inter[j]), ox: Math.round(ox), oy: Math.round(oy) })
    }
  out.counts = {
    small: out.small.length,
    overflow: out.overflow.length,
    clipped: out.clipped.length,
    contrast: out.contrast.length,
    overlaps: out.overlaps.length
  }
  return JSON.stringify(out)
})()
