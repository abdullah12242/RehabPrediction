import csv
import io
import json
import os
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path

import joblib
import pandas as pd
from flask import Flask, jsonify, request
from flask_cors import CORS

app = Flask(__name__)
CORS(app, origins=os.environ.get("CORS_ORIGIN", "*"))

BASE_DIR = Path(__file__).resolve().parent
MODEL_PATH = Path(os.environ.get("MODEL_PATH", str(BASE_DIR / "models" / "model_bundle.joblib")))
DATA_DIR = Path(os.environ.get("DATA_DIR", str(BASE_DIR / "data")))
PRESETS_PATH = DATA_DIR / "presets.json"
HISTORY_PATH = DATA_DIR / "history.json"
MAX_HISTORY_ITEMS = 250

DATA_DIR.mkdir(parents=True, exist_ok=True)
_history_lock = threading.Lock()

bundle = joblib.load(MODEL_PATH)
model = bundle["pipeline"]
features: list[str] = list(bundle["features"])
booster = model.get_booster()

REGION_JOINT_MAP = {
    "Metadata": {"gesture_label", "timestamp_s"},
    "Torso & Head": {"SpineBase", "SpineMid", "Neck", "Head", "SpineShoulder"},
    "Left Arm": {"ShoulderLeft", "ElbowLeft", "WristLeft", "HandLeft", "HandTipLeft", "ThumbLeft"},
    "Right Arm": {"ShoulderRight", "ElbowRight", "WristRight", "HandRight", "HandTipRight", "ThumbRight"},
    "Left Leg": {"HipLeft", "KneeLeft", "AnkleLeft", "FootLeft"},
    "Right Leg": {"HipRight", "KneeRight", "AnkleRight", "FootRight"},
}

REGION_ORDER = ["Metadata", "Torso & Head", "Left Arm", "Right Arm", "Left Leg", "Right Leg"]

EVALUATED_METRICS = {
    "accuracy": 99.82,
    "precision": 99.82,
    "recall": 99.82,
    "f1_score": 99.82,
}

DATASET_SUMMARY = {
    "records": 104435,
    "raw_columns": 84,
    "model_features": len(features),
    "joints_count": 25,
    "gesture_labels": list(range(9)),
    "sensor": "Microsoft Kinect v2 (3D Skeletal Tracking)",
}


def _load_presets_payload() -> dict:
    if PRESETS_PATH.exists():
        with PRESETS_PATH.open("r", encoding="utf-8") as handle:
            return json.load(handle)
    return {"presets": [], "feature_ranges": {}}


_presets_payload = _load_presets_payload()
FEATURE_RANGES: dict[str, dict] = _presets_payload.get("feature_ranges", {})
PRESETS: list[dict] = _presets_payload.get("presets", [])


def _joint_and_region(feature_name: str) -> tuple[str, str]:
    if feature_name in REGION_JOINT_MAP["Metadata"]:
        return feature_name, "Metadata"
    joint = feature_name.rsplit("_", 1)[0]
    for region, joints in REGION_JOINT_MAP.items():
        if joint in joints:
            return joint, region
    return joint, "Other"


def _compute_feature_metadata() -> tuple[list[dict], dict[str, float]]:
    gain_scores = booster.get_score(importance_type="gain")
    weight_scores = booster.get_score(importance_type="weight")
    total_gain = sum(gain_scores.values()) or 1.0

    metadata: list[dict] = []
    region_gain: dict[str, float] = {region: 0.0 for region in REGION_ORDER}

    for name in features:
        joint, region = _joint_and_region(name)
        gain = float(gain_scores.get(name, 0.0))
        importance_pct = round((gain / total_gain) * 100.0, 2)
        region_gain[region] = region_gain.get(region, 0.0) + importance_pct

        axis = name.rsplit("_", 1)[1].upper() if "_" in name and name not in REGION_JOINT_MAP["Metadata"] else None
        range_info = FEATURE_RANGES.get(
            name,
            {"min": -1.0, "p10": -0.5, "median": 0.0, "p90": 0.5, "max": 1.0, "splits": 0},
        )
        metadata.append(
            {
                "name": name,
                "joint": joint,
                "axis": axis,
                "region": region,
                "gain": round(gain, 3),
                "importance_pct": importance_pct,
                "split_count": int(weight_scores.get(name, 0)),
                "range": range_info,
            }
        )

    region_gain = {region: round(val, 2) for region, val in region_gain.items()}
    return metadata, region_gain


