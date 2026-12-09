"""Data, simulation, and ML inference services for the backend."""

import json
from datetime import datetime, timezone
from functools import lru_cache
from pathlib import Path
from typing import Optional
import joblib
import pandas as pd
import wntr

from ml.features import load_split_data
from ml.inference import BaselineInferenceService

ROOT_DIR = Path(__file__).resolve().parent.parent.parent
RAW_DIR = ROOT_DIR / "data" / "raw" / "battledim"
PROCESSED_DIR = ROOT_DIR / "data" / "processed"
SIM_DIR = ROOT_DIR / "data" / "simulated"
ARTIFACTS_DIR = ROOT_DIR / "ml" / "artifacts"


@lru_cache(maxsize=1)
def get_topology() -> dict:
    with open(PROCESSED_DIR / "network_topology.json", "r", encoding="utf-8") as f:
        return json.load(f)


@lru_cache(maxsize=1)
def get_sensor_mapping() -> dict:
    with open(PROCESSED_DIR / "sensor_mapping.json", "r", encoding="utf-8") as f:
        return json.load(f)


@lru_cache(maxsize=1)
def get_leak_events() -> dict:
    with open(PROCESSED_DIR / "leak_events.json", "r", encoding="utf-8") as f:
        return json.load(f)


@lru_cache(maxsize=1)
def get_simulation_catalog() -> dict:
    with open(SIM_DIR / "simulation_catalog.json", "r", encoding="utf-8") as f:
        return json.load(f)


@lru_cache(maxsize=1)
def get_data_sources_summary() -> dict:
    with open(RAW_DIR / "manifest.json", "r", encoding="utf-8") as f:
        manifest = json.load(f)
    with open(PROCESSED_DIR / "splits_metadata.json", "r", encoding="utf-8") as f:
        splits = json.load(f)
    with open(PROCESSED_DIR / "validation_report.json", "r", encoding="utf-8") as f:
        validation = json.load(f)
    sims = get_simulation_catalog()
    return {
        "benchmark_manifest": manifest,
        "splits": splits,
        "validation_report": validation,
        "simulation_catalog": sims,
    }


@lru_cache(maxsize=1)
def get_evaluation_reports() -> dict:
    with open(ARTIFACTS_DIR / "evaluation_report.json", "r", encoding="utf-8") as f:
        baseline = json.load(f)
    with open(ARTIFACTS_DIR / "advanced_evaluation_report.json", "r", encoding="utf-8") as f:
        advanced = json.load(f)
    return {"baseline": baseline, "advanced": advanced}


@lru_cache(maxsize=1)
def get_inference_service() -> BaselineInferenceService:
    return BaselineInferenceService(ARTIFACTS_DIR)


@lru_cache(maxsize=1)
def get_localizer():
    return joblib.load(ARTIFACTS_DIR / "topology_localizer.joblib")


@lru_cache(maxsize=1)
def get_severity_model():
    return joblib.load(ARTIFACTS_DIR / "severity_ridge.joblib")


@lru_cache(maxsize=1)
def get_feature_columns() -> list[str]:
    with open(ARTIFACTS_DIR / "feature_columns.json", "r", encoding="utf-8") as f:
        return json.load(f)


@lru_cache(maxsize=2)
def get_merged_split(split: str) -> tuple[pd.DataFrame, pd.DataFrame]:
    return load_split_data(PROCESSED_DIR, split)


