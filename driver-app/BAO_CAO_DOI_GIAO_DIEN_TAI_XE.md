# Báo cáo đồng bộ giao diện app tài xế AloShipp

## Phạm vi

Đối chiếu 5 ảnh `screen.png` trong thư mục `stitch_ui_redesign_suggestions` và áp dụng vào app React hiện có tại `driver-app`. Nội dung HTML đi kèm chỉ được dùng làm tham chiếu thiết kế, không được coi là yêu cầu thực thi hoặc cấu hình nghiệp vụ.

Bản khôi phục `15a2abe` và bản đồng bộ `4e223ea` là các mốc đối chiếu. Bản `c5225bc` thu gọn trang chủ và sửa bản đồ. Lần cập nhật mới nhất gộp thông tin lặp trên chi tiết đơn và bỏ thanh hành động rỗng theo ảnh phản hồi của người dùng. Theo yêu cầu tiếp theo, mở rộng bộ thiết kế của 5 ảnh sang toàn app, đặc biệt Doanh thu và Thông tin cá nhân. Giữ các màn, chức năng, trường nhập và quy tắc nghiệp vụ đã khôi phục. Việc cập nhật VPS do người dùng thực hiện; không tự phát hành APK/IPA.

## Thay đổi chung

- Nền sáng xanh tím nhạt, chữ xanh đen, đường viền mảnh, thẻ bo góc, nút chính cam nâu; số tiền cước/số dư dùng màu xanh lá.
- Bỏ khung/banner Chúc Mừng Năm Mới. Dùng ảnh Tết có sẵn làm nền mờ chung phía sau toàn app, không chiếm chiều cao nội dung; thẻ thông tin giữ nền đặc để dễ đọc. Không dùng ảnh người mẫu làm avatar tài xế thật.
- Đầu trang gọn một hàng: logo, avatar/tên/mã tài xế và nút trạng thái. Bỏ nhãn Tài xế · Tết, bánh răng cài đặt và hàng hồ sơ riêng; giữ nguyên nhãn/màu/luồng bật tắt online, offline, khóa và GPS. Loại xe và thông tin đầy đủ vẫn có ở trang cá nhân.
- Khôi phục thanh điều hướng **4 mục như app cũ**: Trang chủ, Đơn của tôi, Thống kê, Thông tin cá nhân. Mục Thống kê mở mặc định vào doanh thu; từ tab Tài Khoản mở giao diện Điểm thưởng theo mẫu. Hồ sơ mở từ thanh điều hướng hoặc chạm avatar/tên tài xế.
- Có trạng thái tải dữ liệu, không có đơn, lỗi tải lịch sử/điểm thưởng, khóa nút khi đang gửi; hỗ trợ màn hình nhỏ và vùng an toàn thanh điều hướng.

## 1. Trang chủ / đơn treo

**Giao diện:** đầu trang gọn một hàng. Hai ô đã hoàn thành và thu nhập hôm nay thu nhỏ; cột Lịch ca/Báo mưa nằm cùng hàng, hai nút xếp dọc. Giữ ba tab Chờ nhận, Đang giao, Lịch sử và thẻ tạm nghỉ. Vùng đơn/bản đồ cao hơn 500 px ở viewport 390 × 844, không bị banner chiếm chỗ.

**Chức năng:**

- Bật/tắt nhận đơn, hiển thị trạng thái GPS, giữ kiểm tra tài khoản chưa duyệt và khóa tạm do không hoạt động.
- Xem đơn treo ở danh sách hoặc bản đồ; xem chi tiết và nhận đơn theo cơ chế đếm ngược/xác nhận hiện có.
- Xác nhận lấy hàng, hoàn thành đơn đang giao; sau hoàn thành chuyển tới màn xác nhận mới.
- Xem nhanh lịch sử và mở toàn bộ lịch sử.
- Mở lịch ca, báo mưa, xem phụ phí mưa; giữ sự kiện cập nhật đơn thời gian thực.
- Chạm ô thu nhập để mở phần Thu nhập & bù điểm; chạm ô hoàn thành để mở lịch sử.

