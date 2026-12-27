# Hướng dẫn triển khai Deployra trên AWS (2 EC2 + S3 + DuckDNS, không cần Route53)

Tài liệu dành cho tài khoản AWS sinh viên (\$100 Credit, không dùng được Route53). Dùng **DuckDNS miễn phí** thay cho Route53 để vẫn có **HTTPS Wildcard thật** (`https://{slug}.<ten-apps>.duckdns.org`).

```text
Người dùng ──HTTPS──▶ [EC2 A: Management Server] ──(Docker TLS :2376 + Metrics :9100)──▶ [EC2 B: Deployment Server]
                       │  • Traefik HTTP-01 (app.*, api.*)                                 │  • Docker Engine
                       │  • Frontend (Nginx + React)                                       │  • Traefik DNS-01 (DuckDNS)
                       │  • Management API (Spring Boot)                                   │  • Container App & DB user
                       │  • PostgreSQL 16 (Flyway V1–V3)
                       └──────────────(IAM Role)──────────────▶ [AWS S3 Bucket]
```

---

## Phần 1. Ước tính chi phí AWS (\$100 Credit)

| Tài nguyên | Cấu hình đề xuất | Chi phí ước tính (`ap-southeast-1`) |
|---|---|---|
| **EC2 A** (Management + DB + FE) | `t3.small` (2 vCPU, 2 GB RAM), 25 GB gp3 | ~\$17 / tháng |
| **EC2 B** (Deployment + Docker) | `t3.medium` (2 vCPU, 4 GB RAM), 30 GB gp3 | ~\$33 / tháng |
| **S3 Bucket** | Lưu file `.zip` mã nguồn | < \$0.5 / tháng |
| **DuckDNS** | 2 tên miền miễn phí + SSL Wildcard Let's Encrypt | \$0 |
| **2 Elastic IP** | Gắn vào EC2 A & EC2 B | Miễn phí khi máy đang chạy |
| **Tổng (nếu bật 24/7)** | | **~\$50 / tháng** |

> Vào **AWS Billing → Budgets → Create budget** đặt cảnh báo **\$20, \$50, \$80**. Khi không test/demo, vào EC2 **Stop** cả 2 máy để tiết kiệm credit.

---

## Phần 2. Các bước cấu hình chi tiết trên AWS Console & DuckDNS

### Bước 1. Đăng ký 2 tên miền miễn phí trên DuckDNS (1 phút)
1. Truy cập `https://www.duckdns.org` → bấm **Sign in with GitHub** (hoặc Google).
2. Lưu lại **Token** hiện ở đầu trang (gọi là `DUCKDNS_TOKEN`).
3. Tạo **2 domain miễn phí** (đổi tên cho khỏi trùng người khác, ví dụ thêm tên nhóm):
   - Domain 1 (cho EC2 A): ví dụ `deployra-mgmt-nhom1` → thành `deployra-mgmt-nhom1.duckdns.org`
   - Domain 2 (cho EC2 B): ví dụ `deployra-apps-nhom1` → thành `deployra-apps-nhom1.duckdns.org`
   *(Tạm để IP mặc định, sau khi có Elastic IP ở Bước 6 sẽ dán IP vào đây).*

---

### Bước 2. Tạo AWS S3 Bucket (lưu file `.zip` upload)
1. Đăng nhập AWS Console → chọn Region góc trên phải là **Singapore (`ap-southeast-1`)**.
2. Tìm dịch vụ **S3** → bấm **Create bucket**:
   - **Bucket type:** General purpose.
   - **Bucket name:** nhập tên duy nhất toàn cầu, chữ thường/gạch ngang, ví dụ `deployra-sources-mai2026`.
   - **Object Ownership:** giữ mặc định **ACLs disabled (recommended)**.
   - **Block Public Access settings:** giữ nguyên tick **Block all public access** (bảo mật, không cho người ngoài tải lậu source code; EC2 truy cập qua IAM Role).
   - **Bucket Versioning:** Disable.
   - **Default encryption:** giữ mặc định **SSE-S3**.
3. Bấm **Create bucket** → ghi lại đúng tên bucket vừa tạo.

---

### Bước 3. Tạo IAM Role cho EC2 (thay cho Access Key cứng)
Vì không dùng Route53 nên bạn chỉ cần gắn **S3** (và tùy chọn CloudWatch Logs):
1. Vào **IAM → Roles → Create role**:
   - **Trusted entity type:** `AWS service`
   - **Use case:** chọn `EC2` → bấm **Next**.
