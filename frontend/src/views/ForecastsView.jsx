import React, { useEffect, useState } from 'react'
import { Play } from 'lucide-react'
import { fetchForecasts, fetchSimulationDetail, fetchSimulations, runCustomSimulation } from '../lib/api.js'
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

  // Live WNTR custom simulation sandbox state
  const [simType, setSimType] = useState('abrupt_leak')
  const [simPipe, setSimPipe] = useState('p227')
  const [leakArea, setLeakArea] = useState(0.002)
  const [startHour, setStartHour] = useState(6)
  const [endHour, setEndHour] = useState(14)
  const [demandMult, setDemandMult] = useState(1.35)
  const [simRunning, setSimRunning] = useState(false)
  const [simError, setSimError] = useState(null)

  useEffect(() => {
    Promise.all([fetchForecasts(split, 0), fetchSimulations()])
      .then(([fc, simList]) => {
        setForecastData(fc)
        setScenarios(simList.scenarios || [])
      })
      .catch((e) => setError(e.message))
  }, [split])

  useEffect(() => {
    if (!selectedSim || selectedSim === '__custom__') return
    fetchSimulationDetail(selectedSim, 289)
      .then(setSimDetail)
      .catch((e) => setError(e.message))
  }, [selectedSim])

  async function handleRunCustomSim(e) {
    e.preventDefault()
    setSimRunning(true)
    setSimError(null)
    try {
      const res = await runCustomSimulation({
        scenario_type: simType,
        pipe_id: simPipe.trim() || 'p227',
        leak_area_m2: Number(leakArea),
        start_hour: Number(startHour),
        end_hour: Number(endHour),
        demand_multiplier: Number(demandMult),
        duration_hours: 24,
      })
      setSelectedSim('__custom__')
      setSimDetail(res)
    } catch (err) {
      setSimError(err.message)
    } finally {
      setSimRunning(false)
    }
  }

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

  const affectedSensor = simDetail?.metadata?.plausibility?.most_affected_sensor
  const simSensors = Array.from(new Set(['n1', 'n54', 'n506', ...(affectedSensor ? [affectedSensor] : [])]))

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
            <span className="provenance-pill simulated">
              PROVENANCE: SIMULATED{simDetail?.metadata?.custom_run ? ' (LIVE SOLVER)' : ''}
            </span>
            <select
              aria-label="Simulation scenario"
              className="select"
              value={selectedSim}
              onChange={(e) => setSelectedSim(e.target.value)}
            >
              {selectedSim === '__custom__' && (
                <option value="__custom__">{simDetail?.metadata?.scenario_id || 'Custom WNTR Run'}</option>
              )}
              {scenarios.map((s) => (
                <option key={s.scenario_id} value={s.scenario_id}>{s.scenario_id}</option>
              ))}
            </select>
          </div>
        </div>

        <form
          onSubmit={handleRunCustomSim}
          className="toolbar"
          style={{
            padding: '10px 12px',
            marginBlockEnd: 14,
            border: '1px solid var(--line)',
            background: 'var(--bg)',
            borderRadius: 2,
            justifyContent: 'space-between',
          }}
        >
          <div className="toolbar">
            <span className="mono muted">Custom Scenario:</span>
            <select aria-label="Custom scenario type" className="select" value={simType} onChange={(e) => setSimType(e.target.value)}>
              <option value="abrupt_leak">Abrupt Leak</option>
              <option value="pipe_closure">Pipe Closure</option>
              <option value="demand_surge">Demand Surge</option>
            </select>

            {(simType === 'abrupt_leak' || simType === 'pipe_closure') && (
              <input
                type="text"
                aria-label="Target pipe ID"
                className="input"
                value={simPipe}
                onChange={(e) => setSimPipe(e.target.value)}
                placeholder="Pipe (e.g. p227)"
                style={{ inlineSize: 110 }}
              />
            )}

            {simType === 'abrupt_leak' && (
              <>
                <select aria-label="Leak area" className="select" value={leakArea} onChange={(e) => setLeakArea(Number(e.target.value))}>
                  <option value={0.0005}>Area: 0.0005 m² (Medium)</option>
                  <option value={0.002}>Area: 0.0020 m² (Large)</option>
                  <option value={0.005}>Area: 0.0050 m² (Major Burst)</option>
                </select>
                <input
                  type="number"
                  aria-label="Start hour"
                  className="input"
                  min={1}
                  max={20}
                  value={startHour}
                  onChange={(e) => setStartHour(e.target.value)}
                  title="Leak start hour (1-20)"
                  style={{ inlineSize: 72 }}
                />
              </>
            )}

            {simType === 'pipe_closure' && (
              <>
                <input type="number" aria-label="Close start hour" className="input" min={1} max={20} value={startHour} onChange={(e) => setStartHour(e.target.value)} style={{ inlineSize: 72 }} />
                <span className="mono muted">to</span>
                <input type="number" aria-label="Close end hour" className="input" min={2} max={24} value={endHour} onChange={(e) => setEndHour(e.target.value)} style={{ inlineSize: 72 }} />
              </>
            )}

            {simType === 'demand_surge' && (
              <select aria-label="Demand multiplier" className="select" value={demandMult} onChange={(e) => setDemandMult(Number(e.target.value))}>
                <option value={1.25}>1.25x Demand</option>
                <option value={1.35}>1.35x Demand</option>
                <option value={1.6}>1.60x Demand</option>
              </select>
            )}
          </div>

          <button type="submit" className="btn primary" disabled={simRunning}>
            <Play size={13} /> {simRunning ? 'Solving Hydraulics…' : 'Run WNTR Solver'}
          </button>
        </form>

        {simError && <div className="error-state" style={{ marginBlockEnd: 12 }}>{simError}</div>}

        {simDetail && (
          <div>
            <p className="muted" style={{ marginBlockEnd: 10 }}>
              {simDetail.metadata.description} · Simulator: <code>{simDetail.metadata.simulator}</code> · Plausible:{' '}
              <b>{String(simDetail.metadata.plausibility.passed)}</b>
              {simDetail.metadata.plausibility.max_pressure_drop_vs_normal_m != null && (
                <>
                  {' '}· Max Drop vs Normal: <b>{simDetail.metadata.plausibility.max_pressure_drop_vs_normal_m} m</b>
                  {affectedSensor ? ` (at ${affectedSensor})` : ''}
                </>
              )}
            </p>
            <TimeSeriesChart
              unit="m"
              height={210}
              labels={simDetail.rows.map((r) => `${(r.time_sec / 3600).toFixed(1)}h`)}
              series={simSensors.map((s) => ({
                name: s,
                values: simDetail.rows.map((r) => Number(r[s])),
                dashed: true,
              }))}
            />
          </div>
        )}
      </div>
    </div>
  )
}
