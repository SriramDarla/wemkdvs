import React, { useEffect, useRef } from 'react'

// Decorative, data-independent background: a slow-drifting star field whose
// nearby points are joined by hairlines (reads as a pipe network), with a few
// ember nodes pulsing like detected anomalies. Purely visual — no API data.
export default function HeroField() {
  const ref = useRef(null)

  useEffect(() => {
    const cv = ref.current
    const ctx = cv.getContext('2d')
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
    const root = document.documentElement
    let ink = '242,241,237'
    let ember = '255,91,31'
    const readTheme = () => {
      const light = root.dataset.theme === 'light'
      ink = light ? '10,10,10' : '242,241,237'
      ember = light ? '224,68,10' : '255,91,31'
    }
    readTheme()
    const mo = new MutationObserver(readTheme)
    mo.observe(root, { attributes: true, attributeFilter: ['data-theme'] })

    let w = 0, h = 0, dpr = 1, raf = null
    let pts = []
    const mouse = { x: 0.5, y: 0.5, tx: 0.5, ty: 0.5 }

    function seed() {
      dpr = Math.min(devicePixelRatio || 1, 2)
      w = cv.clientWidth
      h = cv.clientHeight
      cv.width = w * dpr
      cv.height = h * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      const n = Math.round(Math.min(150, (w * h) / 9000))
      pts = Array.from({ length: n }, (_, i) => ({
        x: Math.random() * w,
        y: Math.random() * h,
        vx: (Math.random() - 0.5) * 0.12,
        vy: (Math.random() - 0.5) * 0.12,
        z: 0.3 + Math.random() * 0.7,
        hot: i % 23 === 0,
        ph: Math.random() * 6.28,
      }))
    }

    function frame(t) {
      mouse.x += (mouse.tx - mouse.x) * 0.04
      mouse.y += (mouse.ty - mouse.y) * 0.04
      ctx.clearRect(0, 0, w, h)
      const px = (mouse.x - 0.5) * 36
      const py = (mouse.y - 0.5) * 36
      const link = Math.min(150, w / 8)

      for (const p of pts) {
        if (!reduce) {
          p.x += p.vx
          p.y += p.vy
          if (p.x < -20) p.x = w + 20
          if (p.x > w + 20) p.x = -20
          if (p.y < -20) p.y = h + 20
          if (p.y > h + 20) p.y = -20
        }
        p.sx = p.x + px * p.z
        p.sy = p.y + py * p.z
      }

      ctx.lineWidth = 0.6
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i]
        for (let j = i + 1; j < pts.length; j++) {
          const b = pts[j]
          const dx = a.sx - b.sx
          const dy = a.sy - b.sy
          const d = dx * dx + dy * dy
          if (d < link * link) {
            const k = 1 - Math.sqrt(d) / link
            ctx.strokeStyle = `rgba(${ink},${0.3 * k})`
            ctx.beginPath()
            ctx.moveTo(a.sx, a.sy)
            ctx.lineTo(b.sx, b.sy)
            ctx.stroke()
          }
        }
      }

      for (const p of pts) {
        if (p.hot) {
          const pulse = reduce ? 1 : 0.5 + 0.5 * Math.sin(t / 700 + p.ph)
          ctx.fillStyle = `rgba(${ember},${0.25 + 0.5 * pulse})`
          ctx.beginPath()
          ctx.arc(p.sx, p.sy, 2.4, 0, 6.283)
          ctx.fill()
          ctx.strokeStyle = `rgba(${ember},${0.35 * (1 - pulse)})`
          ctx.beginPath()
          ctx.arc(p.sx, p.sy, 4 + pulse * 14, 0, 6.283)
          ctx.stroke()
        } else {
          ctx.fillStyle = `rgba(${ink},${0.4 + 0.6 * p.z})`
          ctx.fillRect(p.sx, p.sy, 1.2 * p.z + 0.4, 1.2 * p.z + 0.4)
        }
      }
    }

    const loop = (t) => { frame(t); raf = requestAnimationFrame(loop) }
    const start = () => { if (!raf && !reduce) raf = requestAnimationFrame(loop) }
    const stop = () => { cancelAnimationFrame(raf); raf = null }

    seed()
    if (reduce) frame(0)
    else start()

    const onResize = () => { seed(); if (reduce) frame(0) }
    const onMove = (e) => {
      mouse.tx = e.clientX / innerWidth
      mouse.ty = e.clientY / innerHeight
    }
    addEventListener('resize', onResize)
    addEventListener('pointermove', onMove, { passive: true })
    const io = new IntersectionObserver(([e]) => (e.isIntersecting ? start() : stop()))
    io.observe(cv)

    return () => {
      stop()
      io.disconnect()
      mo.disconnect()
      removeEventListener('resize', onResize)
      removeEventListener('pointermove', onMove)
    }
  }, [])

  return <canvas ref={ref} className="hero-canvas" aria-hidden="true" />
}