## 2. Chi tiết đơn hàng

**Giao diện:** một khối chi phí và thanh toán ở trên gồm phí/COD hoặc giá trị hàng theo dịch vụ, phụ phí, thưởng và tiền ứng/thu khách. Thẻ điểm lấy/giao có số điện thoại hiện ngay trong nút gọi và nút chỉ đường. Ghi chú chung chỉ hiện một lần trong thông tin chuyến; không dựng thẻ thông tin chuyến trống. Thanh hành động và điều hướng xếp liền nhau, chỉ dựng thanh hành động khi có nút hợp lệ; đơn hoàn thành/đã hủy không còn dải trắng rỗng.

**Chức năng:**

- Làm mới đơn, quay lại màn trước, gọi điểm lấy/khách/số phụ, mở Google Maps theo tọa độ hợp lệ hoặc địa chỉ.
- Nhận đơn, đã lấy hàng/đón khách/mua hàng, hoàn thành chuyến theo loại dịch vụ và quyền sở hữu đơn hiện có.
- Giữ nội dung hàng hóa, AloFood, đặt xe, mua hộ, điều phối, đơn ghép, người trả phí, phí phụ, ghi chú, nhắc nhở điều phối, hẹn giờ và dòng thời gian.
- Giữ cảnh báo trễ lấy/giao, tắt chuông và ghi lý do giao trễ.
- Với đơn ghép: hiển thị các điểm giao, số liên hệ, COD, phí, tiền ứng/nhận từ shop và số tiền khách cần trả riêng từng điểm.
- Với đơn hoàn thành: mở lại màn xác nhận hoàn thành.
- Giữ thanh tiến trình nhận / lấy / hoàn thành và tên phân loại đặt xe / lái hộ / điều phối. Gộp khung LIÊN HỆ GIAO NHẬN vào các thẻ điểm lấy/giao để mỗi số liên hệ không bị lặp; giữ số phụ và liên hệ khách điều phối nếu khác số điểm lấy.
- Khôi phục thông tin người trả phí và phụ phí cồng kềnh trong thẻ lịch sử.

## 3. Màn hoàn thành đơn hàng

**Giao diện:** dấu tích xanh, thông báo giao thành công, người nhận/địa chỉ/thời gian, phần bàn giao COD, bảng cước và tiền thưởng, hai nút về Trang chủ và xem lại chi tiết.

**Chức năng:**

- Hiển thị sau khi API xác nhận hoàn thành từ trang chủ hoặc chi tiết.
- Đọc số tiền COD, cước/phụ thu, thưởng điều phối `adminBonus`, thưởng mốc `kpiBonus` từ đơn thật.
- Tách rõ **tiền thưởng cộng vào ví = adminBonus + kpiBonus**. Không cộng toàn bộ cước vào ví vì backend đang đối soát cước/chiết khấu riêng.
- Khi mở màn hoàn thành, cuộn về đầu trang; không giữ vị trí cuộn của chi tiết.

## 4. Điểm thưởng / ví tài xế

**Giao diện:** trang **Thống kê doanh thu** vẫn là mặc định. Dùng đầu trang chung, hai tab Doanh thu / Tài khoản, số tiền hôm nay màu xanh lá, biểu đồ cột cam, thẻ số liệu nền sáng. Giữ thống kê tuần/tháng/tổng, điểm trừ cần bù và lịch sử đối soát. Tab Tài khoản giữ thẻ số dư, tiến độ mốc đơn và biến động ví; bỏ ảnh banner trang ví vì đã có nền Tết toàn app. Form đổi điểm, hộp thoại PayOS/QR dùng cùng màu, viền, bo góc và nút cam; hỗ trợ cuộn trên màn hình thấp.

**Chức năng:**

