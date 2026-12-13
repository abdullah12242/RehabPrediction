import json
import sys
import unittest
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

import app as backend_app  # noqa: E402


class RehabApiTests(unittest.TestCase):
    def setUp(self) -> None:
        self.client = backend_app.app.test_client()
        self._orig_history_path = backend_app.HISTORY_PATH
        self._temp_history = BACKEND_DIR / "data" / "test_history.json"
        if self._temp_history.exists():
            self._temp_history.unlink()
        backend_app.HISTORY_PATH = self._temp_history

    def tearDown(self) -> None:
        if self._temp_history.exists():
            self._temp_history.unlink()
        backend_app.HISTORY_PATH = self._orig_history_path

    def test_health(self) -> None:
        root_resp = self.client.get("/")
        self.assertEqual(root_resp.status_code, 200)
        self.assertEqual(root_resp.get_json()["status"], "running")

        resp = self.client.get("/health")
        self.assertEqual(resp.status_code, 200)
        data = resp.get_json()
        self.assertEqual(data["status"], "running")
        self.assertEqual(data["features_required"], 77)
        self.assertEqual(data["trees"], 100)
        self.assertTrue(data["backend_ready"])

    def test_features_and_presets(self) -> None:
        resp = self.client.get("/features")
        self.assertEqual(resp.status_code, 200)
        data = resp.get_json()
        self.assertEqual(data["total_features"], 77)
        self.assertEqual(len(data["features"]), 77)
        self.assertGreaterEqual(len(data["presets"]), 2)

    def test_predict_presets_and_history(self) -> None:
        presets_resp = self.client.get("/features").get_json()["presets"]
        correct_preset = presets_resp[0]
        incorrect_preset = presets_resp[1]

        res1 = self.client.post(
            "/predict",
            json={"sample_name": correct_preset["name"], "features": correct_preset["features"]},
        )
        self.assertEqual(res1.status_code, 200)
        d1 = res1.get_json()
        self.assertEqual(d1["prediction"], 1)
        self.assertEqual(d1["result"], "Correct movement")
        self.assertGreater(d1["confidence"], 90.0)
        self.assertEqual(len(d1["top_features"]), 8)

        res0 = self.client.post("/predict", json=incorrect_preset["features"])
        self.assertEqual(res0.status_code, 200)
        d0 = res0.get_json()
        self.assertEqual(d0["prediction"], 0)
        self.assertEqual(d0["result"], "Incorrect movement")

        hist = self.client.get("/history")
        self.assertEqual(hist.status_code, 200)
        hdata = hist.get_json()
        self.assertEqual(hdata["stats"]["total"], 2)
        self.assertEqual(hdata["stats"]["correct_count"], 1)
        self.assertEqual(hdata["stats"]["incorrect_count"], 1)

        del_one = self.client.delete(f"/history/{d1['id']}")
        self.assertEqual(del_one.status_code, 200)
        self.assertEqual(del_one.get_json()["remaining"], 1)

        del_all = self.client.delete("/history")
        self.assertEqual(del_all.status_code, 200)
        self.assertEqual(del_all.get_json()["remaining"], 0)

    def test_predict_validation_errors(self) -> None:
        resp = self.client.post("/predict", json={"gesture_label": 1})
        self.assertEqual(resp.status_code, 400)
        self.assertIn("missing_features", resp.get_json())

        bad_payload = {f: "not_a_number" for f in backend_app.features}
        resp2 = self.client.post("/predict", json=bad_payload)
        self.assertEqual(resp2.status_code, 400)

    def test_batch_predict_and_insights(self) -> None:
        presets = self.client.get("/features").get_json()["presets"]
        batch_resp = self.client.post(
            "/predict/batch",
            json={
                "samples": [
                    {"sample_name": p["name"], "features": p["features"]}
                    for p in presets[:2]
                ]
            },
        )
        self.assertEqual(batch_resp.status_code, 200)
        bdata = batch_resp.get_json()
        self.assertEqual(bdata["summary"]["total"], 2)
        self.assertEqual(bdata["summary"]["correct_count"], 1)
        self.assertEqual(bdata["summary"]["incorrect_count"], 1)

        insights_resp = self.client.get("/insights")
        self.assertEqual(insights_resp.status_code, 200)
        idata = insights_resp.get_json()
        self.assertEqual(idata["dataset"]["records"], 104435)
        self.assertEqual(len(idata["top_features"]), 15)
        self.assertEqual(len(idata["joints"]), 25)


if __name__ == "__main__":
    unittest.main()
