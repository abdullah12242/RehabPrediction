"""Reproducible preprocessing script for the RehabAI 84-column Kinect v2 dataset."""

import argparse
import csv
import json
from pathlib import Path

METADATA_DROP_COLUMNS = [
    "subject_id",
    "group",
    "session_id",
    "position",
    "repetition",
    "frame",
]
TARGET_COLUMN = "correct_label"


def preprocess_csv(input_path: Path, output_path: Path | None = None) -> dict:
    with input_path.open("r", encoding="utf-8", errors="replace") as infile:
        reader = csv.DictReader(infile)
        if reader.fieldnames is None:
            raise ValueError("Input CSV has no header row.")

        feature_columns = [
            col
            for col in reader.fieldnames
            if col not in METADATA_DROP_COLUMNS and col != TARGET_COLUMN
        ]
        rows_out = []
        class_counts = {"0": 0, "1": 0}
        gestures = set()

        for row in reader:
            label = str(int(float(row[TARGET_COLUMN])))
            class_counts[label] = class_counts.get(label, 0) + 1
            gestures.add(int(float(row["gesture_label"])))
            cleaned = {col: float(row[col]) for col in feature_columns}
            cleaned[TARGET_COLUMN] = int(label)
            rows_out.append(cleaned)

    if output_path is not None:
        output_path.parent.mkdir(parents=True, exist_ok=True)
        out_fields = feature_columns + [TARGET_COLUMN]
        with output_path.open("w", newline="", encoding="utf-8") as outfile:
            writer = csv.DictWriter(outfile, fieldnames=out_fields)
            writer.writeheader()
            writer.writerows(rows_out)

    return {
        "rows_processed": len(rows_out),
        "feature_count": len(feature_columns),
        "class_distribution": class_counts,
        "gesture_labels": sorted(gestures),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Preprocess RehabAI Kinect v2 dataset CSV.")
    parser.add_argument(
        "--input",
        type=Path,
        default=Path(__file__).resolve().parent / "rehab_dataset_sample.csv",
    )
    parser.add_argument("--output", type=Path, default=None)
    args = parser.parse_args()

    summary = preprocess_csv(args.input, args.output)
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
