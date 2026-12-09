# Water Intelligence Platform

City-scale water distribution network intelligence platform built incrementally according to `IMPLEMENTATION_SPEC.md`.

## Structure

- `frontend/`: Existing React + Vite + Leaflet frontend (`pipewatch-frontend`).
- `backend/`: FastAPI backend service.
- `ml/`: Machine learning pipelines and evaluation.
- `data/`: Raw benchmark (`battledim`), processed, and simulated datasets.
- `scripts/`: Data acquisition, processing, and utility scripts.
- `docs/`: Architecture, data dictionary, and quality reports.

## Quickstart

### Single-Command Start
```bash
./start.sh
```

### Manual Start

#### Backend (FastAPI)
```bash
PYTHONPATH=. uvicorn backend.app.main:app --host 0.0.0.0 --port 8000
```
OpenAPI docs are available at `http://localhost:8000/docs`.

### Frontend (Vite + React)
```bash
cd frontend
npm install
npm run dev
```
The Vite dev server proxies `/api/*` to `http://127.0.0.1:8000`.
