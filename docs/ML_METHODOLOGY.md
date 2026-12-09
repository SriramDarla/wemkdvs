# ML Methodology

- **Temporal Splitting:** Strictly chronological (`train_2018` = 2018-01-01 to 2018-12-31; `test_2019` = 2019-01-01 to 2019-12-31). Scalers and models are fitted only on `train_2018`.
- **Anomaly Detection (`IsolationForest`):** Fitted only on the 2,310 leak-free baseline rows (Jan 1–8, 2018) to detect deviations from normal diurnal hydraulics.
- **High-Leakage Classification (`HistGradientBoostingClassifier`):** Binary classification of elevated leakage (`total_leak_m3h >= 30.0 m³/h`), because background leaks are active throughout 2019.
- **Severity Estimation (`Ridge` vs `HistGradientBoostingRegressor`):** Predicts continuous `total_leak_m3h` (`m³/h`) with 90% empirical residual intervals.
- **Multi-Horizon Forecasting (`Ridge`):** Lagged (`1`, `3`, `12` steps) + cyclical time features predicting `pressure_mean` and `total_inflow` at `15min`, `1hour`, and `6hour` horizons.
- **Topology Localization (`TopologyLocalizer`):** `NetworkX` Dijkstra pipe-distance weighting of pressure drops relative to the clean hourly baseline.
