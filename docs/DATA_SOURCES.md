# Data Sources & Provenance

Every dataset in Water Intelligence carries an explicit provenance label:

| Dataset | Source | Provenance | Date Range / Scope | Sampling |
|---|---|---|---|---|
| BattLeDIM L-Town SCADA & Model | Zenodo `10.5281/zenodo.4017659` | `benchmark` | `2018-01-01` to `2019-12-31` | 5 minutes (`105,120` rows/yr) |
| WNTR Hydraulic Scenarios | `scripts/run_simulations.py` (`wntr==1.2.0`) | `simulated` | 6 scenarios × 24h (`289` steps) | 5 minutes (`300s`) |
| ML Predictions & Incidents | `ml/inference.py` & `backend/app/main.py` | `derived` | Runtime / DB persisted | On-demand |

- **Benchmark vs. Live Telemetry:** L-Town represents a hypothetical town based on a Cyprus water network. It is never live utility telemetry.
