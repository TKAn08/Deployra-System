# Hướng dẫn triển khai Deployra trên AWS theo mô hình 2 EC2 (Ngân sách \$100 Credit)

Tài liệu dành cho **Người 3 (Hạ tầng & Giao diện)** để dựng hệ thống gồm **2 máy EC2** chạy tách biệt trong cùng VPC:

```
Người dùng ──HTTPS──▶ [EC2 A: Management Server] ──(Docker TLS / Agent + Metrics :9100)──▶ [EC2 B: Deployment Server]
                       │  • Frontend (Nginx + React)                                        │  • Docker Engine
                       │  • Management API (Spring Boot)                                    │  • Traefik v3.6 (*.apps.domain)
                       │  • PostgreSQL 16                                                   │  • Container App & DB của user
                       └──────────────(IAM Role)──────────────▶ [AWS S3 Bucket] ◀──────────┘
```

---

## Phần 1. Ước tính chi phí AWS (an toàn trong \$100 Credit)

| Tài nguyên | Cấu hình đề xuất | Chi phí ước tính (Singapore `ap-southeast-1`) |
|---|---|---|
| **EC2 A** (Management + DB + FE) | `t3.small` (2 vCPU, 2 GB RAM), 25 GB gp3 | ~\$17 / tháng |
| **EC2 B** (Deployment + Docker) | `t3.medium` (2 vCPU, 4 GB RAM), 30 GB gp3 | ~\$33 / tháng |
| **S3 Bucket** | Lưu file `.zip` mã nguồn | < \$0.5 / tháng |
| **Route53 Hosted Zone** | DNS + wildcard `*.apps.<domain>` | \$0.50 / tháng |
| **2 Elastic IP** | Gắn vào EC2 A & EC2 B | Miễn phí khi máy đang chạy |
| **Tổng (nếu bật 24/7)** | | **~\$51 / tháng** |

> **Mẹo giữ \$100 credit:** Vào **AWS Billing → Budgets → Create budget** tạo cảnh báo ở mức **\$20, \$50, \$80**. Khi không test/demo, có thể **Stop** 2 máy EC2 để tiết kiệm tiền compute.

---

## Phần 2. Các bước cấu hình trên AWS Console / CLI

### Bước 1. Tạo S3 Bucket lưu mã nguồn upload (`.zip`)
1. Vào **S3 → Create bucket**:
   - **Bucket name:** ví dụ `deployra-sources-<ten-nhom>` (duy nhất toàn cầu).
   - **Region:** `ap-southeast-1` (Singapore).
   - **Block all public access:** giữ **BẬT** (chỉ EC2 có IAM Role mới đọc/ghi được).

### Bước 2. Tạo IAM Role (Instance Profile) cho EC2
Không tạo Access Key cứng. Làm theo [iam-role.md](iam-role.md):
1. Vào **IAM → Roles → Create role → AWS service → EC2**.
2. Gắn 3 policy tối thiểu:
   - `deployra-cloudwatch-logs` (CloudWatch Logs).
   - `deployra-s3-source` (đọc/ghi đúng bucket `deployra-sources-<ten-nhom>`).
   - `deployra-route53-acme` (cho phép Traefik trên EC2 B tạo bản ghi TXT xác thực DNS-01 để cấp HTTPS wildcard).
3. Đặt tên role: `deployra-ec2-role`.

### Bước 3. Tạo 2 Security Group trong cùng VPC
1. **Security Group cho EC2 A (`deployra-ec2-a-sg`)** — dùng mẫu [sg-ec2-a.json](sg-ec2-a.json):
   - Inbound: `22/TCP` (chỉ IP của bạn `/32`), `80/TCP` (`0.0.0.0/0`), `443/TCP` (`0.0.0.0/0`).
   - Không mở `8080` hay `5432` ra ngoài.
2. **Security Group cho EC2 B (`deployra-ec2-b-sg`)** — dùng mẫu [sg-ec2-b.json](sg-ec2-b.json):
   - Inbound từ Internet: `22/TCP` (IP của bạn `/32`), `80/TCP` (`0.0.0.0/0`), `443/TCP` (`0.0.0.0/0`).
   - Inbound nội bộ (**Source = Security Group `deployra-ec2-a-sg`**, tuyệt đối không mở `0.0.0.0/0`):
     - `2376/TCP`: Docker Engine TLS (để EC2 A điều khiển Docker trên EC2 B nếu dùng `DOCKER_HOST`).
     - `9100/TCP`: Traefik Prometheus metrics (để `BandwidthMetricsJob` trên EC2 A đọc byte sử dụng).
     - `8081/TCP`: Cổng Deployment Agent API (nếu Người 1/2 chạy agent HTTP riêng trên EC2 B).

