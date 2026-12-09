# Water Intelligence — Complete Project Guide

## 1. Project Overview
**Water Intelligence** is an end-to-end, city-scale water distribution network monitoring, leak detection, hydraulic simulation, and incident management platform.

Instead of treating leak detection as a toy binary classification problem or displaying fabricated dashboard numbers, the platform combines:
1. **Verified Benchmark Data:** The **BattLeDIM L-Town** dataset (a 2-year, 5-minute resolution synthetic benchmark modeled on a real water distribution network in Cyprus).
2. **Physics-Based Hydraulic Simulation:** **WNTR** (`wntr==1.2.0`) Pressure-Driven Demand (PDD) simulations on `L-TOWN.inp` (both pre-computed scenarios and live on-demand simulations from the UI).
3. **Machine Learning Pipeline:** Unsupervised anomaly detection, high-leakage classification, linear-extrapolating severity estimation, multi-horizon hydraulic forecasting, and graph-based leak localization.
4. **Operator Platform:** A **FastAPI + SQLAlchemy** backend paired with a **React + Vite** operator web interface.

> **Important Distinction:** BattLeDIM L-Town is a historical benchmark, not live utility telemetry. Every dataset and prediction in the system carries an explicit provenance label: `benchmark`, `simulated`, or `derived`.

---

## 2. Repository Structure

```text
.
├── start.sh                    # Single-command launcher for FastAPI + Vite
├── README.md                   # Quickstart instructions
├── PROJECT_GUIDE.md            # This complete project explanation
├── IMPLEMENTATION_SPEC.md      # Full architectural & phased specification
├── progress.md                 # Chronological implementation log
├── docker-compose.yml          # PostgreSQL 16 + backend container template
├── .env.example                # Environment variable template
├── backend/
│   ├── app/
│   │   ├── main.py             # FastAPI routes & OpenAPI endpoints
│   │   ├── database.py         # SQLAlchemy ORM (Incident model, SQLite/PostgreSQL)
│   │   ├── schemas.py          # Pydantic v2 request/response validation
│   │   └── services.py         # Data loaders, ML inference, live WNTR runner
│   └── tests/
│       └── test_api.py         # Backend API unit & integration tests (8 tests)
├── ml/
│   ├── features.py             # Deterministic SCADA feature engineering
│   ├── train_baselines.py      # Phase 3: IsolationForest, HGB Classifier & Regressor
│   ├── train_advanced.py       # Phase 5: Ridge severity, multi-horizon forecasts, localization
│   ├── localization.py         # NetworkX Dijkstra pressure-drop pipe ranker
│   ├── inference.py            # BaselineInferenceService
│   └── artifacts/              # Saved .joblib models & JSON evaluation reports
├── scripts/
│   ├── acquire_battledim.py    # Downloads & MD5-verifies 17 Zenodo files
│   ├── parse_network.py        # Parses L-TOWN.inp & dataset_configuration.yaml
│   ├── process_scada.py        # Validates, normalizes, and splits 2018/2019 CSVs
│   └── run_simulations.py      # Generates 6 baseline/fault WNTR scenarios
├── data/
│   ├── raw/battledim/          # 17 verified raw files + manifest.json (benchmark)
│   ├── processed/              # Topology JSON, sensor map, train_2018 & test_2019 .csv.gz
│   ├── simulated/              # 6 WNTR scenarios + metadata (simulated)
│   └── water_intelligence.db   # SQLite database for operator incidents
├── frontend/                   # Active React 18 + Vite + Lucide operator UI
├── frontend_prev/              # Previous frontend snapshot (disconnected)
├── tests/
│   ├── test_data_pipeline.py   # Data integrity, mapping, and split tests (5 tests)
│   ├── test_ml.py              # Feature determinism & model serialization tests (3 tests)
│   └── test_e2e_workflow.py    # 9-step end-to-end operator workflow test (1 test)
└── docs/                       # Detailed technical docs (API, Data Dictionary, Limitations, etc.)
```

---

## 3. Data & Provenance Pipeline