- Số dư khả dụng và khoản đang chờ duyệt lấy từ API ví.
- Tổng điểm cộng hôm nay được tính từ giao dịch cộng thành công trong ngày theo giờ Việt Nam.
- Yêu cầu rút tiền nhập số tiền, ngân hàng, số tài khoản, tên người nhận; kiểm tra tối thiểu 50.000 đ và không vượt số dư khả dụng; chặn gửi lặp khi đang xử lý.
- Phân biệt giao dịch cộng, rút thành công, đang chờ, bị từ chối; làm mới ví và nhận sự kiện cập nhật.
- Hiển thị đúng chính sách KPI hiện có trong backend: đơn thứ 17–24 thưởng 1.000 đ/đơn; từ đơn thứ 25 thưởng 2.000 đ/đơn.
- Giữ biểu đồ/thống kê thu nhập, các ngày cần bù điểm, lịch sử đối soát, PayOS và phương án QR thủ công hiện có.

## 5. Đơn của tôi / lịch sử đơn

**Giao diện:** khôi phục nguyên phần biểu đồ Hoạt Động 7 Ngày Qua và số đơn Hôm Nay / Tuần Này / Tháng Này / Năm Nay ở đầu trang. Danh sách bên dưới dùng thẻ theo mẫu, giữ Tất cả và bổ sung các nhóm Đang giao / Chờ nhận / Lịch sử. Mặc định nhóm Lịch sử.

**Chức năng:**

- Đang giao gồm đã nhận, đã lấy và đang giao; Chờ nhận lấy danh sách khả dụng khi tài xế online; Lịch sử gồm hoàn thành và đã hủy.
- Tìm theo mã đơn, tên khách/người nhận, địa chỉ; lọc lịch sử tất cả/hoàn thành/đã hủy.
- Xem mã, nguồn, loại dịch vụ, trạng thái, địa chỉ lấy/giao, cước, COD và thời gian.
- Mở chi tiết và quay lại đúng tab; tải thêm từng 20 thẻ khi danh sách dài; làm mới và cập nhật khi có sự kiện đơn.
- Không bỏ thống kê đơn: số liệu ưu tiên API doanh thu, dự phòng tính từ danh sách đơn như bản cũ. Có bộ lọc Tất cả để xem toàn bộ đơn của tài xế.

## Sửa lỗi bản đồ trắng

- Tái hiện được lỗi `ReferenceError: orderCooldowns is not defined` khi chuyển sang Bản đồ; lỗi làm React bỏ toàn bộ nội dung trong `#root`.
- Bỏ tham chiếu biến chưa khai báo. Danh sách và thẻ đơn trên bản đồ dùng chung hàm/hook đếm thời gian đọc đơn 10 giây, giữ ngoại lệ đơn ưu tiên như trước.
- Kiểm tra tọa độ hữu hạn, đúng phạm vi; đơn thiếu/sai tọa độ vẫn xem được ở danh sách, có thông báo trên bản đồ.
- Cụm điểm lấy lấy dữ liệu mới khi đơn cập nhật hoặc được nhận; giữ chuyển từng đơn, chi tiết, nhận đơn, làm mới và về vị trí tài xế.
- Marker tài xế không chặn thao tác chạm điểm lấy trùng vị trí. Dọn marker/observer khi đóng mở bản đồ.
- Có thông báo và nút thử lại khi không tải được nền bản đồ; vẫn quay lại danh sách được.
- Đã kiểm tra ảnh nền Google thực qua mạng, vị trí tài xế, marker điểm lấy và mở thẻ đơn. Dữ liệu đơn/tài xế dùng fixture; không nhận đơn sản xuất.

## Những chi tiết mẫu chưa có nghiệp vụ tương ứng

- **Ảnh bàn giao / chụp lại:** backend chưa có trường và API lưu ảnh bàn giao, nên chưa thêm nút chụp giả hoặc dòng “đã chụp ảnh”.
- **“Đã thu đủ tiền mặt”:** backend chưa lưu xác nhận COD riêng. Màn hoàn thành hiển thị COD theo đơn, không tự khẳng định đã thu đủ.
- **Thưởng Tết +20%, cước gấp 2–3, mốc 5/8/12 đơn với số tiền 50.000/150.000/300.000:** đây là nội dung minh họa. Không thay đổi chính sách thưởng của hệ thống theo các số này.
- **Khoảng cách và thời gian dự kiến:** không chép số 3,2 km / 12 phút từ ảnh vào đơn không có dữ liệu tương ứng.

