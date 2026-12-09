import React, { useEffect, useRef } from 'react'

function HeroField({ cells }) {
  const ref = useRef(null)
  useEffect(() => {
    const cv = ref.current, ctx = cv.getContext('2d')
    let lat0 = Infinity, lat1 = -Infinity, lon0 = Infinity, lon1 = -Infinity
    cells.forEach(c => {
      lat0 = Math.min(lat0, c.b[0][0]); lat1 = Math.max(lat1, c.b[1][0])
      lon0 = Math.min(lon0, c.b[0][1]); lon1 = Math.max(lon1, c.b[1][1])
    })
    const maxp = cells[0].p
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
    let raf = null

    function draw(t) {
      const w = (cv.width = cv.clientWidth * devicePixelRatio)
      const h = (cv.height = cv.clientHeight * devicePixelRatio)
      const s = Math.min((w * 0.62) / (lon1 - lon0), (h * 0.9) / (lat1 - lat0))
      const ox = w * 0.62 - ((lon1 - lon0) * s) / 2 + w * 0.08
      const oy = h * 0.48 + ((lat1 - lat0) * s) / 2
      ctx.clearRect(0, 0, w, h)
      cells.forEach((c, i) => {
        const x = ox + (c.b[0][1] - lon0) * s
        const y = oy - (c.b[1][0] - lat0) * s
        const sz = Math.max((c.b[1][1] - c.b[0][1]) * s - 1.5, 1)
        const r = Math.sqrt(c.p / maxp)
        const pulse = c.top && !reduce ? 0.55 + 0.45 * Math.sin(t / 900 + i) : 1
        ctx.fillStyle = c.top ? `rgba(255,91,31,${0.35 + 0.6 * r * pulse})` : `rgba(237,237,237,${0.04 + 0.22 * r})`
        ctx.fillRect(x, y, sz, sz)
      })
    }
    const loop = t => { draw(t); raf = requestAnimationFrame(loop) }
    if (reduce) draw(0); else raf = requestAnimationFrame(loop)
    const onResize = () => reduce && draw(0)
    addEventListener('resize', onResize)
    const io = new IntersectionObserver(([e]) => {
      if (reduce) return
      if (e.isIntersecting) { if (!raf) raf = requestAnimationFrame(loop) }
      else { cancelAnimationFrame(raf); raf = null }
    })
    io.observe(cv)
    return () => { cancelAnimationFrame(raf); io.disconnect(); removeEventListener('resize', onResize) }
  }, [cells])
  return <canvas id="field" ref={ref} aria-hidden="true" />
}

export default function Hero({ data, onGo }) {
  return (
    <header className="hero">
      <HeroField cells={data.cells} />
      <div className="wrap">
        <div className="kicker mono"><b>●</b>&nbsp; {data.city} / Forecast {data.fyear}</div>
        <h1>Find the break before it finds you.</h1>
        <p className="lead">Pipewatch learns from every recorded water-main break in the city and ranks each block by its chance of breaking next year. Check your street, report a leak, or plan where crews should look first.</p>
        <div className="row">
          <a className="btn" href="#app" onClick={() => onGo('check')}>Check your street →</a>
          <a className="btn ghost" href="#app" onClick={() => onGo('report')}>Report a leak</a>
        </div>
      </div>
      <div className="scroll mono">Scroll to explore ↓</div>
    </header>
  )
}