def get_playback_frames(split: str = "test_2019", offset: int = 0, limit: int = 120, stride: int = 12) -> dict:
    """Return compact playback frames with pressure deviations, Ridge severity, and top-k pipe candidates."""
    from ml.features import build_features

    df, labels = get_merged_split(split)
    end = min(len(df), offset + limit * stride)
    window_df = df.iloc[offset:end:stride].copy()
    window_labels = labels.iloc[offset:end:stride].copy()

    localizer = get_localizer()
    severity_model = get_severity_model()
    feature_cols = get_feature_columns()
    leak_events = get_leak_events()["events"]

    X = build_features(window_df)[feature_cols]
    est_leaks = severity_model.predict(X)
    p_cols = localizer.pressure_sensors

    # Precompute dominant sensor per pipe for fast client-side pipe coloring
    pipe_primary_sensor = {}
    for lid, sw in localizer.pipe_weights.items():
        if sw:
            pipe_primary_sensor[lid] = max(sw.items(), key=lambda kv: kv[1])[0]

    frames = []
    for i, (_, row) in enumerate(window_df.iterrows()):
        ts_str = str(row["Timestamp"])
        ts_dt = pd.to_datetime(ts_str)
        hour = int(ts_dt.hour)
        baseline = localizer.clean_baseline_by_hour.get(hour, {})

        # Signed deviation: observed - clean baseline (negative = pressure drop)
        deltas = {
            s: round(float(row[s]) - float(baseline.get(s, row[s])), 3)
            for s in p_cols
            if s in row
        }
        p_row = {s: float(row[s]) for s in p_cols if s in row}
        loc = localizer.localize(p_row, hour=hour, top_k=10)

        # Active ground-truth leak pipes at this timestamp
        ts_cmp = ts_str.replace("T", " ")[:16]
        active_gt = [
            ev["link_id"]
            for ev in leak_events
            if ev["start_time"] <= ts_cmp <= ev["end_time"]
        ]

        frames.append({
            "timestamp": ts_str,
            "deltas": deltas,
            "estimated_leak_m3h": round(max(0.0, float(est_leaks[i])), 2),
            "ground_truth_m3h": round(float(window_labels.iloc[i]["total_leak_m3h"]), 2),
            "active_ground_truth_pipes": active_gt,
            "top_candidates": loc["candidates"],
        })

    return {
        "provenance": "benchmark",
        "split": split,
        "stride": stride,
        "pipe_primary_sensor": pipe_primary_sensor,
        "frames": frames,
    }


def get_telemetry_slice(
    split: str,
    category: str,
    offset: int,
    limit: int,
    stride: int = 1,
    columns: Optional[list[str]] = None,
) -> dict:
    path = PROCESSED_DIR / f"{split}_{category}.csv.gz"
    if not path.exists():
        raise FileNotFoundError(f"Telemetry file not found: {path.name}")
    raw_rows = limit * stride
    df = pd.read_csv(path, compression="gzip", skiprows=range(1, offset + 1), nrows=raw_rows)
    if stride > 1:
        df = df.iloc[::stride].head(limit)
    if columns:
        keep = ["Timestamp"] + [c for c in columns if c in df.columns and c != "Timestamp"]
        df = df[keep]
    return {
        "split": split,
        "category": category,
        "provenance": "benchmark",
        "offset": offset,
        "limit": limit,
        "stride": stride,
        "columns": list(df.columns),
        "rows": df.to_dict(orient="records"),
    }


def get_simulation_slice(scenario_id: str, limit: int = 289) -> dict:
    meta_path = SIM_DIR / f"{scenario_id}_meta.json"
    data_path = SIM_DIR / f"{scenario_id}.csv.gz"
    if not meta_path.exists() or not data_path.exists():
        raise FileNotFoundError(f"Simulation scenario not found: {scenario_id}")
    with open(meta_path, "r", encoding="utf-8") as f:
        meta = json.load(f)
    df = pd.read_csv(data_path, compression="gzip", nrows=limit)
    return {
        "metadata": meta,
        "columns": list(df.columns),
        "rows": df.to_dict(orient="records"),
    }


