"""FastAPI application for the Water Intelligence platform."""

import json
from datetime import datetime, timezone
from typing import Optional
from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
import pandas as pd
from sqlalchemy.orm import Session

from backend.app.database import Incident, get_db, init_db
from backend.app.schemas import IncidentCreate, IncidentOut, IncidentUpdate, InferenceRequest, SimulationRunRequest
from backend.app.services import (
    get_data_sources_summary,
    get_evaluation_reports,
    get_inference_service,
    get_leak_events,
    get_localizer,
    get_merged_split,
    get_playback_frames,
    get_sensor_mapping,
    get_simulation_catalog,
    get_simulation_slice,
    get_telemetry_slice,
    get_topology,
    run_custom_wntr_simulation,
)

app = FastAPI(
    title="Water Intelligence API",
    version="0.2.0",
    description="City-scale water distribution network intelligence backend (BattLeDIM L-Town benchmark + WNTR simulations).",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def on_startup() -> None:
    init_db()


@app.get("/health")
def health() -> dict:
    return {"status": "ok", "service": "water-intelligence-api", "version": "0.2.0"}


@app.get("/api/overview")
def overview(db: Session = Depends(get_db)) -> dict:
    topo = get_topology()
    sensors = get_sensor_mapping()
    leaks = get_leak_events()
    sims = get_simulation_catalog()
    evals = get_evaluation_reports()
    open_incidents = db.query(Incident).filter(Incident.status.in_(["new", "investigating", "confirmed"])).count()
    return {
        "network": {
            "name": "L-TOWN (BattLeDIM Benchmark)",
            "provenance": "benchmark",
            "note": "Benchmark dataset representing a hypothetical town based on a Cyprus network; not live utility telemetry.",
            "summary": topo["summary"],
        },
        "sensors": sensors["summary"],
        "benchmark_leak_events": leaks["summary"],
        "simulations": {
            "provenance": "simulated",
            "scenario_count": len(sims["scenarios"]),
        },
        "models": {
            "baseline_version": evals["baseline"]["model_version"],
            "advanced_version": evals["advanced"]["model_version"],
            "high_leak_roc_auc": evals["baseline"]["high_leak_classification"]["test_roc_auc"],
            "severity_ridge_mae_m3h": evals["advanced"]["severity_estimation"]["ridge"]["test_mae_m3h"],
        },
        "open_incidents": open_incidents,
    }


@app.get("/api/data-sources")
def data_sources() -> dict:
    return get_data_sources_summary()


@app.get("/api/network/topology")
def network_topology(include_elements: bool = Query(default=True)) -> dict:
    topo = get_topology()
    if include_elements:
        return topo
    return {"provenance": topo["provenance"], "source_file": topo["source_file"], "summary": topo["summary"]}


@app.get("/api/network/sensors")
def network_sensors() -> dict:
    return get_sensor_mapping()


@app.get("/api/benchmark/leaks")
def benchmark_leaks() -> dict:
    return get_leak_events()


@app.get("/api/playback/frames")
def playback_frames(
    split: str = Query(default="test_2019", pattern="^(train_2018|test_2019)$"),
    offset: int = Query(default=0, ge=0, lt=105120),
    limit: int = Query(default=120, ge=1, le=365),
    stride: int = Query(default=12, ge=1, le=288),
) -> dict:
    return get_playback_frames(split=split, offset=offset, limit=limit, stride=stride)


@app.get("/api/telemetry")
def telemetry(
    split: str = Query(default="test_2019", pattern="^(train_2018|test_2019)$"),
    category: str = Query(default="pressures", pattern="^(pressures|flows|levels|demands|leak_labels)$"),
    offset: int = Query(default=0, ge=0, lt=105120),
    limit: int = Query(default=100, ge=1, le=1000),
    stride: int = Query(default=1, ge=1, le=288),
    columns: Optional[str] = Query(default=None),
) -> dict:
    try:
        col_list = [c.strip() for c in columns.split(",") if c.strip()] if columns else None
        return get_telemetry_slice(split, category, offset, limit, stride=stride, columns=col_list)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc))


@app.get("/api/simulations")
def simulations() -> dict:
    return get_simulation_catalog()


