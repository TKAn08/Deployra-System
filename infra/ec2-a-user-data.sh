#!/bin/bash
# =====================================================================
# infra/ec2-a-user-data.sh: Dựng EC2 A (Management Server)
# Chạy: Frontend + Management Backend + PostgreSQL + Traefik
# Log: /var/log/deployra-ec2-a.log
# =====================================================================
set -euo pipefail
exec > >(tee -a /var/log/deployra-ec2-a.log) 2>&1
export DEBIAN_FRONTEND=noninteractive

# ---------- SỬA CÁC GIÁ TRỊ NÀY TRƯỚC KHI DÙNG ----------
REPO_URL="https://github.com/TKAn08/Deployra-System.git"
REPO_BRANCH="trucmai-tich-hop"
APP_DIR="/opt/deployra-system"

EC2_B_PRIVATE_IP="10.0.1.20"
S3_BUCKET="deployra-sources-bucket"
AWS_REGION="ap-southeast-1"

BASE_DOMAIN="deployra-apps.duckdns.org"        # URL app user: https://{slug}.deployra-apps.duckdns.org
FRONTEND_DOMAIN="app.deployra-mgmt.duckdns.org" # URL giao diện web
APP_DOMAIN="api.deployra-mgmt.duckdns.org"      # URL API (VNPay IPN gọi về đây)
ACME_EMAIL="admin@example.com"

VNPAY_TMN_CODE=""
VNPAY_HASH_SECRET=""
# ---------------------------------------------------------

echo "==> [0/5] Tạo 2GB swap (tránh thiếu RAM khi build Docker trên t3.small)"
if [ ! -f /swapfile ]; then
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

echo "==> [1/5] Cài gói cơ bản"
apt-get update -y
apt-get install -y ca-certificates curl gnupg git openssl

echo "==> [2/5] Cài Docker Engine + Compose plugin"
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
chmod a+r /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
  > /etc/apt/sources.list.d/docker.list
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
mkdir -p certs/docker data

echo "==> [4/5] Tạo .env cho EC2 A (nếu chưa có)"
if [ ! -f .env ]; then
  umask 077
  DB_PASSWORD="$(openssl rand -hex 24)"
  CRYPTO_KEY="$(openssl rand -base64 32)"
  JWT_SECRET="$(openssl rand -base64 32)"
  cat > .env <<ENVFILE
DB_USER=deployra
DB_PASSWORD=${DB_PASSWORD}
DEPLOYRA_CRYPTO_KEY=${CRYPTO_KEY}
DEPLOYRA_JWT_SECRET=${JWT_SECRET}
DEPLOYRA_JWT_EXPIRATION_SECONDS=3600

STORAGE_TYPE=s3
S3_BUCKET=${S3_BUCKET}
S3_PREFIX=prod
AWS_REGION=${AWS_REGION}

EC2_B_PRIVATE_IP=${EC2_B_PRIVATE_IP}
DOCKER_HOST=tcp://${EC2_B_PRIVATE_IP}:2376
DOCKER_TLS_VERIFY=1
DOCKER_CERT_PATH=/certs/docker

BASE_DOMAIN=${BASE_DOMAIN}
FRONTEND_DOMAIN=${FRONTEND_DOMAIN}
APP_DOMAIN=${APP_DOMAIN}
ACME_EMAIL=${ACME_EMAIL}
RUNTIME_ENTRYPOINT=websecure
RUNTIME_TLS=true
RUNTIME_CERT_RESOLVER=le
CORS_ALLOWED_ORIGINS=https://${FRONTEND_DOMAIN}

VNPAY_PAYMENT_URL=https://sandbox.vnpayment.vn/paymentv2/vpcpay.html
VNPAY_TMN_CODE=${VNPAY_TMN_CODE}
VNPAY_HASH_SECRET=${VNPAY_HASH_SECRET}
VNPAY_RETURN_URL=https://${FRONTEND_DOMAIN}/pricing

SPRING_PROFILES_ACTIVE=prod
DDL_AUTO=validate
SEED_SAMPLE_DATA=false
ENVFILE
  chmod 600 .env
fi

echo "==> [5/5] Khởi động stack EC2 A"
echo "Lưu ý: cần copy bộ chứng chỉ client Docker TLS (ca.pem, cert.pem, key.pem) vào ${APP_DIR}/deployra/certs/docker/ trước khi deploy container sang EC2 B."
docker compose -f docker-compose.ec2-a.yml up -d --build
docker compose -f docker-compose.ec2-a.yml ps
