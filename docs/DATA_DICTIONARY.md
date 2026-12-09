# Data Dictionary

## SCADA Observations (`data/processed/train_2018_*.csv.gz`, `test_2019_*.csv.gz`)
- `Timestamp`: ISO-8601 timestamp (`YYYY-MM-DDTHH:MM:SS`), 5-minute intervals.
- `Pressures` (`n1`..`n769`, 33 cols): Nodal hydraulic pressure in meters (`m`).
- `Flows` (`PUMP_1`, `p227`, `p235`, 3 cols): Link volumetric flow rate in `m³/h`.
- `Levels` (`T1`, 1 col): Tank water level in meters (`m`).
- `Demands` (`n1`..`n342`, 82 cols): AMR nodal water demand in `m³/h`.
- `Leakages` / `leak_labels`: `total_leak_m3h` (`m³/h`), `active_leak_count` (int), `any_leak` (`0` or `1`).

## Network Topology (`data/processed/network_topology.json`)
- `nodes` (`785`): `782` junctions, `2` reservoirs, `1` tank (`id`, `type`, `elevation`, `base_demand`, `x`, `y`).
- `links` (`909`): `905` pipes, `1` pump, `3` valves (`id`, `type`, `node1`, `node2`, `length`, `diameter`, `roughness`, `status`).
