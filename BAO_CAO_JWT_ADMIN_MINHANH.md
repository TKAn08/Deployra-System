# Báo cáo thay đổi xác thực và phân quyền admin

Nhánh `minhanh` · 02/12/2026

## Thay đổi trong backend

- `JwtFilter` xác thực Bearer JWT, kiểm tra danh sách token bị thu hồi, rồi đọc tài khoản đang hoạt động và role từ cơ sở dữ liệu. Principal của request là `Long userId`. `SecurityConfig` yêu cầu `ROLE_ADMIN` cho toàn bộ `/api/admin/**`.
- `AdminController` tiếp tục gọi `AdminApiService` cho các API tổng quan, tài khoản, service và ghi đè hạn mức. `AdminApiService` dùng `User.Role.ROLE_ADMIN` để trả cờ `admin` và bảo vệ tài khoản admin khỏi thao tác khóa.
- Cơ chế phân quyền theo danh sách email đã được dọn khỏi bản local, gồm `AdminGuard`, `AdminProperties`, exception và handler riêng của guard, file `application-admin.properties` và biến `DEPLOYRA_ADMIN_EMAILS` trong cấu hình triển khai.
- `ServiceController` lấy ID qua `@AuthenticationPrincipal` ở hai endpoint xem deployment mới nhất và yêu cầu deploy. `ServiceApiService` truyền ID này vào bước kiểm tra quyền sở hữu và quota. `ProjectApiService` cũng nhận ID qua tham số. Các lớp cũ `CurrentUser` và `DatabaseUserDetailsService` đã được bỏ khỏi bản local.
- Cả năm endpoint CRUD trong `ProjectController` lấy `Long userId` từ `@AuthenticationPrincipal`. Danh sách chỉ trả project chưa bị xóa của tài khoản đang đăng nhập. Khi tạo, body chỉ cần `name`; backend dùng tài khoản từ JWT để gán chủ sở hữu và kiểm tra quota.
- Xem chi tiết, đổi tên và xóa project dùng chung truy vấn theo `projectId` và ID chủ sở hữu. API trả `404` nếu project thuộc tài khoản khác, đã bị xóa hoặc không tồn tại. Khi xóa, project và các service bên trong vẫn được xóa mềm.
- Đăng nhập tiếp tục kiểm tra mật khẩu bằng BCrypt trước khi cấp JWT. Callback VNPay IPN xác minh chữ ký HMAC của VNPay. Đăng ký, health check và danh mục gói hoặc add-on được mở công khai.

## Kiểm thử và tích hợp còn lại

- Trước thay đổi trong `ProjectController`, bộ Maven có **169 test qua**. Sau khi đổi controller, `ProjectControllerTest` đã được cập nhật để truyền principal, kiểm tra quota của người gọi và xác nhận xóa mềm cả project lẫn service. **Cả 4 test trong lớp này đều qua**. Toàn bộ suite chưa được chạy lại sau thay đổi project.
- Để kiểm tra quyền quản trị, gọi `GET /api/admin/overview` với ba trường hợp. Thiếu token kỳ vọng `401`, token user thường kỳ vọng `403`, token của tài khoản đang hoạt động có `ROLE_ADMIN` kỳ vọng `200`.
- Frontend vẫn gửi HTTP Basic. Để dùng giao diện với luồng JWT, frontend cần gọi `POST /api/auth/login`, lấy `accessToken` và gửi token dưới dạng Bearer.
- `AppServiceController`, `DeploymentController`, `DatabaseController`, `UploadController` và `EnvVariableController` vẫn còn các handler cần đồng bộ quyền sở hữu. Hướng xử lý là lấy ID người gọi từ principal và dùng ID đó trong bước kiểm tra quyền với tài nguyên.
