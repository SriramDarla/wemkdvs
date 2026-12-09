#!/usr/bin/env python3
"""Train and evaluate Phase 3 baseline ML models on BattLeDIM (2018 train, 2019 test)."""

import json
from datetime import datetime, timezone
from pathlib import Path
import joblib
import numpy as np
from scipy.stats import spearmanr
from sklearn.ensemble import HistGradientBoostingClassifier, HistGradientBoostingRegressor, IsolationForest
from sklearn.metrics import (
    accuracy_score,
    f1_score,
    mean_absolute_error,
    precision_score,
    r2_score,
    recall_score,
    roc_auc_score,
    root_mean_squared_error,
)
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from ml.features import build_features, load_split_data

ROOT_DIR = Path(__file__).resolve().parent.parent
PROCESSED_DIR = ROOT_DIR / "data" / "processed"
ARTIFACTS_DIR = ROOT_DIR / "ml" / "artifacts"

HIGH_LEAK_THRESHOLD_M3H = 30.0
MODEL_VERSION = "baseline-v0.1.0"


def main() -> None:
    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
    print("Loading train_2018 and test_2019...")
    df_train, y_train_df = load_split_data(PROCESSED_DIR, "train_2018")
    df_test, y_test_df = load_split_data(PROCESSED_DIR, "test_2019")

    X_train = build_features(df_train)
    X_test = build_features(df_test)
    feature_cols = list(X_train.columns)
    X_test = X_test[feature_cols]

    # 1. Baseline Anomaly Detection (trained ONLY on leak-free 2018 baseline)
    clean_mask = y_train_df["any_leak"] == 0
    X_clean = X_train.loc[clean_mask]
    print(f"Training IsolationForest on {len(X_clean)} leak-free baseline rows...")

    anomaly_pipe = Pipeline([
        ("scaler", StandardScaler()),
        ("iforest", IsolationForest(n_estimators=200, contamination=0.01, random_state=42, n_jobs=-1)),
    ])
    anomaly_pipe.fit(X_clean)

    # Higher score = more normal in decision_function; invert for anomaly_score
    train_anom_score = -anomaly_pipe.decision_function(X_train)
    train_anom_pred = (anomaly_pipe.predict(X_train) == -1).astype(int)
    test_anom_score = -anomaly_pipe.decision_function(X_test)
    test_anom_pred = (anomaly_pipe.predict(X_test) == -1).astype(int)

    corr_train, _ = spearmanr(train_anom_score, y_train_df["total_leak_m3h"])
    corr_test, _ = spearmanr(test_anom_score, y_test_df["total_leak_m3h"])

    anomaly_metrics = {
        "train_clean_rows": int(len(X_clean)),
        "train_anomaly_rate": float(train_anom_pred.mean()),
        "test_anomaly_rate": float(test_anom_pred.mean()),
        "spearman_corr_with_leak_m3h_train": float(corr_train),
        "spearman_corr_with_leak_m3h_test": float(corr_test),
    }
    print("Anomaly metrics:", json.dumps(anomaly_metrics, indent=2))

    # 2. Baseline High-Leakage Classifier (total_leak_m3h >= 30.0 m3/h)
    y_train_cls = (y_train_df["total_leak_m3h"] >= HIGH_LEAK_THRESHOLD_M3H).astype(int)
    y_test_cls = (y_test_df["total_leak_m3h"] >= HIGH_LEAK_THRESHOLD_M3H).astype(int)

    print(f"Training HistGradientBoostingClassifier (threshold >= {HIGH_LEAK_THRESHOLD_M3H} m3/h)...")
    clf = HistGradientBoostingClassifier(max_iter=150, max_depth=6, random_state=42)
    clf.fit(X_train, y_train_cls)

    test_prob = clf.predict_proba(X_test)[:, 1]
    test_pred_cls = (test_prob >= 0.5).astype(int)

    cls_metrics = {
        "threshold_m3h": HIGH_LEAK_THRESHOLD_M3H,
        "train_positive_rate": float(y_train_cls.mean()),
        "test_positive_rate": float(y_test_cls.mean()),
        "test_accuracy": float(accuracy_score(y_test_cls, test_pred_cls)),
        "test_precision": float(precision_score(y_test_cls, test_pred_cls, zero_division=0)),
        "test_recall": float(recall_score(y_test_cls, test_pred_cls, zero_division=0)),
        "test_f1": float(f1_score(y_test_cls, test_pred_cls, zero_division=0)),
        "test_roc_auc": float(roc_auc_score(y_test_cls, test_prob)),
    }
    print("Classifier metrics:", json.dumps(cls_metrics, indent=2))

    # 3. Baseline Leak Magnitude Regressor (total_leak_m3h)
    y_train_reg = y_train_df["total_leak_m3h"].astype(float)
    y_test_reg = y_test_df["total_leak_m3h"].astype(float)

    print("Training HistGradientBoostingRegressor for total_leak_m3h...")
    reg = HistGradientBoostingRegressor(max_iter=150, max_depth=6, random_state=42)
    reg.fit(X_train, y_train_reg)

    test_pred_reg = reg.predict(X_test)
    reg_metrics = {
        "train_max_m3h": float(y_train_reg.max()),
        "test_max_m3h": float(y_test_reg.max()),
        "test_mae_m3h": float(mean_absolute_error(y_test_reg, test_pred_reg)),
        "test_rmse_m3h": float(root_mean_squared_error(y_test_reg, test_pred_reg)),
        "test_r2": float(r2_score(y_test_reg, test_pred_reg)),
        "limitation": "Tree-based regressors cannot extrapolate above the 2018 training max (80.04 m3/h) onto 2019 peaks (141.38 m3/h).",
    }
    print("Regressor metrics:", json.dumps(reg_metrics, indent=2))

    # Save artifacts
    joblib.dump(anomaly_pipe, ARTIFACTS_DIR / "anomaly_iforest.joblib")
    joblib.dump(clf, ARTIFACTS_DIR / "high_leak_clf.joblib")
    joblib.dump(reg, ARTIFACTS_DIR / "leak_magnitude_reg.joblib")

    with open(ARTIFACTS_DIR / "feature_columns.json", "w", encoding="utf-8") as f:
        json.dump(feature_cols, f, indent=2)

    report = {
        "model_version": MODEL_VERSION,
        "provenance": "benchmark",
        "trained_at_utc": datetime.now(timezone.utc).isoformat(),
        "train_split": "train_2018",
        "test_split": "test_2019",
        "feature_count": len(feature_cols),
        "anomaly_detection": anomaly_metrics,
        "high_leak_classification": cls_metrics,
        "leak_magnitude_regression": reg_metrics,
    }
    with open(ARTIFACTS_DIR / "evaluation_report.json", "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2)

    print(f"Artifacts and evaluation_report.json saved to {ARTIFACTS_DIR}")


if __name__ == "__main__":
    main()
