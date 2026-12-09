#!/usr/bin/env python3
"""Train and evaluate Phase 5 advanced ML models: severity, localization, and multi-horizon forecasting."""

import json
from datetime import datetime, timezone
from pathlib import Path
import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, r2_score, root_mean_squared_error
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from ml.features import build_features, load_split_data
from ml.localization import TopologyLocalizer

ROOT_DIR = Path(__file__).resolve().parent.parent
PROCESSED_DIR = ROOT_DIR / "data" / "processed"
SIM_DIR = ROOT_DIR / "data" / "simulated"
ARTIFACTS_DIR = ROOT_DIR / "ml" / "artifacts"

MODEL_VERSION = "advanced-v0.2.0"


def evaluate_severity(X_train: pd.DataFrame, y_train: pd.Series, X_test: pd.DataFrame, y_test: pd.Series) -> dict:
    """Compare Ridge (linear, extrapolates) vs HistGradientBoostingRegressor on 2019 leak magnitude."""
    ridge_pipe = Pipeline([
        ("scaler", StandardScaler()),
        ("ridge", Ridge(alpha=10.0, random_state=42)),
    ])
    ridge_pipe.fit(X_train, y_train)
    pred_ridge_train = ridge_pipe.predict(X_train)
    pred_ridge_test = ridge_pipe.predict(X_test)

    # Empirical 90% residual quantile from train set for uncertainty interval
    q90_ridge = float(np.quantile(np.abs(y_train - pred_ridge_train), 0.90))

    hgbr = HistGradientBoostingRegressor(max_iter=150, max_depth=6, random_state=42)
    hgbr.fit(X_train, y_train)
    pred_hgbr_test = hgbr.predict(X_test)

    joblib.dump(ridge_pipe, ARTIFACTS_DIR / "severity_ridge.joblib")

    return {
        "target": "total_leak_m3h",
        "ridge": {
            "test_mae_m3h": round(float(mean_absolute_error(y_test, pred_ridge_test)), 3),
            "test_rmse_m3h": round(float(root_mean_squared_error(y_test, pred_ridge_test)), 3),
            "test_r2": round(float(r2_score(y_test, pred_ridge_test)), 4),
            "uncertainty_90pct_halfwidth_m3h": round(q90_ridge, 3),
        },
        "hist_gradient_boosting": {
            "test_mae_m3h": round(float(mean_absolute_error(y_test, pred_hgbr_test)), 3),
            "test_rmse_m3h": round(float(root_mean_squared_error(y_test, pred_hgbr_test)), 3),
            "test_r2": round(float(r2_score(y_test, pred_hgbr_test)), 4),
        },
        "selected_model": "ridge",
        "rationale": "Ridge extrapolates linearly beyond the 2018 training range (80.04 m3/h) onto 2019 peaks (141.38 m3/h).",
    }


def evaluate_forecasting(df_train: pd.DataFrame, df_test: pd.DataFrame) -> dict:
    """Multi-horizon forecasting for pressure_mean (m) and total_inflow_proxy (m3/h)."""
    horizons = {"15min": 3, "1hour": 12, "6hour": 72}
    p_cols = [c for c in df_train.columns if c.startswith("n")]

    def make_ts_features(df: pd.DataFrame) -> pd.DataFrame:
        ts = pd.to_datetime(df["Timestamp"])
        hour_frac = ts.dt.hour + ts.dt.minute / 60.0
        out = pd.DataFrame(index=df.index)
        out["pressure_mean"] = df[p_cols].mean(axis=1)
        out["total_inflow"] = df["PUMP_1"] + df["p227"]
        out["T1"] = df["T1"]
        for lag in [1, 3, 12]:
            out[f"p_lag_{lag}"] = out["pressure_mean"].shift(lag)
            out[f"inflow_lag_{lag}"] = out["total_inflow"].shift(lag)
        out["hour_sin"] = np.sin(2 * np.pi * hour_frac / 24.0)
        out["hour_cos"] = np.cos(2 * np.pi * hour_frac / 24.0)
        return out

    f_train = make_ts_features(df_train)
    f_test = make_ts_features(df_test)

    results = {}
    saved_models = {}
    for target in ["pressure_mean", "total_inflow"]:
        results[target] = {}
        for h_name, steps in horizons.items():
            y_tr = f_train[target].shift(-steps)
            y_te = f_test[target].shift(-steps)

            tr_valid = f_train.notna().all(axis=1) & y_tr.notna()
            te_valid = f_test.notna().all(axis=1) & y_te.notna()

            X_tr, y_tr_c = f_train.loc[tr_valid], y_tr.loc[tr_valid]
            X_te, y_te_c = f_test.loc[te_valid], y_te.loc[te_valid]

            model = Pipeline([
                ("scaler", StandardScaler()),
                ("ridge", Ridge(alpha=1.0, random_state=42)),
            ])
            model.fit(X_tr, y_tr_c)
            pred_tr = model.predict(X_tr)
            pred_te = model.predict(X_te)
            q90 = float(np.quantile(np.abs(y_tr_c - pred_tr), 0.90))

            results[target][h_name] = {
                "horizon_steps_5min": steps,
                "test_mae": round(float(mean_absolute_error(y_te_c, pred_te)), 3),
                "test_rmse": round(float(root_mean_squared_error(y_te_c, pred_te)), 3),
                "test_r2": round(float(r2_score(y_te_c, pred_te)), 4),
                "uncertainty_90pct_halfwidth": round(q90, 3),
            }
            saved_models[f"{target}_{h_name}"] = model

    joblib.dump(saved_models, ARTIFACTS_DIR / "forecast_models.joblib")
    return results