2. Ở bước **Add permissions** → bấm **Next** (ta sẽ gắn inline policy hẹp đúng bucket ở bước sau, hoặc có thể tạo policy trước).
3. **Role name:** nhập `deployra-ec2-role` → bấm **Create role**.
4. Mở lại role `deployra-ec2-role` vừa tạo → tab **Permissions** → **Add permissions → Create inline policy → tab JSON**, dán JSON sau (nhớ thay `deployra-sources-mai2026` bằng tên bucket S3 của bạn):

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": "s3:ListBucket",
      "Resource": "arn:aws:s3:::deployra-sources-mai2026"
    },
    {
      "Effect": "Allow",
      "Action": ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"],
      "Resource": "arn:aws:s3:::deployra-sources-mai2026/*"
    }
  ]
}
```
5. Đặt tên policy là `deployra-s3-source` → **Create policy**.
*(Nếu muốn đẩy log lên CloudWatch, gắn thêm inline policy `deployra-cloudwatch-logs` trong [iam-role.md](iam-role.md)).*

---

### Bước 4. Tạo 2 Security Group trong cùng VPC
Lấy IP mạng hiện tại của máy bạn bằng cách mở `https://checkip.amazonaws.com` (ví dụ `113.161.10.20`).

1. Vào **EC2 → Security Groups → Create security group** cho **EC2 A**:
   - **Name:** `deployra-ec2-a-sg`
   - **Inbound rules:**
     - `SSH (22)` → Source: `My IP` (hoặc `x.x.x.x/32`)
     - `HTTP (80)` → Source: `Anywhere-IPv4 (0.0.0.0/0)`
     - `HTTPS (443)` → Source: `Anywhere-IPv4 (0.0.0.0/0)`
   - **Outbound rules:** giữ mặc định `All traffic (0.0.0.0/0)`.
   - Ghi lại **Security group ID** của EC2 A (dạng `sg-0abc123...`).

2. Tạo Security Group thứ 2 cho **EC2 B**:
   - **Name:** `deployra-ec2-b-sg`
   - **Inbound rules:**
     - `SSH (22)` → Source: `My IP`
     - `HTTP (80)` → Source: `Anywhere-IPv4 (0.0.0.0/0)`
     - `HTTPS (443)` → Source: `Anywhere-IPv4 (0.0.0.0/0)`
     - `Custom TCP` cổng **`2376`** → Source: **chọn `deployra-ec2-a-sg`** (Docker TLS chỉ nhận từ EC2 A)
     - `Custom TCP` cổng **`9100`** → Source: **chọn `deployra-ec2-a-sg`** (Traefik metrics chỉ nhận từ EC2 A)
     - `Custom TCP` cổng **`8081`** → Source: **chọn `deployra-ec2-a-sg`** (dự phòng nếu dùng HTTP Deployment Agent)

---

### Bước 5. Tạo EC2 B trước, rồi tạo EC2 A (cùng VPC)

#### 5.1. Tạo EC2 B (Deployment Server)
1. **EC2 → Launch instances**:
   - **Name:** `deployra-deployment-ec2-b`
   - **AMI:** `Ubuntu Server 24.04 LTS`
   - **Instance type:** `t3.medium` (2 vCPU, 4 GB RAM)
   - **Key pair:** chọn hoặc tạo mới file `.pem` để SSH
   - **Network settings:** chọn **Select existing security group** → `deployra-ec2-b-sg`
   - **Configure storage:** `30 GiB` `gp3`
   - **Advanced details:**
     - **IAM instance profile:** `deployra-ec2-role`
     - **Metadata accessible:** `Enabled`, **IMDSv2:** `Required`, **Metadata response hop limit:** **`2`**
     - **User data:** copy nội dung [ec2-b-user-data.sh](ec2-b-user-data.sh), sửa `BASE_DOMAIN`, `ACME_EMAIL`, `DUCKDNS_TOKEN` rồi dán vào.
2. Bấm **Launch instance** → mở chi tiết EC2 B, ghi lại **Private IPv4 address** (ví dụ `172.31.10.25`) và **Subnet / Availability Zone** của EC2 B.

