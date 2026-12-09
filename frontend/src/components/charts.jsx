import React from 'react'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export function BarChart({ labels, values, titleFmt, highlight = [], partial = null, height = 220 }) {
  const W = 640, padL = 40, padB = 28, padT = 12
  const n = values.length
  const vmax = Math.max(...values) || 1
  let step = vmax >= 1 ? 10 ** Math.floor(Math.log10(vmax)) : 1
  while (vmax / step > 5) step *= 2
  const top = Math.ceil(vmax / step) * step
  const plotH = height - padB - padT
  const bw = (W - padL - 8) / n
  const every = Math.max(1, Math.ceil(n / 14))
  const ticks = []
  for (let t = 0; t <= top; t += step) ticks.push(t)

  return (
    <svg viewBox={`0 0 ${W} ${height}`} className="chart" role="img">
      {ticks.map(t => {
        const y = padT + plotH * (1 - t / top)
        return (
          <g key={t}>
            <line x1={padL} x2={W} y1={y} y2={y} className="grid" />
            <text x={padL - 6} y={y + 4} className="tick" textAnchor="end">{t.toLocaleString()}</text>
          </g>
        )
      })}
      {values.map((v, i) => {
        const x = padL + i * bw + 1
        const w = Math.max(bw - 2, 1)
        const h = (plotH * v) / top
        const y = padT + plotH - h
        const r = Math.min(4, w / 2, h)
        const cls = i === partial ? 'bar partial' : highlight.includes(i) ? 'bar hi' : 'bar'
        const d = `M${x},${padT + plotH} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${padT + plotH} Z`
        return (
          <g key={i} className="hit">
            <rect x={x} y={padT} width={w} height={plotH} fill="transparent" />
            <path d={d} className={cls} />
            <title>{titleFmt(labels[i], v)}</title>
            {i % every === 0 && (
              <text x={x + w / 2} y={height - 8} className="tick" textAnchor="middle">{labels[i]}</text>
            )}
          </g>
        )
      })}
      <line x1={padL} x2={W} y1={padT + plotH} y2={padT + plotH} className="axis" />
    </svg>
  )
}

export function YearsChart({ years }) {
  const partialIdx = years.partial != null ? years.labels.indexOf(years.partial) : null
  return (
    <BarChart
      labels={years.labels}
      values={years.values}
      partial={partialIdx >= 0 ? partialIdx : null}
      titleFmt={(l, v) => `${l}: ${v.toLocaleString()} breaks${l === years.partial ? ' (partial year)' : ''}`}
    />
  )
}

export function MonthsChart({ months }) {
  const total = months.values.reduce((a, b) => a + b, 0) || 1
  return (
    <BarChart
      labels={MONTHS}
      values={months.values}
      highlight={months.winter}
      titleFmt={(l, v) => `${l}: ${v.toLocaleString()} breaks (${Math.round((v / total) * 100)}%)`}
    />
  )
}

const CLS = { best: 'c1', other: 'c2', baseline: 'c3' }
const LEG = { best: 'var(--accent)', other: '#d6d6d6', baseline: '#777' }

export function CaptureChart({ capture }) {
  const W = 1000, H = 340, padL = 44, padB = 34, padT = 12, padR = 12
  const pw = W - padL - padR, ph = H - padB - padT
  const X = v => padL + pw * v
  const Y = v => padT + ph * (1 - v)
  const xs = capture.x

  return (
    <>
      <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img">
        {[0, 0.25, 0.5, 0.75, 1].map(t => (
          <g key={t}>
            <line x1={padL} x2={W - padR} y1={Y(t)} y2={Y(t)} className="grid" />
            <text x={padL - 6} y={Y(t) + 4} className="tick" textAnchor="end">{t * 100}%</text>
            <text x={X(t)} y={H - 16} className="tick" textAnchor="middle">{t * 100}%</text>
          </g>
        ))}
        <text x={padL + pw / 2} y={H - 2} className="tick" textAnchor="middle">share of cells inspected (highest risk first)</text>
        <line x1={X(0.1)} x2={X(0.1)} y1={padT} y2={padT + ph} className="ref" />
        <line x1={X(0)} y1={Y(0)} x2={X(1)} y2={Y(1)} className="ref" />
        {capture.series.map(s => (
          <polyline key={s.name} className={`line ${CLS[s.kind]}`}
            points={xs.map((x, i) => `${X(x).toFixed(1)},${Y(s.y[i]).toFixed(1)}`).join(' ')}>
            <title>{s.name}</title>
          </polyline>
        ))}
        {xs.slice(1).map((x, k) => (
          <rect key={k} x={X(xs[k])} y={padT} width={pw / (xs.length - 1)} height={ph} fill="transparent">
            <title>
              {`Top ${(x * 100).toFixed(0)}% of cells → ` +
                capture.series.map(s => `${s.name}: ${(s.y[k + 1] * 100).toFixed(0)}% of breaks`).join('; ')}
            </title>
          </rect>
        ))}
      </svg>
      <div className="leg">
        {capture.series.map(s => (
          <span key={s.name}><i style={{ background: LEG[s.kind] }} />{s.name}</span>
        ))}
      </div>
    </>
  )
}
