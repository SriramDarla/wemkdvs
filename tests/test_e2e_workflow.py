"""End-to-end 9-step operator workflow test (Section 13)."""

import json
import unittest
from fastapi.testclient import TestClient

from backend.app.database import init_db
from backend.app.main import app


class TestEndToEndWorkflow(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        init_db()
        cls.client = TestClient(app)

    def test_section13_operator_workflow(self) -> None:
        # 1 & 2. Open app and select L-TOWN network
        ov = self.client.get("/api/overview")
        self.assertEqual(ov.status_code, 200)
        self.assertEqual(ov.json()["network"]["provenance"], "benchmark")

        # 3. Inspect a network asset (n54)
        topo = self.client.get("/api/network/topology?include_elements=true")
        self.assertEqual(topo.status_code, 200)
        self.assertIn("n54", topo.json()["nodes"])

        # 4. Explore historical measurements
        tel = self.client.get("/api/telemetry?split=test_2019&category=pressures&offset=100&limit=10&stride=1&columns=n54")
        self.assertEqual(tel.status_code, 200)
        self.assertEqual(len(tel.json()["rows"]), 10)

        # 5. View anomaly/leak prediction produced by an actual model
        pred = self.client.post("/api/inference/predict", json={"split": "test_2019", "row_index": 100, "top_k": 5})
        self.assertEqual(pred.status_code, 200)
        pred_body = pred.json()
        top_pipe = pred_body["localization"]["candidates"][0]["pipe_id"]

        # 6 & 7. Create and inspect incident with supporting evidence
        inc = self.client.post("/api/incidents", json={
            "title": f"E2E suspicion on {top_pipe}",
            "asset_id": top_pipe,
            "asset_kind": "pipe",
            "detection_type": "model_suspicion",
            "severity": "medium",
            "confidence": pred_body["prediction"]["high_leak_alert"]["probability"],
            "model_version": pred_body["prediction"]["model_version"],
            "provenance": "derived",
            "evidence_json": json.dumps(pred_body),
        })
        self.assertEqual(inc.status_code, 201)
        inc_id = inc.json()["id"]

        # 8. Update investigation status
        upd = self.client.patch(f"/api/incidents/{inc_id}", json={"status": "confirmed", "notes": "Verified in E2E test"})
        self.assertEqual(upd.status_code, 200)
        self.assertEqual(upd.json()["status"], "confirmed")

        # 9. View relevant forecast
        fc = self.client.get("/api/forecasts?split=test_2019&offset=100")
        self.assertEqual(fc.status_code, 200)
        self.assertIn("1hour", fc.json()["horizons"]["pressure_mean"])


if __name__ == "__main__":
    unittest.main()
