import React, { useState } from 'react'
import { fmt, pct, riskPct, topPct, levelOf, interp, downloadCsv } from '../lib/format.js'
import { geocode } from '../lib/api.js'

/* ---------------- Check ---------------- */
export function CheckPanel({ data, selected, onSelect, onSave, onGoReport }) {
  const N = data.cells.length
  const [q, setQ] = useState('')
  const [msg, setMsg] = useState('')

  async function search(e) {
    e.preventDefault()
    if (!q.trim()) return
    setMsg('Searching…')
    try {
      const hit = await geocode(q.trim(), data.city)
      if (!hit) { setMsg('No match. Try a street name, or click the map.'); return }
      onSelect(hit.lat, hit.lng, hit.label, 16)
      setMsg('')
    } catch {
      setMsg("Search isn't available right now. Click the map instead.")
    }
  }

  return (
    <>
      <h3>How risky is this spot?</h3>
      <p className="hint">Search an address, or click anywhere on the map.</p>
      <form className="search" onSubmit={search}>
        <label className="sr" htmlFor="q">Address</label>
        <input type="text" id="q" value={q} onChange={e => setQ(e.target.value)} placeholder="e.g. 401 N Morton St" autoComplete="off" />
        <button className="btn" type="submit">Go</button>
      </form>
      <p className="note" style={{ marginTop: 8 }}>{msg}</p>
      <div style={{ marginTop: 16 }}>
        {selected
          ? <Result data={data} N={N} s={selected} onSave={onSave} onGoReport={onGoReport} />
          : <div className="empty">No spot selected yet.<br />Click a block on the map to begin.</div>}
      </div>
    </>
  )
}

function Result({ data, N, s, onSave, onGoReport }) {
  const c = s.cell
  const [lv, lt] = levelOf(c, N)
  const actions = (
    <div className="actions">
      <button className="btn small" onClick={onSave}>Save spot</button>
      <button className="btn ghost small" onClick={onGoReport}>Report a leak here</button>
    </div>
  )
  if (!c) {
    return (
      <div className="result">
        <div className="top">
          <div className="mono muted" style={{ marginBottom: 10 }}>{s.label}</div>
          <div className="big">n/a</div>
          <div className="level none"><i />{lt}</div>
        </div>
        <div className="why">No breaks have been recorded in or around this block, so the model has nothing to rank it on. That usually means low risk, but it isn't a guarantee.</div>
        {actions}
      </div>
    )
  }
  const better = 1 - (c.r - 1) / N
  const why = []
  if (c.l > 0) why.push(`${c.l} break${c.l > 1 ? 's' : ''} here last year`)
  if (c.h > 0) why.push(`${c.h} recorded break${c.h > 1 ? 's' : ''} in this block overall`)
  if (c.n > 0) why.push(`${c.n} in the surrounding blocks over the past 3 years`)
  return (
    <div className="result">
      <div className="top">
        <div className="mono muted" style={{ marginBottom: 10 }}>{s.label}</div>
        <div className="big">{riskPct(c.p)}<small>chance of a break in {data.fyear}</small></div>
        <div className={`level ${lv}`}><i />{lt}</div>
        <div className="pbar"><span style={{ width: `${better * 100}%` }} /></div>
        <div style={{ fontSize: 13, color: 'var(--muted)' }}>In the top {topPct(c, N)} of blocks · rank {fmt(c.r)} of {fmt(N)}</div>
      </div>
      <div className="kv">
        <div><b>{c.h}</b><span>all-time breaks</span></div>
        <div><b>{c.l}</b><span>last year</span></div>
        <div><b>{c.n}</b><span>nearby, 3 yrs</span></div>
      </div>
      <div className="why">{why.length ? 'Why: ' + why.join('; ') + '.' : 'No breaks in this exact block yet. The risk comes from nearby history.'}</div>
      {actions}
    </div>
  )
}

/* ---------------- Report ---------------- */
const TYPES = ['Water on road or pavement', 'Low water pressure', 'No water', 'Discoloured water', 'Sinkhole or wet patch', 'Other']
const SEVS = ['Trickle', 'Steady flow', 'Gushing']