## 6. Thông tin cá nhân, cấp bậc và sửa hồ sơ

**Giao diện:** dùng đầu trang và thanh điều hướng chung, thẻ hồ sơ nền sáng; chuyển thẻ cấp bậc gradient sang thẻ trắng, tiến trình cam. Giữ huy chương, tên cấp và dấu cấp hiện tại để phân biệt các cấp. Đồng bộ nút chỉnh sửa, biểu mẫu, điều khoản, hỗ trợ và xác nhận.

**Chức năng giữ lại:**

- Xem tên, mã tài xế, ảnh đại diện, điện thoại, phương tiện và biển số.
- Sửa tên, ảnh, phương tiện, biển số, CCCD, GPLX, mật khẩu; số điện thoại vẫn khóa sửa. Giữ kiểm tra định dạng/kích thước ảnh và luồng upload/cập nhật hồ sơ.
- Cấp bậc hiện tại, chiết khấu riêng do admin đặt, số đơn/điểm tuần, đếm ngược, mục tiêu cấp tiếp theo, tiến độ, thành tích tuần trước, bảng 3 cấp và quy tắc reset.
- Điều khoản, chính sách bảo mật, hỗ trợ/liên hệ, nội dung ảnh/video từ API.
- Đăng xuất và yêu cầu xóa tài khoản với xác nhận riêng.

## 7. Các màn và thành phần dùng chung

- Đăng nhập/đăng ký: nền sáng, thẻ viền nhẹ, nút cam, trường nhập đồng bộ; giữ đăng nhập mật khẩu/Zalo, quy tắc ẩn Zalo trên iOS và toàn bộ trường đăng ký.
- Lịch ca, bản đồ, hộp thoại hồ sơ, đơn gần nhất, cảnh báo không hoạt động, cập nhật bắt buộc, thông báo và xác nhận: đồng bộ màu chủ đạo, màu chữ, nền, bo góc và bóng nhẹ. Giữ màu trạng thái thành công/cảnh báo/nguy hiểm, thông tin bản đồ và các thao tác.
- Trang chính sách bảo mật: đồng bộ chữ/màu/khung, có vùng cuộn để đọc tới mục hỗ trợ; nội dung chính sách giữ nguyên.
- Bộ màu Tailwind `brand` / `surface` và biến CSS dùng chung giúp tránh quay lại hai kiểu giao diện. Trạng thái online xanh, offline xanh đen, khóa/huỷ đỏ vẫn phân biệt.
- Không thay đổi endpoint, dữ liệu gửi, cách tính phí/thưởng/chiết khấu, quyền nhận đơn hoặc các route. Giữ đủ 4 mục điều hướng.

## Kiểm chứng

