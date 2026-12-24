# Đồng bộ giao diện khách hàng và cửa hàng

## Phạm vi bàn giao

Bản web trong `frontend` đã được đồng bộ theo 8 file HTML người dùng cung cấp. Chỉ thay đổi lớp trình bày: bố cục, màu sắc, khoảng cách, chữ, thẻ, thanh điều hướng và màn khởi động. Giữ các màn hình và nghiệp vụ hiện có.

Theo yêu cầu mới nhất: **commit/push mã nguồn để người dùng cập nhật và test web trên VPS; không chạy GitHub Action khách hàng/cửa hàng và không phát hành TestFlight/App Store.** Người dùng cập nhật riêng `frontend` bằng `git pull` và build web. Commit dùng `[skip ci]` để không kích hoạt workflow tự động khi push.

Bản preview tại máy phát triển: **http://127.0.0.1:5178/**. URL localhost chỉ truy cập trên máy đang chạy preview. Preview dùng cấu hình API hiện tại của app; bộ kiểm thử tự động dùng tài khoản/đơn giả lập và chặn các API thật.

## Các thay đổi và chức năng được giữ

| Nhóm màn hình | Thay đổi giao diện | Chức năng giữ nguyên |
|---|---|---|
| Trang chủ khách hàng | Thanh vị trí và thông báo gọn; tên/ảnh/SĐT trong một hàng; 2 dịch vụ lớn + 3 dịch vụ nhỏ; banner Tết | Định vị, chọn địa chỉ, xác minh tài khoản, mở dịch vụ, theo dõi đơn đang chạy, banner/tin tức/khuyến mãi do admin cung cấp |
| Giao hàng nhanh | Bản đồ trong thẻ có viền; ô địa chỉ phía dưới bản đồ; COD và phụ thu cùng hàng; nút tạo đơn cam nâu | Bản đồ/vệ tinh, chọn tọa độ, dự tính cước, người trả ship, COD, phụ thu, thông tin người nhận, ghi chú và payload tạo đơn |
| Đặt xe | Các loại dịch vụ thành hàng chọn rõ ràng; thống nhất thẻ địa chỉ và nút thao tác | Gọi xe ôm, lái hộ xe máy/ôtô, loại xe khách mang, điểm đón/đến, cước và số liên hệ |
| Mua hộ | Thẻ địa điểm, ghi chú và cước theo cùng hệ thống giao diện | Nội dung mua hộ, điểm mua/giao, SĐT và phí mua hộ đang có |
| Điều phối/hỗ trợ | Thẻ hỗ trợ, nút gọi/Zalo và các biểu mẫu cùng màu và khoảng cách | Gặp trực tiếp, nạp tiền, rút tiền, ngân hàng, số tiền, địa chỉ và liên hệ tổng đài |
| Chọn vị trí | Tiêu đề, ô tìm kiếm, nền và nút xác nhận đồng bộ; giữ vùng bản đồ lớn | GPS, tìm kiếm/gợi ý, lịch sử tìm kiếm, ghim/di chuyển bản đồ, vệ tinh, xác nhận tọa độ |
| AloFood | Tiêu đề trắng, tìm kiếm nền xanh nhạt, chip danh mục, quán dạng hàng gọn; giỏ hàng/thanh toán sát trên thanh điều hướng | Tìm quán, lọc danh mục, món phổ biến, thực đơn, thêm/bớt món, ghi chú, đánh giá, hẹn giờ và đặt món |
| Thông báo | Tiêu đề, thẻ nội dung, chữ và đường viền theo mẫu | Thông báo admin, thông báo đơn, ảnh/video đính kèm và mở chi tiết đơn |
| Đơn hàng/lịch sử/chi tiết | Thống nhất thẻ, tiêu đề, biểu mẫu, nhãn và màu thao tác | Danh sách, trạng thái, theo dõi bản đồ, thông tin tài xế, liên hệ, chi tiết tiền, hủy/xác nhận/đánh giá theo điều kiện cũ |
| Tài khoản khách hàng | Bỏ phần đầu nền xanh lớn; tên/ảnh/SĐT và danh sách cài đặt gọn | Sửa hồ sơ/ảnh, điều khoản, bảo mật, hỗ trợ, chuyển chế độ, đăng xuất và yêu cầu xóa tài khoản |
| Trang chủ/cài đặt cửa hàng | Dùng cùng giao diện với khách hàng; giữ đủ 6 tab; dịch vụ cửa hàng theo lưới gọn | Thực đơn, giao hàng, lấy hàng, đơn ghép, xác minh, chọn/khôi phục địa chỉ gốc, thông tin và trạng thái mở cửa |
| Quản lý món/đơn khách đặt | Thẻ trắng có viền; nút chính cam nâu; hộp thoại cùng kiểu | Thêm/sửa/xóa món, ảnh, danh mục, giá, còn/hết món, nhận/từ chối/bàn giao đơn |
| Thống kê/hoạt động cửa hàng | Thẻ số liệu trắng, màu ngữ nghĩa rõ; các tab/bộ lọc cùng kiểu | Bộ lọc ngày/tuần/tháng, giao hàng/AloFood, doanh thu, COD, tiền ship, số đơn, biểu đồ và xem chi tiết |
| Đăng nhập/đăng ký/hộp thoại | Đồng bộ màu, viền, cỡ chữ và độ bo góc | Xác thực, đăng ký, phân quyền, xác minh, buộc cập nhật và các biểu mẫu hiện hữu |
| Màn chờ | Nền Tết, logo AloShipp khách hàng, hoa mai rơi, chỉ báo đang mở và hỗ trợ giảm chuyển động | Khởi động app, kiểm tra phiên bản và điều hướng sau khởi động; nút thử lại khi bundle không tải được |