FEATURE_METADATA, REGION_IMPORTANCE = _compute_feature_metadata()
FEATURE_META_BY_NAME = {item["name"]: item for item in FEATURE_METADATA}


def _read_history() -> list[dict]:
    if not HISTORY_PATH.exists():
        return []
    try:
        with HISTORY_PATH.open("r", encoding="utf-8") as handle:
            data = json.load(handle)
            return data if isinstance(data, list) else []
    except (json.JSONDecodeError, OSError):
        return []


def _write_history(items: list[dict]) -> None:
    with HISTORY_PATH.open("w", encoding="utf-8") as handle:
        json.dump(items[:MAX_HISTORY_ITEMS], handle, indent=2)


def _append_history(entry: dict) -> None:
    with _history_lock:
        items = _read_history()
        items.insert(0, entry)
        _write_history(items)


def _extract_feature_payload(payload: dict) -> tuple[dict, str, bool]:
    if "features" in payload and isinstance(payload["features"], dict):
        feature_map = payload["features"]
        sample_name = str(payload.get("sample_name") or "").strip()
        save_to_history = bool(payload.get("save_to_history", True))
    else:
        feature_map = payload
        sample_name = str(payload.get("sample_name") or "").strip()
        save_to_history = bool(payload.get("save_to_history", True))

    if not sample_name:
        gesture = feature_map.get("gesture_label", 0)
        sample_name = f"Gesture {int(float(gesture))} Analysis" if str(gesture).replace(".", "", 1).isdigit() else "Custom Sample"

    return feature_map, sample_name, save_to_history


def _validate_and_vectorize(feature_map: dict) -> tuple[list[float] | None, dict | None]:
    missing = [feature for feature in features if feature not in feature_map]
    if missing:
        return None, {
            "error": "Some required features are missing.",
            "missing_features": missing,
        }

    try:
        row = [float(feature_map[feature]) for feature in features]
        return row, None
    except (TypeError, ValueError) as error:
        return None, {"error": f"Invalid feature values: {error}"}


def _build_prediction_details(row: list[float], prediction: int, prob_incorrect: float, prob_correct: float, sample_name: str) -> dict:
    confidence = round(max(prob_correct, prob_incorrect) * 100.0, 2)
    value_by_name = dict(zip(features, row))

    feature_contributions = []
    region_deviations: dict[str, list[float]] = {r: [] for r in REGION_ORDER if r != "Metadata"}

    for item in FEATURE_METADATA:
        name = item["name"]
        val = value_by_name[name]
        r = item["range"]
        med = float(r.get("median", 0.0))
        spread = max(0.05, float(r.get("p90", 0.5)) - float(r.get("p10", -0.5)))
        normalized_dev = round(abs(val - med) / spread, 3)

        if item["region"] in region_deviations:
            region_deviations[item["region"]].append(normalized_dev)

        feature_contributions.append(
            {
                "name": name,
                "joint": item["joint"],
                "region": item["region"],
                "value": round(val, 4),
                "median": round(med, 4),
                "deviation": round(val - med, 4),
                "normalized_deviation": normalized_dev,
                "importance_pct": item["importance_pct"],
                "impact_score": round(item["importance_pct"] * (0.4 + min(normalized_dev, 2.5)), 3),
            }
        )

    top_features = sorted(feature_contributions, key=lambda x: x["impact_score"], reverse=True)[:8]
    region_scores = [
        {
            "region": region,
            "avg_deviation": round(sum(devs) / len(devs), 3) if devs else 0.0,
            "importance_pct": REGION_IMPORTANCE.get(region, 0.0),
        }
        for region, devs in region_deviations.items()
    ]

    return {
        "id": uuid.uuid4().hex[:12],
        "created_at": datetime.now(timezone.utc).isoformat(),
        "sample_name": sample_name,
        "gesture_label": int(round(value_by_name["gesture_label"])),
        "timestamp_s": round(value_by_name["timestamp_s"], 3),
        "prediction": prediction,
        "result": "Correct movement" if prediction == 1 else "Incorrect movement",
        "confidence": confidence,
        "probability_correct": round(prob_correct * 100.0, 2),
        "probability_incorrect": round(prob_incorrect * 100.0, 2),
        "top_features": top_features,
        "region_scores": region_scores,
    }


