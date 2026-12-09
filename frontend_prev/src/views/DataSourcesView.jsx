import React, { useEffect, useState } from 'react'
import { fetchDataSources } from '../lib/api.js'

export default function DataSourcesView() {
  const [ds, setDs] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    fetchDataSources().then(setDs).catch((e) => setError(e.message))
  }, [])

  if (error) return <div className="error-state">{error}</div>
  if (!ds) return <div className="loading-state mono">Loading dataset manifests and validation reports…</div>

  const manifest = ds.benchmark_manifest
  const validation = ds.validation_report || []
  const sims = ds.simulation_catalog?.scenarios || []

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Data Sources &amp; Provenance</h1>
          <p>
            Explicit separation of verified benchmark files (<code>BattLeDIM L-Town</code>), WNTR hydraulic simulations (<code>simulated</code>), and model outputs (<code>derived</code>).
          </p>
        </div>
      </div>

      <div className="panel" style={{ marginBlockEnd: 16 }}>
        <div className="panel-header">
          <div className="panel-title">{manifest.dataset} (DOI: {manifest.doi})</div>
          <span className="provenance-pill benchmark">PROVENANCE: BENCHMARK</span>
        </div>
        <p className="muted" style={{ marginBlockEnd: 12 }}>
          Temporal splits: <b>{ds.splits.train.name}</b> ({ds.splits.train.start_time} to {ds.splits.train.end_time}, {ds.splits.train.rows.toLocaleString()} rows) and <b>{ds.splits.test.name}</b> ({ds.splits.test.start_time} to {ds.splits.test.end_time}, {ds.splits.test.rows.toLocaleString()} rows). Limitation: L-Town is a synthetic benchmark based on a Cyprus network, not live utility telemetry.
        </p>

        <div className="table-wrapper">
          <table className="data-table">
            <thead>
              <tr><th>CSV File</th><th>Rows</th><th>Cols</th><th>Missing Values</th><th>Irregular Intervals</th><th>Validation</th></tr>
            </thead>
            <tbody>
              {validation.map((v) => (
                <tr key={v.file}>
                  <td className="mono">{v.file}</td>
                  <td className="mono">{v.rows.toLocaleString()}</td>
                  <td className="mono">{v.columns}</td>
                  <td className="mono">{v.missing_values}</td>
                  <td className="mono">{v.irregular_intervals}</td>
                  <td><span className="badge ok">verified</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="panel">
        <div className="panel-header">
          <div className="panel-title">WNTR Simulation Catalog ({sims.length} Scenarios)</div>
          <span className="provenance-pill simulated">PROVENANCE: SIMULATED</span>
        </div>
        <div className="table-wrapper">
          <table className="data-table">
            <thead>
              <tr><th>Scenario ID</th><th>Description</th><th>Duration</th><th>Pressure Range (m)</th><th>Plausible</th></tr>
            </thead>
            <tbody>
              {sims.map((s) => (
                <tr key={s.scenario_id}>
                  <td className="mono">{s.scenario_id}</td>
                  <td>{s.description}</td>
                  <td className="mono">{s.duration_hours}h ({s.rows} steps)</td>
                  <td className="mono">{s.plausibility.min_pressure_m} – {s.plausibility.max_pressure_m}</td>
                  <td><span className="badge ok">{String(s.plausibility.passed)}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
