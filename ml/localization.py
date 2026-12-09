"""Topology-aware leak localization using pressure residuals and NetworkX graph distances."""

import json
from pathlib import Path
import networkx as nx
import numpy as np
import pandas as pd


def build_network_graph(topology_path: Path) -> tuple[nx.Graph, dict]:
    with open(topology_path, "r", encoding="utf-8") as f:
        topo = json.load(f)

    G = nx.Graph()
    for nid, ninfo in topo["nodes"].items():
        G.add_node(nid, **ninfo)
    for lid, linfo in topo["links"].items():
        length = linfo.get("length") or 10.0
        G.add_edge(linfo["node1"], linfo["node2"], link_id=lid, weight=float(length), **linfo)
    return G, topo


def compute_sensor_pipe_weights(G: nx.Graph, topo: dict, pressure_sensors: list[str], max_hops: int = 8) -> dict[str, dict[str, float]]:
    """Precompute inverse-distance weights from each pipe midpoint to nearby pressure sensors."""
    pipe_weights: dict[str, dict[str, float]] = {}
    sensor_dists: dict[str, dict[str, float]] = {}
    for s in pressure_sensors:
        if s in G:
            sensor_dists[s] = nx.single_source_dijkstra_path_length(G, s, weight="weight")

    for lid, linfo in topo["links"].items():
        if linfo.get("type") != "pipe":
            continue
        u, v = linfo["node1"], linfo["node2"]
        weights = {}
        for s, dists in sensor_dists.items():
            d_u = dists.get(u)
            d_v = dists.get(v)
            if d_u is not None and d_v is not None:
                d_min = min(d_u, d_v)
                # Smooth exponential decay over pipe network distance (meters)
                weights[s] = float(np.exp(-d_min / 250.0))
        if weights:
            pipe_weights[lid] = weights
    return pipe_weights


class TopologyLocalizer:
    """Ranks candidate leaking pipes from pressure drop residuals relative to a clean baseline."""

    def __init__(self, topology_path: Path, pressure_sensors: list[str], clean_baseline_by_hour: dict[int, dict[str, float]]):
        self.G, self.topo = build_network_graph(topology_path)
        self.pressure_sensors = pressure_sensors
        self.clean_baseline_by_hour = clean_baseline_by_hour
        self.pipe_weights = compute_sensor_pipe_weights(self.G, self.topo, pressure_sensors)

    def localize(self, pressure_row: dict[str, float], hour: int, top_k: int = 10) -> dict:
        baseline = self.clean_baseline_by_hour.get(hour, {})
        # Positive residual = pressure drop below clean baseline
        residuals = {
            s: max(0.0, float(baseline.get(s, pressure_row[s])) - float(pressure_row[s]))
            for s in self.pressure_sensors
            if s in pressure_row
        }
        max_drop = max(residuals.values()) if residuals else 0.0

        scores = []
        for lid, sw in self.pipe_weights.items():
            num = sum(w * residuals.get(s, 0.0) for s, w in sw.items())
            den = sum(sw.values()) + 1e-9
            scores.append((lid, num / den))

        scores.sort(key=lambda x: x[1], reverse=True)
        top = scores[:top_k]
        total_top = sum(s for _, s in top) + 1e-9

        candidates = [
            {
                "rank": idx + 1,
                "pipe_id": lid,
                "score": round(float(sc), 4),
                "relative_confidence": round(float(sc / total_top), 4) if max_drop > 0.05 else 0.0,
            }
            for idx, (lid, sc) in enumerate(top)
        ]

        return {
            "max_pressure_drop_m": round(float(max_drop), 3),
            "uncertainty_note": (
                "Localization ranks network regions near pressure-drop sensors; "
                "33 pressure sensors across 905 pipes cannot uniquely isolate every pipe without hydraulic inversion."
            ),
            "candidates": candidates,
        }
