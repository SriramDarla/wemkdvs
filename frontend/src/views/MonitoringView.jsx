import React, { useEffect, useState } from 'react'
import { Play, Pause, SkipForward } from 'lucide-react'
import { fetchSensors, fetchTelemetry } from '../lib/api.js'
import TimeSeriesChart from '../components/TimeSeriesChart.jsx'

export default function MonitoringView({ settings }) {
  const [split, setSplit] = useState(settings?.defaultSplit || 'test_2019')
  const [category, setCategory] = useState('pressures')
  const [offset, setOffset] = useState(0)
  const [stride, setStride] = useState(12)
  const [sensors, setSensors] = useState([])
  const [selectedCols, setSelectedCols] = useState(['n1', 'n54', 'n506'])
  const [data, setData] = useState(null)
  const [leakOverlay, setLeakOverlay] = useState(null)
  const [showOverlay, setShowOverlay] = useState(true)
  const [playing, setPlaying] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    fetchSensors().then((res) => setSensors(res.sensors || [])).catch(() => {})
  }, [])

  useEffect(() => {
    const defaults = {
      pressures: ['n1', 'n54', 'n506'],
      flows: ['PUMP_1', 'p227', 'p235'],
      levels: ['T1'],
      demands: ['n1', 'n2', 'n3'],
    }
    setSelectedCols(defaults[category] || [])
  }, [category])

  useEffect(() => {
    if (!selectedCols.length) return
    Promise.all([
      fetchTelemetry({ split, category, offset, limit: 96, stride, columns: selectedCols.join(',') }),
      fetchTelemetry({ split, category: 'leak_labels', offset, limit: 96, stride }),
    ])
      .then(([tel, lk]) => {
        setData(tel)
        setLeakOverlay(lk)
        setError(null)
      })
      .catch((e) => setError(e.message))
  }, [split, category, offset, stride, selectedCols])

  useEffect(() => {
    if (!playing) return undefined
    const timer = setInterval(() => {
      setOffset((o) => (o + 288 < 104000 ? o + 288 : 0))
    }, 1800)
    return () => clearInterval(timer)
  }, [playing])

  const availableSensors = sensors.filter((s) => {
    if (category === 'pressures') return s.sensor_type === 'pressure'
    if (category === 'flows') return s.sensor_type === 'flow'
    if (category === 'levels') return s.sensor_type === 'level'
    if (category === 'demands') return s.sensor_type === 'demand_amr'
    return false
  })

  function toggleCol(id) {
    setSelectedCols((prev) =>
      prev.includes(id) ? (prev.length > 1 ? prev.filter((c) => c !== id) : prev) : [...prev.slice(-3), id]
    )
  }

  const unitMap = { pressures: 'm', flows: 'm³/h', levels: 'm', demands: 'm³/h' }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Historical Telemetry Monitoring</h1>
          <p>
            Explore multi-sensor time series from the BattLeDIM L-Town benchmark dataset with replay controls and ground-truth leak flow overlays.
          </p>
        </div>
        <span className="provenance-pill benchmark">HISTORICAL BENCHMARK · NOT LIVE TELEMETRY</span>
      </div>

      <div className="panel" style={{ marginBlockEnd: 16 }}>
        <div className="toolbar" style={{ justifyContent: 'space-between' }}>
          <div className="toolbar">
            <select aria-label="Dataset split" className="select" value={split} onChange={(e) => { setSplit(e.target.value); setOffset(0) }}>
              <option value="test_2019">2019 Evaluation Split (test_2019)</option>
              <option value="train_2018">2018 Training Split (train_2018)</option>
            </select>
            <select aria-label="Measurement category" className="select" value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="pressures">Pressures (33 sensors)</option>
              <option value="flows">Flows (3 sensors)</option>
              <option value="levels">Tank Levels (T1)</option>
              <option value="demands">AMR Demands (82 sensors)</option>
            </select>
            <select aria-label="Sampling resolution" className="select" value={stride} onChange={(e) => setStride(Number(e.target.value))}>
              <option value={1}>5-min resolution (8h window)</option>
              <option value={12}>1-hour stride (4-day window)</option>
              <option value={72}>6-hour stride (24-day window)</option>
            </select>
          </div>

          <div className="toolbar">
            <label className="mono" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
              <input type="checkbox" checked={showOverlay} onChange={(e) => setShowOverlay(e.target.checked)} />
              Leak Overlay
            </label>
            <button type="button" className="btn" onClick={() => setPlaying((p) => !p)}>
              {playing ? <Pause size={14} /> : <Play size={14} />} {playing ? 'Pause' : 'Replay'}
            </button>
            <button type="button" className="btn" onClick={() => setOffset((o) => Math.min(104000, o + 288))}>
              <SkipForward size={14} /> +1 Day
            </button>
          </div>
        </div>

        <div className="toolbar" style={{ marginBlockStart: 12 }}>
          <span className="mono muted">Sensors (max 4):</span>
          {availableSensors.slice(0, 14).map((s) => {
            const active = selectedCols.includes(s.sensor_id)
            return (
              <button
                key={s.sensor_id}
                type="button"
                className={`btn ${active ? 'primary' : ''}`}
                style={{ padding: '4px 9px', fontSize: 12 }}
                onClick={() => toggleCol(s.sensor_id)}
              >
                {s.sensor_id}
              </button>
            )
          })}
        </div>
      </div>

      {error && <div className="error-state">{error}</div>}
      {!data ? (
        <div className="loading-state mono">Loading telemetry window…</div>
      ) : (
        <div style={{ display: 'grid', gap: 16 }}>
          <div className="panel">
            <div className="panel-header">
              <div className="panel-title">Sensor Comparison ({category})</div>
              <span className="mono muted">Row offset {offset} / 105,120</span>
            </div>
            <TimeSeriesChart
              unit={unitMap[category]}
              height={260}
              labels={data.rows.map((r) => r.Timestamp.slice(0, 16))}
              series={selectedCols.filter((c) => c in (data.rows[0] || {})).map((c) => ({
                name: c,
                values: data.rows.map((r) => Number(r[c])),
              }))}
            />
          </div>

          {showOverlay && leakOverlay && (
            <div className="panel">
              <div className="panel-header">
                <div className="panel-title">Benchmark Total Leak Magnitude Overlay</div>
                <span className="badge warn">ground truth · benchmark</span>
              </div>
              <TimeSeriesChart
                unit="m³/h"
                height={180}
                labels={leakOverlay.rows.map((r) => r.Timestamp.slice(0, 16))}
                series={[
                  { name: 'total_leak_m3h', color: '#ef4444', values: leakOverlay.rows.map((r) => Number(r.total_leak_m3h)) },
                ]}
              />
            </div>
          )}
        </div>
      )}
    </div>
  )
}