- `npm run build`: thành công; có cảnh báo cơ sở dữ liệu Browserslist cũ, không chặn build.
- Kiểm thử Chromium trên bản build thật với API giả lập, không đăng nhập tài khoản thật và không gửi thay đổi tới hệ thống sản xuất.
- Kiểm tra các chiều rộng 320, 390, 440, 768 px; nhận đơn, lấy hàng, hoàn thành từ hai điểm vào; trạng thái ví và yêu cầu rút; lịch sử/tìm/lọc; liên kết gọi và bản đồ; đối soát đơn ghép; trạng thái lỗi API; vị trí nút hành động và cuộn màn hoàn thành.
- Kiểm tra hồi quy: 4 mục điều hướng, vào hồ sơ/cấp bậc và form sửa hồ sơ, mở lịch ca, biểu đồ và 4 số đếm đơn, bộ lọc Tất cả, doanh thu mặc định, số điện thoại trong thẻ địa chỉ và tiến trình giao hàng.
- So với `15a2abe`, các thay đổi tập trung vào trình bày: class/style, phần đầu trang và điều hướng dùng chung. Các hàm xử lý nghiệp vụ được giữ nguyên. Kiểm thử thêm việc lưu hồ sơ và dữ liệu gửi, đầy đủ trường sửa/đăng ký, điều khoản/hỗ trợ, hủy đăng xuất/xóa tài khoản, PayOS lỗi chuyển sang phương án thủ công, gửi yêu cầu bù điểm đúng ngày/số tiền, và cuộn chính sách bảo mật.
- Kiểm thử riêng việc gộp chi tiết: mỗi số gọi/phí/COD/ghi chú hiển thị một lần, giữ số phụ; tiền shop trả phí và trường hợp nhận tiền ngược từ shop; AloFood, mua hộ, đặt xe, giao dịch điều phối, phụ phí cồng kềnh/phụ thu; thanh hành động sát điều hướng và không xuất hiện với đơn hoàn thành/hủy.
- Chưa kiểm chứng camera, GPS nền, cuộc gọi, mở ứng dụng Google Maps bên ngoài, PayOS hoặc thanh toán thật trên thiết bị Android/iOS. Các tích hợp này giữ cơ chế hiện có.

Kết quả máy chạy lưu ở [qa/redesign-results.json](qa/redesign-results.json). Kiểm tra tải nền bản đồ thực nằm ở [qa/map-network-results.json](qa/map-network-results.json). Ảnh kiểm thử nằm trong [qa/screenshots](qa/screenshots), sử dụng dữ liệu giả lập, không phải đơn hoặc số dư thực.

| Màn hình | Ảnh kiểm thử |
|---|---|
| Trang chủ tạm nghỉ | [Xem ảnh](qa/screenshots/01-home-offline.png) |
| Trang chủ đơn treo | [Xem ảnh](qa/screenshots/01-home-online.png) |
| Chi tiết đơn | [Xem ảnh](qa/screenshots/02-order-detail.png) |
| Hoàn thành đơn | [Xem ảnh](qa/screenshots/03-order-completed.png) |
| Điểm thưởng | [Xem ảnh](qa/screenshots/04-rewards.png) |
| Lịch sử đơn | [Xem ảnh](qa/screenshots/05-order-history.png) |
| Đơn đang giao | [Xem ảnh](qa/screenshots/05-active-orders.png) |
| Thống kê đơn được khôi phục | [Xem ảnh](qa/screenshots/05-order-statistics-restored.png) |
| Thông tin cá nhân | [Xem ảnh](qa/screenshots/06-profile-restored.png) |
| Thống kê doanh thu | [Xem ảnh](qa/screenshots/07-revenue-restored.png) |
| Sửa hồ sơ | [Xem ảnh](qa/screenshots/08-profile-edit.png) |
| Lịch ca | [Xem ảnh](qa/screenshots/09-weekly-schedule.png) |
| Thanh toán công nợ | [Xem ảnh](qa/screenshots/10-debt-payment.png) |
| Đổi điểm | [Xem ảnh](qa/screenshots/11-withdraw-form.png) |
| Đăng nhập | [Xem ảnh](qa/screenshots/12-login.png) |
| Đăng ký | [Xem ảnh](qa/screenshots/13-register.png) |
| Cấp bậc ở màn hình 320 px | [Xem ảnh](qa/screenshots/14-profile-tier-320.png) |
| Trang chủ thu gọn | [Xem ảnh](qa/screenshots/15-home-compact.png) |
| Bản đồ với nền Google thực | [Xem ảnh](qa/screenshots/16-map-live-tiles.png) |
| Thẻ đơn trên bản đồ | [Xem ảnh](qa/screenshots/17-map-order.png) |
| Chi tiết đơn hoàn thành đã gộp | [Xem ảnh](qa/screenshots/19-detail-completed-compact.png) |
| Cuối trang chi tiết, không có thanh trắng | [Xem ảnh](qa/screenshots/20-detail-completed-bottom.png) |

