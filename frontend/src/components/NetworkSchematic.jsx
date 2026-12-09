import React, { useMemo, useRef, useState } from 'react'
import { ArrowUpRight, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react'

/**
 * Signature interactive L-TOWN schematic instrument.
 * Renders real EPANET coordinates from L-TOWN.inp with sensor markers,
 * suspected leak candidates, zoom/pan, and contextual asset selection.
 */
export default function NetworkSchematic({
  topology,
  sensors = [],
  suspectedPipes = [],
  benchmarkLeakPipes = [],
  onOpenExplorer,
}) {
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [selected, setSelected] = useState(null)
  const dragRef = useRef(null)

  const sensorNodeSet = useMemo(
    () => new Set(sensors.filter((s) => s.asset_kind === 'node' && s.sensor_type === 'pressure').map((s) => s.asset_id)),
    [sensors]
  )
  const suspectedSet = useMemo(() => new Set(suspectedPipes), [suspectedPipes])
  const benchmarkSet = useMemo(() => new Set(benchmarkLeakPipes), [benchmarkLeakPipes])

  const bounds = useMemo(() => {
    if (!topology?.nodes) return null
    const pts = Object.values(topology.nodes).filter((n) => n.x != null && n.y != null)
    if (!pts.length) return null
    const xs = pts.map((n) => n.x)
    const ys = pts.map((n) => n.y)
    return {
      minX: Math.min(...xs),
      maxX: Math.max(...xs),
      minY: Math.min(...ys),
      maxY: Math.max(...ys),
    }
  }, [topology])

  if (!topology || !bounds) {
    return <div className="loading-state mono">Loading L-TOWN network schematic…</div>
  }

  const W = 920
  const H = 480
  const PAD = 28
  const sx = (x) => PAD + ((x - bounds.minX) / (bounds.maxX - bounds.minX || 1)) * (W - PAD * 2)
  const sy = (y) => H - PAD - ((y - bounds.minY) / (bounds.maxY - bounds.minY || 1)) * (H - PAD * 2)

  return (
    <div className="panel" style={{ padding: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          padding: '12px 16px',
          borderBlockEnd: '1px solid var(--line)',
        }}
      >
        <div className="panel-title">
          L-TOWN Hydraulic Schematic
          <span className="mono muted" style={{ fontSize: 11 }}>
            {topology.summary.total_nodes} nodes · {topology.summary.total_links} links
          </span>
        </div>

        <div className="toolbar">
          <button type="button" className="btn" aria-label="Zoom in schematic" onClick={() => setZoom((z) => Math.min(5, z * 1.25))}>
            <ZoomIn size={14} />
          </button>
          <button type="button" className="btn" aria-label="Zoom out schematic" onClick={() => setZoom((z) => Math.max(0.7, z / 1.25))}>
            <ZoomOut size={14} />
          </button>
          <button type="button" className="btn" aria-label="Reset schematic view" onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }) }}>
            <RotateCcw size={14} />
          </button>
          <button type="button" className="btn primary" onClick={onOpenExplorer}>
            Full Explorer <ArrowUpRight size={14} />
          </button>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        style={{
          inlineSize: '100%',
          blockSize: 'auto',
          aspectRatio: `${W} / ${H}`,
          background: 'var(--bg)',
          cursor: 'grab',
          display: 'block',
        }}
        onMouseDown={(e) => { dragRef.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y } }}
        onMouseMove={(e) => {
          if (!dragRef.current) return
          setPan({
            x: dragRef.current.px + (e.clientX - dragRef.current.x),
            y: dragRef.current.py + (e.clientY - dragRef.current.y),
          })
        }}
        onMouseUp={() => { dragRef.current = null }}
        onMouseLeave={() => { dragRef.current = null }}
        role="img"
        aria-label="L-TOWN hydraulic distribution network schematic"
      >
        <g transform={`translate(${pan.x} ${pan.y}) scale(${zoom})`}>
          {/* Base pipes */}
          {Object.values(topology.links).map((l) => {
            const u = topology.nodes[l.node1]
            const v = topology.nodes[l.node2]
            if (!u || !v || u.x == null || v.x == null) return null
            const isSel = selected?.kind === 'link' && selected.data.id === l.id
            const isSuspected = suspectedSet.has(l.id)
            const isBenchLeak = benchmarkSet.has(l.id)

            let stroke = 'rgba(255, 255, 255, 0.16)'
            let width = 1.0
            if (l.type === 'pump') { stroke = '#4ade80'; width = 2.2 }
            else if (l.type === 'valve') { stroke = '#f5b942'; width = 2.0 }
            else if (isSuspected) { stroke = '#ff5a52'; width = 2.4 }
            else if (isBenchLeak) { stroke = 'rgba(245, 185, 66, 0.55)'; width = 1.5 }
            if (isSel) { stroke = '#ff5b1f'; width = 2.8 }

            return (
              <line
                key={l.id}
                x1={sx(u.x)}
                y1={sy(u.y)}
                x2={sx(v.x)}
                y2={sy(v.y)}
                stroke={stroke}
                strokeWidth={width / Math.sqrt(zoom)}
                style={{ cursor: 'pointer', transition: 'stroke 0.15s' }}
                onClick={() => setSelected({ kind: 'link', data: l })}
              />
            )
          })}

          {/* Nodes: reservoirs, tanks, sensors, junctions */}
          {Object.values(topology.nodes).map((n) => {
            if (n.x == null || n.y == null) return null
            const isSensor = sensorNodeSet.has(n.id)
            const isSpecial = n.type !== 'junction'
            const isSel = selected?.kind === 'node' && selected.data.id === n.id
            if (!isSensor && !isSpecial && !isSel) return null

            let fill = '#7cc4ff'
            let r = 3.2
            if (n.type === 'reservoir') { fill = '#7cc4ff'; r = 5.2 }
            if (n.type === 'tank') { fill = '#4ade80'; r = 5.0 }
            if (isSel) { fill = '#ff5b1f'; r = 5.5 }

            return (
              <circle
                key={n.id}
                cx={sx(n.x)}
                cy={sy(n.y)}
                r={r / Math.sqrt(zoom)}
                fill={fill}
                stroke="var(--bg)"
                strokeWidth={1.2 / Math.sqrt(zoom)}
                style={{ cursor: 'pointer' }}
                onClick={() => setSelected({ kind: 'node', data: n })}
              />
            )
          })}
        </g>
      </svg>

      {/* Instrument Footer: Legend + Contextual Selection Readout */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          padding: '10px 16px',
          borderBlockStart: '1px solid var(--line)',
          background: 'var(--panel)',
        }}
      >
        <div className="toolbar" style={{ gap: 14 }}>
          <span className="mono muted"><span style={{ color: '#7cc4ff' }}>●</span> Pressure Sensor / Reservoir</span>
          <span className="mono muted"><span style={{ color: '#4ade80' }}>●</span> Tank / Pump</span>
          <span className="mono muted"><span style={{ color: '#f5b942' }}>━</span> Valve / Benchmark Leak</span>
          <span className="mono muted"><span style={{ color: '#ff5a52' }}>━</span> Model Suspected Region</span>
        </div>

        <div className="mono" style={{ fontSize: 11 }}>
          {selected ? (
            <span>
              SELECTED: <b>{selected.data.id}</b> ({selected.data.type})
              {selected.data.length != null ? ` · L=${selected.data.length}m` : ''}
              {selected.data.diameter != null ? ` · D=${selected.data.diameter}mm` : ''}
              {selected.data.elevation != null ? ` · Elev=${selected.data.elevation}m` : ''}
            </span>
          ) : (
            <span className="muted">Schematic coordinates (not GPS) · Click any pipe or sensor to inspect</span>
          )}
        </div>
      </div>
    </div>
  )
}
