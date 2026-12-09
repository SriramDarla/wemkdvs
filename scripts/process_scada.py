#!/usr/bin/env python3
"""Validate, normalize, and split BattLeDIM 2018-2019 SCADA and leakage time series."""

import json
from pathlib import Path
import pandas as pd

RAW_DIR = Path(__file__).resolve().parent.parent / "data" / "raw" / "battledim"
PROCESSED_DIR = Path(__file__).resolve().parent.parent / "data" / "processed"

SCADA_CATEGORIES = ["Pressures", "Flows", "Levels", "Demands", "Leakages"]


def validate_df(df: pd.DataFrame, name: str, expected_interval_min: int = 5) -> dict:
    ts = pd.to_datetime(df["Timestamp"])
    diffs = ts.diff().dropna()
    expected_delta = pd.Timedelta(minutes=expected_interval_min)
    irregular_intervals = int((diffs != expected_delta).sum())
    duplicate_ts = int(ts.duplicated().sum())
    duplicate_cols = int(df.columns.duplicated().sum())
    value_cols = [c for c in df.columns if c != "Timestamp"]
    nan_count = int(df[value_cols].isna().sum().sum())
    neg_count = int((df[value_cols] < 0).sum().sum())

    return {
        "file": name,
        "rows": int(len(df)),
        "columns": int(len(df.columns)),
        "start_time": str(ts.min()),
        "end_time": str(ts.max()),
        "duplicate_timestamps": duplicate_ts,
        "duplicate_columns": duplicate_cols,
        "irregular_intervals": irregular_intervals,
        "missing_values": nan_count,
        "negative_values": neg_count,
    }


def main() -> None:
    PROCESSED_DIR.mkdir(parents=True, exist_ok=True)
    validation_results = []

    # Process each category by combining 2018 (train) and 2019 (test)
    # Note: 2018_Leakages and 2019_Leakages have different leak pipe columns, so we handle them carefully.
    for cat in SCADA_CATEGORIES:
        f18 = RAW_DIR / f"2018_{'Leakages' if cat == 'Leakages' else 'SCADA_' + cat}.csv"
        f19 = RAW_DIR / f"2019_{'Leakages' if cat == 'Leakages' else 'SCADA_' + cat}.csv"

        df18 = pd.read_csv(f18, sep=";", decimal=",")
        df19 = pd.read_csv(f19, sep=";", decimal=",")

        validation_results.append(validate_df(df18, f18.name))
        validation_results.append(validate_df(df19, f19.name))

        df18["Timestamp"] = pd.to_datetime(df18["Timestamp"]).dt.strftime("%Y-%m-%dT%H:%M:%S")
        df19["Timestamp"] = pd.to_datetime(df19["Timestamp"]).dt.strftime("%Y-%m-%dT%H:%M:%S")

        # Save train (2018) and test (2019) separately as compressed CSVs
        cat_lower = cat.lower()
        df18.to_csv(PROCESSED_DIR / f"train_2018_{cat_lower}.csv.gz", index=False, compression="gzip")
        df19.to_csv(PROCESSED_DIR / f"test_2019_{cat_lower}.csv.gz", index=False, compression="gzip")
        print(f"Processed {cat}: train={df18.shape}, test={df19.shape}")

    # Create combined binary/total leak label series for train & test
    for split_name, year in [("train_2018", "2018"), ("test_2019", "2019")]:
        leak_df = pd.read_csv(PROCESSED_DIR / f"{split_name}_leakages.csv.gz", compression="gzip")
        leak_cols = [c for c in leak_df.columns if c != "Timestamp"]
        summary_df = pd.DataFrame({
            "Timestamp": leak_df["Timestamp"],
            "total_leak_m3h": leak_df[leak_cols].sum(axis=1),
            "active_leak_count": (leak_df[leak_cols] > 0).sum(axis=1),
            "any_leak": ((leak_df[leak_cols] > 0).sum(axis=1) > 0).astype(int),
        })
        summary_df.to_csv(PROCESSED_DIR / f"{split_name}_leak_labels.csv.gz", index=False, compression="gzip")
        print(f"Saved {split_name}_leak_labels.csv.gz: leak_steps={int(summary_df['any_leak'].sum())}/{len(summary_df)}")

    splits_meta = {
        "provenance": "benchmark",
        "split_strategy": "temporal_year_split",
        "rationale": "Time-based split (2018 train, 2019 test) prevents temporal data leakage.",
        "train": {
            "name": "train_2018",
            "start_time": "2018-01-01T00:00:00",
            "end_time": "2018-12-31T23:55:00",
            "rows": 105120,
        },
        "test": {
            "name": "test_2019",
            "start_time": "2019-01-01T00:00:00",
            "end_time": "2019-12-31T23:55:00",
            "rows": 105120,
        },
    }

    with open(PROCESSED_DIR / "validation_report.json", "w", encoding="utf-8") as f:
        json.dump(validation_results, f, indent=2)
    with open(PROCESSED_DIR / "splits_metadata.json", "w", encoding="utf-8") as f:
        json.dump(splits_meta, f, indent=2)

    print("Validation report and splits metadata written.")


if __name__ == "__main__":
    main()