## Các thành phần chính

- `src/components/DriverShell.jsx`: đầu trang gọn, điều hướng và thẻ tạm nghỉ.
- `src/components/DriverOrderSummary.jsx`: thẻ danh sách đơn/lịch sử.
- `src/components/OrderStatistics.jsx`: khôi phục biểu đồ 7 ngày và thống kê ngày/tuần/tháng/năm từ bản cũ.
- `src/components/OrderPaymentSummary.jsx`: hiển thị chi phí, phụ phí, thưởng và số tiền cần ứng/thu một lần, giữ công thức đối soát hiện có.
- `src/components/OrderStops.jsx`: địa chỉ, liên hệ, chỉ đường, đối soát từng điểm.
- `src/components/OrderCompletion.jsx`: màn hoàn thành.
- `src/components/DriverRewards.jsx`: số dư, mốc đơn, biến động ví.
- `src/utils/orderPresentation.js`: định dạng và trình bày thông tin đơn.
- `src/driver-redesign.css`: kiểu dáng chung và responsive.
- Các trang `Home.jsx`, `OrderDetail.jsx`, `MyOrders.jsx`, `Earnings.jsx`, `Profile.jsx`, `Login.jsx`, `Register.jsx`, `PrivacyPolicy.jsx`: dùng cùng bộ trình bày; giữ API và luồng hiện có.

Chạy kiểm thử sau build bằng `node qa/redesign-smoke.cjs` khi đã có Playwright và Chrome. Có thể chỉ định đường dẫn module Playwright qua biến `PLAYWRIGHT_MODULE`. Mặc định script nạp file trong `dist` qua cơ chế định tuyến kiểm thử, không cần server hoặc truy cập mạng thật.


## Người trả ship và đối soát tiền

- Nhãn Shop trả ship / Khách trả ship thống nhất ở đơn treo, lịch sử, bản đồ, popup nhận đơn, chi tiết và xác nhận hoàn thành. Đơn ghép hỗn hợp ghi Ship theo từng điểm và hiển thị người trả ở từng điểm.
- Công thức chung `shared/orderSettlement.mjs`: shop trả => ứng shop = tiền hàng - ship, thu khách = tiền hàng; khách trả => ứng shop = tiền hàng, thu khách = tiền hàng + ship. Số ứng âm được hiển thị là tài xế thu từ shop.
- AloFood dùng tiền món thay vì COD và tôn trọng người trả ship. Phí cồng kềnh, phụ thu và các phụ phí riêng được cộng một lần; thưởng không tính vào tiền khách trả. Phí mưa/mua hộ đã nằm trong phí gốc không cộng lại.
- Đơn ghép cộng từng điểm, backend đồng bộ tổng COD/phí/phụ thu khi thay đổi tài chính; admin chỉnh phụ thu và người trả ở từng điểm. Không chạy sửa dữ liệu lịch sử hàng loạt, không đổi chính sách chiết khấu.
- Trang khách và thống kê shop dùng cùng công thức, thống kê phân bổ ship theo đúng người trả kể cả đơn ghép.
- Kiểm chứng: 14 bài kiểm tra thuần/model không kết nối database; build driver/frontend/admin; bộ kiểm tra trình duyệt thực với API giả lập ở 320/390/440/768px đều đạt. Ảnh chi tiết kiểm tra không còn thanh trắng hay thông tin liên hệ trùng.


## Ảnh xác nhận giao hàng

Đã thêm chụp trực tiếp 1–2 ảnh bắt buộc ở cả trang chủ và chi tiết, xem ảnh trong lịch sử admin, lưu ảnh riêng có kiểm tra quyền và tự dọn sau 72 giờ. Chi tiết kỹ thuật, giới hạn kiểm chứng trên native và lệnh VPS nằm ở [báo cáo chức năng ảnh](../docs/ANH_XAC_NHAN_GIAO_HANG.md).
