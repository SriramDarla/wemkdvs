"""Automated API tests for Water Intelligence FastAPI backend."""

import unittest
from fastapi.testclient import TestClient

from backend.app.database import init_db
from backend.app.main import app


class TestWaterIntelligenceAPI(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        init_db()
        cls.client = TestClient(app)

    def test_health(self) -> None:
        r = self.client.get("/health")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["status"], "ok")

    def test_overview_and_data_sources(self) -> None:
        r = self.client.get("/api/overview")
        self.assertEqual(r.status_code, 200)
        body = r.json()
        self.assertEqual(body["network"]["provenance"], "benchmark")
        self.assertEqual(body["sensors"]["total_sensors"], 119)
        self.assertEqual(body["simulations"]["scenario_count"], 6)

        r_ds = self.client.get("/api/data-sources")
        self.assertEqual(r_ds.status_code, 200)
        self.assertEqual(len(r_ds.json()["benchmark_manifest"]["files"]), 17)
        self.assertEqual(len(r_ds.json()["validation_report"]), 10)

    def test_topology_and_sensors(self) -> None:
        r_topo = self.client.get("/api/network/topology?include_elements=false")
        self.assertEqual(r_topo.status_code, 200)
        self.assertEqual(r_topo.json()["summary"]["total_nodes"], 785)
        self.assertEqual(r_topo.json()["summary"]["total_links"], 909)

        r_sens = self.client.get("/api/network/sensors")
        self.assertEqual(r_sens.status_code, 200)
        self.assertEqual(r_sens.json()["summary"]["mapped_sensors"], 119)

    def test_telemetry_with_stride_and_simulations(self) -> None:
        r_tel = self.client.get("/api/telemetry?split=test_2019&category=pressures&offset=0&limit=5&stride=12&columns=n1,n4")
        self.assertEqual(r_tel.status_code, 200)
        self.assertEqual(len(r_tel.json()["rows"]), 5)
        self.assertEqual(r_tel.json()["columns"], ["Timestamp", "n1", "n4"])

        r_sim = self.client.get("/api/simulations/sim_normal_24h?limit=10")
        self.assertEqual(r_sim.status_code, 200)
        self.assertEqual(r_sim.json()["metadata"]["provenance"], "simulated")
        self.assertEqual(len(r_sim.json()["rows"]), 10)

    def test_inference_and_forecasts(self) -> None:
        r_fc = self.client.get("/api/forecasts")
        self.assertEqual(r_fc.status_code, 200)
        self.assertIn("pressure_mean", r_fc.json()["horizons"])
        self.assertGreater(len(r_fc.json()["recent_observations"]), 0)

        r_pred = self.client.post("/api/inference/predict", json={"split": "test_2019", "row_index": 100, "top_k": 5})
        self.assertEqual(r_pred.status_code, 200)
        body = r_pred.json()
        self.assertEqual(len(body["localization"]["candidates"]), 5)
        self.assertEqual(body["prediction"]["provenance"], "derived")

    def test_incidents_crud(self) -> None:
        payload = {
            "title": "Pressure drop near n54",
            "asset_id": "p257",
            "asset_kind": "pipe",
            "detection_type": "model_suspicion",
            "severity": "high",
            "confidence": 0.87,
            "model_version": "baseline-v0.1.0",
            "provenance": "derived",
            "notes": "Initial test incident",
        }
        r_create = self.client.post("/api/incidents", json=payload)
        self.assertEqual(r_create.status_code, 201)
        inc_id = r_create.json()["id"]
        self.assertEqual(r_create.json()["status"], "new")

        r_patch = self.client.patch(f"/api/incidents/{inc_id}", json={"status": "investigating", "notes": "Field crew dispatched"})
        self.assertEqual(r_patch.status_code, 200)
        self.assertEqual(r_patch.json()["status"], "investigating")

        r_list = self.client.get("/api/incidents")
        self.assertEqual(r_list.status_code, 200)
        self.assertTrue(any(i["id"] == inc_id for i in r_list.json()))

    def test_invalid_requests_and_missing_records(self) -> None:
        r_bad_split = self.client.get("/api/telemetry?split=invalid_year")
        self.assertEqual(r_bad_split.status_code, 422)

        r_missing_sim = self.client.get("/api/simulations/nonexistent_scenario")
        self.assertEqual(r_missing_sim.status_code, 404)

        r_missing_inc = self.client.patch("/api/incidents/999999", json={"status": "resolved"})
        self.assertEqual(r_missing_inc.status_code, 404)

        r_bad_status = self.client.patch("/api/incidents/1", json={"status": "not_a_valid_status"})
        self.assertEqual(r_bad_status.status_code, 422)

    def test_custom_wntr_simulation_run(self) -> None:
        r = self.client.post(
            "/api/simulations/run",
            json={
                "scenario_type": "abrupt_leak",
                "pipe_id": "p227",
                "leak_area_m2": 0.002,
                "start_hour": 6,
                "duration_hours": 12,
            },
        )
        self.assertEqual(r.status_code, 200)
        body = r.json()
        self.assertEqual(body["metadata"]["provenance"], "simulated")
        self.assertTrue(body["metadata"]["plausibility"]["passed"])
        self.assertGreater(len(body["rows"]), 100)

    def test_playback_frames(self) -> None:
        r = self.client.get("/api/playback/frames?split=test_2019&offset=0&limit=10&stride=12")
        self.assertEqual(r.status_code, 200)
        body = r.json()
        self.assertEqual(body["provenance"], "benchmark")
        self.assertEqual(len(body["frames"]), 10)
        self.assertIn("deltas", body["frames"][0])
        self.assertIn("top_candidates", body["frames"][0])
        self.assertIn("active_ground_truth_pipes", body["frames"][0])


if __name__ == "__main__":
    unittest.main()
