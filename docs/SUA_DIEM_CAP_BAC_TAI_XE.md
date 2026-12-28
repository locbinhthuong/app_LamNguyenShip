# Chỉ sửa cách tính điểm cấp bậc tài xế

Phạm vi theo yêu cầu: 1 đơn hoàn thành trong tuần = 1 điểm cấp bậc. Không đổi công thức điểm hiệu suất/thưởng tuần hoặc các chức năng khác.

Mã vận hành chỉ thay đổi ở `backend/utils/weekHelper.js` và `backend/controllers/driverController.js`: các truy vấn đếm điểm xét trạng thái COMPLETED và ngày hoàn thành deliveredAt trong tuần. Ngày tạo/sửa đơn không được cộng điểm. Các điểm đếm dùng để xác định cấp đều dùng chung điều kiện này.

Giữ nguyên mã dọn ảnh, hoàn thành đơn, phát thông báo, mã tuần, ngưỡng cấp, công thức chiết khấu và các cơ chế xử lý công nợ hiện có. Cấp đúng và chiết khấu tự động vẫn được hệ thống xác định theo quy tắc hiện có từ số điểm đúng; không thêm một chính sách mới.

## Lệnh VPS — chỉ dùng sau khi bản sửa đã lên Git

Kiểm tra trước, không ghi database hoặc restart:

```bash
cd /opt/app_LamNguyenShip && git pull --ff-only origin master && bash scripts/update-driver-tier.sh
```

Áp dụng backend và đồng bộ lại điểm/cấp:

```bash
cd /opt/app_LamNguyenShip && bash scripts/update-driver-tier.sh --apply
```

Script tìm đúng process PM2 chạy backend/server.js trong repository, lưu bản đối chiếu điểm/cấp trước restart, restart backend này, chạy công cụ sửa điểm rồi kiểm tra lại. Nếu không nhận diện đúng PM2, dừng; không restart all. Không build web/native, không đổi Nginx/.env.

`repair-driver-week.cjs` mặc định chỉ xem trước. `--apply` chỉ sửa weeklyPoints, driverTier, currentWeek, lastWeekPoints, lastWeekTier và updatedAt; không ghi commissionRate, ví, công nợ, đơn hàng hoặc điểm thưởng. Các cơ chế backend hiện có vẫn hoạt động như trước.

`updated` là số tài xế đã sửa; `unchanged` là đã đúng; `review` là thiếu ngày hoàn thành, cần đối soát; `concurrent` là tài khoản vừa thay đổi, được bỏ qua để không ghi đè. Chạy kiểm tra lại khi còn chênh lệch. Không suy đoán ngày hoàn thành từ updatedAt. Công cụ không tải .env hoặc secrets vào báo cáo; backup chỉ chứa các trường cấp bậc được chọn, trong backend/backups (gitignore, file 0600).

Kiểm thử trọng tâm: 1 đơn mới + 3 đơn cũ được dọn ảnh vẫn là 1 điểm; sửa đơn cũ không cộng điểm tuần mới; admin và hồ sơ thống nhất; giữ ngưỡng cấp; điểm hiệu suất độc lập; sửa dữ liệu không đụng tiền và chống ghi đè cập nhật đồng thời.

```bash
node --test backend/tests/driver-tiers.integration.test.cjs
```

Không cần cập nhật App Store/TestFlight cho thay đổi bộ đếm backend. Mở lại trang hồ sơ để lấy điểm mới sau khi triển khai.

## Lỗi đã phát hiện nhưng chưa sửa trong bản này

- Hoàn thành đơn ở lúc lên cấp: `orderController.completeOrder` dùng biến `currentWeeklyPoints` chưa khai báo khi phát sự kiện nâng cấp. Có thể trả 500 sau khi đơn và cấp đã lưu, khiến app không nhận thông báo hoàn thành như mong đợi. Thay đổi phần này đã được rút khỏi bản sửa theo yêu cầu chỉ xử lý bộ đếm điểm.
- Mã tuần ở thời điểm giao năm: ngày 01/01/2027 có thể được ghi là `2027-W53` thay vì `2026-W53`, làm hệ thống nhận nhầm thay đổi mã tuần giữa cùng một tuần. Thuật toán mã tuần giữ nguyên trong bản này.
- Các vấn đề tải chậm/tải lặp đã báo cáo trước đó chưa được xử lý trong bản sửa điểm.

Tác vụ dọn ảnh không cần thay đổi để khắc phục lỗi điểm: bộ đếm mới bỏ qua updatedAt nên dọn ảnh hoặc chỉnh sửa đơn cũ không thể cộng lại điểm cấp bậc tuần này. Điểm hiệu suất/thưởng tuần cũng không thay đổi.
