"""Reproducible feature engineering for BattLeDIM SCADA time series."""

from pathlib import Path
import numpy as np
import pandas as pd


def load_split_data(processed_dir: Path, split_name: str) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Load SCADA pressures, flows, levels, and leak labels for a split (train_2018 or test_2019)."""
    pressures = pd.read_csv(processed_dir / f"{split_name}_pressures.csv.gz", compression="gzip")
    flows = pd.read_csv(processed_dir / f"{split_name}_flows.csv.gz", compression="gzip")
    levels = pd.read_csv(processed_dir / f"{split_name}_levels.csv.gz", compression="gzip")
    labels = pd.read_csv(processed_dir / f"{split_name}_leak_labels.csv.gz", compression="gzip")

    # Merge on Timestamp
    df = pressures.merge(flows, on="Timestamp", how="inner", suffixes=("", "_flow"))
    df = df.merge(levels, on="Timestamp", how="inner")
    return df, labels


def build_features(df: pd.DataFrame) -> pd.DataFrame:
    """Build deterministic hydraulic and temporal features from merged SCADA dataframe."""
    ts = pd.to_datetime(df["Timestamp"])
    hour_frac = ts.dt.hour + ts.dt.minute / 60.0
    dow = ts.dt.dayofweek

    pressure_cols = [c for c in df.columns if c.startswith("n")]
    flow_cols = [c for c in ["PUMP_1", "p227", "p235"] if c in df.columns]

    feat = pd.DataFrame(index=df.index)
    # Raw sensor readings
    for c in pressure_cols + flow_cols + (["T1"] if "T1" in df.columns else []):
        feat[c] = df[c].astype(float)

    # Aggregate pressure statistics
    p_vals = df[pressure_cols].astype(float)
    feat["pressure_mean"] = p_vals.mean(axis=1)
    feat["pressure_std"] = p_vals.std(axis=1)
    feat["pressure_min"] = p_vals.min(axis=1)
    feat["pressure_max"] = p_vals.max(axis=1)

    # Total inflow proxy
    if "PUMP_1" in df.columns and "p227" in df.columns:
        feat["total_inflow_proxy"] = df["PUMP_1"].astype(float) + df["p227"].astype(float)

    # Cyclical time features
    feat["hour_sin"] = np.sin(2 * np.pi * hour_frac / 24.0)
    feat["hour_cos"] = np.cos(2 * np.pi * hour_frac / 24.0)
    feat["dow_sin"] = np.sin(2 * np.pi * dow / 7.0)
    feat["dow_cos"] = np.cos(2 * np.pi * dow / 7.0)

    return feat
