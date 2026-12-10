# Tổng hợp các chỉnh sửa Frontend theo APIs Backend hiện tại

## 1. Chuyển xác thực từ `Basic Auth` sang `JWT Bearer`
- **`src/api/client.ts`**
  - Đổi key lưu ở `sessionStorage` từ `deployra.basic` sang `deployra.token` (`saveToken`, `clearToken`, `hasToken`).
  - Đổi header gửi lên backend từ `Authorization: Basic ...` sang `Authorization: Bearer <accessToken>`.
- **`src/auth/AuthContext.tsx`**
  - `login(email, password)`: Gọi `POST /api/auth/login` để lấy `accessToken`, lưu token vào `sessionStorage`, sau đó gọi `GET /api/me` để lấy thông tin user.
  - `logout()`: Gọi `POST /api/auth/logout` để thu hồi token trên backend, đồng thời xóa token ở client.
  - `refresh()`: Kiểm tra `hasToken()` trước khi gọi `GET /api/me`.
- **`src/api/types.ts`**
  - Bổ sung kiểu `LoginResponse` (`accessToken`, `expiresIn`, `role`).

## 2. Nối luồng đăng ký gói & mua add-on qua VNPay
- **`src/api/catalog.ts`**
  - Thêm hàm `subscribePlan(planCode)` gọi `POST /api/subscribe` với `{ planCode }`.
- **`src/api/types.ts`**
  - Thêm kiểu `PaymentResponse` (`paymentId`, `planCode`, `amount`, `currency`, `status`, `paymentUrl`).
  - Bổ sung `status?` và `paymentUrl?` vào `PurchaseResponse` cho khớp `QuotaDtos.PurchaseResponse` ở backend.
- **`src/pages/PricingPage.tsx`**
  - Kích hoạt nút chọn gói cho các gói trả phí (khi chưa đăng nhập sẽ điều hướng sang `/login`; khi đã đăng nhập sẽ gọi `POST /api/subscribe` và chuyển hướng sang `paymentUrl` của VNPay).
- **`src/pages/QuotaPage.tsx`**
  - Khi gọi `POST /api/me/addons/{packageId}/purchase`, nếu response có `paymentUrl` thì chuyển hướng trình duyệt sang cổng thanh toán VNPay.

## 3. Nối nút điều khiển `Start` / `Stop` / `Restart` cho Service
- **`src/pages/ServicePage.tsx`**
  - Thay nút `Stop (chờ deploy engine)` đang bị `disabled` bằng các nút điều khiển thật gọi `POST /api/services/{serviceId}/start`, `POST /api/services/{serviceId}/stop`, `POST /api/services/{serviceId}/restart` và tự động tải lại trạng thái service sau khi thao tác.
  - Ưu tiên sử dụng `service.accessUrl` trả về từ backend (nếu có) khi hiển thị địa chỉ truy cập service.
- **`src/api/types.ts`**
  - Bổ sung `accessUrl?: string | null` vào `ServiceDetail`.

## 4. Lưu ý chạy kiểm tra
- Trong `frontend` hiện chưa có thư mục `node_modules`, nên cần chạy:
  ```bash
  npm install
  npm run build
  ```
  để cài dependencies và kiểm tra build TypeScript/Vite.
