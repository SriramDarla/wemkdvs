import React, { useEffect, useState } from 'react'
import { fetchForecasts, fetchSimulationDetail, fetchSimulations } from '../lib/api.js'
import TimeSeriesChart from '../components/TimeSeriesChart.jsx'

export default function ForecastsView({ settings }) {
  const [split, setSplit] = useState(settings?.defaultSplit || 'test_2019')
  const [target, setTarget] = useState('pressure_mean')
  const [horizon, setHorizon] = useState('1hour')
  const [forecastData, setForecastData] = useState(null)
  const [scenarios, setScenarios] = useState([])
  const [selectedSim, setSelectedSim] = useState('sim_leak_p461_medium')
  const [simDetail, setSimDetail] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    Promise.all([fetchForecasts(split, 0), fetchSimulations()])
      .then(([fc, simList]) => {
        setForecastData(fc)
        setScenarios(simList.scenarios || [])
      })
      .catch((e) => setError(e.message))
  }, [split])

  useEffect(() => {
    if (!selectedSim) return
    fetchSimulationDetail(selectedSim, 289)
      .then(setSimDetail)
      .catch((e) => setError(e.message))
  }, [selectedSim])

  if (error) return <div className="error-state">{error}</div>
  if (!forecastData) return <div className="loading-state mono">Loading forecast horizons…</div>

  const obs = forecastData.recent_observations || []
  const hMetrics = forecastData.horizons?.[target]?.[horizon]
  const lastVal = obs.length ? obs[obs.length - 1][target] : 0
  const hw = hMetrics?.uncertainty_90pct_halfwidth || 0

  // Extend the observed series with an explicit forecast step + 90% uncertainty band
  const chartLabels = [...obs.map((o) => o.timestamp.slice(5, 16)), `+${horizon}`]
  const obsSeries = [...obs.map((o) => o[target]), null]
  const predSeries = obs.map((_, idx) => (idx === obs.length - 1 ? lastVal : null))
  predSeries.push(lastVal)
  const bandLow = obs.map((_, idx) => (idx === obs.length - 1 ? lastVal : null))
  bandLow.push(lastVal - hw)
  const bandHigh = obs.map((_, idx) => (idx === obs.length - 1 ? lastVal : null))
  bandHigh.push(lastVal + hw)

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Hydraulic Forecasts &amp; Scenarios</h1>
          <p>
            Evaluated multi-horizon Ridge forecasts with 90% empirical uncertainty intervals alongside controlled WNTR hydraulic simulation scenarios.
          </p>
        </div>
        <span className="provenance-pill derived">MODEL: {forecastData.model_version} · PROVENANCE: DERIVED</span>
      </div>

      <div className="panel" style={{ marginBlockEnd: 16 }}>
        <div className="toolbar" style={{ justifyContent: 'space-between', marginBlockEnd: 12 }}>
          <div className="toolbar">
            <select aria-label="Forecast target" className="select" value={target} onChange={(e) => setTarget(e.target.value)}>
              <option value="pressure_mean">Network Mean Pressure (m)</option>
              <option value="total_inflow">Total System Inflow (m³/h)</option>
            </select>
            <select aria-label="Forecast horizon" className="select" value={horizon} onChange={(e) => setHorizon(e.target.value)}>
              <option value="15min">Horizon: 15 minutes (3 steps)</option>
              <option value="1hour">Horizon: 1 hour (12 steps)</option>
              <option value="6hour">Horizon: 6 hours (72 steps)</option>
            </select>
            <select aria-label="Benchmark split" className="select" value={split} onChange={(e) => setSplit(e.target.value)}>
              <option value="test_2019">test_2019</option>
              <option value="train_2018">train_2018</option>
            </select>
          </div>
          {hMetrics && (
            <div className="mono muted">
              Test MAE: <b>{hMetrics.test_mae}</b> · RMSE: <b>{hMetrics.test_rmse}</b> · R²: <b>{hMetrics.test_r2}</b> · 90% Interval: ±{hw}
            </div>
          )}
        </div>

        <TimeSeriesChart
          unit={target === 'pressure_mean' ? 'm' : 'm³/h'}
          labels={chartLabels}
          series={[
            { name: 'Observed (Benchmark)', values: obsSeries },
            { name: `Forecast Horizon (${horizon})`, values: predSeries, color: '#22c55e', dashed: true },
          ]}
          band={{ low: bandLow, high: bandHigh }}
        />
      </div>

      <div className="panel">
        <div className="panel-header">
          <div className="panel-title">WNTR Hydraulic Simulation Explorer</div>
          <div className="toolbar">
            <span className="provenance-pill simulated">PROVENANCE: SIMULATED</span>
            <select aria-label="Simulation scenario" className="select" value={selectedSim} onChange={(e) => setSelectedSim(e.target.value)}>
              {scenarios.map((s) => (
                <option key={s.scenario_id} value={s.scenario_id}>{s.scenario_id}</option>
              ))}
            </select>
          </div>
        </div>
        {simDetail && (
          <div>
            <p className="muted" style={{ marginBlockEnd: 10 }}>
              {simDetail.metadata.description} · Simulator: <code>{simDetail.metadata.simulator}</code> · Plausible: <b>{String(simDetail.metadata.plausibility.passed)}</b>
            </p>
            <TimeSeriesChart
              unit="m"
              height={200}
              labels={simDetail.rows.map((r) => `${(r.time_sec / 3600).toFixed(1)}h`)}
              series={[
                { name: 'n1', values: simDetail.rows.map((r) => r.n1) },
                { name: 'n54', values: simDetail.rows.map((r) => r.n54) },
                { name: 'n506', values: simDetail.rows.map((r) => r.n506) },
              ]}
            />
          </div>
        )}
      </div>
    </div>
  )
}
