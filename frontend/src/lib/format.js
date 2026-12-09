export const fmt = n => n.toLocaleString('en-US')
export const pct = (x, d = 0) => (x * 100).toFixed(d) + '%'
export const riskPct = p => (p >= 0.995 ? '>99%' : p < 0.005 ? '<1%' : pct(p))
export const topPct = (c, N) => {
  const t = (c.r / N) * 100
  return t < 1 ? t.toFixed(1) + '%' : Math.ceil(t) + '%'
}

export const RAMP = ['#2a2a2a', '#5a3322', '#8f3f1d', '#c9491c', '#ff5b1f', '#ffb38f']

export const colorOf = (c, maxp) =>
  RAMP[Math.min(RAMP.length - 1, Math.floor(Math.sqrt(c.p / maxp) * RAMP.length))]

export const levelOf = (c, N) =>
  !c ? ['none', 'No history nearby']
  : c.r <= Math.ceil(N * 0.1) ? ['high', 'High: riskiest 10%']
  : c.r <= Math.ceil(N * 0.3) ? ['mid', 'Elevated: top 30%']
  : ['low', 'Lower than most']

export function interp(xs, ys, x) {
  for (let i = 1; i < xs.length; i++) {
    if (xs[i] >= x) {
      const t = (x - xs[i - 1]) / (xs[i] - xs[i - 1])
      return ys[i - 1] + t * (ys[i] - ys[i - 1])
    }
  }
  return ys[ys.length - 1]
}

export function downloadCsv(rows, name) {
  if (!rows.length) return false
  const keys = Object.keys(rows[0])
  const body = [keys.join(',')]
    .concat(rows.map(r => keys.map(k => `"${String(r[k] ?? '').replace(/"/g, '""')}"`).join(',')))
    .join('\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([body], { type: 'text/csv' }))
  a.download = name
  a.click()
  return true
}
