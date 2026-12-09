"""Reproducible inference interface for Phase 3 baseline models."""

import json
from pathlib import Path
import joblib
import pandas as pd

from ml.features import build_features

ARTIFACTS_DIR = Path(__file__).resolve().parent / "artifacts"


class BaselineInferenceService:
    """Loads saved Phase 3 baseline artifacts and returns structured predictions."""

    def __init__(self, artifacts_dir: Path = ARTIFACTS_DIR):
        self.artifacts_dir = artifacts_dir
        self.anomaly_pipe = joblib.load(artifacts_dir / "anomaly_iforest.joblib")
        self.high_leak_clf = joblib.load(artifacts_dir / "high_leak_clf.joblib")
        self.leak_reg = joblib.load(artifacts_dir / "leak_magnitude_reg.joblib")
        with open(artifacts_dir / "feature_columns.json", "r", encoding="utf-8") as f:
            self.feature_cols = json.load(f)
        with open(artifacts_dir / "evaluation_report.json", "r", encoding="utf-8") as f:
            self.eval_report = json.load(f)
        self.model_version = self.eval_report.get("model_version", "baseline-v0.1.0")

    def predict_dataframe(self, df: pd.DataFrame) -> list[dict]:
        """Run anomaly detection, high-leak classification, and magnitude estimation on SCADA rows."""
        X = build_features(df)[self.feature_cols]
        anom_scores = -self.anomaly_pipe.decision_function(X)
        is_anom = self.anomaly_pipe.predict(X) == -1
        high_leak_probs = self.high_leak_clf.predict_proba(X)[:, 1]
        est_leak_m3h = self.leak_reg.predict(X)

        results = []
        for idx in range(len(df)):
            results.append({
                "timestamp": str(df.iloc[idx]["Timestamp"]),
                "model_version": self.model_version,
                "provenance": "derived",
                "anomaly": {
                    "is_anomaly": bool(is_anom[idx]),
                    "anomaly_score": round(float(anom_scores[idx]), 4),
                },
                "high_leak_alert": {
                    "threshold_m3h": 30.0,
                    "probability": round(float(high_leak_probs[idx]), 4),
                    "classification": bool(high_leak_probs[idx] >= 0.5),
                },
                "severity_estimate": {
                    "estimated_total_leak_m3h": round(max(0.0, float(est_leak_m3h[idx])), 2),
                    "unit": "m3/h",
                    "note": "Baseline tree regressor; cannot extrapolate above 80.04 m3/h.",
                },
            })
        return results
