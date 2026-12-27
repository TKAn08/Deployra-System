#!/bin/bash
# =====================================================================
# infra/ec2-b-user-data.sh: Dựng EC2 B (Deployment Server)
# Chạy: Docker Engine + Traefik wildcard + mạng deployra-net
# Log: /var/log/deployra-ec2-b.log
# =====================================================================
set -euo pipefail
exec > >(tee -a /var/log/deployra-ec2-b.log) 2>&1
export DEBIAN_FRONTEND=noninteractive

# ---------- SỬA CÁC GIÁ TRỊ NÀY TRƯỚC KHI DÙNG ----------
REPO_URL="https://github.com/TKAn08/Deployra-System.git"
REPO_BRANCH="trucmai-tich-hop"
APP_DIR="/opt/deployra-system"

BASE_DOMAIN="deployra-apps.duckdns.org"
ACME_EMAIL="admin@example.com"
ACME_DNS_PROVIDER="duckdns"
DUCKDNS_TOKEN="dan-token-duckdns-vao-day"
AWS_REGION="ap-southeast-1"
# ---------------------------------------------------------

echo "==> [1/5] Cài gói cơ bản"
apt-get update -y
apt-get install -y ca-certificates curl gnupg git openssl

echo "==> [2/5] Cài Docker Engine + Compose plugin"
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
chmod a+r /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
  > /etc/apt/sources.list.d/docker.list

mkdir -p /etc/docker
cat > /etc/docker/daemon.json <<'JSON'
{
  "log-driver": "json-file",
  "log-opts": { "max-size": "10m", "max-file": "3" }
}
JSON

apt-get update -y
apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
systemctl enable --now docker
usermod -aG docker ubuntu || true

echo "==> [3/5] Lấy mã nguồn về ${APP_DIR}"
if [ -d "${APP_DIR}/.git" ]; then
  git -C "${APP_DIR}" pull --ff-only
else
  git clone --branch "${REPO_BRANCH}" "${REPO_URL}" "${APP_DIR}"
fi
cd "${APP_DIR}/deployra"

echo "==> [4/5] Tạo .env cho EC2 B"
if [ ! -f .env ]; then
  umask 077
  cat > .env <<ENVFILE
BASE_DOMAIN=${BASE_DOMAIN}
ACME_EMAIL=${ACME_EMAIL}
ACME_DNS_PROVIDER=${ACME_DNS_PROVIDER}
DUCKDNS_TOKEN=${DUCKDNS_TOKEN}
AWS_REGION=${AWS_REGION}
ENVFILE
  chmod 600 .env
fi

echo "==> [5/5] Khởi động Traefik + deployra-net trên EC2 B"
docker compose -f docker-compose.ec2-b.yml up -d
docker compose -f docker-compose.ec2-b.yml ps
