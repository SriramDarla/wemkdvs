import React from 'react'
import { fmt, pct } from '../lib/format.js'

export default function Stats({ data }) {
  const K = data.kpi
  const items = [
    [fmt(K.n), `breaks recorded, ${K.y0}–${K.y1}`],
    [fmt(Math.round(K.per_year)), 'breaks in a typical year'],
    [fmt(K.cells), `blocks of ${data.cell} m monitored`],
    [pct(K.best_cap), `of ${K.test_year} breaks found in the riskiest 10% of blocks`]
  ]
  return (
    <div className="wrap">
      <div className="stats">
        {items.map(([b, s]) => <div className="stat" key={s}><b>{b}</b><span>{s}</span></div>)}
      </div>
    </div>
  )
}
