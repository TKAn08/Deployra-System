

## Frontend

| Hạng mục | Thay đổi |
| --- | --- |
| API client và xác thực | Chuyển sang Axios, gắn Bearer JWT và cập nhật kiểu request/response. Đăng nhập lấy hồ sơ qua `GET /api/me`. Đăng xuất gọi API và xóa phiên local. |
| Project và service | Cập nhật các màn hình project và service. Upload tệp `.zip` hoặc `.html` bằng `FormData`, dùng `uploadId` để yêu cầu deploy và theo dõi build log theo `deploymentId`. |
| Bảng giá và hạn mức | Hiển thị gói, add-on và quota từ backend. Dùng chung `formatMoney` để hiển thị giá. |
| VNPay | Chuyển hướng theo `paymentUrl` khi mua gói hoặc add-on. Trang `/payment/result` dùng layout sáng/tối của Deployra, hiển thị kết quả, mã đơn và số tiền. Trang Hạn mức hiển thị gói hoặc add-on sau khi backend ghi nhận giao dịch. |
| Admin | Hiển thị menu dựa trên `user.admin`. Kết nối các trang Tổng quan, Người dùng, Override hạn mức và Service trên node với API quản trị. |

[API client](frontend/src/api/client.ts) · [Upload source](frontend/src/components/SourceUploadCard.tsx) · [Kết quả VNPay](frontend/src/components/PaymentResult.tsx) · [Cấu hình Vite](frontend/vite.config.ts)

## Đóng gói và chạy backend

- Image `deployra-backend:latest` build từ Dockerfile hiện có, gồm Spring Boot JAR, Docker CLI và `curl`.
- File `docker-compose.yml` chạy backend, PostgreSQL và Traefik. Backend publish `127.0.0.1:8080:8080`, mount Docker socket và dùng `deployra-net` cùng Traefik và các container ứng dụng. `docker-compose.stack.yml` là cấu hình triển khai hạ tầng của nhóm.
- Chuẩn bị `deployra/.env` theo môi trường chạy. Điền thông tin PostgreSQL, `DEPLOYRA_JWT_SECRET` và `DEPLOYRA_CRYPTO_KEY` nếu dùng tính năng mã hóa biến môi trường của service. Khi test VNPay, điền `VNPAY_TMN_CODE` và `VNPAY_HASH_SECRET` của merchant Sandbox, kiểm tra Return URL và bảo đảm IPN public đi tới `/api/payments/vnpay/ipn`. Giữ giá trị bí mật trong cấu hình local.

[Dockerfile](deployra/Dockerfile) · [Compose local](deployra/docker-compose.yml) · [Compose hạ tầng](deployra/docker-compose.stack.yml)

Từ thư mục `deployra`:

```powershell
docker build -t deployra-backend:latest .
docker compose config --quiet
docker compose up -d --wait
curl.exe -fsS http://localhost:8080/actuator/health
```

Từ thư mục `frontend`:

```powershell
npm ci
npm run dev
```

Mở [Deployra local](http://localhost:3000).

## Kết quả kiểm thử

| Luồng | Kết quả đã quan sát |
| --- | --- |
| User | Đăng ký, đăng nhập và đăng xuất trên FE. Gói Free cho tạo một project và chặn project thứ hai. |
| Deploy HTML | Upload, build và deploy thành `LIVE`. Container báo `healthy` và website mở qua Traefik. Đã thử Stop, Start, Restart và lưu biến môi trường. |
| VNPay Sandbox | Starter, add-on RAM và add-on bandwidth đều có giao dịch `SUCCEEDED`. Kỳ Starter thành `ACTIVE`. Hạn mức RAM tăng từ 1.024 lên 1.536 MB, bandwidth tăng từ 50 lên 100 GB/tháng. Một lượt RAM dừng trước OTP vẫn `PENDING`. Lượt thử lại tạo đúng một add-on RAM. |
| Admin | Mở được các trang quản trị, lưu override và khóa/mở tài khoản QA. User thường truy cập URL Admin được chuyển về Projects. |
| Trang kết quả VNPay | Đã kiểm tra ba trạng thái thành công, chưa thành công và thiếu dữ liệu bằng URL mẫu. `npm run build` thành công sau khi chỉnh giao diện. |

Các luồng cần kiểm thử tiếp gồm deploy từ Git, provision database, rollback, các job hết hạn và xử lý vượt quota. Việc mua add-on bandwidth đã xác nhận hạn mức tăng. Đọc metrics Traefik, ghi lưu lượng và xử lý vượt giới hạn cần được kiểm thử riêng.

