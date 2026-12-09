"""Machine learning pipeline, serialization, and evaluation tests (Section 13)."""

import json
import unittest
from pathlib import Path
import joblib

from ml.features import build_features, load_split_data
from ml.inference import BaselineInferenceService

ROOT = Path(__file__).resolve().parent.parent
PROCESSED_DIR = ROOT / "data" / "processed"
ARTIFACTS_DIR = ROOT / "ml" / "artifacts"


class TestMLPipeline(unittest.TestCase):
    def test_feature_determinism_and_columns(self) -> None:
        df, _ = load_split_data(PROCESSED_DIR, "test_2019")
        sample = df.iloc[:10]
        f1 = build_features(sample)
        f2 = build_features(sample)
        self.assertTrue(f1.equals(f2))
        expected_cols = json.loads((ARTIFACTS_DIR / "feature_columns.json").read_text(encoding="utf-8"))
        self.assertEqual(list(f1.columns), expected_cols)

    def test_baseline_inference_and_serialization(self) -> None:
        df, _ = load_split_data(PROCESSED_DIR, "test_2019")
        svc = BaselineInferenceService(ARTIFACTS_DIR)
        preds = svc.predict_dataframe(df.iloc[:3])
        self.assertEqual(len(preds), 3)
        for p in preds:
            self.assertEqual(p["provenance"], "derived")
            self.assertIn("anomaly", p)
            self.assertIn("high_leak_alert", p)
            self.assertIn("severity_estimate", p)
            self.assertGreaterEqual(p["high_leak_alert"]["probability"], 0.0)
            self.assertLessEqual(p["high_leak_alert"]["probability"], 1.0)

    def test_advanced_artifacts_and_reports(self) -> None:
        ridge = joblib.load(ARTIFACTS_DIR / "severity_ridge.joblib")
        forecasts = joblib.load(ARTIFACTS_DIR / "forecast_models.joblib")
        localizer = joblib.load(ARTIFACTS_DIR / "topology_localizer.joblib")
        self.assertIsNotNone(ridge)
        self.assertIn("pressure_mean_1hour", forecasts)
        self.assertIsNotNone(localizer)

        base_eval = json.loads((ARTIFACTS_DIR / "evaluation_report.json").read_text(encoding="utf-8"))
        adv_eval = json.loads((ARTIFACTS_DIR / "advanced_evaluation_report.json").read_text(encoding="utf-8"))
        self.assertGreater(base_eval["high_leak_classification"]["test_roc_auc"], 0.9)
        self.assertLess(
            adv_eval["severity_estimation"]["ridge"]["test_mae_m3h"],
            adv_eval["severity_estimation"]["hist_gradient_boosting"]["test_mae_m3h"],
        )


if __name__ == "__main__":
    unittest.main()
