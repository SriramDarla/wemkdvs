import React from 'react'
import { fmt, pct } from '../lib/format.js'
import { CaptureChart, YearsChart, MonthsChart } from './charts.jsx'

const Head = ({ n, label, title, children }) => (
  <div className="shead">
    <div className="mono muted">{n} / {label}</div>
    <div><h2>{title}</h2>{children && <p>{children}</p>}</div>
  </div>
)

export function Process({ data }) {
  const K = data.kpi, N = data.cells.length
  return (
    <section id="process"><div className="wrap">
      <Head n="02" label="Process" title="From break records to a forecast.">No sensors needed. Just the city's own history of where and when mains have failed.</Head>
      <div className="steps">
        <div className="step"><div className="mono">00 / Collect</div><h4>Break records</h4><p>{fmt(K.n)} reported water-main breaks from {data.source}, each with a date and a location.</p></div>
        <div className="step"><div className="mono">01 / Grid</div><h4>Split the city</h4><p>The city is cut into {data.cell} m squares. Each square gets a break count for every year.</p></div>
        <div className="step"><div className="mono">02 / Learn</div><h4>Build features</h4><p>For each block and year: breaks in each of the last 3 years, all-time count, years since the last one, and breaks in the 8 neighbouring blocks.</p></div>
        <div className="step"><div className="mono">03 / Test</div><h4>Hold out a year</h4><p>The model trains on {K.train_years} and is scored on {K.test_year}, a year it never saw. The split is by time, never random.</p></div>
        <div className="step"><div className="mono">04 / Forecast</div><h4>Rank every block</h4><p>The best model ({data.best.toLowerCase()}) is retrained on every year and ranks all {fmt(N)} blocks for {data.fyear}.</p></div>
      </div>
    </div></section>
  )
}

export function Evidence({ data }) {
  const K = data.kpi
  const gap = (K.best_cap - K.base_cap) * 100
  const wmax = Math.max(...data.coefs.map(c => Math.abs(c[1])))
  return (
    <section id="evidence"><div className="wrap">
      <Head n="03" label="Evidence" title="Does it actually work?">
        {`Tested on ${K.test_year}: inspecting the riskiest 10% of blocks would have found ${pct(K.best_cap)} of that year's breaks. The simple rule “${K.base_name}” finds ${pct(K.base_cap)}. ` +
          (Math.abs(gap) < 2 ? 'The two are close, so most of the signal is in where breaks have happened before.' : `That is ${gap.toFixed(0)} points better.`)}
      </Head>
      <div className="ev">
        <div><h3>Breaks caught vs. blocks inspected</h3>
          <p className="cap">Inspect blocks in risk order; the line shows the share of that year's breaks you'd have found. Higher is better. The dashed diagonal is random choice.</p>
          <CaptureChart capture={data.capture} /></div>
        <div><h3>All methods</h3>
          <p className="cap">Scored on {K.test_year}. Top 10% is the share of breaks found when inspecting the riskiest 10% of blocks.</p>
          <table><thead><tr><th>Method</th><th>Top 10%</th><th>PR-AUC</th></tr></thead>
            <tbody>{data.metrics.map(m => (
              <tr key={m.model} className={m.model === data.best ? 'best' : ''}><td>{m.model}</td><td>{pct(m.capture_top10)}</td><td>{m.pr_auc.toFixed(3)}</td></tr>
            ))}</tbody></table>
          <p className="cap" style={{ marginTop: 16, marginBottom: 0 }}>{pct(K.base_rate, 1)} of blocks had a break in {K.test_year}. {K.outside} of {fmt(K.test_breaks)} breaks fell where there was no history nearby, and count as missed for every method.</p></div>
      </div>
      <div className="duo">
        <div><h3>Breaks per year</h3><p className="cap">{data.year_note}</p><YearsChart years={data.years} /></div>
        <div><h3>Breaks by month</h3><p className="cap">Winter months highlighted. Cold water and frost put pipes under stress.</p><MonthsChart months={data.months} /></div>
      </div>
      <div className="duo">
        <div><h3>What drives risk</h3><p className="cap">Logistic-regression weights (standardised). A longer bar means a stronger push towards a break.</p>
          <div className="drivers">{data.coefs.map(([l, w]) => (
            <div className="drv" key={l}><span>{l}</span><em>{w > 0 ? '+' : ''}{w.toFixed(2)}</em>
              <div className="b"><span style={{ width: `${(Math.abs(w) / wmax) * 100}%`, ...(w < 0 ? { background: '#777' } : {}) }} /></div></div>
          ))}</div></div>
        <div><h3>Data</h3>
          <p className="cap">Source: {data.source}.<br />Columns used: date = <span className="mono" style={{ textTransform: 'none' }}>{data.date_col}</span>, location = <span className="mono" style={{ textTransform: 'none' }}>{data.loc_col}</span>.<br /><br />{fmt(K.n)} breaks, {K.y0}–{K.y1}. Trained {K.train_years}, tested {K.test_year}, forecast {data.fyear}.</p></div>
      </div>
    </div></section>
  )
}

export function Limits({ data, onGo }) {
  return (
    <section id="limits">
      <div className="wrap">
        <div className="shead"><div className="mono muted">04 / Limits</div><div><h2>What it can't tell you.</h2></div></div>
        <div className="limits">
          <div><div className="mono muted">A</div><h4>Blocks, not pipes</h4><p>Risk is per {data.cell} m block, not per pipe: the open data has no pipe age or material for every main.</p></div>
          <div><div className="mono muted">B</div><h4>Reported breaks only</h4><p>Slow, hidden leaks that never surface aren't in the records, so they can't be learned.</p></div>
          <div><div className="mono muted">C</div><h4>History-blind spots</h4><p>Blocks with no breaks nearby can't be ranked well. Next step: add pipe age, material and winter temperatures.</p></div>
        </div>
      </div>
      <div className="cta"><div className="wrap">
        <h2>Check the street you live on.</h2>
        <a className="btn" href="#app" onClick={() => onGo('check')}>Open the map →</a>
      </div></div>
    </section>
  )
}

export function Footer({ data }) {
  return <footer><div className="wrap"><span>PIPEWATCH / mini project</span><span>{data.city} · data: {data.source}</span></div></footer>
}
