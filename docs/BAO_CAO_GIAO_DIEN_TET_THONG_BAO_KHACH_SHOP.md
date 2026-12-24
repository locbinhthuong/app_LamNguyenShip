# Giao diện Tết và thông báo khách hàng/cửa hàng

## Thay đổi đã thực hiện

- Trang chủ bỏ chuông trên cùng, khung avatar/tên khách và thẻ Xuân an khang riêng. Giữ vị trí, khôi phục địa chỉ shop, xác minh tài khoản, dịch vụ, đơn đang chạy và banner do admin quản lý.
- Dùng ảnh Tết hiện có làm nền chung: đỏ trầm, kem, vàng mai; các khung nội dung giữ độ tương phản. Hoa mai rơi nhẹ, không chặn thao tác, tắt theo chế độ giảm chuyển động và tạm dừng khi trang ẩn.
- Áp dụng cho cả khách/cửa hàng: trang chủ, đặt dịch vụ, đơn hàng, AloFood, thực đơn, tài khoản, thống kê, đăng nhập/đăng ký. Giữ màn chờ Tết hiện có.
- Tab Thông báo có khung lịch sử thay đổi đơn, bên dưới là khung Tin tức & khuyến mãi, sau đó thông tin hệ thống. Có ảnh/video, nội dung đầy đủ, liên kết đúng đơn, phân trang lịch sử và trạng thái tải/lỗi.
- Chấm báo tin mới trên tab dựa trên thời điểm đã xem của tài khoản trên thiết bị.

## Realtime và dữ liệu đơn

- Backend ghi sự kiện cho tạo đơn, thay đổi trạng thái, tài xế, phí/bên trả phí, địa chỉ, liên hệ, ghi chú, hàng hóa/món ăn, lịch hẹn, các điểm giao, đánh giá và tiến độ trễ. Xóa đơn có thông báo riêng.
- Người đặt và shop AloFood liên quan nhận sự kiện qua nhóm Socket.IO hợp nhất; không gửi danh sách người nhận hoặc ghi chú điều phối nội bộ trong thông báo.
- Mỗi thay đổi được ghi cùng đơn vào outbox ẩn, chuyển sang collection `customerordernotifications`, và gửi realtime. Worker thử lại mỗi 30 giây khi có lỗi tạm thời; định danh sự kiện chống ghi/gửi trùng. Không dùng TTL cho lịch sử đơn.
- Feed yêu cầu đăng nhập, lọc người nhận trên server, 30 sự kiện/trang. Client tải bù khi kết nối lại/trở về app và làm mới dự phòng 30 giây.
- Đơn có trước bản cập nhật không bị tạo lịch sử giả: nếu chưa có sự kiện, tab hiển thị trạng thái hiện tại của các đơn gần đây. Lịch sử thay đổi mới bắt đầu được ghi khi backend này được triển khai.
- Không đổi công thức phí/COD, xác nhận nhận đơn, điều kiện hoàn thành, ảnh giao hàng, ảnh mưa, thực đơn hay luồng đặt dịch vụ.

## Tin tức/khuyến mãi 3 ngày

- Chỉ `NEWS` và `PROMO`: hết hạn đúng 72 giờ kể từ `createdAt`. Sửa nội dung không gia hạn bài cũ.
- API loại bài quá hạn ngay; client cũng tự loại khi hết hạn trong lúc đang mở trang.
- Worker chạy khi khởi động backend và mỗi phút, xóa bản ghi quá hạn và dọn ảnh/video upload không còn được bài khác dùng. Bản tin cũ quá 3 ngày cũng được dọn khi triển khai.
- Queue `announcementmediacleanups` lưu việc dọn file để thử lại nếu file tạm khóa hoặc tiến trình khởi động lại. Chỉ dọn file media cục bộ hợp lệ, không xóa URL bên ngoài, đường dẫn vượt thư mục hay file dùng chung.
- `BANNER`, thông báo hệ thống, điều khoản, hỗ trợ và mã thanh toán không chịu hạn này.
- Admin tạo/sửa/ẩn/xóa bản tin phát sự kiện invalidation; app đang mở đọc lại bản mới. Khi mất socket, app làm mới định kỳ và khi kết nối lại.

## Kiểm chứng

- Build production frontend thành công. Còn cảnh báo có sẵn về dữ liệu Browserslist và bundle lớn.
- 24 tuyến màn hình không lỗi JavaScript hoặc tràn ngang ở 390px; đã xem ảnh các trang đại diện sau đổi nền.
- 15 luồng trình duyệt: đặt giao hàng cả hai bên trả phí, xe, mua hộ, điều phối, chọn vị trí, AloFood, giỏ hàng/thanh toán, cửa hàng, thực đơn, nhận đơn, chặn khách chưa đăng nhập; kiểm tra 320/440/1280px.
- 3 nhóm kiểm thử thông báo mới: khách, cửa hàng và hiệu ứng/giảm chuyển động trên màn hình nhỏ.
- Backend kiểm thử MongoDB tạm + socket thật: vòng đời đơn, tách người nhận, không trùng, không lộ metadata, lỗi lưu thông báo/khôi phục, truy cập/phân trang, CRUD bản tin, hết hạn và file bị khóa.
- Bộ hồi quy phí đơn, ảnh hoàn thành, phí mưa và xác minh tài khoản đều qua. Không dùng dữ liệu production để kiểm thử.

## Phạm vi triển khai

Bản này có cả frontend và backend. Chỉ build frontend trên VPS sẽ chưa có API lịch sử và tác vụ tự dọn mới. Cần cập nhật mã backend và khởi động lại tiến trình API khi triển khai web. Không thêm dependency, không đổi phiên bản native, không chạy GitHub Actions/TestFlight/App Store trong lượt này. Triển khai web bằng script dưới đây; việc chạy trên VPS do người vận hành thực hiện.


Lệnh VPS (chạy tại terminal đã đăng nhập, không cần `set -e`):

```bash
cd /opt/app_LamNguyenShip &&
git pull --ff-only origin master &&
bash scripts/update-customer-web.sh
```

Script nhận diện PM2 theo đường dẫn chính xác `backend/server.js`, build frontend
vào thư mục tạm, sao lưu `frontend/dist`, cài dependency backend, restart các
process API khớp đường dẫn và kiểm tra health. Sau đó chép tài nguyên mới, thay
`index.html` cuối cùng; giữ asset cũ phục vụ những tab đang mở. Không build hoặc
phát hành Android/iOS; không build admin/driver. Nếu không nhận diện được PM2,
script dừng trước khi cài/build và cần kiểm tra trình quản lý tiến trình thực tế.
