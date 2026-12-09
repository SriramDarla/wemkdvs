# BattLeDIM L-Town Data Quality & Provenance Report

**Provenance Classification:** `benchmark`  
**Source:** Zenodo Record `4017659` (`DOI: 10.5281/zenodo.4017659`)  
**Manifest:** `data/raw/battledim/manifest.json`  

## 1. Acquired & Verified Files (17/17)

All 17 files from the official BattLeDIM L-Town Zenodo record were downloaded and verified against their published MD5 checksums:

- **Network Models:** `L-TOWN.inp` (0.39 MB), `L-TOWN_Real.inp` (168.95 MB)
- **2018 SCADA & Leakages:** `2018_SCADA_Pressures.csv` (34 cols), `2018_SCADA_Flows.csv` (4 cols), `2018_SCADA_Levels.csv` (2 cols), `2018_SCADA_Demands.csv` (83 cols), `2018_Leakages.csv` (15 cols), `2018_SCADA.xlsx`, `2018_Fixed_Leakages_Report.txt`
- **2019 SCADA & Leakages:** `2019_SCADA_Pressures.csv` (34 cols), `2019_SCADA_Flows.csv` (4 cols), `2019_SCADA_Levels.csv` (2 cols), `2019_SCADA_Demands.csv` (83 cols), `2019_Leakages.csv` (24 cols), `2019_SCADA.xlsx`
- **Metadata & Docs:** `README.txt`, `dataset_configuration.yaml`

## 2. Schema & Completeness Summary

- **Delimiter:** Semicolon (`;`) across all inspected CSV files.
- **Temporal Resolution:** 105,120 rows per annual CSV (5-minute intervals for 365 days).
- **Sensor Coverage:**
  - Pressures: 33 pressure sensors (`n1`, `n4`, `n31`, `n54`, ...)
  - Flows: 3 flow sensors (`p227`, `p235`, `PUMP_1`)
  - Levels: 1 tank level sensor (`T1`)
  - Demands: 82 demand nodes (`n1`, `n2`, `n3`, `n4`, ...)
  - Leakages: 14 leak columns in 2018, 23 leak columns in 2019.

## 3. Limitations & Notes

- **Benchmark vs. Live Telemetry:** L-Town is a synthetic benchmark representing a hypothetical town based on a real water distribution network in Cyprus. It must never be presented as live utility telemetry.
- **No Temperature Data:** Water temperature is not part of this dataset and is out of scope for v1.
