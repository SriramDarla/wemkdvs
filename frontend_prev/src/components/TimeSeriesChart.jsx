import React, { useState } from 'react'

const COLORS = ['#c8a46e', '#79c0ff', '#3fb950', '#d29922', '#f85149']

/** Interactive SVG multi-series time-series chart with hover crosshair and tooltip. */
export default function TimeSeriesChart({
  series = [],
  labels = [],
  unit = '',
  height = 230,
  band = null,
}) {
  const [hoverIdx, setHoverIdx] = useState(null)

  if (!series.length || !series[0]?.values?.length) {
    return <div className="empty-state">No time-series points available.</div>
  }

  const W = 760
  const H = height
  const pad = { top: 16, right: 18, bottom: 28, left: 54 }
  const cw = W - pad.left - pad.right
  const ch = H - pad.top - pad.bottom
  const nPts = series[0].values.length

  const allVals = series.flatMap((s) => s.values).filter((v) => Number.isFinite(v))
  if (band) {
    band.low.forEach((v) => Number.isFinite(v) && allVals.push(v))
    band.high.forEach((v) => Number.isFinite(v) && allVals.push(v))
  }
  const minV = Math.min(...allVals)
  const maxV = Math.max(...allVals)
  const span = maxV - minV || 1

  const xOf = (i, len) => pad.left + (len <= 1 ? 0 : (i / (len - 1)) * cw)
  const yOf = (v) => pad.top + ch - ((v - minV) / span) * ch

  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => ({
    y: pad.top + ch * (1 - t),
    val: (minV + span * t).toFixed(span < 10 ? 2 : 1),
  }))

  let bandPath = ''
  if (band && band.low.length === band.high.length && band.low.length > 1) {
    const topPts = band.high.map((v, i) => `${xOf(i, band.high.length)},${yOf(v)}`)
    const botPts = [...band.low].reverse().map((v, i) => `${xOf(band.low.length - 1 - i, band.low.length)},${yOf(v)}`)
    bandPath = `M ${topPts.join(' L ')} L ${botPts.join(' L ')} Z`
  }

  function handleMouseMove(e) {
    const rect = e.currentTarget.getBoundingClientRect()
    const relX = ((e.clientX - rect.left) / rect.width) * W
    const clamped = Math.max(pad.left, Math.min(W - pad.right, relX))
    const idx = Math.round(((clamped - pad.left) / cw) * (nPts - 1))
    setHoverIdx(Math.max(0, Math.min(nPts - 1, idx)))
  }

  const hoverX = hoverIdx != null ? xOf(hoverIdx, nPts) : null

  return (
    <div style={{ position: 'relative' }}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        style={{ inlineSize: '100%', blockSize: 'auto', display: 'block', cursor: 'crosshair' }}
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setHoverIdx(null)}
        role="img"
        aria-label="Interactive hydraulic time series chart"
      >
        {ticks.map((t, i) => (
          <g key={i}>
            <line x1={pad.left} x2={W - pad.right} y1={t.y} y2={t.y} stroke="var(--line)" strokeWidth="1" />
            <text x={pad.left - 8} y={t.y + 3.5} textAnchor="end" fill="var(--dim)" fontSize="10" fontFamily="var(--mono)">
              {t.val}
            </text>
          </g>
        ))}

        {bandPath && <path d={bandPath} fill="var(--accent-soft)" stroke="none" />}

        {series.map((s, si) => {
          const pts = s.values
            .map((v, i) => (Number.isFinite(v) ? `${xOf(i, s.values.length)},${yOf(v)}` : null))
            .filter(Boolean)
            .join(' ')
          const color = s.color || COLORS[si % COLORS.length]
          return (
            <polyline
              key={s.name}
              fill="none"
              stroke={color}
              strokeWidth={s.dashed ? 1.5 : 1.75}
              strokeDasharray={s.dashed ? '5 4' : undefined}
              points={pts}
            />
          )
        })}

        {hoverIdx != null && hoverX != null && (
          <g>
            <line x1={hoverX} x2={hoverX} y1={pad.top} y2={H - pad.bottom} stroke="var(--line-strong)" strokeWidth="1" strokeDasharray="3 3" />
            {series.map((s, si) => {
              const v = s.values[hoverIdx]
              if (!Number.isFinite(v)) return null
              const color = s.color || COLORS[si % COLORS.length]
              return <circle key={s.name} cx={hoverX} cy={yOf(v)} r="3.5" fill={color} stroke="var(--bg)" strokeWidth="1.5" />
            })}
          </g>
        )}

        {labels.length > 1 && (
          <>
            <text x={pad.left} y={H - 6} fill="var(--dim)" fontSize="10" fontFamily="var(--mono)">
              {labels[0]}
            </text>
            {labels.length > 4 && (
              <text x={pad.left + cw / 2} y={H - 6} textAnchor="middle" fill="var(--dim)" fontSize="10" fontFamily="var(--mono)">
                {labels[Math.floor(labels.length / 2)]}
              </text>
            )}
            <text x={W - pad.right} y={H - 6} textAnchor="end" fill="var(--dim)" fontSize="10" fontFamily="var(--mono)">
              {labels[labels.length - 1]}
            </text>
          </>
        )}
      </svg>

      {hoverIdx != null && (
        <div
          className="mono"
          style={{
            marginBlockStart: 8,
            padding: '6px 10px',
            border: '1px solid var(--line-strong)',
            background: 'var(--panel)',
            borderRadius: 2,
            display: 'flex',
            flexWrap: 'wrap',
            gap: 14,
            fontSize: 11,
          }}
        >
          <span className="muted">{labels[hoverIdx] || `Step ${hoverIdx}`}</span>
          {series.map((s, si) => {
            const v = s.values[hoverIdx]
            const color = s.color || COLORS[si % COLORS.length]
            return (
              <span key={s.name} style={{ color }}>
                {s.name}: <b>{Number.isFinite(v) ? v.toFixed(2) : '—'}</b>{unit ? ` ${unit}` : ''}
              </span>
            )
          })}
        </div>
      )}

      <div className="toolbar" style={{ marginBlockStart: 8, fontSize: 11.5, gap: 14 }}>
        {series.map((s, si) => {
          const color = s.color || COLORS[si % COLORS.length]
          return (
            <span key={s.name} className="mono muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <span
                style={{
                  inlineSize: 14,
                  blockSize: 0,
                  borderTop: `2px ${s.dashed ? 'dashed' : 'solid'} ${color}`,
                  display: 'inline-block',
                }}
              />
              {s.name}{unit ? ` (${unit})` : ''}{s.dashed ? ' · simulated' : ''}
            </span>
          )
        })}
      </div>
    </div>
  )
}
