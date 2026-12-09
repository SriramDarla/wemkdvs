import React, { useEffect, useMemo, useRef, useState } from 'react'
import { AlertCircle, Search, SlidersHorizontal, ZoomIn, ZoomOut, RotateCcw } from 'lucide-react'
import { createIncident, fetchBenchmarkLeaks, fetchIncidents, fetchSensors, fetchTelemetry, fetchTopology, runInference } from '../lib/api.js'

const MODES = [
  { id: 'topology', label: 'Network Topology' },
  { id: 'pressure', label: 'Pressure' },
  { id: 'flow', label: 'Flow Sensors' },
  { id: 'anomalies', label: 'Anomalies' },
  { id: 'leaks', label: 'Suspected Leaks' },
  { id: 'status', label: 'Network Status' },
]

export default function NetworkExplorerView() {
  const [topology, setTopology] = useState(null)
  const [sensors, setSensors] = useState([])
  const [leaks, setLeaks] = useState([])
  const [incidents, setIncidents] = useState([])
  const [pressureSnap, setPressureSnap] = useState({})
  const [inference, setInference] = useState(null)
  const [mode, setMode] = useState('topology')
  const [assetFilter, setAssetFilter] = useState('all')
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState(null) // { kind: 'node'|'link', data }
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [error, setError] = useState(null)
  const dragRef = useRef(null)
  const svgRef = useRef(null)

  useEffect(() => {
    const el = svgRef.current
    if (!el) return undefined
    const handleWheel = (e) => {
      e.preventDefault()
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12
      setZoom((z) => Math.max(0.5, Math.min(8, z * factor)))
    }
    el.addEventListener('wheel', handleWheel, { passive: false })
    return () => el.removeEventListener('wheel', handleWheel)
  }, [topology])

  useEffect(() => {
    Promise.all([
      fetchTopology(),
      fetchSensors(),
      fetchBenchmarkLeaks(),
      fetchIncidents(),
      fetchTelemetry({ split: 'test_2019', category: 'pressures', offset: 100, limit: 1, stride: 1 }),
      runInference('test_2019', 100, 10),
    ])
      .then(([topo, sens, lk, inc, pr, inf]) => {
        setTopology(topo)
        setSensors(sens.sensors || [])
        setLeaks(lk.events || [])
        setIncidents(inc)
        setPressureSnap(pr.rows?.[0] || {})
        setInference(inf)
      })
      .catch((e) => setError(e.message))
  }, [])

  const sensorByAsset = useMemo(() => {
    const map = {}
    sensors.forEach((s) => {
      map[s.asset_id] = map[s.asset_id] || []
      map[s.asset_id].push(s)
    })
    return map
  }, [sensors])

  const leakPipes = useMemo(() => new Set(leaks.map((l) => l.link_id)), [leaks])
  const candidatePipes = useMemo(
    () => new Set((inference?.localization?.candidates || []).map((c) => c.pipe_id)),
    [inference]
  )

  const bounds = useMemo(() => {
    if (!topology) return null
    const pts = Object.values(topology.nodes).filter((n) => n.x != null && n.y != null)
    const xs = pts.map((n) => n.x), ys = pts.map((n) => n.y)
    return {
      minX: Math.min(...xs), maxX: Math.max(...xs),
      minY: Math.min(...ys), maxY: Math.max(...ys),
    }
  }, [topology])

  if (error) return <div className="error-state">Failed to load Network Explorer: {error}</div>
  if (!topology || !bounds) return <div className="loading-state mono">Reconstructing L-TOWN network schematic…</div>

  const W = 900, H = 560, PAD = 32
  const sx = (x) => PAD + ((x - bounds.minX) / (bounds.maxX - bounds.minX || 1)) * (W - PAD * 2)
  const sy = (y) => H - PAD - ((y - bounds.minY) / (bounds.maxY - bounds.minY || 1)) * (H - PAD * 2)

  const qLower = query.trim().toLowerCase()
  const matchId = (id) => !qLower || id.toLowerCase().includes(qLower)

  function handleSearchSubmit(e) {
    e.preventDefault()
    if (!qLower) return
    const nodeMatch = Object.values(topology.nodes).find((n) => n.id.toLowerCase() === qLower)
    if (nodeMatch) return setSelected({ kind: 'node', data: nodeMatch })
    const linkMatch = Object.values(topology.links).find((l) => l.id.toLowerCase() === qLower)
    if (linkMatch) return setSelected({ kind: 'link', data: linkMatch })
    const partialNode = Object.values(topology.nodes).find((n) => n.id.toLowerCase().includes(qLower))
    if (partialNode) return setSelected({ kind: 'node', data: partialNode })
    const partialLink = Object.values(topology.links).find((l) => l.id.toLowerCase().includes(qLower))
    if (partialLink) setSelected({ kind: 'link', data: partialLink })
  }

  function linkColor(l) {
    if (selected?.kind === 'link' && selected.data.id === l.id) return '#ff5b1f'
    if (mode === 'leaks' && (candidatePipes.has(l.id) || leakPipes.has(l.id))) return '#ef4444'
    if (mode === 'flow' && sensorByAsset[l.id]?.some((s) => s.sensor_type === 'flow')) return '#38bdf8'
    if (mode === 'status' && l.status === 'Closed') return '#f59e0b'
    if (l.type === 'pump') return '#22c55e'
    if (l.type === 'valve') return '#f59e0b'
    return qLower && matchId(l.id) ? '#ff5b1f' : '#3a4457'
  }

  function nodeColor(n) {
    if (selected?.kind === 'node' && selected.data.id === n.id) return '#ff5b1f'
    if (n.type === 'reservoir') return '#38bdf8'
    if (n.type === 'tank') return '#22c55e'
    const hasPressure = sensorByAsset[n.id]?.some((s) => s.sensor_type === 'pressure')
    if (mode === 'pressure' && hasPressure) {
      const val = Number(pressureSnap[n.id] ?? 40)
      return val < 35 ? '#ef4444' : val < 48 ? '#f59e0b' : '#22c55e'
    }
    if (mode === 'anomalies' && hasPressure && inference?.prediction?.anomaly?.is_anomaly) return '#f59e0b'
    if (hasPressure) return '#38bdf8'
    return '#6b7280'
  }

  const connectedAssets = selected
    ? selected.kind === 'node'
      ? Object.values(topology.links).filter((l) => l.node1 === selected.data.id || l.node2 === selected.data.id)
      : [topology.nodes[selected.data.node1], topology.nodes[selected.data.node2]].filter(Boolean)
    : []

  const relatedIncidents = selected
    ? incidents.filter((inc) => inc.asset_id === selected.data.id)
    : []

  async function flagIncidentForSelected() {
    if (!selected) return
    const created = await createIncident({
      title: `Operator inspection flagged on ${selected.data.id}`,
      asset_id: selected.data.id,
      asset_kind: selected.kind === 'link' ? selected.data.type : selected.data.type,
      detection_type: 'operator_report',
      severity: 'medium',
      provenance: 'derived',
      notes: `Flagged from Network Explorer (${mode} view).`,
    })
    setIncidents((prev) => [created, ...prev])
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Network Explorer (L-TOWN Schematic)</h1>
          <p>
            Interactive EPANET schematic from <code>L-TOWN.inp</code> (785 nodes, 909 links, 119 mapped sensors). Coordinates are schematic network layout coordinates, not geographic GPS.
          </p>
        </div>
        <span className="provenance-pill benchmark">SCHEMATIC · PROVENANCE: BENCHMARK</span>
      </div>

      <div className="panel" style={{ marginBlockEnd: 16 }}>
        <div className="toolbar" style={{ justifyContent: 'space-between' }}>
          <form onSubmit={handleSearchSubmit} className="toolbar">
            <Search size={15} className="muted" />
            <input
              type="text"
              className="input"
              placeholder="Search node/pipe ID (e.g. n54, p257, T1)"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              style={{ minInlineSize: 250 }}
            />
            <button type="submit" className="btn">Find</button>
          </form>

          <div className="toolbar">
            <SlidersHorizontal size={15} className="muted" />
            <select aria-label="Asset filter" className="select" value={assetFilter} onChange={(e) => setAssetFilter(e.target.value)}>
              <option value="all">All Assets</option>
              <option value="sensors">Sensors Only</option>
              <option value="pump_valve">Pumps, Valves &amp; Tanks</option>
            </select>
            <select aria-label="Visualization mode" className="select" value={mode} onChange={(e) => setMode(e.target.value)}>
              {MODES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
            </select>
            <button type="button" className="btn" aria-label="Zoom in" onClick={() => setZoom((z) => Math.min(6, z * 1.3))}><ZoomIn size={15} /></button>
            <button type="button" className="btn" aria-label="Zoom out" onClick={() => setZoom((z) => Math.max(0.6, z / 1.3))}><ZoomOut size={15} /></button>
            <button type="button" className="btn" aria-label="Reset view" onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }) }}><RotateCcw size={15} /></button>
          </div>
        </div>
      </div>

      <div className="grid-explorer">
        <div className="panel" style={{ padding: 12 }}>
          <svg
            ref={svgRef}
            className="schematic-canvas"
            viewBox={`0 0 ${W} ${H}`}
            onMouseDown={(e) => { dragRef.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y, moved: false } }}
            onMouseMove={(e) => {
              if (!dragRef.current) return
              const dx = e.clientX - dragRef.current.x
              const dy = e.clientY - dragRef.current.y
              if (Math.hypot(dx, dy) > 3) dragRef.current.moved = true
              setPan({
                x: dragRef.current.px + dx,
                y: dragRef.current.py + dy,
              })
            }}
            onMouseUp={() => { dragRef.current = null }}
            onMouseLeave={() => { dragRef.current = null }}
            role="img"
            aria-label="Interactive L-TOWN hydraulic network schematic"
          >
            <g transform={`translate(${pan.x} ${pan.y}) scale(${zoom})`}>
              {Object.values(topology.links).map((l) => {
                const u = topology.nodes[l.node1], v = topology.nodes[l.node2]
                if (!u || !v || u.x == null || v.x == null) return null
                const isSpecial = l.type !== 'pipe' || (mode === 'leaks' && (candidatePipes.has(l.id) || leakPipes.has(l.id)))
                return (
                  <line
                    key={l.id}
                    x1={sx(u.x)} y1={sy(u.y)} x2={sx(v.x)} y2={sy(v.y)}
                    stroke={linkColor(l)}
                    strokeWidth={isSpecial || (selected?.data?.id === l.id) ? 3 / Math.sqrt(zoom) : 1.3 / Math.sqrt(zoom)}
                    style={{ cursor: 'pointer' }}
                    onClick={() => setSelected({ kind: 'link', data: l })}
                  />
                )
              })}

              {Object.values(topology.nodes).map((n) => {
                if (n.x == null || n.y == null) return null
                const hasSens = Boolean(sensorByAsset[n.id]?.length)
                if (assetFilter === 'sensors' && !hasSens) return null
                if (assetFilter === 'pump_valve' && n.type === 'junction') return null
                const r = n.type !== 'junction' ? 5.5 : hasSens ? 3.8 : 2.0
                return (
                  <circle
                    key={n.id}
                    cx={sx(n.x)} cy={sy(n.y)} r={r / Math.sqrt(zoom)}
                    fill={nodeColor(n)}
                    stroke={selected?.data?.id === n.id ? '#fff' : 'none'}
                    strokeWidth={1.5 / Math.sqrt(zoom)}
                    style={{ cursor: 'pointer' }}
                    onClick={() => setSelected({ kind: 'node', data: n })}
                  />
                )
              })}
            </g>
          </svg>

          <div className="toolbar" style={{ marginBlockStart: 10, fontSize: 12 }}>
            <span className="mono"><span style={{ color: '#38bdf8' }}>●</span> Pressure/Reservoir</span>
            <span className="mono"><span style={{ color: '#22c55e' }}>●</span> Tank/Pump</span>
            <span className="mono"><span style={{ color: '#f59e0b' }}>●</span> Valve/Warning</span>
            <span className="mono"><span style={{ color: '#ef4444' }}>━</span> Leak/Candidate Pipe</span>
            <span className="mono muted" style={{ marginInlineStart: 'auto' }}>Drag to pan · Click node/pipe to inspect</span>
          </div>
        </div>

        <aside className="panel" aria-label="Asset contextual inspector">
          <div className="panel-header">
            <div className="panel-title">Asset Inspector</div>
            {selected && <span className="badge info">{selected.kind}: {selected.data.id}</span>}
          </div>

          {!selected ? (
            <div className="empty-state">
              Select any node, pipe, pump, valve, or tank in the schematic (or search an ID above) to inspect properties, sensor readings, connected assets, and incidents.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="mono" style={{ display: 'grid', gap: 6, fontSize: 12 }}>
                <div>Type: <b>{selected.data.type}</b></div>
                {selected.data.elevation != null && <div>Elevation: <b>{selected.data.elevation} m</b></div>}
                {selected.data.length != null && <div>Length: <b>{selected.data.length} m</b></div>}
                {selected.data.diameter != null && <div>Diameter: <b>{selected.data.diameter} mm</b></div>}
                {selected.data.roughness != null && <div>Roughness: <b>{selected.data.roughness}</b></div>}
                {pressureSnap[selected.data.id] != null && (
                  <div>Sample Pressure (2019-01-01): <b>{Number(pressureSnap[selected.data.id]).toFixed(2)} m</b></div>
                )}
              </div>

              <div>
                <div className="mono muted" style={{ marginBottom: 4 }}>Mapped Sensors ({sensorByAsset[selected.data.id]?.length || 0})</div>
                {sensorByAsset[selected.data.id]?.length ? (
                  <div className="toolbar">
                    {sensorByAsset[selected.data.id].map((s) => (
                      <span key={`${s.sensor_id}-${s.sensor_type}`} className="badge ok">{s.sensor_type} ({s.unit})</span>
                    ))}
                  </div>
                ) : (
                  <div className="muted" style={{ fontSize: 12 }}>No direct SCADA sensor on this asset.</div>
                )}
              </div>

              <div>
                <div className="mono muted" style={{ marginBottom: 4 }}>Connected Assets ({connectedAssets.length})</div>
                <div className="toolbar">
                  {connectedAssets.slice(0, 8).map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      className="btn"
                      style={{ padding: '4px 8px', fontSize: 12 }}
                      onClick={() => setSelected({ kind: selected.kind === 'node' ? 'link' : 'node', data: a })}
                    >
                      {a.id}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mono muted" style={{ marginBottom: 4 }}>Related Incidents ({relatedIncidents.length})</div>
                {relatedIncidents.length ? (
                  relatedIncidents.map((inc) => (
                    <div key={inc.id} className="mono" style={{ fontSize: 12 }}>
                      #{inc.id} [{inc.status}] {inc.title}
                    </div>
                  ))
                ) : (
                  <div className="muted" style={{ fontSize: 12 }}>No incidents on this asset.</div>
                )}
              </div>

              <button type="button" className="btn primary" onClick={flagIncidentForSelected}>
                <AlertCircle size={15} /> Flag Incident on {selected.data.id}
              </button>
            </div>
          )}
        </aside>
      </div>
    </div>
  )
}