### Bước 4. Khởi tạo EC2 A & EC2 B (cùng VPC & Subnet)
1. **EC2 → Launch instance** cho **EC2 B** trước (để lấy Private IP):
   - Name: `deployra-deployment-ec2-b`
   - OS: **Ubuntu Server 24.04 LTS**
   - Instance type: **`t3.medium`** (4 GB RAM)
   - Storage: `30 GB gp3`
   - Security Group: `deployra-ec2-b-sg`
   - **Advanced details → IAM instance profile:** `deployra-ec2-role`
   - **Advanced details → Metadata accessible:** Enabled, **IMDSv2:** Required, **Metadata response hop limit:** **`2`** (bắt buộc = 2 để Traefik trong Docker đọc được IAM Role).
   - **User data:** dán nội dung [ec2-b-user-data.sh](ec2-b-user-data.sh) (đã điền `REPO_URL`, `BASE_DOMAIN`, `ACME_EMAIL`).
   - Ghi lại **Private IPv4** của EC2 B (ví dụ `10.0.1.20`).
2. **EC2 → Launch instance** cho **EC2 A**:
   - Name: `deployra-management-ec2-a`
   - OS: **Ubuntu Server 24.04 LTS**
   - Instance type: **`t3.small`** (hoặc `t3.medium`)
   - Storage: `25 GB gp3`
   - Subnet: **cùng VPC** với EC2 B
   - Security Group: `deployra-ec2-a-sg`
   - **IAM instance profile:** `deployra-ec2-role`, **IMDSv2 hop limit = 2**
   - **User data:** dán nội dung [ec2-a-user-data.sh](ec2-a-user-data.sh) (điền `EC2_B_PRIVATE_IP`, `S3_BUCKET`, `REPO_URL`, domain, VNPay).
3. **Gắn Elastic IP:**
   - Vào **EC2 → Elastic IPs → Allocate** 2 địa chỉ:
     - `ELASTIC_IP_A` → Associate vào **EC2 A**.
     - `ELASTIC_IP_B` → Associate vào **EC2 B**.

### Bước 5. Cấu hình Docker TLS trên EC2 B (nếu EC2 A gọi Docker EC2 B qua `DOCKER_HOST=tcp://<EC2_B_PRIVATE_IP>:2376`)
> Nếu Người 1 & Minh Ánh dùng HTTP Deployment Agent chạy trên EC2 B ở cổng `8081` thì có thể bỏ qua bước mở cổng `2376` này và chạy Agent trên EC2 B. Nếu dùng `DockerContainerRuntime` có sẵn qua `DOCKER_HOST` thì mở Docker TLS an toàn bằng mutual TLS như sau:

1. SSH vào **EC2 B**, tạo cặp chứng chỉ CA + Server + Client cho `EC2_B_PRIVATE_IP` (ví dụ `10.0.1.20`) theo chuẩn Docker TLS (`/etc/docker/certs/`).
2. Cấu hình `/etc/systemd/system/docker.service.d/override.conf` trên EC2 B:
   ```ini
   [Service]
   ExecStart=
   ExecStart=/usr/bin/dockerd -H unix:///var/run/docker.sock -H tcp://0.0.0.0:2376 --tlsverify --tlscacert=/etc/docker/certs/ca.pem --tlscert=/etc/docker/certs/server-cert.pem --tlskey=/etc/docker/certs/server-key.pem
   ```
   Rồi `sudo systemctl daemon-reload && sudo systemctl restart docker`.
3. Copy `ca.pem`, `cert.pem`, `key.pem` (bộ client cert) sang **EC2 A** vào `/opt/deployra-system/deployra/certs/docker/` và restart container `app`:
   ```bash
   docker compose -f docker-compose.ec2-a.yml restart app
   ```

### Bước 6. Trỏ DNS Route53 & cấu hình VNPay Sandbox
1. Trong **Route53 → Hosted zones → `<domain>`**, tạo các bản ghi `A`:

| Record name | Type | Value | Máy nhận |
|---|---|---|---|
| `app.<domain>` | A | `ELASTIC_IP_A` | EC2 A (Giao diện React) |
| `api.<domain>` | A | `ELASTIC_IP_A` | EC2 A (Backend API + VNPay IPN) |
| `apps.<domain>` | A | `ELASTIC_IP_B` | EC2 B |
| `*.apps.<domain>` | A | `ELASTIC_IP_B` | EC2 B (Mọi service của người dùng) |

2. Cập nhật merchant **VNPay Sandbox**:
   - **Website URL:** `https://app.<domain>`
   - **IPN URL:** `https://api.<domain>/api/payments/vnpay/ipn`
   - **Return URL** (trong `.env` trên EC2 A): `https://app.<domain>/pricing`

### Bước 7. Kiểm tra hoạt động sau khi dựng xong
- Trên EC2 A:
  ```bash
  curl -I https://api.<domain>/actuator/health
  curl -I https://app.<domain>
  docker compose -f docker-compose.ec2-a.yml logs -f app
  ```
- Trên EC2 B:
  ```bash
  docker compose -f docker-compose.ec2-b.yml logs -f traefik
  ```
- Kiểm tra end-to-end trên web `https://app.<domain>`:
  1. Đăng ký tài khoản → tạo Project → tạo APP Service.
  2. Upload file `.zip` (kiểm tra file xuất hiện trên S3 bucket) hoặc nhập repo GitHub → bấm **Deploy** → xem log build chuyển `QUEUED → BUILDING → DEPLOYING → LIVE`.
  3. Mở URL `https://{slug}.apps.<domain>` xem container chạy trên EC2 B.
  4. Tạo PostgreSQL Service → bấm **Khởi tạo Database** → bấm **Gắn DATABASE_URL vào App**.
