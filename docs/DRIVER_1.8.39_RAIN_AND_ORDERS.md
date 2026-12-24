# Driver 1.8.39 — xác nhận nhận đơn, khôi phục đơn đang chạy và ảnh báo mưa

## Thay đổi

- Chỉ `driver.isPriority5s === true` mới nhận đơn trực tiếp. Fulltime/Parttime không VIP đều cần xác nhận ở danh sách, bản đồ, chi tiết đơn và popup đơn gần nhất. Hủy xác nhận không từ chối đơn. Giữ nguyên thời gian đọc đơn và quy tắc phân đơn.
- Trang chủ lấy toàn bộ đơn được giao (`limit=all`, đã được backend cũ hỗ trợ), nên đơn tạo lâu không bị mất vì giới hạn 40 đơn. Tải đơn đang giữ độc lập với API đơn chờ nhận; lỗi mạng không xóa danh sách đã tải. Lỗi tải có nút thử lại, không báo nhầm rằng không còn đơn.
- Đơn của tôi mặc định mở Đang giao. Giữ các tab Tất cả, Chờ nhận, Lịch sử. Đồng bộ khi nối lại mạng/socket, trở lại ứng dụng, nhận sự kiện gán/đổi đơn và mỗi 30 giây.
- Báo mưa: chỉ được gửi khi có ít nhất một đơn `ACCEPTED`, `PICKED_UP` hoặc `DELIVERING` thuộc tài xế. Chụp mới 1–2 ảnh bằng camera; có thể chụp lại trước khi gửi. Không chọn ảnh từ thư viện. Mạng lỗi giữ ảnh trong hộp thoại để gửi lại với cùng mã yêu cầu.
- Một báo mưa gắn với **tất cả đơn tài xế đang chạy tại lúc gửi**, không gắn thêm vào các đơn nhận sau đó. Backend kiểm tra lại sau khi nhận ảnh. Báo mưa không tự động cộng phụ phí; admin vẫn quyết định bật/tắt chế độ mưa như trước.
- Admin: thông báo realtime mở hộp thoại có ảnh và mã đơn; vào danh sách đơn → **Ảnh báo mưa** để xem lại. Mở cấu hình mưa thủ công cũng xem được báo mưa trong ngày (200 báo gần nhất). Ảnh được tải bằng API có xác thực, không có đường dẫn ảnh công khai.
- File ảnh lưu ở `backend/private/rain-proofs` (có thể đổi bằng `RAIN_PROOF_DIR`). JPEG được kiểm tra nội dung, bỏ metadata, thu nhỏ tối đa 1600px. Tối đa 2 ảnh, 5 MB/ảnh ở backend; app nén mỗi ảnh dưới 450 KiB.
- Hết hạn lúc **00:00 ngày kế tiếp theo Asia/Ho_Chi_Minh (UTC+7)**. API ngừng trả ảnh ngay tại hạn. Tác vụ dọn chạy lúc nửa đêm, thử lại mỗi phút khi lỗi và chạy khi backend khởi động. Nếu máy chủ dừng, file được dọn khi khởi động lại. Không đặt TTL trên đơn: giữ nguyên đơn và metadata báo mưa; chỉ xóa file ảnh và danh sách ảnh.
- Chống bấm/gửi lại trùng bằng request ID, giới hạn báo tiếp sau 3 phút. Ảnh chưa có bản ghi do lỗi/crash được dọn bởi tác vụ file mồ côi.

## Tương thích và triển khai

- Bản native dự kiến 1.8.39 (129); workflow kiểm tra App Store Connect và tự tăng build nếu Apple đã có số lớn hơn.
- Bắt buộc cập nhật backend và admin trên VPS để thử ảnh báo mưa. App mới gọi `POST /api/drivers/rain-reports`, vì endpoint cũ trên backend chưa nâng cấp không biết lưu ảnh. Backend mới vẫn nhận endpoint cũ `/report-rain` nhưng từ chối báo không có ảnh, hướng dẫn cập nhật.
- Không thay đổi `DELIVERY_PROOF_REQUIRED`: giữ chính sách hoàn thành đơn hiện hành, không tự chặn app cũ hoàn thành đơn.
- Hai lỗi xác nhận/hiển thị đơn được sửa trong bản app mới. App 1.8.38 đang cài không tự thay đổi mã giao diện chỉ nhờ cập nhật VPS.
- Không đổi cấu hình Nginx, không chỉnh bố cục gọn đang tạm hoãn, không cập nhật dữ liệu đơn đang chạy.

Lệnh VPS sau khi mã đã được push:

```bash
cd /opt/app_LamNguyenShip
git pull --ff-only origin master
bash scripts/update-driver-rain.sh
```

Script xác định đúng tiến trình PM2 theo `backend/server.js`, cài dependency backend, build admin/driver và restart riêng backend. Sau đó kiểm tra `https://api.aloshipp.com/api/health`, tải lại admin rồi thử bằng bản TestFlight mới. Không đổi minVersion/ép cập nhật tất cả tài xế trong đợt kiểm thử.

## Kiểm chứng

- `node --test backend/tests/rainReport.integration.test.cjs backend/tests/deliveryProof.integration.test.cjs backend/tests/orderPayments.test.cjs` dùng Mongo tạm ở localhost, không dữ liệu thật.
- `driver-app/qa/accept-confirmation.cjs`: 20 trường hợp trên 4 nơi nhận đơn, VIP/non-VIP và loại hình tài xế.
- `driver-app/qa/order-visibility-rain.cjs`: khởi động lại ở cả 3 trạng thái; API chờ nhận lỗi/chậm; hơn 40 đơn; lỗi tải đơn đang giữ/thử lại; đồng bộ realtime; camera bị từ chối; 1–2 ảnh; gửi lại; không có đơn thì không báo mưa.
- `admin-app/qa/rain-photos.cjs`: ảnh có xác thực trong lịch sử và thông báo; phóng to; hết hạn; lỗi tải/thử lại; đóng ảnh đang mở khi hết hạn.
- Build production admin/driver; hồi quy chụp ảnh hoàn thành đơn và tính phí. Các kiểm thử trình duyệt dùng API/camera giả lập, không gửi báo mưa thật.