@app.route("/", methods=["GET"])
def index():
    return jsonify(
        {
            "service": "RehabAI Backend API",
            "status": "running",
            "model": "XGBoost",
            "endpoints": ["/health", "/features", "/predict", "/predict/batch", "/history", "/insights"],
        }
    )


@app.route("/health", methods=["GET"])
def health():
    with _history_lock:
        history_count = len(_read_history())
    return jsonify(
        {
            "status": "running",
            "backend_ready": True,
            "model": "XGBoost",
            "model_version": bundle.get("model_version", "1.0"),
            "task": bundle.get("task", "classification"),
            "features_required": len(features),
            "trees": booster.num_boosted_rounds(),
            "history_count": history_count,
        }
    )


@app.route("/features", methods=["GET"])
def get_features():
    return jsonify(
        {
            "total_features": len(features),
            "regions": REGION_ORDER,
            "features": FEATURE_METADATA,
            "presets": PRESETS,
        }
    )


@app.route("/predict", methods=["POST"])
def predict():
    data = request.get_json(silent=True)

    if not isinstance(data, dict):
        return jsonify({"error": "Send a JSON object containing features."}), 400

    feature_map, sample_name, save_to_history = _extract_feature_payload(data)
    row, err = _validate_and_vectorize(feature_map)
    if err is not None or row is None:
        return jsonify(err), 400

    input_data = pd.DataFrame([row], columns=features)
    prediction = int(model.predict(input_data)[0])
    probs = model.predict_proba(input_data)[0]
    prob_incorrect = float(probs[0])
    prob_correct = float(probs[1])

    result_payload = _build_prediction_details(row, prediction, prob_incorrect, prob_correct, sample_name)

    if save_to_history:
        history_entry = {
            **result_payload,
            "features": {name: round(val, 4) for name, val in zip(features, row)},
        }
        _append_history(history_entry)

    return jsonify(result_payload)


@app.route("/predict/batch", methods=["POST"])
def predict_batch():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "Send a JSON object with 'samples' list or 'csv' string."}), 400

    samples_raw: list[dict] = []
    if isinstance(data.get("samples"), list):
        samples_raw = data["samples"]
    elif isinstance(data.get("csv"), str) and data["csv"].strip():
        reader = csv.DictReader(io.StringIO(data["csv"].strip()))
        samples_raw = [dict(row) for row in reader]
    else:
        return jsonify({"error": "Provide either a non-empty 'samples' list or 'csv' text."}), 400

    if not samples_raw:
        return jsonify({"error": "No valid rows found in batch payload."}), 400
    if len(samples_raw) > 200:
        return jsonify({"error": "Batch size limit is 200 samples per request."}), 400

    save_to_history = bool(data.get("save_to_history", True))
    rows: list[list[float]] = []
    names: list[str] = []

    for idx, item in enumerate(samples_raw, start=1):
        if not isinstance(item, dict):
            return jsonify({"error": f"Sample #{idx} must be a JSON object."}), 400
        feature_map = item["features"] if isinstance(item.get("features"), dict) else item
        row, err = _validate_and_vectorize(feature_map)
        if err is not None or row is None:
            return jsonify({"error": f"Sample #{idx}: {err.get('error')}", **err}), 400
        rows.append(row)
        raw_name = str(item.get("sample_name") or f"Batch Row #{idx}").strip()
        names.append(raw_name)

    input_df = pd.DataFrame(rows, columns=features)
    preds = model.predict(input_df)
    probs = model.predict_proba(input_df)

    results = []
    history_entries = []
    for row, name, pred, prob in zip(rows, names, preds, probs):
        detail = _build_prediction_details(row, int(pred), float(prob[0]), float(prob[1]), name)
        results.append(detail)
        if save_to_history:
            history_entries.append(
                {
                    **detail,
                    "features": {fname: round(val, 4) for fname, val in zip(features, row)},
                }
            )

    if save_to_history and history_entries:
        with _history_lock:
            existing = _read_history()
            _write_history(list(reversed(history_entries)) + existing)

    correct_count = sum(1 for r in results if r["prediction"] == 1)
    total = len(results)
    avg_conf = round(sum(r["confidence"] for r in results) / total, 2) if total else 0.0

    return jsonify(
        {
            "summary": {
                "total": total,
                "correct_count": correct_count,
                "incorrect_count": total - correct_count,
                "avg_confidence": avg_conf,
            },
            "results": results,
        }
    )


