# RehabAI — Predictive Rehabilitation Movement Classification

Full-stack rehabilitation movement classification platform powered by an **XGBoost** classifier (77 Kinect v2 3D skeletal features), a **Flask** REST API, and an **Angular 21** analytics dashboard.

## Project Structure

- `backend/` — Flask API (`app.py`), trained `models/model_bundle.joblib`, generated `data/presets.json`, runtime `data/history.json`, and `tests/test_app.py`
- `frontend/` — Angular 21 standalone application (`Dashboard`, `Movement Analysis`, `Prediction History`, `Dataset Insights`, `About Project`)

## Quick Start

### 1. Start the Backend (Flask on `http://127.0.0.1:5000`)

```powershell
python -m pip install -r backend/requirements.txt
python backend/app.py
```

### 2. Start the Frontend (Angular on `http://localhost:4200`)

```powershell
cd frontend
npm install
npm start
```

Or run both together from the repository root:

```powershell
.\start.ps1
```
