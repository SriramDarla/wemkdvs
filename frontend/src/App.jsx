import React, { useEffect, useState } from 'react'
import useLocalStorage from './lib/useLocalStorage.js'
import OverviewView from './views/OverviewView.jsx'
import NetworkExplorerView from './views/NetworkExplorerView.jsx'
import MonitoringView from './views/MonitoringView.jsx'
import IncidentsView from './views/IncidentsView.jsx'
import ForecastsView from './views/ForecastsView.jsx'
import DataSourcesView from './views/DataSourcesView.jsx'
import ModelPerformanceView from './views/ModelPerformanceView.jsx'
import SettingsView from './views/SettingsView.jsx'

const PRIMARY_NAV = [
  { id: 'overview', label: 'Overview' },
  { id: 'explorer', label: 'Network Explorer' },
  { id: 'monitoring', label: 'Monitoring' },
  { id: 'incidents', label: 'Incidents' },
  { id: 'forecasts', label: 'Forecasts' },
]

const SYSTEM_NAV = [
  { id: 'data-sources', label: 'Data Sources' },
  { id: 'models', label: 'Model Performance' },
  { id: 'settings', label: 'Settings' },
]

export default function App() {
  const [section, setSection] = useState('overview')
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [settings, setSettings] = useLocalStorage('wi_settings', {
    theme: 'dark',
    defaultSplit: 'test_2019',
  })

  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme || 'dark'
  }, [settings.theme])

  function navigate(id) {
    setSection(id)
    setMobileNavOpen(false)
  }

  const splitLabel = settings.defaultSplit === 'train_2018' ? '2018-01-01 — 2018-12-31' : '2019-01-01 — 2019-12-31'

  const ALL_NAV = [...PRIMARY_NAV, ...SYSTEM_NAV]
  const idx = (n) => String(n).padStart(2, '0')

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') setMobileNavOpen(false) }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    document.body.style.overflow = mobileNavOpen ? 'hidden' : ''
    return () => { document.body.style.overflow = '' }
  }, [mobileNavOpen])

  useEffect(() => { window.scrollTo({ top: 0 }) }, [section])

  const page = (node) => <div className="page" key={section}>{node}</div>

  return (
    <div className="app-shell">
      <header className="topbar">
        <button type="button" className="brand-name" onClick={() => navigate('overview')} aria-label="Water Intelligence — home">
          <span className="brand-mark" aria-hidden="true" />
          Water Intelligence
        </button>

        <nav className="nav-list" aria-label="Primary navigation">
          {PRIMARY_NAV.map(({ id, label }, i) => (
            <button
              key={id}
              type="button"
              className="nav-btn"
              aria-current={section === id ? 'page' : undefined}
              onClick={() => navigate(id)}
            >
              <span className="nav-idx">{idx(i)}</span>
              <span>{label}</span>
            </button>
          ))}
        </nav>

        <div className="topbar-right">
          <div className="benchmark-indicator" title={`Dataset provenance: BattLeDIM L-Town benchmark, not live utility telemetry · split ${settings.defaultSplit} (${splitLabel})`}>
            <span className="benchmark-dot" aria-hidden="true" />
            <span>HISTORICAL BENCHMARK · NOT LIVE</span>
          </div>
          <button type="button" className="menu-btn" aria-expanded={mobileNavOpen} aria-controls="index-overlay" onClick={() => setMobileNavOpen(true)}>
            Index
          </button>
        </div>
      </header>

      <div id="index-overlay" className={`index-overlay ${mobileNavOpen ? 'open' : ''}`} role="dialog" aria-label="Site index" aria-hidden={!mobileNavOpen}>
        <div className="index-head">
          <span className="mono muted">L-TOWN OPS · v0.2 · SPLIT {settings.defaultSplit}</span>
          <button type="button" className="menu-btn" onClick={() => setMobileNavOpen(false)} tabIndex={mobileNavOpen ? 0 : -1}>
            Close
          </button>
        </div>
        <nav className="index-list" aria-label="All sections">
          {ALL_NAV.map(({ id, label }, i) => (
            <button
              key={id}
              type="button"
              className="index-item"
              tabIndex={mobileNavOpen ? 0 : -1}
              aria-current={section === id ? 'page' : undefined}
              onClick={() => navigate(id)}
            >
              <span className="idx">{idx(i)}</span>
              <span className="lbl">{label}</span>
              <span className="arr">↗</span>
            </button>
          ))}
        </nav>
        <div className="index-foot">
          <div className="sidebar-provenance">
            <div className="sidebar-provenance-title">Data Provenance</div>
            BattLeDIM L-Town benchmark (Cyprus synthetic model) + WNTR PDD simulations. No live utility feed connected.
          </div>
          <span className="mono">{splitLabel}</span>
        </div>
      </div>

      <main className="main-content">
        {section === 'overview' && page(<OverviewView onNavigate={navigate} settings={settings} />)}
        {section === 'explorer' && page(<NetworkExplorerView />)}
        {section === 'monitoring' && page(<MonitoringView settings={settings} />)}
        {section === 'incidents' && page(<IncidentsView />)}
        {section === 'forecasts' && page(<ForecastsView settings={settings} />)}
        {section === 'data-sources' && page(<DataSourcesView />)}
        {section === 'models' && page(<ModelPerformanceView />)}
        {section === 'settings' && page(<SettingsView settings={settings} setSettings={setSettings} />)}
      </main>
    </div>
  )
}