#### 5.2. Tạo EC2 A (Management Server)
1. **EC2 → Launch instances**:
   - **Name:** `deployra-management-ec2-a`
   - **AMI:** `Ubuntu Server 24.04 LTS`
   - **Instance type:** `t3.small` (2 vCPU, 2 GB RAM — script đã tự tạo thêm 2 GB swap)
   - **Key pair:** dùng chung key pair `.pem` ở trên
   - **Network settings → Edit:** chọn cùng **VPC & Subnet** với EC2 B, chọn Security group `deployra-ec2-a-sg`
   - **Configure storage:** `25 GiB` `gp3`
   - **Advanced details:**
     - **IAM instance profile:** `deployra-ec2-role`
     - **Metadata response hop limit:** **`2`**
     - **User data:** copy nội dung [ec2-a-user-data.sh](ec2-a-user-data.sh), sửa:
       - `EC2_B_PRIVATE_IP` = Private IP của EC2 B vừa ghi
       - `S3_BUCKET` = tên bucket S3 ở Bước 2
       - `BASE_DOMAIN` = `<ten-apps>.duckdns.org`
       - `FRONTEND_DOMAIN` = `app.<ten-mgmt>.duckdns.org`
       - `APP_DOMAIN` = `api.<ten-mgmt>.duckdns.org`
       - `ACME_EMAIL`, `VNPAY_TMN_CODE`, `VNPAY_HASH_SECRET`
2. Bấm **Launch instance**.

---

### Bước 6. Gắn 2 Elastic IP & Trỏ DuckDNS
1. Vào **EC2 → Network & Security → Elastic IPs → Allocate Elastic IP address** (làm 2 lần để lấy 2 IP):
   - Chọn IP 1 → **Actions → Associate Elastic IP address** → chọn **EC2 A** (`ELASTIC_IP_A`).
   - Chọn IP 2 → **Actions → Associate Elastic IP address** → chọn **EC2 B** (`ELASTIC_IP_B`).
2. Quay lại trang `https://www.duckdns.org`:
   - Dòng `<ten-mgmt>.duckdns.org` → điền `ELASTIC_IP_A` → bấm **update ip**.
   - Dòng `<ten-apps>.duckdns.org` → điền `ELASTIC_IP_B` → bấm **update ip**.
3. Kiểm tra trên PowerShell ở máy Windows của bạn:
   ```powershell
   nslookup app.<ten-mgmt>.duckdns.org   # phải ra ELASTIC_IP_A
   nslookup api.<ten-mgmt>.duckdns.org   # phải ra ELASTIC_IP_A
   nslookup test123.<ten-apps>.duckdns.org  # phải ra ELASTIC_IP_B
   ```

---

### Bước 7. Bật Docker TLS (`:2376`) trên EC2 B để EC2 A điều khiển được Docker EC2 B
*(Bước này dùng khi EC2 A chạy `DockerContainerRuntime` gọi trực tiếp Docker trên EC2 B qua `DOCKER_HOST`. Nếu nhóm chuyển sang HTTP Agent `:8081` thì bỏ qua Bước 7).*

1. SSH vào **EC2 B** (`ssh -i key.pem ubuntu@<ELASTIC_IP_B>`), chạy các lệnh sau để tạo chứng chỉ mutual TLS cho `EC2_B_PRIVATE_IP` (thay `172.31.10.25` bằng Private IP thật của EC2 B):
   ```bash
   sudo mkdir -p /etc/docker/certs && cd /etc/docker/certs
   EC2_B_IP="172.31.10.25"

   # 1. Tạo CA
   sudo openssl genrsa -out ca-key.pem 4096
   sudo openssl req -new -x509 -days 365 -key ca-key.pem -sha256 -subj "/CN=deployra-ca" -out ca.pem

   # 2. Tạo Server cert cho EC2 B
   sudo openssl genrsa -out server-key.pem 4096
   sudo openssl req -subj "/CN=${EC2_B_IP}" -sha256 -new -key server-key.pem -out server.csr
   echo "subjectAltName = IP:${EC2_B_IP},IP:127.0.0.1" | sudo tee extfile.cnf
   echo "extendedKeyUsage = serverAuth" | sudo tee -a extfile.cnf
   sudo openssl x509 -req -days 365 -sha256 -in server.csr -CA ca.pem -CAkey ca-key.pem -CAcreateserial -out server-cert.pem -extfile extfile.cnf

   # 3. Tạo Client cert cho EC2 A
   sudo openssl genrsa -out key.pem 4096
   sudo openssl req -subj '/CN=client' -new -key key.pem -out client.csr
   echo "extendedKeyUsage = clientAuth" | sudo tee extfile-client.cnf
   sudo openssl x509 -req -days 365 -sha256 -in client.csr -CA ca.pem -CAkey ca-key.pem -CAcreateserial -out cert.pem -extfile extfile-client.cnf
   sudo chmod 0400 ca-key.pem server-key.pem key.pem
   sudo chmod 0444 ca.pem server-cert.pem cert.pem
   ```
