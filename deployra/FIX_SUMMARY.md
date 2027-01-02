# Tổng hợp các chỉnh sửa JWT, phân quyền & liên kết API

## 1. Sửa lỗi `CurrentUser` không nhận diện được JWT (`userId`)
- **File:** `src/main/java/com/paas/deployra/api/CurrentUser.java`
- **Vấn đề trước đó:** `JwtFilter` lưu `principal` trong `SecurityContextHolder` dưới dạng `Long userId`, nhưng `CurrentUser.require()` lại gọi `users.findByEmail(authentication.getName())` (lấy chuỗi `userId` đi tìm theo `email`), gây lỗi `401 Unauthorized` ở các endpoint dùng `CurrentUser` như `/api/admin/**` (`AdminGuard`) và `ServiceController`.
- **Đã sửa:** Kiểm tra nếu `authentication.getPrincipal() instanceof Long userId` thì gọi `users.findById(userId)`, giữ nguyên fallback `users.findByEmail(...)` cho các luồng xác thực bằng email/HTTP Basic.

## 2. Gắn kiểm tra JWT user (`@AuthenticationPrincipal Long authUserId`) & quyền sở hữu
Bổ sung `@AuthenticationPrincipal Long authUserId` và kiểm tra quyền sở hữu tài nguyên (`ownerId`) ở tầng controller để tránh lỗ hổng IDOR (người dùng này thao tác lên project/service của người dùng khác):

- **`src/main/java/com/paas/deployra/api/ProjectController.java`**
  - `GET /api/projects`: Ưu tiên lọc theo `authUserId` từ JWT.
  - `GET /api/projects/{projectId}`, `PUT /api/projects/{projectId}`, `DELETE /api/projects/{projectId}`: Dùng `requireProject(projectId, authUserId)` để chỉ cho phép chủ sở hữu project thao tác.
  - `POST /api/projects`: Tạo project gắn với `authUserId` từ JWT.
- **`src/main/java/com/paas/deployra/api/AppServiceController.java`**
  - `GET /api/projects/{projectId}/services`, `POST /api/projects/{projectId}/services`: Kiểm tra quyền sở hữu project qua `requireProject(projectId, authUserId)`.
  - `GET / PUT / DELETE /api/services/{serviceId}`, `start`, `stop`, `restart`, `logs`, `metrics`: Kiểm tra quyền sở hữu service qua `findService(serviceId, authUserId)` (`findByIdAndProjectOwnerIdAndDeletedAtIsNull`).
- **`src/main/java/com/paas/deployra/api/DatabaseController.java`**
  - Truyền `authUserId` từ JWT vào `provision`, `stop`, `start`, `getInfo`, `linkToApp`, và `logs`.
- **`src/main/java/com/paas/deployra/api/DeploymentController.java`**
  - Truyền `authUserId` từ JWT vào `deploy`, `list`, `get`, `rollback`, và kiểm tra quyền sở hữu trước khi chạy `prune`.
- **`src/main/java/com/paas/deployra/api/EnvVariableController.java`**
  - Truyền `authUserId` từ JWT thay cho `null` vào `setForUser`, `keysOfForUser`, `deleteForUser`.
- **`src/main/java/com/paas/deployra/api/UploadController.java`**
  - Truyền `authUserId` từ JWT vào `uploadZip`, `setRepo`, và `deleteUpload` (thay vì truyền `null`).

## 3. Liên kết deploy engine thật cho `ServiceApiService`
- **File:** `src/main/java/com/paas/deployra/api/ServiceApiService.java`
- **Vấn đề trước đó:** `enqueueDeploy(Long serviceId)` (được gọi bởi `POST /api/services/{id}/deploy` trong `ServiceController`) là hàm stub chỉ lưu trạng thái `QUEUED` với log `"Deploy engine chưa được gắn"`.
- **Đã sửa:** Inject `SourceUploadService` và gọi `sourceUploadService.deployFromGit(owner.getId(), serviceId)` để kích hoạt luồng deploy thật tương tự `POST /api/services/{serviceId}/deployments`.

## 4. Kết quả kiểm tra
- Chạy `mvn -o test -Dtest="*ControllerTest"`:
  - **31/31 test passed** (`AppServiceControllerTest`, `AuthControllerTest`, `DatabaseControllerTest`, `DeploymentControllerTest`, `ProjectControllerTest`, `UploadControllerTest`, `Failures: 0, Errors: 0, Skipped: 0`).