Các mẫu có dữ liệu demo và một số chức năng chưa có trong app hiện tại. Không đưa thêm số tài xế, giá demo, mã giảm giá, địa chỉ lưu sẵn hoặc hội thoại hỗ trợ giả vào sản phẩm. Giữ dữ liệu và chức năng thực tế.

## Phần mã chính

- `frontend/src/ui-theme.css`, `frontend/tailwind.config.js`: hệ màu, kiểu thẻ/điều khiển và bố cục responsive dùng chung.
- `frontend/src/components/AppShell.jsx`: shell và điều hướng chung; khách hàng 4 tab, cửa hàng 6 tab. Các callback xác thực/điều hướng vẫn ở layout cũ.
- `HomeIdentity.jsx`, `TetBanner.jsx`: phần nhận diện trang chủ và banner Tết.
- Các page/form giữ nguyên điều kiện nghiệp vụ, state và callback; thay class và markup trình bày.
- `frontend/index.html`, `frontend/src/splash.css`, phần startup trong `App.jsx`: màn chờ trước khi React sẵn sàng.
- Tài nguyên launch Android/iOS đã chuẩn bị trong mã nguồn để đồng bộ về sau; **chưa build/phát hành native** theo yêu cầu chỉ test web.

## Kiểm chứng

- Production build `npm --prefix frontend run build`: thành công. Còn cảnh báo Browserslist cũ và bundle JS lớn; không phải lỗi build.
- 24 tuyến màn hình: mở bằng Chrome, không phát sinh lỗi JavaScript, không tràn ngang trang và không tràn ô nhập/nút đang hiển thị trong các dữ liệu kiểm thử.
- 15 kịch bản tương tác/responsive: đạt. Gồm 2 chế độ trả ship, COD/phụ thu, loại xe, mua hộ, nạp tiền điều phối, chọn địa chỉ, tìm quán, giỏ hàng/checkout, điều hướng shop, thêm món, nhận đơn shop, đăng nhập guest và chiều rộng 320/440/1280px.
- 4 kịch bản splash: đạt ở màn nhỏ, dọc, ngang và reduced-motion; hoa chuyển động và chuyển sang trang chủ đúng.
- Đối chiếu 36 file JSX với revision trước thay đổi: các binding biểu mẫu không đổi. Mã không thuộc phần render giữ nguyên, ngoại trừ vòng đời màn chờ, tên tab hiển thị và padding bản đồ để phù hợp vị trí ô địa chỉ mới.
- Không thay API/service, auth/socket hook, utilities nghiệp vụ hoặc logic `orderSettlement`.
- Ảnh bản đồ thật đã tải thành công HTTP 200; các tile đang hiển thị có kích thước tự nhiên 256px. Nguồn bản đồ giữ nguyên.
- XML launch Android/iOS và tham chiếu tài nguyên hợp lệ. Chưa xác nhận trên máy Android/iOS native vì chưa chạy Action.
- `git diff --check -- frontend`: đạt.

Các kịch bản kiểm thử dùng dữ liệu giả lập, không thay thế việc người dùng kiểm tra lại bằng tài khoản thực trên bản web trước khi yêu cầu phát hành.

Ảnh kiểm thử nằm trong `frontend/qa/screenshots/customer-refresh/`; hướng dẫn chạy lại tại `frontend/qa/README.md`.