2. Mở Docker TLS cổng `2376` trên **EC2 B**:
   ```bash
   sudo mkdir -p /etc/systemd/system/docker.service.d
   cat <<'EOF' | sudo tee /etc/systemd/system/docker.service.d/override.conf
   [Service]
   ExecStart=
   ExecStart=/usr/bin/dockerd -H unix:///var/run/docker.sock -H tcp://0.0.0.0:2376 --tlsverify --tlscacert=/etc/docker/certs/ca.pem --tlscert=/etc/docker/certs/server-cert.pem --tlskey=/etc/docker/certs/server-key.pem
   EOF
   sudo systemctl daemon-reload
   sudo systemctl restart docker
   ```
3. Copy 3 file client (`ca.pem`, `cert.pem`, `key.pem`) về máy Windows rồi đẩy lên **EC2 A** vào `/opt/deployra-system/deployra/certs/docker/` (chạy từ PowerShell trên máy Windows):
   ```powershell
   scp -i key.pem ubuntu@<ELASTIC_IP_B>:/etc/docker/certs/{ca.pem,cert.pem,key.pem} .
   scp -i key.pem ca.pem cert.pem key.pem ubuntu@<ELASTIC_IP_A>:/opt/deployra-system/deployra/certs/docker/
   ```
4. SSH vào **EC2 A** restart `app`:
   ```bash
   cd /opt/deployra-system/deployra
   docker compose -f docker-compose.ec2-a.yml restart app
   ```

---

## Phần 3. Cách chạy thử & kiểm tra xem EC2 A và EC2 B hoạt động thật chưa

### 1. Kiểm tra trên EC2 B (Deployment Server)
SSH vào EC2 B và chạy:
```bash
sudo tail -n 30 /var/log/deployra-ec2-b.log
cd /opt/deployra-system/deployra
docker compose -f docker-compose.ec2-b.yml ps
docker compose -f docker-compose.ec2-b.yml logs traefik | grep -i -E "acme|certificate|duckdns|error"
curl -s http://127.0.0.1:9100/metrics | head -n 10
```
- **Đạt khi:** container `traefik` ở trạng thái `Up`, log Traefik có chứng chỉ cho `<ten-apps>.duckdns.org` + `*.<ten-apps>.duckdns.org` (không báo `error` hay `DUCKDNS_TOKEN` sai), và cổng `9100` trả về Prometheus metrics.

### 2. Kiểm tra trên EC2 A (Management Server)
SSH vào EC2 A và chạy:
```bash
sudo tail -n 40 /var/log/deployra-ec2-a.log
cd /opt/deployra-system/deployra
docker compose -f docker-compose.ec2-a.yml ps
docker compose -f docker-compose.ec2-a.yml logs --tail 50 app
```
- **Đạt khi:** 4 container (`postgres`, `traefik`, `app`, `frontend`) đều `Up` (`app` và `postgres` là `healthy`), log `app` có `Started DeployraApplication` (Flyway `V1`–`V3` chạy sạch, Hibernate `validate` qua).
- Kiểm tra EC2 A kết nối sang EC2 B ngay bên trong container `app`:
  ```bash
  docker compose -f docker-compose.ec2-a.yml exec app docker info
  docker compose -f docker-compose.ec2-a.yml exec app curl -sI http://<EC2_B_PRIVATE_IP>:9100/metrics
  ```
  - `docker info` phải in ra thông tin Docker Server của **EC2 B** (`Name: ip-...`).
  - `curl` cổng `9100` phải trả `HTTP/1.1 200 OK`.

### 3. Kiểm tra từ trình duyệt bên ngoài & End-to-End
1. Mở PowerShell trên máy bạn test API & Frontend:
   ```powershell
   curl.exe -I https://api.<ten-mgmt>.duckdns.org/actuator/health
   curl.exe -I https://app.<ten-mgmt>.duckdns.org
   ```
   Cả hai trả về `HTTP/2 200` (hoặc `HTTP/1.1 200`) và có khóa HTTPS hợp lệ.
2. Mở trình duyệt vào `https://app.<ten-mgmt>.duckdns.org`:
   - Đăng ký tài khoản → Tạo Project → Tạo Service (`APP`).
   - Upload 1 file `.zip` (hoặc `.html`) → vào AWS Console mở S3 bucket kiểm tra thấy file trong `prod/uploads/...` là **S3 đã chạy**.
   - Bấm **Deploy** → xem log chạy `QUEUED → BUILDING → DEPLOYING → LIVE`.
   - Khi `LIVE`, mở link `https://{slug}.<ten-apps>.duckdns.org` → thấy web chạy có HTTPS xanh.
   - Quay lại EC2 B chạy `docker ps` sẽ thấy container của user đang chạy trên EC2 B.