### 3.1 Acquisition (`scripts/acquire_battledim.py`)
- Fetches the official BattLeDIM L-Town dataset from Zenodo (`DOI: 10.5281/zenodo.4017659`).
- Downloads all **17 files** (`L-TOWN.inp`, `L-TOWN_Real.inp`, 2018 & 2019 SCADA CSVs for Pressures, Flows, Levels, Demands, Leakages, `dataset_configuration.yaml`, etc.) and verifies every MD5 checksum into `data/raw/battledim/manifest.json`.

### 3.2 Network Reconstruction (`scripts/parse_network.py`)
- Parses `L-TOWN.inp` into `data/processed/network_topology.json`:
  - **785 nodes:** `782` junctions, `2` reservoirs, `1` tank (`T1`).
  - **909 links:** `905` pipes, `1` pump (`PUMP_1`), `3` valves.
- Maps **119/119 sensors** (`33` pressure, `3` flow, `1` tank level, `82` AMR demand) into `sensor_mapping.json` and **33/33 ground-truth leak events** into `leak_events.json`.

### 3.3 Validation & Temporal Splitting (`scripts/process_scada.py`)
- Parses semicolon-delimited (`;`) CSVs with European decimal commas (`,`) and normalizes timestamps to ISO-8601 (`YYYY-MM-DDTHH:MM:SS`).
- Validates all 10 annual CSVs (`105,120` 5-minute rows per year): **0 missing values, 0 duplicate timestamps, 0 irregular intervals, 0 negative values** (`data/processed/validation_report.json`).
- Splits chronologically with **zero temporal leakage**:
  - **Train (`train_2018`):** `2018-01-01` to `2018-12-31` (`102,810 / 105,120` rows have at least one active leak).
  - **Test (`test_2019`):** `2019-01-01` to `2019-12-31` (`105,120 / 105,120` rows have active leaks because 4 incipient leaks from 2018 persist through 2019).

---

## 4. Hydraulic Simulation (`scripts/run_simulations.py` & Live Solver)

Using **WNTR (`WNTRSimulator`, PDD mode, 300 s timestep)** on `L-TOWN.inp`, the project provides:
1. **6 Pre-Computed Scenarios (`data/simulated/`):**
   - `sim_normal_24h` (normal operation baseline)
   - `sim_leak_p257_small`, `sim_leak_p461_medium`, `sim_leak_p158_large`
   - `sim_closure_p227` (pipe closure from hour 8 to 14)
   - `sim_demand_surge_135` (1.35× network-wide demand surge)
2. **Live On-Demand Simulation (`POST /api/simulations/run`):**
   - Users can configure an `abrupt_leak`, `pipe_closure`, or `demand_surge` from the **Forecasts** page in the UI, run `WNTRSimulator` in real time, validate physical plausibility, and compare pressure drops against `sim_normal_24h`.

---

## 5. Machine Learning System (`ml/`)

All scalers and models are fitted **strictly on `train_2018`** and evaluated on **`test_2019`** (or WNTR simulations).

| Task | Model | Key Results (`test_2019`) | Notes |
|---|---|---|---|
| **Anomaly Detection** | `IsolationForest` | `65.9%` flagged; Spearman $\rho = 0.489$ vs. leak flow | Fitted on 2,310 leak-free Jan 1–8, 2018 rows |
| **High-Leak Alert ($\ge 30\text{ m}^3/\text{h}$)** | `HistGradientBoostingClassifier` | **ROC-AUC `0.9516`**, Precision `0.9992`, Recall `0.6982`, F1 `0.8220` | Used because background leaks are active all of 2019 |
| **Severity Estimation ($\text{m}^3/\text{h}$)** | `Ridge` (selected) vs. `HistGradientBoostingRegressor` | **Ridge MAE `20.76 m³/h`** ($R^2 = 0.165$, $\pm 9.94\text{ m}^3/\text{h}$ 90% interval) vs. HGBR MAE `37.96` ($R^2 = -1.002$) | Linear Ridge extrapolates above 2018 max (`80.04 m³/h`) onto 2019 peaks (`141.38 m³/h`) |
| **Pressure Forecasting** | `Ridge` (lagged + cyclical) | $R^2 = 0.9584$ (`15m`), `0.8742` (`1h`), `0.0976` (`6h`) | MAE `0.092 m` / `0.159 m` / `0.460 m` |
| **Inflow Forecasting** | `Ridge` (lagged + cyclical) | $R^2 = 0.9541$ (`15m`), `0.8030` (`1h`), `0.0072` (`6h`) | MAE `6.49` / `15.61` / `36.80 m³/h` |
| **Leak Localization** | `TopologyLocalizer` (`NetworkX`) | Ranks candidate pipes by Dijkstra-weighted pressure drops | Returns regional rankings; PRVs damp small leaks (`0.019 m` drop in PDD runs) |

