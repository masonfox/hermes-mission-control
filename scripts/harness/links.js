// Keeps the other query parameters when switching scenario, theme or width from the harness bar.
const current = new URLSearchParams(location.search)
for (const a of document.querySelectorAll('a[data-k]')) {
  const next = new URLSearchParams(current)
  next.set(a.dataset.k, a.dataset.v)
  a.href = `?${next}`
  const active =
    (current.get(a.dataset.k) ?? { scenario: 'busy', theme: 'dark', w: 'desktop' }[a.dataset.k]) === a.dataset.v
  if (active) a.classList.add('on')
}