def run_custom_wntr_simulation(
    scenario_type: str,
    pipe_id: str,
    leak_area_m2: float,
    start_hour: int,
    end_hour: int,
    demand_multiplier: float,
    duration_hours: int = 24,
) -> dict:
    """Run an on-demand WNTR hydraulic simulation on L-TOWN.inp and return results + localization."""
    topo = get_topology()
    if scenario_type in ("abrupt_leak", "pipe_closure"):
        link_info = topo["links"].get(pipe_id)
        if not link_info or link_info.get("type") != "pipe":
            raise ValueError(f"Unknown or non-pipe asset: {pipe_id}")
    if scenario_type == "pipe_closure" and end_hour <= start_hour:
        raise ValueError("end_hour must be greater than start_hour for pipe_closure")

    sensors = get_sensor_mapping()["sensors"]
    pressure_nodes = [s["asset_id"] for s in sensors if s["sensor_type"] == "pressure"]
    flow_links = [s["asset_id"] for s in sensors if s["sensor_type"] == "flow"]
    level_tanks = [s["asset_id"] for s in sensors if s["sensor_type"] == "level"]

    inp_path = RAW_DIR / "L-TOWN.inp"
    wn = wntr.network.WaterNetworkModel(str(inp_path))
    timestep_sec = 300
    wn.options.time.duration = duration_hours * 3600
    wn.options.time.hydraulic_timestep = timestep_sec
    wn.options.time.report_timestep = timestep_sec
    wn.options.hydraulic.demand_model = "PDD"

    if scenario_type == "abrupt_leak":
        wn = wntr.morph.split_pipe(wn, pipe_id, f"{pipe_id}_B", f"{pipe_id}_leak_node")
        node = wn.get_node(f"{pipe_id}_leak_node")
        node.add_leak(wn, area=leak_area_m2, start_time=start_hour * 3600, end_time=duration_hours * 3600)
        desc = f"Custom WNTR abrupt leak on {pipe_id} (area={leak_area_m2} m²) at hour {start_hour}"
    elif scenario_type == "pipe_closure":
        pipe = wn.get_link(pipe_id)
        act1 = wntr.network.controls.ControlAction(pipe, "status", wntr.network.LinkStatus.Closed)
        cond1 = wntr.network.controls.SimTimeCondition(wn, "=", start_hour * 3600)
        wn.add_control(f"close_{pipe_id}", wntr.network.controls.Control(cond1, act1))
        act2 = wntr.network.controls.ControlAction(pipe, "status", wntr.network.LinkStatus.Open)
        cond2 = wntr.network.controls.SimTimeCondition(wn, "=", end_hour * 3600)
        wn.add_control(f"open_{pipe_id}", wntr.network.controls.Control(cond2, act2))
        desc = f"Custom WNTR pipe closure on {pipe_id} (hours {start_hour}–{end_hour})"
    else:
        for _, j in wn.junctions():
            if j.demand_timeseries_list:
                j.demand_timeseries_list[0].base_value *= demand_multiplier
        desc = f"Custom WNTR demand surge ({demand_multiplier}x) over {duration_hours}h"

    sim = wntr.sim.WNTRSimulator(wn)
    results = sim.run_sim()

    p_df = results.node["pressure"][pressure_nodes].copy()
    f_df = results.link["flowrate"][flow_links].copy() * 3600.0
    l_df = results.node["head"][level_tanks].copy()
    for t in level_tanks:
        l_df[t] = l_df[t] - wn.get_node(t).elevation

    out_df = pd.concat([p_df, f_df, l_df], axis=1)
    out_df.insert(0, "time_sec", out_df.index.astype(int))

    p_min = float(p_df.min().min())
    p_max = float(p_df.max().max())
    plausible = (p_min >= -5.0) and (p_max <= 150.0) and (not out_df.isna().any().any())

    # Compare against sim_normal_24h to compute max pressure drop
    normal_path = SIM_DIR / "sim_normal_24h.csv.gz"
    max_drop_m = 0.0
    max_drop_sensor = None
    if normal_path.exists():
        norm_df = pd.read_csv(normal_path, compression="gzip")
        merged_len = min(len(p_df), len(norm_df))
        diff = norm_df[pressure_nodes].iloc[:merged_len].values - p_df.iloc[:merged_len].values
        sensor_max_drops = diff.max(axis=0)
        best_idx = int(sensor_max_drops.argmax())
        max_drop_m = round(float(sensor_max_drops[best_idx]), 3)
        max_drop_sensor = pressure_nodes[best_idx]

    return {
        "metadata": {
            "scenario_id": f"custom_{scenario_type}_{pipe_id}",
            "network_id": "L-TOWN",
            "description": desc,
            "duration_hours": duration_hours,
            "timestep_sec": timestep_sec,
            "rows": int(len(out_df)),
            "simulator": f"wntr-{wntr.__version__} (WNTRSimulator, PDD)",
            "provenance": "simulated",
            "custom_run": True,
            "generated_at_utc": datetime.now(timezone.utc).isoformat(),
            "plausibility": {
                "passed": plausible,
                "min_pressure_m": round(p_min, 3),
                "max_pressure_m": round(p_max, 3),
                "max_pressure_drop_vs_normal_m": max_drop_m,
                "most_affected_sensor": max_drop_sensor,
            },
        },
        "columns": list(out_df.columns),
        "rows": out_df.round(4).to_dict(orient="records"),
    }
