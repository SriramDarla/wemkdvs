import React, { useEffect, useMemo, useState } from 'react'
import { ArrowUpRight, Crosshair, Eye, EyeOff, Pause, Play, Sparkles, Zap } from 'lucide-react'
import {
  fetchPlaybackFrames,
  fetchSensors,
  fetchSimulationDetail,
  fetchTopology,
  runCustomSimulation,
} from '../lib/api.js'
import LiveNetworkCanvas from '../components/LiveNetworkCanvas.jsx'
import TimeSeriesChart from '../components/TimeSeriesChart.jsx'

const WINDOWS = [
  { label: 'Jan 2019 (Early Leaks)', offset: 0 },
  { label: 'Mar 2019 (Abrupt + Incipient)', offset: 18000 },
  { label: 'Jul 2019 (Summer Peak)', offset: 52000 },
  { label: 'Oct 2019 (Multi-Leak)', offset: 80000 },
]

const TOUR_STEPS = [
  { title: '1. Normal Day', desc: 'Start at frame 0. Watch daily demand breathe gently in neutral/blue tones.', frame: 0, reveal: false },
  { title: '2. Leak Begins', desc: 'Advance into active leakage. Red pressure-drop blooms appear near affected zones.', frame: 36, reveal: false },
  { title: '3. Sensors React', desc: 'Sparse pressure sensors pulse when |Δp| > 0.5 m. Notice how few sensors cover 905 pipes.', frame: 72, reveal: false },
  { title: '4. Model Narrows It Down', desc: 'Dijkstra scoring ranks Top-5 candidate pipes. Reveal ground truth to compare!', frame: 96, reveal: true },
]

