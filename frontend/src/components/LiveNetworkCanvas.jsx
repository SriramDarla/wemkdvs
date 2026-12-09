import React, { useEffect, useMemo, useRef, useState } from 'react'
import { RotateCcw, ZoomIn, ZoomOut } from 'lucide-react'

/** Map signed pressure deviation (m) to diverging color: blue (+dP) -> neutral -> red (-dP). */
function divergingColor(delta, alpha = 1) {
  if (delta == null || Number.isNaN(delta)) return `rgba(92, 100, 112, ${alpha})`
  // Negative delta = pressure drop (leak bloom)
  if (delta < -0.15) {
    const t = Math.min(1, Math.abs(delta) / 3.0)
    const r = Math.round(110 + t * 138)
    const g = Math.round(115 - t * 45)
    const b = Math.round(125 - t * 65)
    return `rgba(${r}, ${g}, ${b}, ${alpha})`
  }
  if (delta > 0.15) {
    const t = Math.min(1, delta / 3.0)
    const r = Math.round(95 - t * 35)
    const g = Math.round(125 + t * 65)
    const b = Math.round(140 + t * 115)
    return `rgba(${r}, ${g}, ${b}, ${alpha})`
  }
  return `rgba(92, 102, 118, ${alpha})`
}

/**
 * High-performance 60fps HTML5 Canvas renderer for the 785-node / 909-link L-TOWN network.
 * Supports diverging pressure coloring, animated flow dashes, pulsing sensors,
 * Dijkstra candidate heatmap glow, ground-truth reveal, and click-to-select/guess/inject.
 */
