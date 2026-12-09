import React from 'react'

export default function SettingsView({ settings, setSettings }) {
  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Platform Settings</h1>
          <p>Configure display preferences, default benchmark dataset split, and unit conventions.</p>
        </div>
      </div>

      <div className="panel" style={{ maxInlineSize: 640, display: 'grid', gap: 16 }}>
        <div>
          <label className="mono muted" style={{ display: 'block', marginBottom: 6 }}>Color Scheme</label>
          <select
            className="select"
            value={settings.theme}
            onChange={(e) => setSettings((s) => ({ ...s, theme: e.target.value }))}
          >
            <option value="dark">Dark Operations Theme</option>
            <option value="light">Light Operations Theme</option>
          </select>
        </div>

        <div>
          <label className="mono muted" style={{ display: 'block', marginBottom: 6 }}>Default Benchmark Split</label>
          <select
            className="select"
            value={settings.defaultSplit}
            onChange={(e) => setSettings((s) => ({ ...s, defaultSplit: e.target.value }))}
          >
            <option value="test_2019">2019 Evaluation Split (test_2019)</option>
            <option value="train_2018">2018 Training Split (train_2018)</option>
          </select>
        </div>

        <div>
          <label className="mono muted" style={{ display: 'block', marginBottom: 6 }}>Pressure / Flow Units</label>
          <div className="mono">Pressure: meters (m) · Flow / Leak Magnitude: m³/h · Pipe Diameter: mm</div>
        </div>
      </div>
    </div>
  )
}
