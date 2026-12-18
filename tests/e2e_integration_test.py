"""End-to-End Full-Stack Integration Test Suite for RehabAI.

Validates:
1. Frontend Nginx serving + /api/* reverse proxy to PHP backend
2. CORS headers across container/service boundaries
3. User registration, login, and authenticated session validation (/api/auth/*)
4. Rehabilitation gesture catalog listing & detail endpoints (/api/catalog)
5. Single & batch inference orchestration (Angular/Client -> PHP -> Flask XGBoost -> SQLite)
6. Prediction history persistence, filtering, and deletion (/api/history)
7. Dataset & model insights retrieval (/api/insights)
"""

import argparse
import json
import sys
import urllib.error
import urllib.request
import uuid


def http_json(method: str, url: str, payload: dict | None = None, headers: dict | None = None) -> tuple[int, dict, dict]:
    req_headers = {"Accept": "application/json"}
    if headers:
        req_headers.update(headers)
    data = None
    if payload is not None:
        data = json.dumps(payload).encode("utf-8")
        req_headers["Content-Type"] = "application/json"

    req = urllib.request.Request(url, data=data, headers=req_headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            raw = resp.read().decode("utf-8")
            body = json.loads(raw) if raw else {}
            return resp.status, dict(resp.headers), body
    except urllib.error.HTTPError as err:
        raw = err.read().decode("utf-8", errors="replace")
        try:
            body = json.loads(raw)
        except json.JSONDecodeError:
            body = {"raw": raw}
        return err.code, dict(err.headers), body


def run_e2e(frontend_url: str, php_url: str, ml_url: str) -> None:
    frontend_url = frontend_url.rstrip("/")
    php_url = php_url.rstrip("/")
    ml_url = ml_url.rstrip("/")

    # 1. Frontend HTML & Nginx reverse proxy check
    with urllib.request.urlopen(f"{frontend_url}/", timeout=15) as resp:
        html = resp.read().decode("utf-8", errors="replace")
        assert resp.status == 200, f"Expected 200 from frontend, got {resp.status}"
        assert "RehabAI" in html, "Frontend HTML does not contain RehabAI title"
    print("[PASS] 1. Frontend Angular UI reachable")

    # 2. Direct ML health & PHP orchestrator health + CORS check
    status, _, ml_health = http_json("GET", f"{ml_url}/health")
    assert status == 200 and ml_health.get("backend_ready") is True, f"ML health failed: {ml_health}"

    status, resp_headers, php_health = http_json(
        "GET",
        f"{php_url}/api/health",
        headers={"Origin": frontend_url},
    )
    assert status == 200, f"PHP health HTTP {status}: {php_health}"
    assert php_health.get("ml_service_connected") is True, f"PHP not connected to ML: {php_health}"
    assert "Access-Control-Allow-Origin" in resp_headers, "Missing CORS header on PHP response"

    status, _, proxied_health = http_json("GET", f"{frontend_url}/api/health")
    assert status == 200 and proxied_health.get("backend_ready") is True, f"Nginx /api proxy failed: {proxied_health}"
    print("[PASS] 2. PHP <-> ML connectivity, CORS headers, and Nginx /api proxy verified")

    # 3. User Registration, Login & Session Verification
    test_email = f"e2e_{uuid.uuid4().hex[:8]}@rehab.ai"
    status, _, reg = http_json(
        "POST",
        f"{frontend_url}/api/auth/register",
        {"name": "E2E Clinician", "email": test_email, "password": "Password123"},
    )
    assert status == 201 and reg.get("token"), f"Registration failed ({status}): {reg}"
    token = reg["token"]

    status, _, me = http_json(
        "GET",
        f"{frontend_url}/api/auth/me",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert status == 200 and me.get("user", {}).get("email") == test_email, f"Auth /me failed: {me}"

    status, _, login = http_json(
        "POST",
        f"{frontend_url}/api/auth/login",
        {"email": test_email, "password": "Password123"},
    )
    assert status == 200 and login.get("token"), f"Login failed: {login}"
    print("[PASS] 3. User registration, login, and bearer token session verified")

    # 4. Gesture Catalog Listing & Detail
    status, _, catalog = http_json("GET", f"{frontend_url}/api/catalog")
    assert status == 200 and catalog.get("total") == 9, f"Catalog list failed: {catalog}"
    status, _, detail = http_json("GET", f"{frontend_url}/api/catalog/4")
    assert status == 200 and detail.get("code") == "G-04", f"Catalog detail failed: {detail}"
    print("[PASS] 4. Rehabilitation gesture catalog listing & detail verified")

    # 5. Fetch Features & Presets -> Run Single Inference through PHP -> ML
    status, _, feat_data = http_json("GET", f"{frontend_url}/api/features")
    assert status == 200 and feat_data.get("total_features") == 77, f"Features schema failed: {feat_data}"
    presets = feat_data.get("presets", [])
    assert len(presets) >= 2, "Expected at least 2 movement presets"

    sample_name = f"E2E Correct Rep {uuid.uuid4().hex[:6]}"
    status, _, pred_res = http_json(
        "POST",
        f"{frontend_url}/api/predict",
        {"sample_name": sample_name, "features": presets[0]["features"], "save_to_history": True},
        headers={"Authorization": f"Bearer {login['token']}"},
    )
    assert status == 200, f"Predict failed ({status}): {pred_res}"
    assert pred_res.get("prediction") == 1, f"Expected class 1 for preset[0]: {pred_res}"
    assert pred_res.get("orchestrated_by") == "php-backend", f"Missing PHP orchestration marker: {pred_res}"
    assert pred_res.get("submitted_by") == test_email, f"Missing authenticated user attribution: {pred_res}"
    pred_id = pred_res["id"]

    # 6. Batch Prediction & Insights
    status, _, batch_res = http_json(
        "POST",
        f"{frontend_url}/api/predict/batch",
        {
            "save_to_history": False,
            "samples": [
                {"sample_name": p["name"], "features": p["features"]}
                for p in presets[:2]
            ],
        },
    )
    assert status == 200 and batch_res.get("summary", {}).get("total") == 2, f"Batch predict failed: {batch_res}"

    status, _, insights = http_json("GET", f"{frontend_url}/api/insights")
    assert status == 200 and insights.get("dataset", {}).get("records") == 104435, f"Insights failed: {insights}"
    print("[PASS] 5. Single/batch XGBoost inference via PHP and insights verified")

    # 7. History Persistence & Cleanup
    status, _, hist = http_json("GET", f"{frontend_url}/api/history")
    assert status == 200, f"History fetch failed: {hist}"
    ids = [item["id"] for item in hist.get("items", [])]
    assert pred_id in ids, f"Submitted prediction {pred_id} not persisted in SQLite history"

    status, _, del_res = http_json("DELETE", f"{frontend_url}/api/history/{pred_id}")
    assert status == 200 and del_res.get("deleted") == pred_id, f"History delete failed: {del_res}"
    print("[PASS] 6. SQLite history persistence and cleanup verified")


def main() -> None:
    parser = argparse.ArgumentParser(description="Run RehabAI full-stack E2E integration checks.")
    parser.add_argument("--frontend-url", default="http://127.0.0.1:80")
    parser.add_argument("--php-url", default="http://127.0.0.1:8000")
    parser.add_argument("--ml-url", default="http://127.0.0.1:5000")
    args = parser.parse_args()

    try:
        run_e2e(args.frontend_url, args.php_url, args.ml_url)
        print("\nALL FULL-STACK E2E TESTS PASSED!")
    except Exception as exc:
        print(f"\n[FAIL] E2E verification failed: {exc}", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
