#!/usr/bin/env python3
"""Parse L-TOWN.inp network topology and map BattLeDIM sensors and leak events."""

import json
from pathlib import Path
import yaml

RAW_DIR = Path(__file__).resolve().parent.parent / "data" / "raw" / "battledim"
PROCESSED_DIR = Path(__file__).resolve().parent.parent / "data" / "processed"


def parse_inp(inp_path: Path) -> dict:
    sections = {}
    current = None
    with open(inp_path, "r", encoding="utf-8", errors="replace") as f:
        for raw_line in f:
            line = raw_line.strip()
            if not line:
                continue
            if line.startswith("[") and line.endswith("]"):
                current = line[1:-1].upper()
                sections.setdefault(current, [])
                continue
            if line.startswith(";") or current is None:
                continue
            # Strip inline comments
            data_part = line.split(";", 1)[0].strip()
            if data_part:
                sections[current].append(data_part)

    coords = {}
    for row in sections.get("COORDINATES", []):
        parts = row.split()
        if len(parts) >= 3:
            coords[parts[0]] = {"x": float(parts[1]), "y": float(parts[2])}

    nodes = {}
    for row in sections.get("JUNCTIONS", []):
        parts = row.split()
        nid = parts[0]
        nodes[nid] = {
            "id": nid,
            "type": "junction",
            "elevation": float(parts[1]) if len(parts) > 1 else None,
            "base_demand": float(parts[2]) if len(parts) > 2 else 0.0,
            "pattern": parts[3] if len(parts) > 3 else None,
            "x": coords.get(nid, {}).get("x"),
            "y": coords.get(nid, {}).get("y"),
        }

    for row in sections.get("RESERVOIRS", []):
        parts = row.split()
        nid = parts[0]
        nodes[nid] = {
            "id": nid,
            "type": "reservoir",
            "head": float(parts[1]) if len(parts) > 1 else None,
            "x": coords.get(nid, {}).get("x"),
            "y": coords.get(nid, {}).get("y"),
        }

    for row in sections.get("TANKS", []):
        parts = row.split()
        nid = parts[0]
        nodes[nid] = {
            "id": nid,
            "type": "tank",
            "elevation": float(parts[1]) if len(parts) > 1 else None,
            "init_level": float(parts[2]) if len(parts) > 2 else None,
            "min_level": float(parts[3]) if len(parts) > 3 else None,
            "max_level": float(parts[4]) if len(parts) > 4 else None,
            "diameter": float(parts[5]) if len(parts) > 5 else None,
            "x": coords.get(nid, {}).get("x"),
            "y": coords.get(nid, {}).get("y"),
        }

    links = {}
    for row in sections.get("PIPES", []):
        parts = row.split()
        lid = parts[0]
        links[lid] = {
            "id": lid,
            "type": "pipe",
            "node1": parts[1],
            "node2": parts[2],
            "length": float(parts[3]) if len(parts) > 3 else None,
            "diameter": float(parts[4]) if len(parts) > 4 else None,
            "roughness": float(parts[5]) if len(parts) > 5 else None,
            "minor_loss": float(parts[6]) if len(parts) > 6 else None,
            "status": parts[7] if len(parts) > 7 else "Open",
        }

    for row in sections.get("PUMPS", []):
        parts = row.split()
        lid = parts[0]
        links[lid] = {
            "id": lid,
            "type": "pump",
            "node1": parts[1],
            "node2": parts[2],
            "parameters": " ".join(parts[3:]),
        }

    for row in sections.get("VALVES", []):
        parts = row.split()
        lid = parts[0]
        links[lid] = {
            "id": lid,
            "type": "valve",
            "node1": parts[1],
            "node2": parts[2],
            "diameter": float(parts[3]) if len(parts) > 3 else None,
            "valve_type": parts[4] if len(parts) > 4 else None,
            "setting": parts[5] if len(parts) > 5 else None,
        }

    options = {}
    for row in sections.get("OPTIONS", []):
        parts = row.split(None, 1)
        if len(parts) == 2:
            options[parts[0].lower()] = parts[1]

    return {
        "provenance": "benchmark",
        "source_file": inp_path.name,
        "options": options,
        "summary": {
            "total_nodes": len(nodes),
            "junctions": sum(1 for n in nodes.values() if n["type"] == "junction"),
            "reservoirs": sum(1 for n in nodes.values() if n["type"] == "reservoir"),
            "tanks": sum(1 for n in nodes.values() if n["type"] == "tank"),
            "total_links": len(links),
            "pipes": sum(1 for l in links.values() if l["type"] == "pipe"),
            "pumps": sum(1 for l in links.values() if l["type"] == "pump"),
            "valves": sum(1 for l in links.values() if l["type"] == "valve"),
        },
        "nodes": nodes,
        "links": links,
    }


