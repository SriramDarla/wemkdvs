import React, { useEffect, useState } from 'react'
import { Activity, ArrowUpRight, ShieldAlert } from 'lucide-react'
import {
  fetchBenchmarkLeaks,
  fetchIncidents,
  fetchOverview,
  fetchSensors,
  fetchSimulationDetail,
  fetchTelemetry,
  fetchTopology,
  runInference,
} from '../lib/api.js'
import NetworkSchematic from '../components/NetworkSchematic.jsx'
import TimeSeriesChart from '../components/TimeSeriesChart.jsx'

const PRESSURE_OPTIONS = ['n1', 'n4', 'n31', 'n54', 'n105', 'n506', 'n740']

export default function OverviewView({ onNavigate, settings }) {
  const split = settings?.defaultSplit || 'test_2019'
  const [overview, setOverview] = useState(null)
  const [topology, setTopology] = useState(null)
  const [sensors, setSensors] = useState([])
  const [incidents, setIncidents] = useState([])
  const [leaks, setLeaks] = useState([])
  const [inference, setInference] = useState(null)

  // Hydraulic Trends interactive controls
  const [stride, setStride] = useState(12) // 1 = 8h, 12 = 4d, 72 = 24d
  const [selectedPressures, setSelectedPressures] = useState(['n1', 'n54', 'n506'])
  const [compareSim, setCompareSim] = useState(false)
  const [pressureSlice, setPressureSlice] = useState(null)
  const [flowSlice, setFlowSlice] = useState(null)
  const [simSlice, setSimSlice] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    Promise.all([
      fetchOverview(),
      fetchTopology(),
      fetchSensors(),
      fetchIncidents(),
      fetchBenchmarkLeaks(),
      runInference(split, 100, 5),
    ])
      .then(([ov, topo, sens, inc, lk, inf]) => {
        setOverview(ov)
        setTopology(topo)
        setSensors(sens.sensors || [])
        setIncidents(inc)
        setLeaks(lk.events || [])
        setInference(inf)
      })
      .catch((e) => setError(e.message))
  }, [split])

  useEffect(() => {
    if (!selectedPressures.length) return
    Promise.all([
      fetchTelemetry({ split, category: 'pressures', offset: 0, limit: 48, stride, columns: selectedPressures.join(',') }),
      fetchTelemetry({ split, category: 'flows', offset: 0, limit: 48, stride, columns: 'PUMP_1,p227,p235' }),
    ])
      .then(([pr, fl]) => {
        setPressureSlice(pr)
        setFlowSlice(fl)
      })
      .catch((e) => setError(e.message))
  }, [split, stride, selectedPressures])

  useEffect(() => {
    if (!compareSim) {
      setSimSlice(null)
      return
    }
    fetchSimulationDetail('sim_leak_p461_medium', 48)
      .then(setSimSlice)
      .catch(() => {})
  }, [compareSim])

  if (error) return <div className="error-state">Failed to load Network Operations Overview: {error}</div>
  if (!overview) return <div className="loading-state mono">Loading network operations state…</div>

  const openIncidents = incidents.filter((i) => ['new', 'investigating', 'confirmed'].includes(i.status))
  const suspectedPipes = (inference?.localization?.candidates || []).map((c) => c.pipe_id)
  const benchmarkLeakPipes = leaks.map((l) => l.link_id)

  function togglePressureSensor(id) {
    setSelectedPressures((prev) =>
      prev.includes(id) ? (prev.length > 1 ? prev.filter((c) => c !== id) : prev) : [...prev.slice(-2), id]
    )
  }

  const pressureSeries = pressureSlice
    ? selectedPressures
        .filter((c) => c in (pressureSlice.rows[0] || {}))
        .map((c) => ({
          name: c,
          values: pressureSlice.rows.map((r) => Number(r[c])),
        }))
    : []

  if (compareSim && simSlice?.rows?.length && pressureSlice?.rows?.length) {
    pressureSeries.push({
      name: 'sim_leak_p461 (n54)',
      values: pressureSlice.rows.map((_, idx) => Number(simSlice.rows[idx]?.n54 ?? simSlice.rows[simSlice.rows.length - 1]?.n54)),
      dashed: true,
      color: '#d29922',
    })
  }

  return (
    <div>
      {/* A. Editorial Introduction + B. Verified Network Status Ledger */}
      <section className="editorial-hero" aria-label="Network operations summary">
        <div>
          <div className="editorial-kicker">Network Operations · {overview.network.name}</div>
          <h1 className="editorial-title">Hydraulic Network Intelligence</h1>
          <p className="editorial-lead">
            Monitoring pressure, inflow balance, and leakage localization across 785 junctions, tanks, and reservoirs.
            All telemetry shown here is sourced from the verified BattLeDIM benchmark ({split}) and documented WNTR PDD simulations.
          </p>
        </div>

        <div className="status-ledger" aria-label="Verified operational metrics">
          <div className="ledger-cell">
            <div className="ledger-label">Topology &amp; Instrumentation</div>
            <div className="ledger-val">{overview.network.summary.total_nodes} / {overview.network.summary.total_links}</div>
            <div className="ledger-sub">{overview.sensors.mapped_sensors} of {overview.sensors.total_sensors} sensors mapped</div>
          </div>
          <div className="ledger-cell">
            <div className="ledger-label">Operator Incidents</div>
            <div className="ledger-val" style={{ color: openIncidents.length ? 'var(--warn)' : 'var(--ok)' }}>
              {openIncidents.length} Open
            </div>
            <div className="ledger-sub">{incidents.length} persisted records in database</div>
          </div>
          <div className="ledger-cell">
            <div className="ledger-label">Benchmark Leak Events</div>
            <div className="ledger-val">{overview.benchmark_leak_events.total_events} Events</div>
            <div className="ledger-sub">Documented 2018–2019 ground truth</div>
          </div>
          <div className="ledger-cell">
            <div className="ledger-label">Evaluated ML Scope (test_2019)</div>
            <div className="ledger-val">AUC {overview.models.high_leak_roc_auc.toFixed(3)}</div>
            <div className="ledger-sub">Ridge severity MAE {overview.models.severity_ridge_mae_m3h} m³/h</div>
          </div>
        </div>
      </section>

      {/* C. Signature Network Visualization + E. Operational Incident Activity */}
      <section className="overview-stage" aria-label="Network schematic and incident activity">
        <NetworkSchematic
          topology={topology}
          sensors={sensors}
          suspectedPipes={suspectedPipes}
          benchmarkLeakPipes={benchmarkLeakPipes}
          onOpenExplorer={() => onNavigate('explorer')}
        />

        <div className="panel" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div>
            <div className="panel-header">
              <div className="panel-title">
                <ShieldAlert size={15} /> Incident Activity
              </div>
              <button type="button" className="btn" onClick={() => onNavigate('incidents')}>
                All Incidents <ArrowUpRight size={13} />
              </button>
            </div>

            {inference && (
              <div
                style={{
                  padding: '10px 12px',
                  marginBlockEnd: 14,
                  border: '1px solid var(--line-strong)',
                  background: 'var(--panel)',
                  borderRadius: 2,
                }}
              >
                <div className="mono" style={{ fontSize: 10.5, color: 'var(--accent)', marginBottom: 4 }}>
                  DERIVED SNAPSHOT ({split} · ROW {inference.row_index})
                </div>
                <div className="mono" style={{ fontSize: 11.5, lineHeight: 1.55 }}>
                  <div>
                    Anomaly: <b>{inference.prediction.anomaly.is_anomaly ? 'Flagged' : 'Normal'}</b> (score {inference.prediction.anomaly.anomaly_score})
                  </div>
                  <div>
                    Top Suspected Region: <b>{suspectedPipes.slice(0, 3).join(', ')}</b>
                  </div>
                </div>
              </div>
            )}

            {incidents.length === 0 ? (
              <div className="empty-state">
                No operator incidents recorded yet. Flag an asset in Network Explorer or generate one from ML inference in Incidents.
              </div>
            ) : (
              <div className="incident-ledger">
                {incidents.slice(0, 5).map((inc) => (
                  <div key={inc.id} className="incident-record">
                    <span className={`severity-bar ${inc.severity || 'medium'}`} aria-hidden="true" />
                    <div style={{ minInlineSize: 0 }}>
                      <div style={{ fontWeight: 500, fontSize: 13.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {inc.title}
                      </div>
                      <div className="mono muted" style={{ fontSize: 11, marginBlockStart: 2 }}>
                        {inc.asset_id} · {inc.detection_type} · {String(inc.created_at).slice(0, 16).replace('T', ' ')}
                      </div>
                    </div>
                    <span className={`badge ${inc.status === 'confirmed' ? 'danger' : inc.status === 'resolved' ? 'ok' : 'warn'}`}>
                      {inc.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="mono muted" style={{ fontSize: 11, paddingTop: 12 }}>
            Model suspicions remain separate from operator-confirmed leaks.
          </div>
        </div>
      </section>

      {/* D. Hydraulic Trends */}
      <section aria-label="Hydraulic trends">
        <div className="section-bar">
          <div className="section-label">
            <Activity size={14} /> Hydraulic Trends · {split}
          </div>

          <div className="toolbar">
            <select aria-label="Time window" className="select" value={stride} onChange={(e) => setStride(Number(e.target.value))}>
              <option value={1}>Window: 4 hours (5-min)</option>
              <option value={12}>Window: 2 days (hourly)</option>
              <option value={72}>Window: 12 days (6-hour)</option>
            </select>

            <label className="mono muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
              <input type="checkbox" checked={compareSim} onChange={(e) => setCompareSim(e.target.checked)} />
              Overlay WNTR Sim (dashed)
            </label>

            <button type="button" className="btn" onClick={() => onNavigate('monitoring')}>
              Full Monitoring <ArrowUpRight size={13} />
            </button>
          </div>
        </div>

        <div className="grid-2">
          <div className="panel">
            <div className="panel-header">
              <div className="panel-title">Nodal Pressure</div>
              <div className="toolbar">
                {PRESSURE_OPTIONS.map((id) => {
                  const active = selectedPressures.includes(id)
                  return (
                    <button
                      key={id}
                      type="button"
                      className={`btn ${active ? 'primary' : ''}`}
                      style={{ padding: '2px 7px', fontSize: 11 }}
                      onClick={() => togglePressureSensor(id)}
                    >
                      {id}
                    </button>
                  )
                })}
              </div>
            </div>
            {pressureSlice && (
              <TimeSeriesChart
                unit="m"
                labels={pressureSlice.rows.map((r) => r.Timestamp.slice(5, 16))}
                series={pressureSeries}
              />
            )}
          </div>

          <div className="panel">
            <div className="panel-header">
              <div className="panel-title">System Inflow &amp; Link Flows</div>
              <span className="provenance-pill benchmark">BENCHMARK · m³/h</span>
            </div>
            {flowSlice && (
              <TimeSeriesChart
                unit="m³/h"
                labels={flowSlice.rows.map((r) => r.Timestamp.slice(5, 16))}
                series={[
                  { name: 'PUMP_1', values: flowSlice.rows.map((r) => Number(r.PUMP_1)) },
                  { name: 'p227', values: flowSlice.rows.map((r) => Number(r.p227)) },
                  { name: 'p235', values: flowSlice.rows.map((r) => Number(r.p235)) },
                ]}
              />
            )}
          </div>
        </div>
      </section>
    </div>
  )
}