@app.route("/history", methods=["GET"])
def get_history():
    result_filter = request.args.get("result")
    search = (request.args.get("search") or "").strip().lower()
    limit_arg = request.args.get("limit", type=int)

    with _history_lock:
        all_items = _read_history()

    total = len(all_items)
    correct_count = sum(1 for item in all_items if item.get("prediction") == 1)
    incorrect_count = total - correct_count
    avg_conf = round(sum(float(item.get("confidence", 0)) for item in all_items) / total, 2) if total else 0.0

    filtered = all_items
    if result_filter in {"0", "1"}:
        target = int(result_filter)
        filtered = [item for item in filtered if item.get("prediction") == target]
    if search:
        filtered = [
            item
            for item in filtered
            if search in str(item.get("sample_name", "")).lower()
            or search in str(item.get("result", "")).lower()
            or search in f"gesture {item.get('gesture_label', '')}"
        ]
    if limit_arg and limit_arg > 0:
        filtered = filtered[:limit_arg]

    return jsonify(
        {
            "items": filtered,
            "stats": {
                "total": total,
                "correct_count": correct_count,
                "incorrect_count": incorrect_count,
                "avg_confidence": avg_conf,
            },
        }
    )


@app.route("/history/<item_id>", methods=["DELETE"])
def delete_history_item(item_id: str):
    with _history_lock:
        items = _read_history()
        updated = [item for item in items if item.get("id") != item_id]
        if len(updated) == len(items):
            return jsonify({"error": "History entry not found."}), 404
        _write_history(updated)
    return jsonify({"deleted": item_id, "remaining": len(updated)})


@app.route("/history", methods=["DELETE"])
def clear_history():
    with _history_lock:
        _write_history([])
    return jsonify({"cleared": True, "remaining": 0})


@app.route("/insights", methods=["GET"])
def get_insights():
    top_features = sorted(FEATURE_METADATA, key=lambda item: item["importance_pct"], reverse=True)[:15]

    joint_gain: dict[str, dict] = {}
    for item in FEATURE_METADATA:
        if item["region"] == "Metadata":
            continue
        joint = item["joint"]
        if joint not in joint_gain:
            joint_gain[joint] = {"joint": joint, "region": item["region"], "importance_pct": 0.0}
        joint_gain[joint]["importance_pct"] = round(joint_gain[joint]["importance_pct"] + item["importance_pct"], 2)

    top_joints = sorted(joint_gain.values(), key=lambda x: x["importance_pct"], reverse=True)
    region_breakdown = [
        {"region": region, "importance_pct": REGION_IMPORTANCE.get(region, 0.0)}
        for region in REGION_ORDER
    ]

    return jsonify(
        {
            "dataset": DATASET_SUMMARY,
            "metrics": EVALUATED_METRICS,
            "model_details": {
                "algorithm": "XGBoost Binary Classifier (XGBClassifier)",
                "model_version": bundle.get("model_version", "1.0"),
                "n_estimators": int(getattr(model, "n_estimators", booster.num_boosted_rounds())),
                "max_depth": int(getattr(model, "max_depth", 6)),
                "learning_rate": float(getattr(model, "learning_rate", 0.1)),
                "objective": str(getattr(model, "objective", "binary:logistic")),
                "trees_loaded": booster.num_boosted_rounds(),
            },
            "top_features": top_features,
            "region_breakdown": region_breakdown,
            "joints": top_joints,
        }
    )


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "5000"))
    debug = os.environ.get("FLASK_DEBUG", "false").lower() in {"1", "true", "yes"}
    app.run(host="0.0.0.0", port=port, debug=debug)
