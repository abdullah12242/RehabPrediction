# Module 4: AWS EC2 Provisioning & Live Public Deployment Guide

## 1. Launch EC2 Instance
- **AMI**: Ubuntu Server 24.04 LTS (HVM, SSD Volume Type)
- **Instance Type**: `t3.small` (2 vCPU, 2 GiB RAM — recommended for simultaneous Angular build + PHP Apache + Python XGBoost containers) or `t3.medium`
- **Storage**: `20 GiB gp3` root volume
- **Key Pair**: Create/download an RSA `.pem` key pair (e.g., `rehabai-ec2.pem`)

## 2. Configure Least-Privilege Security Group Inbound Rules
Create a Security Group named `rehabai-sg` with **only** the required ports:

| Type | Protocol | Port Range | Source | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| SSH | TCP | `22` | `My IP` | Secure administrative SSH access |
| HTTP | TCP | `80` | `0.0.0.0/0` | Public Angular UI + Nginx `/api/*` reverse proxy |
| HTTPS | TCP | `443` | `0.0.0.0/0` | Optional TLS endpoint |
| Custom TCP | TCP | `8000` | `0.0.0.0/0` | Direct PHP Backend API verification (optional if proxied via `:80/api/`) |
| Custom TCP | TCP | `5000` | `My IP` (or VPC) | ML microservice verification / diagnostics |

## 3. Deploy Using One Command from Windows PowerShell
From the repository root (`C:\Users\pc\RehabPrediction`):

```powershell
powershell -ExecutionPolicy Bypass -File .\deploy\deploy_ec2.ps1 -HostIp "<EC2_PUBLIC_IP>" -KeyPath "C:\path\to\rehabai-ec2.pem"
```

Or run directly inside the EC2 SSH session:

```bash
ssh -i rehabai-ec2.pem ubuntu@<EC2_PUBLIC_IP>
curl -fsSL https://raw.githubusercontent.com/abdullah12242/RehabPrediction/main/deploy/ec2_setup.sh | bash
```

## 4. Public Internet Verification Checklist
Once deployed, verify in your browser and PowerShell:
- **Live Web UI**: `http://<EC2_PUBLIC_IP>/`
- **Live PHP + ML Health via Proxy**: `http://<EC2_PUBLIC_IP>/api/health`
- **Live Direct PHP API**: `http://<EC2_PUBLIC_IP>:8000/api/catalog`
- **Run Full E2E Suite Against Live EC2**:
  ```powershell
  python tests/e2e_integration_test.py --frontend-url http://<EC2_PUBLIC_IP> --php-url http://<EC2_PUBLIC_IP>:8000 --ml-url http://<EC2_PUBLIC_IP>:5000
  ```