@app.post("/api/simulations/run")
def simulation_run(req: SimulationRunRequest) -> dict:
    try:
        return run_custom_wntr_simulation(
            scenario_type=req.scenario_type,
            pipe_id=req.pipe_id,
            leak_area_m2=req.leak_area_m2,
            start_hour=req.start_hour,
            end_hour=req.end_hour,
            demand_multiplier=req.demand_multiplier,
            duration_hours=req.duration_hours,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.get("/api/simulations/{scenario_id}")
def simulation_detail(scenario_id: str, limit: int = Query(default=289, ge=1, le=1000)) -> dict:
    try:
        return get_simulation_slice(scenario_id, limit=limit)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc))


@app.get("/api/models/evaluation")
def model_evaluation() -> dict:
    return get_evaluation_reports()


@app.get("/api/forecasts")
def hydraulic_forecasts(
    split: str = Query(default="test_2019", pattern="^(train_2018|test_2019)$"),
    offset: int = Query(default=0, ge=0, lt=105000),
) -> dict:
    evals = get_evaluation_reports()
    df, _ = get_merged_split(split)
    window = df.iloc[offset : offset + 72]
    p_cols = [c for c in window.columns if c.startswith("n")]
    history = [
        {
            "timestamp": str(row["Timestamp"]),
            "pressure_mean": round(float(row[p_cols].mean()), 3),
            "total_inflow": round(float(row["PUMP_1"] + row["p227"]), 3),
        }
        for _, row in window.iloc[::6].iterrows()
    ]
    return {
        "provenance": "derived",
        "split": split,
        "model_version": evals["advanced"]["model_version"],
        "horizons": evals["advanced"]["hydraulic_forecasting"],
        "recent_observations": history,
        "note": "Multi-horizon Ridge forecasts evaluated on test_2019 with 90% empirical uncertainty intervals.",
    }


@app.post("/api/inference/predict")
def predict(req: InferenceRequest) -> dict:
    df, labels = get_merged_split(req.split)
    row_df = df.iloc[[req.row_index]]
    svc = get_inference_service()
    pred = svc.predict_dataframe(row_df)[0]

    localizer = get_localizer()
    p_cols = [c for c in row_df.columns if c.startswith("n")]
    p_row = row_df[p_cols].iloc[0].to_dict()
    hour = int(pd.to_datetime(row_df["Timestamp"].iloc[0]).hour)
    loc = localizer.localize(p_row, hour=hour, top_k=req.top_k)

    return {
        "split": req.split,
        "row_index": req.row_index,
        "prediction": pred,
        "localization": loc,
        "ground_truth_benchmark": {
            "provenance": "benchmark",
            "total_leak_m3h": float(labels.iloc[req.row_index]["total_leak_m3h"]),
            "active_leak_count": int(labels.iloc[req.row_index]["active_leak_count"]),
        },
    }


@app.get("/api/incidents", response_model=list[IncidentOut])
def list_incidents(db: Session = Depends(get_db)) -> list[Incident]:
    return db.query(Incident).order_by(Incident.created_at.desc()).all()


@app.post("/api/incidents", response_model=IncidentOut, status_code=201)
def create_incident(payload: IncidentCreate, db: Session = Depends(get_db)) -> Incident:
    now = datetime.now(timezone.utc)
    history = [{"status": "new", "timestamp": now.isoformat(), "note": "Incident created"}]
    inc = Incident(**payload.model_dump(), status="new", status_history_json=json.dumps(history))
    db.add(inc)
    db.commit()
    db.refresh(inc)
    return inc


@app.patch("/api/incidents/{incident_id}", response_model=IncidentOut)
def update_incident(incident_id: int, payload: IncidentUpdate, db: Session = Depends(get_db)) -> Incident:
    inc = db.query(Incident).filter(Incident.id == incident_id).first()
    if not inc:
        raise HTTPException(status_code=404, detail=f"Incident {incident_id} not found")
    updates = payload.model_dump(exclude_unset=True)
    now = datetime.now(timezone.utc)
    if "status" in updates and updates["status"] != inc.status:
        hist = json.loads(inc.status_history_json or "[]")
        hist.append({"status": updates["status"], "timestamp": now.isoformat(), "note": updates.get("notes") or ""})
        inc.status_history_json = json.dumps(hist)
    for field, val in updates.items():
        setattr(inc, field, val)
    inc.updated_at = now
    db.commit()
    db.refresh(inc)
    return inc
