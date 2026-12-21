#!/usr/bin/env bash
set -euo pipefail

REPO_URL="${REPO_URL:-https://github.com/abdullah12242/RehabPrediction.git}"
BRANCH="${BRANCH:-main}"
APP_DIR="${APP_DIR:-$HOME/RehabPrediction}"

echo "=== [1/4] Checking memory & installing Docker Engine + Compose plugin ==="
TOTAL_MEM_MB=$(awk '/MemTotal/ {printf "%d", $2/1024}' /proc/meminfo 2>/dev/null || echo 2048)
if [ "$TOTAL_MEM_MB" -lt 1800 ] && [ ! -f /swapfile ]; then
  echo "Detected ${TOTAL_MEM_MB} MB RAM; creating 2G swapfile for Docker builds..."
  sudo fallocate -l 2G /swapfile || sudo dd if=/dev/zero of=/swapfile bs=1M count=2048
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile
  sudo swapon /swapfile
  echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
fi

if ! command -v docker >/dev/null 2>&1; then
  if [ -f /etc/os-release ] && grep -qiE "ubuntu|debian" /etc/os-release; then
    sudo apt-get update -y
    sudo apt-get install -y ca-certificates curl gnupg git
    sudo install -m 0755 -d /etc/apt/keyrings
    curl -fsSL https://download.docker.com/linux/ubuntu/gpg | sudo gpg --dearmor -o /etc/apt/keyrings/docker.gpg
    sudo chmod a+r /etc/apt/keyrings/docker.gpg
    . /etc/os-release
    echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu ${VERSION_CODENAME} stable" \
      | sudo tee /etc/apt/sources.list.d/docker.list >/dev/null
    sudo apt-get update -y
    sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
  else
    sudo dnf update -y || sudo yum update -y
    sudo dnf install -y docker git || sudo yum install -y docker git
    sudo systemctl enable --now docker
    sudo mkdir -p /usr/local/lib/docker/cli-plugins
    curl -SL "https://github.com/docker/compose/releases/latest/download/docker-compose-linux-$(uname -m)" \
      -o /usr/local/lib/docker/cli-plugins/docker-compose
    sudo chmod +x /usr/local/lib/docker/cli-plugins/docker-compose
  fi
  sudo usermod -aG docker "$USER" || true
fi

DOCKER_CMD="docker"
if ! docker info >/dev/null 2>&1; then
  DOCKER_CMD="sudo docker"
fi

echo "=== [2/4] Syncing RehabPrediction repository ($BRANCH) ==="
if [ -d "$APP_DIR/.git" ]; then
  git -C "$APP_DIR" fetch --all
  git -C "$APP_DIR" checkout "$BRANCH"
  git -C "$APP_DIR" pull origin "$BRANCH"
else
  git clone --branch "$BRANCH" "$REPO_URL" "$APP_DIR"
fi

cd "$APP_DIR"
if [ ! -f .env ]; then
  cp .env.example .env
fi

echo "=== [3/4] Building & starting RehabAI stack with Docker Compose ==="
$DOCKER_CMD compose down --remove-orphans || true
$DOCKER_CMD compose up -d --build

echo "=== [4/4] Verifying live containers & endpoints ==="
for i in $(seq 1 30); do
  if curl -fsS http://127.0.0.1:8000/api/health | grep -q '"backend_ready":true' && curl -fsS http://127.0.0.1:80/ >/dev/null; then
    break
  fi
  echo "Waiting for containers ($i/30)..."
  sleep 4
done

$DOCKER_CMD compose ps
echo ""
echo "Health JSON:"
curl -fsS http://127.0.0.1:8000/api/health
echo ""

PUBLIC_IP=$(curl -fsS --connect-timeout 2 http://169.254.169.254/latest/meta-data/public-ipv4 2>/dev/null || echo "<EC2-PUBLIC-IP>")
echo "Deployment complete!"
echo "  Frontend URL : http://${PUBLIC_IP}/"
echo "  PHP API URL  : http://${PUBLIC_IP}:8000/api/health"
echo "  ML API URL   : http://${PUBLIC_IP}:5000/health"
