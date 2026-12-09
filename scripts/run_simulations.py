#!/usr/bin/env python3
"""Run documented hydraulic simulations on L-TOWN.inp using WNTR."""

import json
from datetime import datetime, timezone
from pathlib import Path
import numpy as np
import pandas as pd
import wntr

ROOT_DIR = Path(__file__).resolve().parent.parent
RAW_INP = ROOT_DIR / "data" / "raw" / "battledim" / "L-TOWN.inp"
PROCESSED_DIR = ROOT_DIR / "data" / "processed"
SIM_DIR = ROOT_DIR / "data" / "simulated"


def load_sensor_lists() -> tuple[list[str], list[str], list[str]]:
    with open(PROCESSED_DIR / "sensor_mapping.json", "r", encoding="utf-8") as f:
        mapping = json.load(f)
    pressures = [s["asset_id"] for s in mapping["sensors"] if s["sensor_type"] == "pressure"]
    flows = [s["asset_id"] for s in mapping["sensors"] if s["sensor_type"] == "flow"]
    levels = [s["asset_id"] for s in mapping["sensors"] if s["sensor_type"] == "level"]
    return pressures, flows, levels


def run_scenario(
    scenario_id: str,
    description: str,
    configure_fn,
    pressure_nodes: list[str],
    flow_links: list[str],
    level_tanks: list[str],
    duration_hours: int = 24,
    timestep_sec: int = 300,
) -> dict:
    wn = wntr.network.WaterNetworkModel(str(RAW_INP))
    wn.options.time.duration = duration_hours * 3600
    wn.options.time.hydraulic_timestep = timestep_sec
    wn.options.time.report_timestep = timestep_sec
    wn.options.hydraulic.demand_model = "PDD"

    params = configure_fn(wn)

    sim = wntr.sim.WNTRSimulator(wn)
    results = sim.run_sim()

    p_df = results.node["pressure"][pressure_nodes].copy()
    f_df = results.link["flowrate"][flow_links].copy() * 3600.0  # m3/s -> m3/h
    l_df = results.node["head"][level_tanks].copy()
    for t in level_tanks:
        l_df[t] = l_df[t] - wn.get_node(t).elevation

    # Combine into a single scenario dataframe
    out_df = pd.concat([p_df, f_df, l_df], axis=1)
    out_df.insert(0, "time_sec", out_df.index.astype(int))

    # Hydraulic plausibility checks
    p_min = float(p_df.min().min())
    p_max = float(p_df.max().max())
    plausible = (p_min >= -5.0) and (p_max <= 150.0) and (not out_df.isna().any().any())

    scen_csv = SIM_DIR / f"{scenario_id}.csv.gz"
    out_df.to_csv(scen_csv, index=False, compression="gzip")

    meta = {
        "scenario_id": scenario_id,
        "network_id": "L-TOWN",
        "description": description,
        "duration_hours": duration_hours,
        "timestep_sec": timestep_sec,
        "rows": int(len(out_df)),
        "parameters": params,
        "plausibility": {
            "passed": plausible,
            "min_pressure_m": round(p_min, 3),
            "max_pressure_m": round(p_max, 3),
            "nan_count": int(out_df.isna().sum().sum()),
        },
        "simulator": f"wntr-{wntr.__version__} (WNTRSimulator, PDD)",
        "provenance": "simulated",
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "data_file": scen_csv.name,
    }
    with open(SIM_DIR / f"{scenario_id}_meta.json", "w", encoding="utf-8") as f:
        json.dump(meta, f, indent=2)

    print(f"[{scenario_id}] rows={len(out_df)}, P=[{p_min:.2f}, {p_max:.2f}] m, plausible={plausible}")
    return meta


def main() -> None:
    SIM_DIR.mkdir(parents=True, exist_ok=True)
    pressure_nodes, flow_links, level_tanks = load_sensor_lists()

    def cfg_normal(wn):
        return {"type": "normal_operation"}

    def cfg_leak(pipe_id: str, area_m2: float, start_hr: int):
        def _fn(wn):
            wn = wntr.morph.split_pipe(wn, pipe_id, f"{pipe_id}_B", f"{pipe_id}_leak_node")
            node = wn.get_node(f"{pipe_id}_leak_node")
            node.add_leak(wn, area=area_m2, start_time=start_hr * 3600, end_time=24 * 3600)
            return {
                "type": "abrupt_leak",
                "affected_pipe": pipe_id,
                "leak_area_m2": area_m2,
                "start_hour": start_hr,
            }
        return _fn

    def cfg_pipe_closure(pipe_id: str, start_hr: int, end_hr: int):
        def _fn(wn):
            pipe = wn.get_link(pipe_id)
            act1 = wntr.network.controls.ControlAction(pipe, "status", wntr.network.LinkStatus.Closed)
            cond1 = wntr.network.controls.SimTimeCondition(wn, "=", start_hr * 3600)
            wn.add_control(f"close_{pipe_id}", wntr.network.controls.Control(cond1, act1))
            act2 = wntr.network.controls.ControlAction(pipe, "status", wntr.network.LinkStatus.Open)
            cond2 = wntr.network.controls.SimTimeCondition(wn, "=", end_hr * 3600)
            wn.add_control(f"open_{pipe_id}", wntr.network.controls.Control(cond2, act2))
            return {
                "type": "pipe_closure",
                "affected_pipe": pipe_id,
                "start_hour": start_hr,
                "end_hour": end_hr,
            }
        return _fn

    def cfg_demand_surge(multiplier: float):
        def _fn(wn):
            for _, j in wn.junctions():
                if j.demand_timeseries_list:
                    j.demand_timeseries_list[0].base_value *= multiplier
            return {"type": "demand_surge", "demand_multiplier": multiplier}
        return _fn

    scenarios = [
        ("sim_normal_24h", "Normal 24h L-TOWN hydraulic operation", cfg_normal),
        ("sim_leak_p257_small", "Abrupt leak on pipe p257 (area=0.0002 m2) starting at hour 6", cfg_leak("p257", 0.0002, 6)),
        ("sim_leak_p461_medium", "Abrupt leak on pipe p461 (area=0.0005 m2) starting at hour 6", cfg_leak("p461", 0.0005, 6)),
        ("sim_leak_p158_large", "Abrupt leak on pipe p158 (area=0.0010 m2) starting at hour 6", cfg_leak("p158", 0.0010, 6)),
        ("sim_closure_p227", "Temporary closure of pipe p227 from hour 8 to hour 14", cfg_pipe_closure("p227", 8, 14)),
        ("sim_demand_surge_135", "Network-wide 1.35x demand surge over 24h", cfg_demand_surge(1.35)),
    ]

    catalog = []
    for sid, desc, fn in scenarios:
        catalog.append(run_scenario(sid, desc, fn, pressure_nodes, flow_links, level_tanks))

    with open(SIM_DIR / "simulation_catalog.json", "w", encoding="utf-8") as f:
        json.dump({"provenance": "simulated", "scenarios": catalog}, f, indent=2)
    print(f"All {len(catalog)} scenarios saved to {SIM_DIR}")


if __name__ == "__main__":
    main()