def parse_config(config_path: Path, topology: dict) -> tuple[dict, list]:
    with open(config_path, "r", encoding="utf-8") as f:
        cfg = yaml.safe_load(f)

    nodes = topology["nodes"]
    links = topology["links"]

    sensors = []
    for nid in cfg.get("pressure_sensors", []):
        sensors.append({
            "sensor_id": nid,
            "sensor_type": "pressure",
            "asset_kind": "node",
            "asset_id": nid,
            "mapped": nid in nodes,
            "unit": "m",
            "provenance": "benchmark",
        })
    for lid in cfg.get("flow_sensors", []):
        sensors.append({
            "sensor_id": lid,
            "sensor_type": "flow",
            "asset_kind": "link",
            "asset_id": lid,
            "mapped": lid in links,
            "unit": "m3/h",
            "provenance": "benchmark",
        })
    for tid in cfg.get("level_sensors", []):
        sensors.append({
            "sensor_id": tid,
            "sensor_type": "level",
            "asset_kind": "node",
            "asset_id": tid,
            "mapped": tid in nodes,
            "unit": "m",
            "provenance": "benchmark",
        })
    for aid in cfg.get("amrs", []):
        sensors.append({
            "sensor_id": aid,
            "sensor_type": "demand_amr",
            "asset_kind": "node",
            "asset_id": aid,
            "mapped": aid in nodes,
            "unit": "m3/h",
            "provenance": "benchmark",
        })

    leaks = []
    for raw_leak in cfg.get("leakages", []):
        if not isinstance(raw_leak, str):
            continue
        parts = [p.strip() for p in raw_leak.split(",")]
        if len(parts) < 6 or parts[0].startswith("#"):
            continue
        link_id = parts[0]
        leaks.append({
            "link_id": link_id,
            "mapped": link_id in links,
            "start_time": parts[1],
            "end_time": parts[2],
            "leak_diameter_m": float(parts[3]),
            "leak_type": parts[4],
            "peak_time": parts[5],
            "provenance": "benchmark",
        })

    unmapped = [s for s in sensors if not s["mapped"]]
    unmapped_leaks = [l for l in leaks if not l["mapped"]]
    sensor_mapping = {
        "provenance": "benchmark",
        "summary": {
            "total_sensors": len(sensors),
            "mapped_sensors": len(sensors) - len(unmapped),
            "unmapped_sensors": len(unmapped),
            "pressure_sensors": sum(1 for s in sensors if s["sensor_type"] == "pressure"),
            "flow_sensors": sum(1 for s in sensors if s["sensor_type"] == "flow"),
            "level_sensors": sum(1 for s in sensors if s["sensor_type"] == "level"),
            "amr_sensors": sum(1 for s in sensors if s["sensor_type"] == "demand_amr"),
        },
        "sensors": sensors,
    }
    leak_events = {
        "provenance": "benchmark",
        "summary": {
            "total_events": len(leaks),
            "mapped_events": len(leaks) - len(unmapped_leaks),
            "unmapped_events": len(unmapped_leaks),
        },
        "events": leaks,
    }
    return sensor_mapping, leak_events


def main() -> None:
    PROCESSED_DIR.mkdir(parents=True, exist_ok=True)
    topology = parse_inp(RAW_DIR / "L-TOWN.inp")
    with open(PROCESSED_DIR / "network_topology.json", "w", encoding="utf-8") as f:
        json.dump(topology, f, indent=2)

    sensor_mapping, leak_events = parse_config(RAW_DIR / "dataset_configuration.yaml", topology)
    with open(PROCESSED_DIR / "sensor_mapping.json", "w", encoding="utf-8") as f:
        json.dump(sensor_mapping, f, indent=2)
    with open(PROCESSED_DIR / "leak_events.json", "w", encoding="utf-8") as f:
        json.dump(leak_events, f, indent=2)

    print("Topology summary:", json.dumps(topology["summary"]))
    print("Sensor mapping summary:", json.dumps(sensor_mapping["summary"]))
    print("Leak events summary:", json.dumps(leak_events["summary"]))


if __name__ == "__main__":
    main()