def evaluate_localization(df_train: pd.DataFrame, y_train_df: pd.DataFrame) -> dict:
    """Evaluate topology-aware localizer on WNTR simulated leak scenarios."""
    p_cols = [c for c in df_train.columns if c.startswith("n")]
    clean_df = df_train.loc[y_train_df["any_leak"] == 0].copy()
    clean_df["hour"] = pd.to_datetime(clean_df["Timestamp"]).dt.hour
    baseline_by_hour = {
        int(h): grp[p_cols].mean().to_dict()
        for h, grp in clean_df.groupby("hour")
    }

    localizer = TopologyLocalizer(PROCESSED_DIR / "network_topology.json", p_cols, baseline_by_hour)
    joblib.dump(localizer, ARTIFACTS_DIR / "topology_localizer.joblib")

    # Test on WNTR simulated scenarios using sim_normal_24h as the simulation baseline
    sim_normal = pd.read_csv(SIM_DIR / "sim_normal_24h.csv.gz", compression="gzip")
    sim_baseline_by_hour = {
        int(t // 3600) % 24: sim_normal.loc[sim_normal["time_sec"] // 3600 == t // 3600, p_cols].mean().to_dict()
        for t in sim_normal["time_sec"].unique()
    }
    sim_loc = TopologyLocalizer(PROCESSED_DIR / "network_topology.json", p_cols, sim_baseline_by_hour)

    sim_cases = [
        ("sim_leak_p257_small", "p257"),
        ("sim_leak_p461_medium", "p461"),
        ("sim_leak_p158_large", "p158"),
    ]
    eval_cases = []
    for sid, true_pipe in sim_cases:
        sdf = pd.read_csv(SIM_DIR / f"{sid}.csv.gz", compression="gzip")
        # Evaluate at hour 12 (6 hours after leak onset)
        row = sdf.loc[sdf["time_sec"] == 12 * 3600].iloc[0].to_dict()
        res = sim_loc.localize(row, hour=12, top_k=15)
        ranks = [c["rank"] for c in res["candidates"] if c["pipe_id"] == true_pipe]
        eval_cases.append({
            "scenario_id": sid,
            "true_pipe": true_pipe,
            "max_pressure_drop_m": res["max_pressure_drop_m"],
            "true_pipe_rank_in_top15": ranks[0] if ranks else None,
            "top_3_candidates": [c["pipe_id"] for c in res["candidates"][:3]],
        })

    return {
        "provenance": "simulated",
        "evaluated_scenarios": eval_cases,
        "limitation": "Sparse pressure sensors (33 of 782 junctions) yield regional pipe rankings rather than exact single-pipe isolation.",
    }


def main() -> None:
    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
    df_train, y_train_df = load_split_data(PROCESSED_DIR, "train_2018")
    df_test, y_test_df = load_split_data(PROCESSED_DIR, "test_2019")

    X_train = build_features(df_train)
    X_test = build_features(df_test)[list(X_train.columns)]

    severity_res = evaluate_severity(X_train, y_train_df["total_leak_m3h"], X_test, y_test_df["total_leak_m3h"])
    print("Severity evaluation:", json.dumps(severity_res, indent=2))

    forecast_res = evaluate_forecasting(df_train, df_test)
    print("Forecast evaluation:", json.dumps(forecast_res, indent=2))

    loc_res = evaluate_localization(df_train, y_train_df)
    print("Localization evaluation:", json.dumps(loc_res, indent=2))

    report = {
        "model_version": MODEL_VERSION,
        "evaluated_at_utc": datetime.now(timezone.utc).isoformat(),
        "severity_estimation": severity_res,
        "hydraulic_forecasting": forecast_res,
        "leak_localization": loc_res,
    }
    with open(ARTIFACTS_DIR / "advanced_evaluation_report.json", "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2)
    print(f"Saved advanced_evaluation_report.json to {ARTIFACTS_DIR}")


if __name__ == "__main__":
    main()
