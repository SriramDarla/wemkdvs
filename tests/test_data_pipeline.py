"""Data pipeline integrity, topology, mapping, and split tests (Section 13)."""

import json
import unittest
from pathlib import Path
import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = ROOT / "data" / "raw" / "battledim"
PROCESSED_DIR = ROOT / "data" / "processed"
SIM_DIR = ROOT / "data" / "simulated"


class TestDataPipeline(unittest.TestCase):
    def test_manifest_and_provenance(self) -> None:
        manifest = json.loads((RAW_DIR / "manifest.json").read_text(encoding="utf-8"))
        self.assertEqual(manifest["provenance"], "benchmark")
        self.assertEqual(len(manifest["files"]), 17)
        for entry in manifest["files"]:
            self.assertTrue((RAW_DIR / entry["filename"]).exists(), f"Missing raw file {entry['filename']}")

    def test_topology_and_sensor_mapping(self) -> None:
        topo = json.loads((PROCESSED_DIR / "network_topology.json").read_text(encoding="utf-8"))
        self.assertEqual(topo["summary"]["total_nodes"], 785)
        self.assertEqual(topo["summary"]["total_links"], 909)

        mapping = json.loads((PROCESSED_DIR / "sensor_mapping.json").read_text(encoding="utf-8"))
        self.assertEqual(mapping["summary"]["total_sensors"], 119)
        self.assertEqual(mapping["summary"]["unmapped_sensors"], 0)

    def test_validation_report_clean(self) -> None:
        report = json.loads((PROCESSED_DIR / "validation_report.json").read_text(encoding="utf-8"))
        self.assertEqual(len(report), 10)
        for item in report:
            self.assertEqual(item["rows"], 105120)
            self.assertEqual(item["duplicate_timestamps"], 0)
            self.assertEqual(item["irregular_intervals"], 0)
            self.assertEqual(item["missing_values"], 0)

    def test_temporal_split_separation(self) -> None:
        splits = json.loads((PROCESSED_DIR / "splits_metadata.json").read_text(encoding="utf-8"))
        self.assertLess(splits["train"]["end_time"], splits["test"]["start_time"])
        tr = pd.read_csv(PROCESSED_DIR / "train_2018_levels.csv.gz", compression="gzip", nrows=5)
        te = pd.read_csv(PROCESSED_DIR / "test_2019_levels.csv.gz", compression="gzip", nrows=5)
        self.assertTrue(tr["Timestamp"].iloc[0].startswith("2018-"))
        self.assertTrue(te["Timestamp"].iloc[0].startswith("2019-"))

    def test_simulations_provenance(self) -> None:
        cat = json.loads((SIM_DIR / "simulation_catalog.json").read_text(encoding="utf-8"))
        self.assertEqual(cat["provenance"], "simulated")
        self.assertEqual(len(cat["scenarios"]), 6)
        for s in cat["scenarios"]:
            self.assertTrue(s["plausibility"]["passed"])


if __name__ == "__main__":
    unittest.main()
