# Báo cáo đo và áp dụng hạn mức bandwidth

Nhánh `minhanh` · Phần Người 2 · 29/11/2026

## Thay đổi đã thực hiện

| Phần | Nội dung |
| --- | --- |
| Đọc metrics | `BandwidthMetricsJob` đọc `traefik_router_responses_bytes_total` định kỳ với khoảng chờ 60 giây. Job tính lượng byte tăng thêm theo từng bộ nhãn. Lần đọc đầu của một bộ đếm được dùng làm mốc. |
| Ánh xạ router | Runtime đặt tên router theo dạng `deployra-<slug>@docker`. Collector tìm service theo slug rồi dùng ID của service để lưu dữ liệu. Đây là quy ước hiện tại của runtime. Tài liệu phân công ghi `svc<id>`. |
| Lưu theo ngày | `BandwidthUsageService` cộng byte phát sinh vào `bandwidth_usage_daily` theo cặp `service_id` và `usage_date` UTC. Repository khóa bản ghi service trong lúc ghi để tránh ghi đè khi có hai lượt cập nhật đồng thời. |
| Tính quota tháng | `EntitlementService.isBandwidthExceeded()` so tổng byte của tài khoản từ đầu tháng UTC đến trước đầu tháng sau với hạn mức hiệu lực, gồm add-on còn hạn. Khi tổng đạt hoặc vượt giới hạn, tài khoản hết quota tháng. |
| Tạm ngưng app | `BandwidthQuotaJob.suspendAppsOverQuota()` gọi runtime để dừng app thuộc tài khoản hết quota, rồi cập nhật `SUSPENDED`, lý do `BANDWIDTH_EXCEEDED` và thời điểm tạm ngưng. |
| Chặn chạy lại | `requireCanStartService()` kiểm tra bandwidth khi start, restart hoặc deploy app. Luồng restart kiểm tra trước khi dừng container. Luồng deploy kiểm tra khi nhận yêu cầu và kiểm tra lại trước khi chạy container. |
| Sang tháng mới | `liftBandwidthSuspensions()` xét app bị tạm ngưng vì bandwidth từ trước đầu tháng hiện tại. Nếu tài khoản còn bandwidth, job chuyển app sang `STOPPED` và xóa thông tin tạm ngưng. Người dùng tự bấm Start. Khi đó backend kiểm tra lại cả RAM lẫn bandwidth. |

## Cấu hình chạy local

- Traefik trong `deployra/docker-compose.stack.yml` đã bật Prometheus metrics theo router. Cổng metrics map vào `127.0.0.1:9100` để backend chạy trong NetBeans có thể đọc.
- Hai job bandwidth được bật khi có property `deployra.bandwidth.metrics-url`. Khi Spring Boot chạy trên Windows, đặt `deployra.bandwidth.metrics-url=http://127.0.0.1:9100/metrics` trong cấu hình local.

## Đã kiểm tra và còn cần xác nhận

- [x] Traefik trả metric theo router `deployra-demo@docker`. Bộ đếm tăng khi gửi thêm request đến container thử.
- [x] Đã tạo project và service demo qua API Deployra. ZIP demo build được, nhưng container Nginx khởi động thất bại nên chưa xác nhận được toàn bộ luồng qua app đó.
- [ ] Dùng một app Deployra đã deploy thành công. Gửi request qua Traefik và xác nhận `bytes_out` trong DB tăng đúng phần chênh lệch sau lượt quét kế tiếp.
- [ ] Trên DB test, chuẩn bị tài khoản chạm hạn mức tháng và kiểm tra cả Docker lẫn DB. App đang chạy cần dừng, DB cần ghi `SUSPENDED / BANDWIDTH_EXCEEDED`, và yêu cầu start hoặc deploy cần bị chặn.
- [ ] Mô phỏng thời điểm tạm ngưng thuộc tháng trước. Sau khi job chạy, app cần ở `STOPPED` và container vẫn dừng. Khi người dùng bấm Start và còn đủ RAM, app mới chuyển sang `RUNNING`.


## Điểm cần lưu ý khi bàn giao

- Mốc bộ đếm hiện lưu trong RAM của backend. Khi backend khởi động lại, lượt đọc đầu lấy mốc mới nên lượng byte chưa ghi có thể bị bỏ qua.
- Byte phát sinh giữa hai lượt quét được ghi vào ngày UTC của lượt ghi. Nếu hai lượt quét nằm hai bên nửa đêm, phần chênh lệch được tính vào ngày sau.
