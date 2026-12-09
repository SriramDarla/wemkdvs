# System Architecture

Water Intelligence follows a modular, layered architecture:

1. **Data Layer (`scripts/`, `data/`):**
   - `acquire_battledim.py` downloads & MD5-verifies raw benchmark files into `data/raw/battledim/`.
   - `parse_network.py` and `process_scada.py` produce `data/processed/` topology, sensor mappings, and chronological `train_2018` / `test_2019` splits.
   - `run_simulations.py` runs `WNTRSimulator` (PDD mode) into `data/simulated/`.
2. **ML Layer (`ml/`):**
   - `features.py`: Deterministic feature builder (sensor readings, pressure stats, inflow proxy, cyclical time).
   - `train_baselines.py` & `train_advanced.py`: Trains and evaluates `IsolationForest`, `HistGradientBoostingClassifier`, `Ridge` severity & forecasting models, and `TopologyLocalizer` (`NetworkX`).
   - `inference.py`: `BaselineInferenceService` for structured predictions.
3. **Backend Layer (`backend/app/`):**
   - FastAPI + Pydantic v2 + SQLAlchemy (SQLite default `data/water_intelligence.db`, PostgreSQL-ready via `DATABASE_URL`).
4. **Frontend Layer (`frontend/`):**
   - React 18 + Vite + `lucide-react` operator console with 8 Section 9 views proxying `/api/*` to FastAPI.
