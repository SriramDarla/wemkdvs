import React, { useEffect, useState } from 'react'
import { Plus, PlayCircle } from 'lucide-react'
import { createIncident, fetchIncidents, runInference, updateIncident } from '../lib/api.js'

const STATUSES = ['new', 'investigating', 'confirmed', 'dismissed', 'resolved']

export default function IncidentsView() {
  const [incidents, setIncidents] = useState([])
  const [selectedId, setSelectedId] = useState(null)
  const [statusFilter, setStatusFilter] = useState('all')
  const [rowIdx, setRowIdx] = useState(500)
  const [title, setTitle] = useState('')
  const [assetId, setAssetId] = useState('p257')
  const [noteDraft, setNoteDraft] = useState('')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    fetchIncidents()
      .then((list) => {
        setIncidents(list)
        if (list.length) setSelectedId(list[0].id)
      })
      .catch((e) => setError(e.message))
  }, [])

  const filtered = statusFilter === 'all' ? incidents : incidents.filter((i) => i.status === statusFilter)
  const active = incidents.find((i) => i.id === selectedId) || filtered[0] || null

  async function handleCreateManual(e) {
    e.preventDefault()
    if (!title.trim()) return
    setBusy(true)
    try {
      const created = await createIncident({
        title: title.trim(),
        asset_id: assetId.trim() || 'p257',
        asset_kind: 'pipe',
        detection_type: 'operator_report',
        severity: 'medium',
        provenance: 'derived',
        notes: 'Logged manually by operator.',
      })
      setIncidents((prev) => [created, ...prev])
      setSelectedId(created.id)
      setTitle('')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function handleGenerateFromInference() {
    setBusy(true)
    try {
      const res = await runInference('test_2019', Number(rowIdx), 5)
      const topPipe = res.localization?.candidates?.[0]?.pipe_id || 'unknown'
      const prob = res.prediction?.high_leak_alert?.probability ?? 0
      const created = await createIncident({
        title: `Model suspicion near ${topPipe} (${res.prediction.timestamp})`,
        asset_id: topPipe,
        asset_kind: 'pipe',
        detection_type: 'model_suspicion',
        severity: prob >= 0.8 ? 'high' : prob >= 0.5 ? 'medium' : 'low',
        confidence: prob,
        model_version: res.prediction.model_version,
        provenance: 'derived',
        evidence_json: JSON.stringify(res, null, 2),
        notes: `Generated from ML inference at test_2019 row ${rowIdx}.`,
      })
      setIncidents((prev) => [created, ...prev])
      setSelectedId(created.id)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function handleStatusChange(nextStatus) {
    if (!active) return
    const updated = await updateIncident(active.id, { status: nextStatus, notes: noteDraft || active.notes })
    setIncidents((prev) => prev.map((x) => (x.id === active.id ? updated : x)))
    setNoteDraft('')
  }

  const history = active?.status_history_json ? JSON.parse(active.status_history_json) : []

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Incident Investigation &amp; Workflow</h1>
          <p>
            Track model-generated suspicions separately from operator-confirmed leaks. Update investigation status, inspect supporting evidence, and record notes.
          </p>
        </div>
        <div className="toolbar">
          <input
            type="number"
            aria-label="SCADA row index for inference"
            className="input"
            value={rowIdx}
            min={0}
            max={105119}
            onChange={(e) => setRowIdx(e.target.value)}
            style={{ inlineSize: 110 }}
          />
          <button type="button" className="btn primary" disabled={busy} onClick={handleGenerateFromInference}>
            <PlayCircle size={15} /> Create from ML Inference
          </button>
        </div>
      </div>

      {error && <div className="error-state" style={{ marginBlockEnd: 16 }}>{error}</div>}

      <div className="panel" style={{ marginBlockEnd: 16 }}>
        <form onSubmit={handleCreateManual} className="toolbar" style={{ justifyContent: 'space-between' }}>
          <div className="toolbar" style={{ flex: 1 }}>
            <input
              type="text"
              className="input"
              placeholder="New operator incident title…"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              style={{ flex: 1, minInlineSize: 220 }}
            />
            <input
              type="text"
              className="input"
              placeholder="Asset ID"
              value={assetId}
              onChange={(e) => setAssetId(e.target.value)}
              style={{ inlineSize: 110 }}
            />
            <button type="submit" className="btn" disabled={busy}>
              <Plus size={14} /> Log Incident
            </button>
          </div>
          <select aria-label="Filter by status" className="select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="all">All Statuses ({incidents.length})</option>
            {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </form>
      </div>

      <div className="grid-explorer">
        <div className="panel">
          <div className="panel-header">
            <div className="panel-title">Incident Queue</div>
            <span className="mono muted">{filtered.length} shown</span>
          </div>
          {!filtered.length ? (
            <div className="empty-state">No incidents match this filter. Create one manually or run ML inference above.</div>
          ) : (
            <div className="table-wrapper">
              <table className="data-table">
                <thead>
                  <tr><th>ID</th><th>Title</th><th>Asset</th><th>Status</th><th>Origin</th><th>Confidence</th></tr>
                </thead>
                <tbody>
                  {filtered.map((inc) => (
                    <tr
                      key={inc.id}
                      onClick={() => setSelectedId(inc.id)}
                      style={{ cursor: 'pointer', background: active?.id === inc.id ? 'var(--panel-hover)' : undefined }}
                    >
                      <td className="mono">#{inc.id}</td>
                      <td>{inc.title}</td>
                      <td className="mono">{inc.asset_id}</td>
                      <td><span className={`badge ${inc.status === 'confirmed' ? 'danger' : inc.status === 'resolved' ? 'ok' : 'warn'}`}>{inc.status}</span></td>
                      <td className="mono">{inc.detection_type}</td>
                      <td className="mono">{inc.confidence != null ? `${(inc.confidence * 100).toFixed(1)}%` : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <aside className="panel">
          <div className="panel-header">
            <div className="panel-title">Incident Detail</div>
            {active && <span className="badge info">#{active.id}</span>}
          </div>
          {!active ? (
            <div className="empty-state">Select an incident to review evidence and update status.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <div style={{ fontWeight: 600, fontSize: 15 }}>{active.title}</div>
                <div className="mono muted" style={{ marginBlockStart: 4 }}>
                  Asset: {active.asset_id} ({active.asset_kind}) · Origin: {active.detection_type}
                </div>
                {active.model_version && (
                  <div className="mono muted">Model: {active.model_version} · Confidence: {active.confidence != null ? `${(active.confidence * 100).toFixed(1)}%` : 'n/a'}</div>
                )}
              </div>

              <div>
                <label className="mono muted" style={{ display: 'block', marginBottom: 4 }}>Investigation Notes</label>
                <textarea
                  className="textarea"
                  rows={3}
                  style={{ inlineSize: '100%' }}
                  placeholder={active.notes || 'Add field notes…'}
                  value={noteDraft}
                  onChange={(e) => setNoteDraft(e.target.value)}
                />
              </div>

              <div>
                <div className="mono muted" style={{ marginBottom: 6 }}>Transition Status</div>
                <div className="toolbar">
                  {STATUSES.map((s) => (
                    <button
                      key={s}
                      type="button"
                      className={`btn ${active.status === s ? 'primary' : ''}`}
                      style={{ padding: '5px 10px', fontSize: 12 }}
                      onClick={() => handleStatusChange(s)}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mono muted" style={{ marginBottom: 4 }}>Status History</div>
                {history.length ? (
                  history.map((h, i) => (
                    <div key={i} className="mono" style={{ fontSize: 11, padding: '3px 0', borderBottom: '1px solid var(--line)' }}>
                      [{h.status}] {h.timestamp.slice(0, 19)} {h.note ? `— ${h.note}` : ''}
                    </div>
                  ))
                ) : (
                  <div className="muted" style={{ fontSize: 12 }}>No transitions logged.</div>
                )}
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  )
}
