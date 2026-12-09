import React, { useEffect, useState } from 'react'
import { fetchEvaluation } from '../lib/api.js'

export default function ModelPerformanceView() {
  const [evals, setEvals] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    fetchEvaluation().then(setEvals).catch((e) => setError(e.message))
  }, [])

  if (error) return <div className="error-state">{error}</div>
  if (!evals) return <div className="loading-state mono">Loading model evaluation reports…</div>

  const base = evals.baseline
  const adv = evals.advanced

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Model Performance &amp; Limitations</h1>
          <p>
            Reproducible evaluation metrics from <code>train_2018</code> → <code>test_2019</code> and WNTR simulations. Unreliable metrics and failure modes are reported directly.
          </p>
        </div>
      </div>

      <div className="grid-2" style={{ marginBlockEnd: 16 }}>
        <div className="panel">
          <div className="panel-header">
            <div className="panel-title">High-Leakage Classifier (≥30 m³/h)</div>
            <span className="badge info">{base.model_version}</span>
          </div>
          <div className="mono" style={{ display: 'grid', gap: 6, fontSize: 13 }}>
            <div>Algorithm: <b>HistGradientBoostingClassifier</b></div>
            <div>Train / Test Split: <b>{base.train_split} → {base.test_split}</b></div>
            <div>ROC-AUC: <b>{base.high_leak_classification.test_roc_auc.toFixed(4)}</b></div>
            <div>Precision / Recall: <b>{base.high_leak_classification.test_precision.toFixed(4)}</b> / <b>{base.high_leak_classification.test_recall.toFixed(4)}</b></div>
            <div>F1 / Accuracy: <b>{base.high_leak_classification.test_f1.toFixed(4)}</b> / <b>{base.high_leak_classification.test_accuracy.toFixed(4)}</b></div>
          </div>
        </div>

        <div className="panel">
          <div className="panel-header">
            <div className="panel-title">Anomaly Detection Baseline</div>
            <span className="badge info">{base.model_version}</span>
          </div>
          <div className="mono" style={{ display: 'grid', gap: 6, fontSize: 13 }}>
            <div>Algorithm: <b>IsolationForest (2,310 leak-free Jan 2018 rows)</b></div>
            <div>Test Anomaly Rate (2019): <b>{(base.anomaly_detection.test_anomaly_rate * 100).toFixed(1)}%</b></div>
            <div>Spearman ρ vs. Leak Flow (Train): <b>{base.anomaly_detection.spearman_corr_with_leak_m3h_train.toFixed(4)}</b></div>
            <div>Spearman ρ vs. Leak Flow (Test): <b>{base.anomaly_detection.spearman_corr_with_leak_m3h_test.toFixed(4)}</b></div>
          </div>
        </div>
      </div>

      <div className="panel" style={{ marginBlockEnd: 16 }}>
        <div className="panel-header">
          <div className="panel-title">Severity Estimation Model Comparison (total_leak_m3h)</div>
          <span className="badge info">{adv.model_version}</span>
        </div>
        <div className="table-wrapper">
          <table className="data-table">
            <thead>
              <tr><th>Model Family</th><th>Test MAE (m³/h)</th><th>Test RMSE (m³/h)</th><th>Test R²</th><th>Notes</th></tr>
            </thead>
            <tbody>
              <tr>
                <td><b>Ridge Regression</b> (Selected)</td>
                <td className="mono">{adv.severity_estimation.ridge.test_mae_m3h}</td>
                <td className="mono">{adv.severity_estimation.ridge.test_rmse_m3h}</td>
                <td className="mono">{adv.severity_estimation.ridge.test_r2}</td>
                <td>Extrapolates linearly above 2018 ceiling; ±{adv.severity_estimation.ridge.uncertainty_90pct_halfwidth_m3h} m³/h 90% half-width</td>
              </tr>
              <tr>
                <td>HistGradientBoostingRegressor</td>
                <td className="mono">{adv.severity_estimation.hist_gradient_boosting.test_mae_m3h}</td>
                <td className="mono">{adv.severity_estimation.hist_gradient_boosting.test_rmse_m3h}</td>
                <td className="mono">{adv.severity_estimation.hist_gradient_boosting.test_r2}</td>
                <td>Cannot extrapolate beyond 2018 training max (80.04 m³/h) onto 2019 peaks (141.38 m³/h)</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div className="panel">
        <div className="panel-header">
          <div className="panel-title">Topology Localization Limitations</div>
          <span className="badge warn">simulated evaluation</span>
        </div>
        <p className="muted" style={{ marginBlockEnd: 8 }}>
          {adv.leak_localization.limitation} In the 3 WNTR PDD leak scenarios, pressure drops were 0.019 m (damped by PRVs/tank), so true pipes did not rank inside the top 15 candidates — proving sensor-only pressure-drop ranking cannot uniquely isolate small PRV-buffered leaks without hydraulic state estimation.
        </p>
      </div>
    </div>
  )
}
