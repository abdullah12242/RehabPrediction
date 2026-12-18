# RehabAI — End-to-End Multi-Technology DevOps & Rehabilitation Movement Classification

RehabAI is a multi-technology, containerized rehabilitation movement classification platform combining **Angular 21**, a **PHP 8.3 REST API Orchestrator (Composer + SQLite + PHPStan + PHPUnit)**, a **Python Flask + XGBoost ML Inference Microservice**, decoupled & combined **GitHub Actions CI/CD pipelines**, **Docker Compose** orchestration, and **AWS EC2** cloud deployment automation.

---

## 1. Research Contribution & Dataset (`dataset/`)

- **Problem Statement**: Automated objective assessment of physical rehabilitation exercises to distinguish clinically correct movement patterns from compensatory or incorrect posture using 3D skeletal tracking.
- **Sensor & Modality**: Microsoft Kinect v2 3D skeletal tracking (25 anatomical joints × 3 axes `X, Y, Z`, plus `gesture_label` and `timestamp_s`).
- **Dataset (`dataset/rehab_dataset_sample.csv`)**:
  - Full curated dataset: **104,435** frames across **29 subjects** (`patient` and `control` groups) and **9 rehabilitation gestures** (`0–8`), **84** raw columns (`73,988` correct / `30,447` incorrect).
  - Repository subset: `dataset/rehab_dataset_sample.csv` contains **1,000 stratified frames** (`500` class `1`, `500` class `0`) alongside `dataset/README.md` (data dictionary) and `dataset/preprocess.py`.
- **Novel Classification Contribution**: 77-feature kinematic representation fed into a 100-tree **XGBoost Binary Classifier** (`max_depth=6`, `learning_rate=0.1`, `binary:logistic`) with feature-gain explainability and anatomical region deviation scoring.
- **Evaluated Test Metrics**:
  - **Accuracy**: `99.82%` | **Precision**: `99.82%` | **Recall**: `99.82%` | **F1 Score**: `99.82%`

---

## 2. Multi-Technology Architecture

```text
+-----------------------+      HTTP /api/*       +---------------------------+      HTTP (Docker net)     +---------------------------+
|   Angular 21 UI       | ---------------------> |  PHP 8.3 API Orchestrator | -------------------------> |  Python Flask ML Service  |
|   (Nginx :80)         |   REST JSON + CORS     |  (Apache :8000 + SQLite)  |   77-Feature Inference     |  (XGBoost 100 trees :5000)|
+-----------------------+                        +---------------------------+                            +---------------------------+
                                                   |-- /api/auth/register|login|me
                                                   |-- /api/catalog & /api/catalog/{id}
                                                   |-- /api/predict & /api/predict/batch
                                                   |-- /api/history (SQLite persistence)
```

- **Frontend (`frontend/`)**: Angular 21 standalone workspace (`Dashboard`, `Movement Analysis`, `Prediction History`, `Dataset Insights`, `About Project`) served via Nginx with `/api/*` reverse proxy.
- **Mandatory PHP Backend (`backend-php/`)**: Composer-managed PHP 8.3 service handling clinician authentication (`/api/auth/*`), gesture protocol catalog (`/api/catalog`), prediction orchestration (`/api/predict`, `/api/predict/batch`), and SQLite persistence (`/api/history`). Validated with `php -l`, `PHPStan` (level 6), and `PHPUnit`.
- **Python ML Microservice (`backend/`)**: Flask service loading `models/model_bundle.joblib` (XGBoost 100-tree booster) to serve `/health`, `/features`, `/predict`, `/predict/batch`, and `/insights`.

---

## 3. Repository Structure & Branching Governance

```text
RehabPrediction/
├── backend-php/                   # Mandatory PHP 8.3 API (Composer, PHPStan, PHPUnit, Dockerfile, .dockerignore)
├── backend/                       # Python Flask + XGBoost ML microservice (Dockerfile, .dockerignore, tests/)
├── frontend/                      # Angular 21 UI (Dockerfile, .dockerignore, nginx.conf, proxy.conf.json, unit tests)
├── dataset/                       # Curated dataset sample (1,000 rows), data dictionary & preprocess.py
├── tests/                         # Full-stack E2E integration test suite (e2e_integration_test.py)
├── deploy/                        # AWS EC2 provisioning script (ec2_setup.sh), PowerShell deployer & SG guide
├── .github/workflows/
│   ├── backend-ci.yml             # Pipeline 1: Independent PHP (lint, PHPStan, PHPUnit) & ML CI
│   ├── frontend-ci.yml            # Pipeline 2: Independent Angular (lint, Vitest unit tests, production build)
│   └── integration-e2e.yml        # Pipeline 3: Combined Docker Compose full-stack E2E quality gate
├── compose.yaml                   # Single-command multi-service Docker Compose with bridge network & healthchecks
├── .env.example                   # Documented environment variable template
└── README.md                      # Complete documentation
```

- **Branching Strategy**: `main` (production-ready releases), `develop` (integration branch), and `feature/*` branches for isolated changes.

---

## 4. Local & Docker Compose Guide

### Option A: Single-Command Docker Compose (Recommended)

```bash
cp .env.example .env
docker compose up -d --build
docker compose ps
```

Services started on the custom `rehabai-net` bridge network:
- **Frontend UI**: `http://localhost/` (port `80`)
- **PHP Backend API**: `http://localhost:8000/api/health`
- **Python ML Service**: `http://localhost:5000/health`

Run the automated full-stack E2E verification suite against the running stack:

```bash
python tests/e2e_integration_test.py --frontend-url http://127.0.0.1:80 --php-url http://127.0.0.1:8000 --ml-url http://127.0.0.1:5000
```

### Option B: Local Development (PowerShell)

1. **ML Service**: `python backend\app.py` (port `5000`)
2. **PHP Backend**: `cd backend-php && php -S 127.0.0.1:8000 -t public` (with Composer installed)
3. **Angular Frontend**: `cd frontend && npm start` (port `4200`, proxies `/api` to `127.0.0.1:8000`)

---

## 5. Decoupled & Combined CI/CD Workflows (`.github/workflows/`)

1. **`backend-ci.yml` (Strict Path Isolation: `backend-php/**`, `backend/**`)**:
   - Runs PHP 8.3 `composer install`, `php -l` syntax check, `phpstan analyse`, `phpunit`, and Python ML `unittest` + `dataset/preprocess.py`.
2. **`frontend-ci.yml` (Strict Path Isolation: `frontend/**`)**:
   - Runs Node 22 `npm ci`, `npm run lint` (`tsc --noEmit`), `npx ng test --watch=false`, and `npx ng build --configuration production`.
3. **`integration-e2e.yml` (Combined E2E Quality Gate)**:
   - Builds and launches all 3 services via `docker compose up -d --build`, verifies healthchecks, runs `tests/e2e_integration_test.py` (CORS, auth register/login, catalog, PHP→ML inference, batch inference, SQLite history), and blocks deployment on any failure.

---

## 6. AWS EC2 Deployment (`deploy/`)

Full provisioning instructions, Security Group inbound rules (`22`, `80`, `443`, `8000`, `5000`), and automated deployment scripts are provided in:
- [`deploy/AWS_EC2_DEPLOYMENT.md`](deploy/AWS_EC2_DEPLOYMENT.md)
- [`deploy/ec2_setup.sh`](deploy/ec2_setup.sh)
- [`deploy/deploy_ec2.ps1`](deploy/deploy_ec2.ps1)
