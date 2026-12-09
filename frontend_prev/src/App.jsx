import React, { useEffect, useState } from 'react'
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Database,
  LayoutDashboard,
  Menu,
  Network,
  Settings,
  TrendingUp,
  X,
} from 'lucide-react'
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
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'explorer', label: 'Network Explorer', icon: Network },
  { id: 'monitoring', label: 'Monitoring', icon: Activity },
  { id: 'incidents', label: 'Incidents', icon: AlertTriangle },
  { id: 'forecasts', label: 'Forecasts', icon: TrendingUp },
]

const SYSTEM_NAV = [
  { id: 'data-sources', label: 'Data Sources', icon: Database },
  { id: 'models', label: 'Model Performance', icon: BarChart3 },
  { id: 'settings', label: 'Settings', icon: Settings },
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

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileNavOpen ? 'open' : ''}`} aria-label="Primary navigation">
        <div className="brand">
          <div className="brand-lockup">
            <div className="brand-name">
              <span className="brand-mark" aria-hidden="true" />
              WATER INTELLIGENCE
            </div>
            <div className="brand-sub">L-TOWN OPS · v0.2</div>
          </div>
          {mobileNavOpen && (
            <button type="button" className="mobile-menu-btn" aria-label="Close navigation" onClick={() => setMobileNavOpen(false)}>
              <X size={15} />
            </button>
          )}
        </div>

        <div>
          <div className="nav-section-label">Operations</div>
          <nav className="nav-list">
            {PRIMARY_NAV.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                className="nav-btn"
                aria-current={section === id ? 'page' : undefined}
                onClick={() => navigate(id)}
              >
                <Icon size={15} aria-hidden="true" />
                <span>{label}</span>
              </button>
            ))}
          </nav>
        </div>

        <div>
          <div className="nav-section-label">Governance &amp; Models</div>
          <nav className="nav-list">
            {SYSTEM_NAV.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                className="nav-btn"
                aria-current={section === id ? 'page' : undefined}
                onClick={() => navigate(id)}
              >
                <Icon size={15} aria-hidden="true" />
                <span>{label}</span>
              </button>
            ))}
          </nav>
        </div>

        <div className="sidebar-provenance">
          <div className="sidebar-provenance-title">Data Provenance</div>
          <div className="muted">
            BattLeDIM L-Town benchmark (Cyprus synthetic model) + WNTR PDD simulations. No live utility feed connected.
          </div>
        </div>
      </aside>

      <header className="topbar">
        <div className="topbar-left">
          <button
            type="button"
            className="mobile-menu-btn"
            aria-label="Open navigation"
            onClick={() => setMobileNavOpen(true)}
          >
            <Menu size={15} />
          </button>
          <span className="mono" style={{ fontWeight: 500 }}>L-TOWN DISTRIBUTION NETWORK</span>
          <div className="topbar-context">
            <span className="topbar-divider" aria-hidden="true" />
            <span>SPLIT: {settings.defaultSplit}</span>
            <span className="topbar-divider" aria-hidden="true" />
            <span>{splitLabel}</span>
          </div>
        </div>

        <div className="benchmark-indicator" title="Dataset provenance: BattLeDIM L-Town benchmark, not live utility telemetry">
          <span className="benchmark-dot" aria-hidden="true" />
          <span>HISTORICAL BENCHMARK · NOT LIVE TELEMETRY</span>
        </div>
      </header>

      <main className="main-content">
        {section === 'overview' && <OverviewView onNavigate={navigate} settings={settings} />}
        {section === 'explorer' && <NetworkExplorerView />}
        {section === 'monitoring' && <MonitoringView settings={settings} />}
        {section === 'incidents' && <IncidentsView />}
        {section === 'forecasts' && <ForecastsView settings={settings} />}
        {section === 'data-sources' && <DataSourcesView />}
        {section === 'models' && <ModelPerformanceView />}
        {section === 'settings' && <SettingsView settings={settings} setSettings={setSettings} />}
      </main>
    </div>
  )
}
