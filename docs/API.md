# API Reference

Base URL: `http://127.0.0.1:8000` (interactive OpenAPI docs at `/docs`).

- `GET /health` — Service health status.
- `GET /api/overview` — Network summary, sensor counts, simulation count, model metrics, and open incident count.
- `GET /api/data-sources` — Raw manifest, validation report, split metadata, and simulation catalog.
- `GET /api/network/topology?include_elements=true|false` — L-TOWN nodes & links.
- `GET /api/network/sensors` — 119 mapped SCADA/AMR sensors.
- `GET /api/benchmark/leaks` — 33 documented BattLeDIM leak events.
- `GET /api/telemetry?split=test_2019&category=pressures&offset=0&limit=100&stride=1&columns=...` — Paginated SCADA telemetry.
- `GET /api/simulations` & `GET /api/simulations/{scenario_id}` — WNTR simulated scenarios (`provenance: simulated`).
- `GET /api/models/evaluation` — Baseline & advanced evaluation JSON reports.
- `GET /api/forecasts?split=test_2019&offset=0` — Multi-horizon forecast metrics and recent observations.
- `POST /api/inference/predict` — Runs anomaly detection, high-leak classification, severity estimation, and top-k pipe localization.
- `GET /api/incidents`, `POST /api/incidents`, `PATCH /api/incidents/{id}` — Incident investigation CRUD.
