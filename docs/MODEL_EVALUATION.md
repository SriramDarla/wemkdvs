# Model Evaluation Summary

All metrics below are from reproducible evaluations on `test_2019` (`105,120` rows) and WNTR simulations (`ml/artifacts/evaluation_report.json`, `ml/artifacts/advanced_evaluation_report.json`).

| Task | Model | Key Metrics (`test_2019`) |
|---|---|---|
| Anomaly Detection | `IsolationForest` | `65.9%` flagged; Spearman ρ = `0.489` vs. `total_leak_m3h` |
| High-Leak Classification (`>=30 m³/h`) | `HistGradientBoostingClassifier` | ROC-AUC `0.9516`, Precision `0.9992`, Recall `0.6982`, F1 `0.8220` |
| Severity Estimation (`m³/h`) | `Ridge` (selected) | MAE `20.76`, RMSE `29.11`, R² `0.1646`, 90% half-width `±9.94 m³/h` |
| Severity Estimation (`m³/h`) | `HistGradientBoostingRegressor` | MAE `37.96`, RMSE `45.07`, R² `-1.0022` (tree extrapolation ceiling) |
| Pressure Forecast (`15m` / `1h` / `6h`) | `Ridge` | R² `0.9584` / `0.8742` / `0.0976` (MAE `0.092` / `0.159` / `0.460 m`) |
| Inflow Forecast (`15m` / `1h` / `6h`) | `Ridge` | R² `0.9541` / `0.8030` / `0.0072` (MAE `6.49` / `15.61` / `36.80 m³/h`) |