export default function LiveNetworkCanvas({
  topology,
  sensors = [],
  pipePrimarySensor = {},
  deltas = {},
  topCandidates = [],
  groundTruthPipes = [],
  revealTruth = false,
  operatorGuessPipe = null,
  selectedPipe = null,
  focusPipeId = null,
  isPlaying = false,
  animateFlow = true,
  onSelectPipe,
  onHoverSensor,
}) {
  const canvasRef = useRef(null)
  const [transform, setTransform] = useState({ scale: 1, tx: 0, ty: 0 })
  const [isDragging, setIsDragging] = useState(false)
  const dragRef = useRef(null)
  const dashOffsetRef = useRef(0)

  // Cursor-centered mouse-wheel / trackpad pinch zoom
  useEffect(() => {
    const el = canvasRef.current
    if (!el) return undefined
    const handleWheel = (e) => {
      e.preventDefault()
      const rect = el.getBoundingClientRect()
      const mx = e.clientX - rect.left
      const my = e.clientY - rect.top
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12
      setTransform((t) => {
        const nextScale = Math.max(0.5, Math.min(8, t.scale * factor))
        const ratio = nextScale / t.scale
        return {
          scale: nextScale,
          tx: mx - (mx - t.tx) * ratio,
          ty: my - (my - t.ty) * ratio,
        }
      })
    }
    el.addEventListener('wheel', handleWheel, { passive: false })
    return () => el.removeEventListener('wheel', handleWheel)
  }, [])

  const sensorNodes = useMemo(
    () => new Set(sensors.filter((s) => s.asset_kind === 'node' && s.sensor_type === 'pressure').map((s) => s.asset_id)),
    [sensors]
  )

  const candidateRank = useMemo(() => {
    const m = {}
    topCandidates.forEach((c) => { m[c.pipe_id] = c.rank })
    return m
  }, [topCandidates])

  const gtSet = useMemo(() => new Set(groundTruthPipes), [groundTruthPipes])

  const bounds = useMemo(() => {
    if (!topology?.nodes) return null
    const pts = Object.values(topology.nodes).filter((n) => n.x != null && n.y != null)
    if (!pts.length) return null
    const xs = pts.map((n) => n.x)
    const ys = pts.map((n) => n.y)
    return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) }
  }, [topology])

  // Smoothly center/zoom when a user clicks a Top-5 candidate pipe
  useEffect(() => {
    if (!focusPipeId || !topology || !bounds || !canvasRef.current) return
    const link = topology.links[focusPipeId]
    if (!link) return
    const u = topology.nodes[link.node1]
    const v = topology.nodes[link.node2]
    if (!u || !v || u.x == null || v.x == null) return

    const rect = canvasRef.current.getBoundingClientRect()
    const W = rect.width || 900
    const H = rect.height || 520
    const pad = 36
    const sx = (x) => pad + ((x - bounds.minX) / (bounds.maxX - bounds.minX || 1)) * (W - pad * 2)
    const sy = (y) => H - pad - ((y - bounds.minY) / (bounds.maxY - bounds.minY || 1)) * (H - pad * 2)
    const cx = (sx(u.x) + sx(v.x)) / 2
    const cy = (sy(u.y) + sy(v.y)) / 2
    const targetScale = 2.6
    setTransform({
      scale: targetScale,
      tx: W / 2 - cx * targetScale,
      ty: H / 2 - cy * targetScale,
    })
  }, [focusPipeId, topology, bounds])

  // 60fps animation loop for pulsing sensors & animated flow dashes
  useEffect(() => {
    if (!topology || !bounds) return undefined
    let rafId = 0

    const render = (timeMs) => {
      const canvas = canvasRef.current
      if (!canvas) return
      const rect = canvas.getBoundingClientRect()
      const W = rect.width || 900
      const H = rect.height || 520
      const dpr = window.devicePixelRatio || 1
      if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
        canvas.width = Math.round(W * dpr)
        canvas.height = Math.round(H * dpr)
      }

      const ctx = canvas.getContext('2d')
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.fillStyle = '#090a0c'
      ctx.fillRect(0, 0, W, H)

      const pad = 36
      const sx = (x) => pad + ((x - bounds.minX) / (bounds.maxX - bounds.minX || 1)) * (W - pad * 2)
      const sy = (y) => H - pad - ((y - bounds.minY) / (bounds.maxY - bounds.minY || 1)) * (H - pad * 2)

      ctx.save()
      ctx.translate(transform.tx, transform.ty)
      ctx.scale(transform.scale, transform.scale)

      if (isPlaying && animateFlow) {
        dashOffsetRef.current = (dashOffsetRef.current - 0.6) % 24
      }

      const links = Object.values(topology.links)

      // 1. Draw pipes colored by diverging delta-P of nearest sensor
      for (let i = 0; i < links.length; i++) {
        const l = links[i]
        const u = topology.nodes[l.node1]
        const v = topology.nodes[l.node2]
        if (!u || !v || u.x == null || v.x == null) continue

        const x1 = sx(u.x), y1 = sy(u.y)
        const x2 = sx(v.x), y2 = sy(v.y)
        const primary = pipePrimarySensor[l.id]
        const dp = primary != null ? deltas[primary] : 0
        const rank = candidateRank[l.id]
        const isGt = revealTruth && gtSet.has(l.id)
        const isSel = selectedPipe === l.id
        const isGuess = operatorGuessPipe === l.id

        // Glow halo for Top-5 Dijkstra localization candidates
        if (rank && rank <= 5) {
          ctx.beginPath()
          ctx.moveTo(x1, y1)
          ctx.lineTo(x2, y2)
          ctx.strokeStyle = rank === 1 ? 'rgba(248, 81, 73, 0.45)' : 'rgba(200, 164, 110, 0.35)'
          ctx.lineWidth = (8 - rank) / Math.sqrt(transform.scale)
          ctx.stroke()
        }

        // Base pipe stroke
        ctx.beginPath()
        ctx.moveTo(x1, y1)
        ctx.lineTo(x2, y2)
        if (isGt) {
          ctx.strokeStyle = '#3fb950'
          ctx.lineWidth = 3.2 / Math.sqrt(transform.scale)
        } else if (isSel || isGuess) {
          ctx.strokeStyle = '#c8a46e'
          ctx.lineWidth = 3.0 / Math.sqrt(transform.scale)
        } else if (l.type === 'pump') {
          ctx.strokeStyle = '#3fb950'
          ctx.lineWidth = 2.2 / Math.sqrt(transform.scale)
        } else if (l.type === 'valve') {
          ctx.strokeStyle = '#d29922'
          ctx.lineWidth = 2.0 / Math.sqrt(transform.scale)
        } else {
          ctx.strokeStyle = divergingColor(dp, 0.85)
          ctx.lineWidth = (rank && rank <= 5 ? 2.2 : 1.25) / Math.sqrt(transform.scale)
        }
        ctx.stroke()

        // Subtle animated flow dashes on pipes during playback
        if (isPlaying && animateFlow && l.type === 'pipe') {
          ctx.save()
          ctx.beginPath()
          ctx.moveTo(x1, y1)
          ctx.lineTo(x2, y2)
          ctx.setLineDash([3 / transform.scale, 9 / transform.scale])
          ctx.lineDashOffset = dashOffsetRef.current / transform.scale
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)'
          ctx.lineWidth = 0.8 / Math.sqrt(transform.scale)
          ctx.stroke()
          ctx.restore()
        }

        // Ground-truth target ring
        if (isGt) {
          const mx = (x1 + x2) / 2
          const my = (y1 + y2) / 2
          ctx.beginPath()
          ctx.arc(mx, my, 9 / Math.sqrt(transform.scale), 0, Math.PI * 2)
          ctx.strokeStyle = '#3fb950'
          ctx.lineWidth = 2 / Math.sqrt(transform.scale)
          ctx.stroke()
        }

        // Operator guess ring
        if (isGuess) {
          const mx = (x1 + x2) / 2
          const my = (y1 + y2) / 2
          ctx.beginPath()
          ctx.arc(mx, my, 8 / Math.sqrt(transform.scale), 0, Math.PI * 2)
          ctx.strokeStyle = '#c8a46e'
          ctx.lineWidth = 2 / Math.sqrt(transform.scale)
          ctx.stroke()
        }
      }

      // 2. Draw tanks, reservoirs, and pulsing pressure sensors
      const pulse = 0.5 + 0.5 * Math.sin(timeMs / 240)
      const nodes = Object.values(topology.nodes)
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i]
        if (n.x == null || n.y == null) continue
        const isSens = sensorNodes.has(n.id)
        const isSpecial = n.type !== 'junction'
        if (!isSens && !isSpecial) continue

        const nx = sx(n.x)
        const ny = sy(n.y)
        const dp = deltas[n.id] ?? 0

        if (isSens && Math.abs(dp) > 0.5) {
          ctx.beginPath()
          ctx.arc(nx, ny, (5 + pulse * 6) / Math.sqrt(transform.scale), 0, Math.PI * 2)
          ctx.strokeStyle = dp < 0 ? `rgba(248, 81, 73, ${0.7 - pulse * 0.5})` : `rgba(56, 189, 248, ${0.7 - pulse * 0.5})`
          ctx.lineWidth = 1.4 / Math.sqrt(transform.scale)
          ctx.stroke()
        }

        ctx.beginPath()
        const r = (isSpecial ? 5.0 : 3.1) / Math.sqrt(transform.scale)
        ctx.arc(nx, ny, r, 0, Math.PI * 2)
        ctx.fillStyle = n.type === 'tank' ? '#3fb950' : n.type === 'reservoir' ? '#79c0ff' : divergingColor(dp, 1)
        ctx.fill()
        ctx.strokeStyle = '#090a0c'
        ctx.lineWidth = 1 / Math.sqrt(transform.scale)
        ctx.stroke()
      }

      ctx.restore()
      if (isPlaying || Object.values(deltas).some((v) => Math.abs(v) > 0.5)) {
        rafId = requestAnimationFrame(render)
      }
    }

    rafId = requestAnimationFrame(render)
    return () => cancelAnimationFrame(rafId)
  }, [topology, bounds, transform, deltas, topCandidates, groundTruthPipes, revealTruth, operatorGuessPipe, selectedPipe, isPlaying, animateFlow, pipePrimarySensor, sensorNodes, candidateRank, gtSet])

  function findNearestPipe(clientX, clientY) {
    if (!canvasRef.current || !topology || !bounds) return { pipe: null, sensor: null }
    const rect = canvasRef.current.getBoundingClientRect()
    const W = rect.width
    const H = rect.height
    const pad = 36
    const sx = (x) => pad + ((x - bounds.minX) / (bounds.maxX - bounds.minX || 1)) * (W - pad * 2)
    const sy = (y) => H - pad - ((y - bounds.minY) / (bounds.maxY - bounds.minY || 1)) * (H - pad * 2)

    const wx = (clientX - rect.left - transform.tx) / transform.scale
    const wy = (clientY - rect.top - transform.ty) / transform.scale

    let bestPipe = null
    let bestDist = 14 / transform.scale
    for (const l of Object.values(topology.links)) {
      const u = topology.nodes[l.node1]
      const v = topology.nodes[l.node2]
      if (!u || !v || u.x == null || v.x == null) continue
      const mx = (sx(u.x) + sx(v.x)) / 2
      const my = (sy(u.y) + sy(v.y)) / 2
      const d = Math.hypot(wx - mx, wy - my)
      if (d < bestDist) {
        bestDist = d
        bestPipe = l
      }
    }

    let bestSensor = null
    let sensDist = 14 / transform.scale
    for (const sId of sensorNodes) {
      const n = topology.nodes[sId]
      if (!n || n.x == null) continue
      const d = Math.hypot(wx - sx(n.x), wy - sy(n.y))
      if (d < sensDist) {
        sensDist = d
        bestSensor = n.id
      }
    }

    return { pipe: bestPipe, sensor: bestSensor }
  }

  return (
    <div style={{ position: 'relative', inlineSize: '100%' }}>
      <canvas
        ref={canvasRef}
        style={{
          inlineSize: '100%',
          blockSize: 520,
          display: 'block',
          cursor: isDragging ? 'grabbing' : 'grab',
          borderRadius: 2,
          border: '1px solid var(--line)',
        }}
        onMouseDown={(e) => {
          setIsDragging(true)
          dragRef.current = { x: e.clientX, y: e.clientY, tx: transform.tx, ty: transform.ty, moved: false }
        }}
        onMouseMove={(e) => {
          if (dragRef.current) {
            const dx = e.clientX - dragRef.current.x
            const dy = e.clientY - dragRef.current.y
            if (Math.hypot(dx, dy) > 3) dragRef.current.moved = true
            setTransform((t) => ({ ...t, tx: dragRef.current.tx + dx, ty: dragRef.current.ty + dy }))
            return
          }
          if (onHoverSensor) {
            const { sensor } = findNearestPipe(e.clientX, e.clientY)
            onHoverSensor(sensor)
          }
        }}
        onMouseUp={(e) => {
          setIsDragging(false)
          const wasDrag = dragRef.current?.moved
          dragRef.current = null
          if (!wasDrag && onSelectPipe) {
            const { pipe } = findNearestPipe(e.clientX, e.clientY)
            if (pipe) onSelectPipe(pipe)
          }
        }}
        onMouseLeave={() => {
          setIsDragging(false)
          dragRef.current = null
          if (onHoverSensor) onHoverSensor(null)
        }}
      />

      <div className="toolbar" style={{ position: 'absolute', top: 12, right: 12 }}>
        <button type="button" className="btn" aria-label="Zoom in" onClick={() => setTransform((t) => ({ ...t, scale: Math.min(6, t.scale * 1.25) }))}>
          <ZoomIn size={14} />
        </button>
        <button type="button" className="btn" aria-label="Zoom out" onClick={() => setTransform((t) => ({ ...t, scale: Math.max(0.7, t.scale / 1.25) }))}>
          <ZoomOut size={14} />
        </button>
        <button type="button" className="btn" aria-label="Reset zoom" onClick={() => setTransform({ scale: 1, tx: 0, ty: 0 })}>
          <RotateCcw size={14} />
        </button>
      </div>
    </div>
  )
}
