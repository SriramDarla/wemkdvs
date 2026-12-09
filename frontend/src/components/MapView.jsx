import React, { useEffect, useRef } from 'react'
import L from 'leaflet'
import { RAMP, colorOf } from '../lib/format.js'

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

export default function MapView({ data, selected, onSelect, tab, planK, reports, focus }) {
  const el = useRef(null)
  const m = useRef({})            // leaflet objects
  const onSelectRef = useRef(onSelect)
  onSelectRef.current = onSelect
  const maxp = data.cells[0].p

  // create the map once
  useEffect(() => {
    const map = L.map(el.current, { scrollWheelZoom: false, zoomControl: true, attributionControl: true })
    L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
      attribution: '&copy; OpenStreetMap &copy; CARTO', maxZoom: 19
    }).addTo(map)
    map.on('focus', () => map.scrollWheelZoom.enable())
    map.on('blur', () => map.scrollWheelZoom.disable())
    map.on('click', e => onSelectRef.current(e.latlng.lat, e.latlng.lng))
    m.current = {
      map,
      cellLayer: L.featureGroup().addTo(map),
      planLayer: L.layerGroup().addTo(map),
      reportLayer: L.layerGroup().addTo(map),
      rects: [], sel: null
    }
    return () => { map.remove(); m.current = {} }
  }, [])

  // risk cells
  useEffect(() => {
    const { map, cellLayer } = m.current
    cellLayer.clearLayers()
    m.current.rects = data.cells.map(c =>
      L.rectangle(c.b, {
        stroke: false, fillColor: colorOf(c, maxp),
        fillOpacity: 0.25 + 0.55 * Math.sqrt(c.p / maxp), interactive: false
      }).addTo(cellLayer))
    map.fitBounds(cellLayer.getBounds(), { padding: [20, 20] })
  }, [data, maxp])

  // plan-mode highlighting
  useEffect(() => {
    const { planLayer, rects } = m.current
    planLayer.clearLayers()
    const planning = tab === 'plan'
    rects.forEach((r, i) => {
      const base = 0.25 + 0.55 * Math.sqrt(data.cells[i].p / maxp)
      r.setStyle({ fillOpacity: planning ? (i < planK ? 0.85 : 0.06) : base })
    })
    if (planning) {
      data.cells.slice(0, Math.min(planK, 400)).forEach(c =>
        L.rectangle(c.b, { color: '#fff', weight: 1, fill: false, interactive: false }).addTo(planLayer))
    }
  }, [tab, planK, data, maxp])

  // selection marker
  useEffect(() => {
    const { map } = m.current
    if (m.current.sel) { map.removeLayer(m.current.sel); m.current.sel = null }
    if (!selected) return
    const { lat, lng, cell: c } = selected
    m.current.sel = L.layerGroup([
      L.rectangle(c ? c.b : [[lat - 0.0012, lng - 0.0016], [lat + 0.0012, lng + 0.0016]],
        { color: '#fff', weight: 2, fill: false, dashArray: c ? null : '4 4' }),
      L.circleMarker([lat, lng], { radius: 4, color: '#fff', weight: 2, fillColor: '#000', fillOpacity: 1 })
    ]).addTo(map)
  }, [selected])

  // report pins
  useEffect(() => {
    const { reportLayer } = m.current
    reportLayer.clearLayers()
    reports.forEach(r =>
      L.marker([r.lat, r.lng], { icon: L.divIcon({ className: '', html: '<div class="pin"></div>', iconSize: [14, 14] }) })
        .bindTooltip(`<b>${esc(r.type)}</b><br>${esc(r.severity)} · ${new Date(r.when).toLocaleString()}`)
        .addTo(reportLayer))
  }, [reports])

  // programmatic pan/zoom
  useEffect(() => {
    if (focus) m.current.map.setView([focus.lat, focus.lng], focus.zoom)
  }, [focus])

  return (
    <div className="mapwrap">
      <div ref={el} id="map" role="application" aria-label="Risk map" />
      {!selected && <div className="maphint mono">Click a block</div>}
      <div className="legend">
        <span className="mono muted" style={{ fontSize: 10 }}>Chance of a break, {data.fyear}</span>
        <div className="ramp">{RAMP.map(c => <span key={c} style={{ background: c }} />)}</div>
        <div className="ends"><span>lower</span><span>higher</span></div>
      </div>
    </div>
  )
}