---

## 6. Backend API & Database (`backend/app/`)

- **FastAPI** serves REST endpoints and interactive OpenAPI docs at `http://127.0.0.1:8000/docs`:
  - `GET /health`, `GET /api/overview`, `GET /api/data-sources`
  - `GET /api/network/topology`, `GET /api/network/sensors`, `GET /api/benchmark/leaks`
  - `GET /api/telemetry` (supports `split`, `category`, `offset`, `limit`, `stride`, `columns`)
  - `GET /api/simulations`, `GET /api/simulations/{scenario_id}`, `POST /api/simulations/run`
  - `GET /api/models/evaluation`, `GET /api/forecasts`, `POST /api/inference/predict`
  - `GET /api/incidents`, `POST /api/incidents`, `PATCH /api/incidents/{id}`
- **SQLAlchemy** persists operator incidents in `data/water_intelligence.db` (SQLite by default, PostgreSQL-compatible via `DATABASE_URL`) with statuses `new`, `investigating`, `confirmed`, `dismissed`, `resolved` and full `status_history_json`.

---

## 7. Frontend Operator Platform (`frontend/`)

Built with **React 18**, **Vite 5**, and **Lucide Icons**, proxying `/api/*` to FastAPI:
1. **Overview:** Network status ledger, interactive L-Town schematic, incident activity, and hydraulic trends with hover crosshair tooltips.
2. **Network Explorer:** Zoomable/pannable 785-node / 909-link schematic, ID search, asset filters, 6 visualization modes, and contextual Asset Inspector.
3. **Monitoring:** Multi-sensor historical comparison (`pressures`, `flows`, `levels`, `demands`), stride selector, leak-flow overlay, and replay controls.
4. **Incidents:** Create manual incidents or generate `model_suspicion` incidents from `/api/inference/predict`, inspect evidence, and transition statuses.
5. **Forecasts:** Multi-horizon forecast charts with 90% uncertainty intervals + **WNTR Hydraulic Simulation Explorer** with live custom scenario runner.
6. **Data Sources:** Transparent view of the 17-file benchmark manifest, 10 validation reports, and 6 simulation scenarios.
7. **Model Performance:** Real evaluation metrics and documented limitations.
8. **Settings:** Dark/light theme toggle, default split (`train_2018` / `test_2019`), and unit conventions.

---

## 8. Running & Testing

### Start the Platform
```bash
./start.sh
```
- **Frontend UI:** `http://127.0.0.1:5173/`
- **Backend API & Docs:** `http://127.0.0.1:8000/docs`

### Run All Automated Tests (17 Tests)
```bash
PYTHONPATH=. python3 -m unittest backend/tests/test_api.py tests/test_data_pipeline.py tests/test_ml.py tests/test_e2e_workflow.py -v
```

### Build Frontend for Production
```bash
cd frontend && npm run build
```

---

## 9. Known Limitations
1. **No Live Utility Feed:** All network telemetry is from the BattLeDIM L-Town benchmark or WNTR simulations.
2. **Continuous Background Leaks in 2019:** Four 2018 leaks continue through 2019, so models target elevated leakage ($\ge 30\text{ m}^3/\text{h}$) and continuous leak magnitude ($\text{m}^3/\text{h}$).
3. **Sparse Pressure Sensors & PRV Damping:** Only 33 of 782 junctions have pressure sensors, and PRVs/tanks damp pressure drops for small leaks, preventing exact single-pipe isolation from pressure drops alone.
4. **Water Temperature:** Intentionally out of scope for v1.