export function ReportPanel({ data, selected, reports, setReports, onFocus, toast }) {
  const N = data.cells.length
  const [type, setType] = useState(TYPES[0])
  const [sev, setSev] = useState('Steady flow')
  const [note, setNote] = useState('')

  function submit(e) {
    e.preventDefault()
    if (!selected) return
    setReports(r => [{
      id: Date.now(), when: new Date().toISOString(), lat: selected.lat, lng: selected.lng, where: selected.label,
      type, severity: sev, note: note.trim(), risk: selected.cell ? +selected.cell.p.toFixed(3) : null
    }, ...r])
    setNote('')
    toast('Report saved')
  }

  return (
    <>
      <h3>Report a leak</h3>
      <p className="hint">Click the map where you saw it, then fill this in.</p>
      {selected
        ? <div className="item" style={{ cursor: 'default', marginBottom: 16 }}><div><b>{selected.label}</b>
            <div className="meta">{selected.cell ? levelOf(selected.cell, N)[1] : 'No break history nearby'}</div></div></div>
        : <div className="empty" style={{ marginBottom: 16 }}>No location picked. Click the map.</div>}
      <form onSubmit={submit}>
        <div className="field"><span className="mono">What did you see?</span>
          <select value={type} onChange={e => setType(e.target.value)}>{TYPES.map(t => <option key={t}>{t}</option>)}</select></div>
        <div className="field"><span className="mono">How much water?</span>
          <div className="chips">
            {SEVS.map(s => <button type="button" key={s} className="chip" aria-pressed={sev === s} onClick={() => setSev(s)}>{s}</button>)}
          </div></div>
        <div className="field"><span className="mono">Notes (optional)</span>
          <textarea value={note} onChange={e => setNote(e.target.value)} placeholder="Near the bus stop, started this morning…" /></div>
        <button className="btn" type="submit" disabled={!selected}>Submit report</button>
      </form>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 28 }}>
        <span className="mono muted">Your reports</span>
        <button className="btn ghost small" onClick={() => { if (!downloadCsv(reports, 'leak_reports.csv')) toast('Nothing to export') }}>Export CSV</button>
      </div>
      <div className="list">
        {reports.length ? reports.map(r => (
          <div className="item" key={r.id} onClick={() => onFocus(r.lat, r.lng, 17)}>
            <div><b>{r.type}</b>
              <div className="meta">{r.severity} · {new Date(r.when).toLocaleDateString()} · {r.where}</div>
              {r.note && <div className="meta">“{r.note}”</div>}</div>
            <button className="x" aria-label="Delete" onClick={e => { e.stopPropagation(); setReports(l => l.filter(x => x.id !== r.id)) }}>×</button>
          </div>
        )) : <div className="empty">No reports yet.</div>}
      </div>
      <p className="note">Prototype: reports are saved in this browser only and are not sent to the utility. For a burst main, call your water utility's emergency line.</p>
    </>
  )
}

/* ---------------- Plan ---------------- */
export function PlanPanel({ data, planPct, setPlanPct, onPick }) {
  const K = data.kpi, N = data.cells.length
  const p = planPct / 100, k = Math.max(1, Math.round(p * N))
  const m = interp(data.curve.x, data.curve.best, p)
  const b = interp(data.curve.x, data.curve.base, p)

  function download() {
    downloadCsv(data.cells.slice(0, k).map(c => ({
      rank: c.r, lat: ((c.b[0][0] + c.b[1][0]) / 2).toFixed(6), lon: ((c.b[0][1] + c.b[1][1]) / 2).toFixed(6),
      risk: c.p, past_breaks: c.h, breaks_last_year: c.l, nearby_breaks_3yr: c.n
    })), `inspection_list_top${planPct}pct.csv`)
  }

  return (
    <>
      <h3>Plan inspections</h3>
      <p className="hint">How much of the city can your crews survey next year? Blocks are picked highest-risk first.</p>
      <label className="field"><span className="mono">Crew capacity: <b style={{ color: 'var(--text)' }}>{planPct}%</b> of blocks ({fmt(k)} blocks)</span>
        <input type="range" min="1" max="50" value={planPct} onChange={e => setPlanPct(+e.target.value)} /></label>
      <div className="planout">
        <div><b className="acc">{pct(m)}</b><span>of breaks caught with Pipewatch</span></div>
        <div><b>{pct(b)}</b><span>with the simple rule “{K.base_name}”</span></div>
      </div>
      <p className="hint" style={{ marginBottom: 16 }}>
        Based on how each method did on {K.test_year}, a year the model never saw.{' '}
        {m - b >= 0.005 ? `Pipewatch finds about ${Math.round((m - b) * K.per_year)} more breaks a year at this capacity.` : 'At this capacity the two are about even.'}
      </p>
      <button className="btn" onClick={download}>Download inspection list (CSV)</button>
      <div className="list" style={{ marginTop: 20 }}>
        {data.cells.slice(0, 8).map(c => (
          <div className="item" key={c.r} onClick={() => onPick((c.b[0][0] + c.b[1][0]) / 2, (c.b[0][1] + c.b[1][1]) / 2)}>
            <div><b>#{c.r} · {riskPct(c.p)}</b><div className="meta">{c.h} past breaks · {c.l} last year</div></div>
            <span className="mono muted">Go →</span>
          </div>
        ))}
        <p className="note">Showing the top 8. The CSV has all {fmt(k)}.</p>
      </div>
    </>
  )
}

/* ---------------- Saved ---------------- */
export function SavedPanel({ data, saved, setSaved, cellAt, onOpen }) {
  const N = data.cells.length
  return (
    <>
      <h3>Saved spots</h3>
      <p className="hint">Places you're keeping an eye on, like home or a site. Saved in this browser.</p>
      <div className="list">
        {saved.length ? saved.map((x, i) => {
          const c = cellAt(x.lat, x.lng), [, lt] = levelOf(c, N)
          return (
            <div className="item" key={i} onClick={() => onOpen(x)}>
              <div><b>{x.name}</b><div className="meta">{c ? riskPct(c.p) + ' · ' : ''}{lt}</div></div>
              <button className="x" aria-label="Remove" onClick={e => { e.stopPropagation(); setSaved(l => l.filter((_, j) => j !== i)) }}>×</button>
            </div>
          )
        }) : <div className="empty">Nothing saved yet. Check a spot and press “Save spot”.</div>}
      </div>
    </>
  )
}
