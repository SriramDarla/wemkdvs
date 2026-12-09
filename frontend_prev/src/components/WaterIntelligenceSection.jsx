import React, { useEffect, useState } from 'react'
import {
  createIncident,
  fetchEvaluation,
  fetchForecasts,
  fetchIncidents,
  fetchOverview,
  fetchSimulations,
  runInference,
  updateIncidentStatus,
} from '../lib/api.js'

export default function WaterIntelligenceSection() {
  const [overview, setOverview] = useState(null)
  const [sims, setSims] = useState([])
  const [forecasts, setForecasts] = useState(null)
  const [evaluation, setEvaluation] = useState(null)
  const [incidents, setIncidents] = useState([])
  const [rowIndex, setRowIndex] = useState(1000)
  const [split, setSplit] = useState('test_2019')
  const [prediction, setPrediction] = useState(null)
  const [backendError, setBackendError] = useState(null)
  const [loadingPred, setLoadingPred] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [newAsset, setNewAsset] = useState('p257')

  useEffect(() => {
    Promise.all([
      fetchOverview(),
      fetchSimulations(),
      fetchForecasts(),
      fetchEvaluation(),
      fetchIncidents(),
    ])
      .then(([ov, simRes, fc, ev, inc]) => {
        setOverview(ov)
        setSims(simRes.scenarios || [])
        setForecasts(fc)
        setEvaluation(ev)
        setIncidents(inc)
      })
      .catch((e) => setBackendError(e.message))
  }, [])

  async function handlePredict(e) {
    e.preventDefault()
    setLoadingPred(true)
    try {
      const res = await runInference(split, Number(rowIndex), 5)
      setPrediction(res)
    } catch (err) {
      setBackendError(err.message)
    } finally {
      setLoadingPred(false)
    }
  }

  async function handleCreateIncident(e) {
    e.preventDefault()
    if (!newTitle.trim()) return
    try {
      const created = await createIncident({
        title: newTitle.trim(),
        asset_id: newAsset.trim() || 'p257',
        asset_kind: 'pipe',
        severity: 'medium',
        provenance: 'derived',
      })
      setIncidents((prev) => [created, ...prev])
      setNewTitle('')
    } catch (err) {
      setBackendError(err.message)
    }
  }

  async function handleToggleStatus(inc) {
    const nextStatus = inc.status === 'open' ? 'resolved' : 'open'
    try {
      const updated = await updateIncidentStatus(inc.id, nextStatus)
      setIncidents((prev) => prev.map((x) => (x.id === inc.id ? updated : x)))
    } catch (err) {
      setBackendError(err.message)
    }
  }

  return (
    <section id="ltown-intelligence" style={{ padding: '48px 0', borderTop: '1px solid rgba(255,255,255,0.1)' }}>
      <div className="wrap">
        <div className="shead">
          <div className="mono muted">02 / L-TOWN Platform</div>
          <div>
            <h2>Water Intelligence Backend</h2>
            <p>
              Connected to FastAPI backend serving BattLeDIM L-Town benchmark telemetry (<code>provenance: benchmark</code>),
              WNTR hydraulic simulations (<code>provenance: simulated</code>), and ML inference (<code>provenance: derived</code>).
            </p>
          </div>
        </div>

        {backendError && (
          <div className="mono" style={{ padding: '12px 16px', marginBottom: 16, border: '1px solid #f59e0b', borderRadius: 6 }}>
            Backend API unavailable ({backendError}). Start FastAPI with <code>uvicorn backend.app.main:app --port 8000</code>.
          </div>
        )}

        {overview && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16, marginBottom: 24 }}>
            <div style={{ padding: 16, border: '1px solid rgba(255,255,255,0.12)', borderRadius: 8 }}>
              <div className="mono muted">BENCHMARK NETWORK</div>
              <div style={{ fontSize: 20, fontWeight: 600, marginTop: 4 }}>
                {overview.network.summary.total_nodes} nodes / {overview.network.summary.total_links} links
              </div>
              <div className="mono muted" style={{ fontSize: 12, marginTop: 4 }}>{overview.sensors.mapped_sensors} mapped sensors</div>
            </div>
            <div style={{ padding: 16, border: '1px solid rgba(255,255,255,0.12)', borderRadius: 8 }}>
              <div className="mono muted">ML MODELS</div>
              <div style={{ fontSize: 20, fontWeight: 600, marginTop: 4 }}>
                ROC-AUC {overview.models.high_leak_roc_auc.toFixed(3)}
              </div>
              <div className="mono muted" style={{ fontSize: 12, marginTop: 4 }}>
                Ridge MAE {overview.models.severity_ridge_mae_m3h} m3/h
              </div>
            </div>
            <div style={{ padding: 16, border: '1px solid rgba(255,255,255,0.12)', borderRadius: 8 }}>
              <div className="mono muted">WNTR SIMULATIONS</div>
              <div style={{ fontSize: 20, fontWeight: 600, marginTop: 4 }}>{overview.simulations.scenario_count} scenarios</div>
              <div className="mono muted" style={{ fontSize: 12, marginTop: 4 }}>provenance: simulated</div>
            </div>
            <div style={{ padding: 16, border: '1px solid rgba(255,255,255,0.12)', borderRadius: 8 }}>
              <div className="mono muted">OPEN INCIDENTS</div>
              <div style={{ fontSize: 20, fontWeight: 600, marginTop: 4 }}>{overview.open_incidents}</div>
              <div className="mono muted" style={{ fontSize: 12, marginTop: 4 }}>SQLAlchemy persisted</div>
            </div>
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 20 }}>
          <div style={{ padding: 18, border: '1px solid rgba(255,255,255,0.12)', borderRadius: 8 }}>
            <h3 style={{ marginTop: 0 }}>Live ML Inference &amp; Localization</h3>
            <form onSubmit={handlePredict} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
              <select value={split} onChange={(e) => setSplit(e.target.value)} style={{ padding: '6px 8px' }}>
                <option value="test_2019">test_2019 (benchmark)</option>
                <option value="train_2018">train_2018 (benchmark)</option>
              </select>
              <input
                type="number"
                min={0}
                max={105119}
                value={rowIndex}
                onChange={(e) => setRowIndex(e.target.value)}
                style={{ width: 110, padding: '6px 8px' }}
              />
              <button type="submit" disabled={loadingPred} style={{ padding: '6px 12px', cursor: 'pointer' }}>
                {loadingPred ? 'Running…' : 'Run Predict'}
              </button>
            </form>
            {prediction && (
              <div className="mono" style={{ fontSize: 13, lineHeight: 1.6 }}>
                <div>Timestamp: <b>{prediction.prediction.timestamp}</b></div>
                <div>Anomaly: <b>{String(prediction.prediction.anomaly.is_anomaly)}</b> (score {prediction.prediction.anomaly.anomaly_score})</div>
                <div>High-Leak Alert (&ge;30 m3/h): <b>{String(prediction.prediction.high_leak_alert.classification)}</b> (p={prediction.prediction.high_leak_alert.probability})</div>
                <div>Benchmark Ground Truth: <b>{prediction.ground_truth_benchmark.total_leak_m3h.toFixed(2)} m3/h</b> ({prediction.ground_truth_benchmark.active_leak_count} active leaks)</div>
                <div style={{ marginTop: 6 }}>Top Candidate Pipes: {prediction.localization.candidates.map((c) => `#${c.rank} ${c.pipe_id}`).join(', ')}</div>
              </div>
            )}
          </div>

          <div style={{ padding: 18, border: '1px solid rgba(255,255,255,0.12)', borderRadius: 8 }}>
            <h3 style={{ marginTop: 0 }}>Operator Incidents (Backend DB)</h3>
            <form onSubmit={handleCreateIncident} style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
              <input
                type="text"
                placeholder="Incident title…"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                style={{ flex: 1, padding: '6px 8px' }}
              />
              <input
                type="text"
                placeholder="Pipe"
                value={newAsset}
                onChange={(e) => setNewAsset(e.target.value)}
                style={{ width: 80, padding: '6px 8px' }}
              />
              <button type="submit" style={{ padding: '6px 12px', cursor: 'pointer' }}>Create</button>
            </form>
            <div style={{ maxHeight: 180, overflowY: 'auto' }}>
              {incidents.length === 0 ? (
                <div className="mono muted" style={{ fontSize: 13 }}>No incidents recorded yet.</div>
              ) : (
                incidents.map((inc) => (
                  <div key={inc.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 0', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
                    <span className="mono" style={{ fontSize: 13 }}>#{inc.id} [{inc.status}] {inc.title} ({inc.asset_id})</span>
                    <button type="button" onClick={() => handleToggleStatus(inc)} style={{ padding: '2px 8px', fontSize: 12, cursor: 'pointer' }}>
                      Toggle
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {forecasts && evaluation && sims.length > 0 && (
          <div style={{ marginTop: 20, padding: 18, border: '1px solid rgba(255,255,255,0.12)', borderRadius: 8 }}>
            <h3 style={{ marginTop: 0 }}>Multi-Horizon Forecasts &amp; WNTR Scenarios</h3>
            <div className="mono" style={{ fontSize: 13, lineHeight: 1.6 }}>
              <div>
                Pressure Mean R²: 15m=<b>{forecasts.horizons.pressure_mean['15min'].test_r2}</b>,
                1h=<b>{forecasts.horizons.pressure_mean['1hour'].test_r2}</b>,
                6h=<b>{forecasts.horizons.pressure_mean['6hour'].test_r2}</b>
              </div>
              <div>
                Simulated Scenarios ({sims.length}): {sims.map((s) => s.scenario_id).join(', ')}
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
