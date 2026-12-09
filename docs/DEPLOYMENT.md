# Deployment & Local Run Guide

## Single-Command Local Start
```bash
./start.sh
```
- Frontend: `http://127.0.0.1:5173/`
- Backend API & OpenAPI Docs: `http://127.0.0.1:8000/docs`

## Environment Configuration
Copy `.env.example` to `.env` and adjust `DATABASE_URL` if targeting PostgreSQL instead of the default local SQLite database (`data/water_intelligence.db`).

## Docker Compose
`docker-compose.yml` defines `db` (PostgreSQL 16) and `backend` services for containerized deployment.