export default function OverviewView({ onNavigate }) {
  const [topology, setTopology] = useState(null)
  const [sensors, setSensors] = useState([])
  const [playback, setPlayback] = useState(null)
  const [windowOffset, setWindowOffset] = useState(0)
  const [frameIdx, setFrameIdx] = useState(0)
  const [isPlaying, setIsPlaying] = useState(false)
  const [revealTruth, setRevealTruth] = useState(false)
  const [mode, setMode] = useState('benchmark') // 'benchmark' | 'guess' | 'inject'
  const [operatorGuess, setOperatorGuess] = useState(null)
  const [selectedPipe, setSelectedPipe] = useState(null)
  const [focusPipeId, setFocusPipeId] = useState(null)
  const [hoveredSensor, setHoveredSensor] = useState(null)
  const [tourStep, setTourStep] = useState(null)

  // Click-to-Inject WNTR state
  const [injectArea, setInjectArea] = useState(0.002)
  const [injecting, setInjecting] = useState(false)
  const [simFrames, setSimFrames] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    Promise.all([fetchTopology(), fetchSensors()])
      .then(([topo, sens]) => {
        setTopology(topo)
        setSensors(sens.sensors || [])
      })
      .catch((e) => setError(e.message))
  }, [])

  useEffect(() => {
    fetchPlaybackFrames({ split: 'test_2019', offset: windowOffset, limit: 120, stride: 12 })
      .then((res) => {
        setPlayback(res)
        setFrameIdx(0)
      })
      .catch((e) => setError(e.message))
  }, [windowOffset])

  const activeFrames = mode === 'inject' && simFrames ? simFrames : playback?.frames || []
  const currentFrame = activeFrames[frameIdx] || null

  useEffect(() => {
    if (!isPlaying || activeFrames.length <= 1) return undefined
    const timer = setInterval(() => {
      setFrameIdx((idx) => (idx + 1) % activeFrames.length)
    }, 180)
    return () => clearInterval(timer)
  }, [isPlaying, activeFrames.length])

  async function handlePipeClick(pipe) {
    setSelectedPipe(pipe.id)
    if (mode === 'guess') {
      setOperatorGuess(pipe.id)
      return
    }
    if (mode === 'inject') {
      setInjecting(true)
      setIsPlaying(false)
      try {
        const [simRes, normRes] = await Promise.all([
          runCustomSimulation({
            scenario_type: 'abrupt_leak',
            pipe_id: pipe.id,
            leak_area_m2: Number(injectArea),
            start_hour: 4,
            duration_hours: 24,
          }),
          fetchSimulationDetail('sim_normal_24h', 289),
        ])
        const pCols = sensors.filter((s) => s.sensor_type === 'pressure').map((s) => s.asset_id)
        const built = simRes.rows.filter((_, i) => i % 4 === 0).map((row, idx) => {
          const normRow = normRes.rows[idx * 4] || {}
          const deltas = {}
          pCols.forEach((s) => {
            deltas[s] = Number((Number(row[s]) - Number(normRow[s] ?? row[s])).toFixed(3))
          })
          return {
            timestamp: `Sim +${(row.time_sec / 3600).toFixed(1)}h`,
            deltas,
            estimated_leak_m3h: null,
            ground_truth_m3h: null,
            active_ground_truth_pipes: row.time_sec >= 4 * 3600 ? [pipe.id] : [],
            top_candidates: [],
          }
        })
        setSimFrames(built)
        setFrameIdx(Math.min(12, built.length - 1))
        setRevealTruth(true)
      } catch (err) {
        setError(err.message)
      } finally {
        setInjecting(false)
      }
    }
  }

  function applyTourStep(idx) {
    const step = TOUR_STEPS[idx]
    if (!step) return
    setTourStep(idx)
    setMode('benchmark')
    setIsPlaying(false)
    setFrameIdx(Math.min(step.frame, Math.max(0, activeFrames.length - 1)))
    setRevealTruth(step.reveal)
  }

  const trueRank = useMemo(() => {
    if (!currentFrame?.active_ground_truth_pipes?.length || !currentFrame?.top_candidates?.length) return null
    const gtSet = new Set(currentFrame.active_ground_truth_pipes)
    const found = currentFrame.top_candidates.find((c) => gtSet.has(c.pipe_id))
    return found ? found.rank : null
  }, [currentFrame])

  if (error) return <div className="error-state">{error}</div>
  if (!topology || !playback) return <div className="loading-state mono">Preparing L-TOWN live playback canvas…</div>

  const estLeak = currentFrame?.estimated_leak_m3h
  const gaugePct = estLeak != null ? Math.min(100, (estLeak / 140) * 100) : 0
  const provenanceLabel = mode === 'inject' && simFrames ? 'SIMULATED · WNTR PDD' : 'BENCHMARK · 2019'

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Top Hero Header & Mode Switcher */}
      <div className="page-header" style={{ marginBlockEnd: 0 }}>
        <div>
          <div className="mono" style={{ color: 'var(--accent)', marginBottom: 4 }}>FIND THE LEAK · INTERACTIVE NETWORK DEMO</div>
          <h1>L-TOWN Hydraulic Operations</h1>
        </div>

        <div className="toolbar">
          <span className={`provenance-pill ${mode === 'inject' && simFrames ? 'simulated' : 'benchmark'}`}>
            {provenanceLabel}
          </span>
          <button
            type="button"
            className={`btn ${mode === 'benchmark' ? 'primary' : ''}`}
            onClick={() => { setMode('benchmark'); setSimFrames(null) }}
          >
            Benchmark Replay
          </button>
          <button
            type="button"
            className={`btn ${mode === 'guess' ? 'primary' : ''}`}
            onClick={() => { setMode('guess'); setRevealTruth(false); setOperatorGuess(null) }}
          >
            <Crosshair size={14} /> Model vs. Operator
          </button>
          <button
            type="button"
            className={`btn ${mode === 'inject' ? 'primary' : ''}`}
            onClick={() => setMode('inject')}
          >
            <Zap size={14} /> Click Pipe to Inject Leak
          </button>
          <button type="button" className="btn" onClick={() => applyTourStep(0)}>
            <Sparkles size={14} /> Guided Tour
          </button>
        </div>
      </div>

      {/* Optional 4-Step Guided Tour Banner */}
      {tourStep != null && (
        <div className="panel" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12, borderColor: 'var(--accent)' }}>
          <div>
            <div className="mono" style={{ color: 'var(--accent)' }}>{TOUR_STEPS[tourStep].title}</div>
            <div>{TOUR_STEPS[tourStep].desc}</div>
          </div>
          <div className="toolbar">
            {TOUR_STEPS.map((s, i) => (
              <button key={s.title} type="button" className={`btn ${tourStep === i ? 'primary' : ''}`} onClick={() => applyTourStep(i)}>
                {i + 1}
              </button>
            ))}
            <button type="button" className="btn" onClick={() => setTourStep(null)}>Close Tour</button>
          </div>
        </div>
      )}

      {/* Main Hero Stage: 60fps Canvas + Control & Localization Sidebar */}
      <div className="overview-stage" style={{ marginBlockEnd: 0 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <LiveNetworkCanvas
            topology={topology}
            sensors={sensors}
            pipePrimarySensor={playback.pipe_primary_sensor}
            deltas={currentFrame?.deltas || {}}
            topCandidates={currentFrame?.top_candidates || []}
            groundTruthPipes={currentFrame?.active_ground_truth_pipes || []}
            revealTruth={revealTruth}
            operatorGuessPipe={operatorGuess}
            selectedPipe={selectedPipe}
            focusPipeId={focusPipeId}
            isPlaying={isPlaying}
            onSelectPipe={handlePipeClick}
            onHoverSensor={setHoveredSensor}
          />

          {/* Time Scrubber & Controls */}
          <div className="panel" style={{ padding: '12px 16px' }}>
            <div className="toolbar" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
              <div className="toolbar">
                <button type="button" className="btn primary" onClick={() => setIsPlaying((p) => !p)}>
                  {isPlaying ? <Pause size={14} /> : <Play size={14} />} {isPlaying ? 'Pause' : 'Play'}
                </button>
                {mode !== 'inject' && (
                  <select aria-label="2019 Window" className="select" value={windowOffset} onChange={(e) => setWindowOffset(Number(e.target.value))}>
                    {WINDOWS.map((w) => <option key={w.offset} value={w.offset}>{w.label}</option>)}
                  </select>
                )}
                {mode === 'inject' && (
                  <select aria-label="Injected leak size" className="select" value={injectArea} onChange={(e) => setInjectArea(Number(e.target.value))}>
                    <option value={0.0005}>Inject Size: 0.0005 m² (Medium)</option>
                    <option value={0.002}>Inject Size: 0.0020 m² (Large)</option>
                    <option value={0.005}>Inject Size: 0.0050 m² (Major Burst)</option>
                  </select>
                )}
              </div>

              <div className="mono">
                {injecting ? 'Running WNTR Solver…' : (
                  <>
                    <b>{currentFrame?.timestamp?.replace('T', ' ').slice(0, 16)}</b>
                    {hoveredSensor && currentFrame?.deltas?.[hoveredSensor] != null && (
                      <span className="muted"> · Sensor {hoveredSensor}: Δp = {currentFrame.deltas[hoveredSensor]} m</span>
                    )}
                  </>
                )}
              </div>
            </div>

            <input
              type="range"
              aria-label="Time scrubber"
              min={0}
              max={Math.max(0, activeFrames.length - 1)}
              value={frameIdx}
              onChange={(e) => { setIsPlaying(false); setFrameIdx(Number(e.target.value)) }}
              style={{ inlineSize: '100%', accentColor: 'var(--accent)' }}
            />

            <div className="toolbar" style={{ justifyContent: 'space-between', marginTop: 6, fontSize: 11 }}>
              <span className="mono muted">Blue: +Δp · Neutral: Baseline · Red: Pressure Drop (−Δp) · Pulsing Ring: |Δp| &gt; 0.5 m</span>
              <span className="mono muted">Frame {frameIdx + 1} / {activeFrames.length}</span>
            </div>
          </div>
        </div>

        {/* Right Column: Leak Gauge, Top-5 Candidates & Reveal Truth */}
        <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Big Headline Leak Gauge */}
          <div>
            <div className="mono muted" style={{ marginBottom: 4 }}>ESTIMATED TOTAL LEAK (RIDGE MODEL)</div>
            <div style={{ fontSize: 32, fontWeight: 600, letterSpacing: '-0.03em' }}>
              {estLeak != null ? `${estLeak.toFixed(1)} m³/h` : 'Simulated Run'}
              {estLeak != null && <span className="mono muted" style={{ fontSize: 13, marginInlineStart: 8 }}>± 9.94</span>}
            </div>
            <div style={{ blockSize: 6, background: 'var(--line)', borderRadius: 2, marginTop: 8, overflow: 'hidden' }}>
              <div style={{ inlineSize: `${gaugePct}%`, blockSize: '100%', background: gaugePct > 50 ? 'var(--danger)' : 'var(--accent)', transition: 'inline-size 0.15s' }} />
            </div>
            {revealTruth && currentFrame?.ground_truth_m3h != null && (
              <div className="mono" style={{ marginTop: 6, color: 'var(--ok)' }}>
                Benchmark Ground Truth: <b>{currentFrame.ground_truth_m3h} m³/h</b>
              </div>
            )}
          </div>

          {mode === 'guess' && (
            <div style={{ padding: '10px 12px', border: '1px solid var(--accent)', borderRadius: 2 }}>
              <div className="mono" style={{ color: 'var(--accent)' }}>MODEL VS. OPERATOR</div>
              <div style={{ fontSize: 13, marginTop: 4 }}>
                {operatorGuess ? `Your guess: pipe ${operatorGuess}. Click Reveal Truth to score!` : 'Click any pipe on the map to place your guess.'}
              </div>
            </div>
          )}

          {mode === 'inject' && (
            <div style={{ padding: '10px 12px', border: '1px solid var(--warn)', borderRadius: 2 }}>
              <div className="mono" style={{ color: 'var(--warn)' }}>CLICK-TO-INJECT WNTR LEAK</div>
              <div style={{ fontSize: 13, marginTop: 4 }}>
                {injecting ? 'Solving 24h hydraulics…' : 'Click any pipe on the map to inject a leak and play back its pressure wave.'}
              </div>
            </div>
          )}

          {/* Top-5 Dijkstra Ranked Candidates */}
          <div>
            <div className="panel-header" style={{ marginBlockEnd: 8 }}>
              <div className="panel-title">Top-5 Suspected Pipes</div>
              <button type="button" className="btn" onClick={() => setRevealTruth((r) => !r)}>
                {revealTruth ? <EyeOff size={14} /> : <Eye size={14} />}
                {revealTruth ? 'Hide Truth' : 'Reveal Truth'}
              </button>
            </div>

            {currentFrame?.top_candidates?.length ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {currentFrame.top_candidates.slice(0, 5).map((c) => (
                  <button
                    key={c.pipe_id}
                    type="button"
                    className="btn"
                    style={{ justifyContent: 'space-between', inlineSize: '100%' }}
                    onClick={() => { setFocusPipeId(c.pipe_id); setSelectedPipe(c.pipe_id) }}
                  >
                    <span className="mono">#{c.rank} <b>{c.pipe_id}</b></span>
                    <span className="mono muted">score {c.score.toFixed(3)}</span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="muted" style={{ fontSize: 13 }}>Ranking available in Benchmark Replay mode.</div>
            )}

            {revealTruth && (
              <div className="mono" style={{ marginTop: 10, padding: '8px 10px', border: '1px solid var(--ok)', borderRadius: 2 }}>
                <div style={{ color: 'var(--ok)' }}>
                  Active Leak Pipes: <b>{(currentFrame?.active_ground_truth_pipes || []).join(', ') || 'None'}</b>
                </div>
                {mode !== 'inject' && (
                  <div className="muted" style={{ marginTop: 2 }}>
                    Model Rank: {trueRank ? `Rank #${trueRank}` : 'Outside Top 10 (sparse sensors / PRV damping)'}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="toolbar" style={{ marginTop: 'auto', justifyContent: 'space-between' }}>
            <button type="button" className="btn" onClick={() => onNavigate('explorer')}>
              Full Explorer <ArrowUpRight size={13} />
            </button>
            <button type="button" className="btn" onClick={() => onNavigate('incidents')}>
              Incidents <ArrowUpRight size={13} />
            </button>
          </div>
        </div>
      </div>

      {/* Compact Linked Chart of Estimated vs Benchmark Leak over the Playback Window */}
      <div className="panel">
        <div className="panel-header">
          <div className="panel-title">Window Leak Trajectory</div>
          <span className="mono muted">Click any point on the scrubber above to inspect frame</span>
        </div>
        <TimeSeriesChart
          unit="m³/h"
          height={150}
          labels={activeFrames.map((f) => f.timestamp.slice(5, 16))}
          series={[
            { name: 'Estimated Leak (Ridge)', values: activeFrames.map((f) => f.estimated_leak_m3h ?? 0) },
            ...(revealTruth ? [{ name: 'Ground Truth (Benchmark)', values: activeFrames.map((f) => f.ground_truth_m3h ?? 0), color: '#3fb950', dashed: true }] : []),
          ]}
        />
      </div>
    </div>
  )
}
