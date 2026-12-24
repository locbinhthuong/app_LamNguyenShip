# Kết quả triển khai ưu đãi khách hàng/cửa hàng

Đã hoàn thành phần mã nguồn và kiểm thử cục bộ theo từng bước. Đợt cập nhật
này dành cho web và backend; không phát hành APK/IPA hay chạy Action native.

## Chức năng đã làm

| Phần | Hoạt động |
| --- | --- |
| Header trang chủ | Logo AloShipp bên trái, avatar/tên tài khoản ở giữa, chuông thông báo bên phải. Giữ nền Tết và các dịch vụ hiện có. |
| Chuông mini | Hiện cập nhật đơn, tin tức/khuyến mãi, mở đúng nội dung; chia sẻ trạng thái đã đọc với tab Thông báo; rung chuông và dùng âm báo hiện có. Tôn trọng giảm chuyển động và quyền phát âm thanh của thiết bị. |
| Thông báo đẩy | Hàng đợi lưu DB, retry lỗi tạm thời, khóa lượt gửi giữa các tiến trình, dọn token không hợp lệ; đăng ký nhiều thiết bị, chuyển quyền sở hữu token khi đổi tài khoản, ngắt đăng ký khi đăng xuất. Đơn chỉ gửi người đặt và shop liên quan; tin admin gửi khách/shop đang hoạt động. |
| Tin tức/khuyến mãi | Giữ thời hạn 72 giờ từ lúc tạo. Sửa bài không kéo dài thời hạn. Không gửi push bài ẩn, đã xóa, hết hạn hoặc phiên bản đã bị sửa thay thế. |
| Bản đồ giao hàng | Tách ô địa chỉ ra khỏi khung bản đồ; giữ chọn vị trí và chỉ đường. |
| Loại hàng | Chọn duy nhất thông thường, bánh kem, bó hoa hoặc cồng kềnh. Bánh kem/bó hoa cộng 5.000đ. Backend tính lại phụ phí, không lấy số tiền tự gửi từ trình duyệt. |
| Giá cồng kềnh | Admin → Cài đặt → Phụ phí loại hàng. Nhập giới hạn dài/rộng/cao/kg và phí. Lấy dòng đầu tiên khớp cả bốn giới hạn; chưa có mức phù hợp thì yêu cầu liên hệ báo giá. Không có giá tự đặt sẵn. |
| Voucher | Admin → Cài đặt → Voucher phí ship & hạng thành viên. Tạo/sửa mã, số tiền hoặc phần trăm, mức giảm tối đa, cước tối thiểu, ngày bắt đầu/kết thúc, dịch vụ và hạng được dùng; bật/tắt mã. Mã mới mặc định tắt. |
| Áp mã | Các luồng giao hàng, đặt xe, mua hộ, điều phối, AloFood, đơn ghép và tách đơn đều có ô nhập mã. Kiểm tra mã và xem phí sau giảm trước khi xác nhận. Đơn cần báo giá được giữ điều kiện voucher và tính giảm khi admin chốt cước. |
| Đối soát | Giảm cước vận chuyển, không giảm COD, giá hàng/đồ ăn, tiền giao dịch hoặc phụ thu riêng. Giữ phí gốc tính thu nhập/chiết khấu tài xế; AloShipp bù khoản giảm vào ví khi hoàn thành, có lịch sử giao dịch theo mã đơn. |
| Thành viên | Mỗi đơn hoàn thành +10 điểm cho người đặt, không cộng cho shop bán món thay người đặt. Gửi lại yêu cầu không nhân đôi điểm. Nếu admin đổi đơn đã hoàn thành về hủy/chưa hoàn thành, điểm được thu hồi; hoàn thành lại chỉ khôi phục 10 điểm đó. Đổi người đặt điều chỉnh điểm về đúng tài khoản. |
| Hạng thành viên | Đồng <1.000; Bạc 1.000–dưới 5.000; Vàng 5.000–10.000; VIP >10.000. Trang tài khoản hiện điểm, hạng và mã được dùng. |

Worker điểm thành viên đối chiếu cả đơn hoàn thành cũ có `customerId`, mỗi đơn
chỉ đóng góp 10 điểm. Không tự suy đoán người đặt qua số điện thoại của đơn cũ
thiếu `customerId`. Xóa lịch sử đơn không tự xóa điểm đã kiếm được.

## Ví dụ đối soát

Phí ship gốc 30.000đ, voucher 10.000đ, tiền hàng/COD 350.000đ:

| Người trả ship | Tài xế ứng shop | Thu người nhận | AloShipp bù ví |
| --- | ---: | ---: | ---: |
| Khách | 350.000đ | 370.000đ | 10.000đ |
| Shop | 330.000đ | 350.000đ | 10.000đ |

Trong cả hai trường hợp, tiền vận chuyển tài xế nhận trước chiết khấu vẫn là
30.000đ. Tiền bù không phải thưởng thêm trên phí gốc. Đơn voucher đã hoàn thành
khóa thay đổi tiền/tài xế/trạng thái để tránh sửa ngược giao dịch đã quyết toán;
điều chỉnh sau đó phải đi qua giao dịch đối soát riêng.

## Kiểm chứng đã thực hiện

- Bộ kiểm thử tổng hợp: **56/56 đạt**, gồm API, quyền truy cập, phụ phí, voucher,
  tiền bù, điểm, thông báo, ảnh hoàn thành, báo mưa và điều hướng push.
- Sau bổ sung thu hồi/khôi phục điểm và chống sửa đồng thời lúc hoàn thành:
  chạy lại nhóm liên quan **19/19 đạt** (không cộng trùng vào tổng số ở trên).
- Playwright: 15 luồng cũ; 3 luồng loại hàng; 7 luồng voucher (có đơn ghép và tách
  tài xế); 4 kiểm tra chuông ở 320/390px; cấu hình phụ phí và voucher admin;
  trang điểm của khách/shop; 3 nhóm kiểm tra vòng đời thông báo đều đạt.
- 24 màn hình được kiểm tra không lỗi JavaScript hoặc tràn ngang ở cấu hình test.
- Build production `frontend`, `admin-app`, `driver-app`: đạt. Còn cảnh báo
  Browserslist/bundle size có sẵn, không có lỗi build.
- MongoDB kiểm thử tách biệt và Firebase giả lập; không tạo đơn, gửi push hoặc
  thay đổi dữ liệu thật trên VPS.

Các bài kiểm thử nằm trong `backend/tests/*parcelPricing*`,
`backend/tests/vouchers.integration.test.cjs`,
`backend/tests/membership.integration.test.cjs`,
`backend/tests/customerPush.integration.test.cjs`,
`frontend/qa/{parcels,vouchers,notification-bell,admin-benefits}.cjs` và
`frontend/tests/push-navigation.test.cjs`.

## Phần cần xác minh trước khi bật thật

1. Test trên web với backend/admin cùng phiên bản. Dùng tài xế bản web mới để
   kiểm tra số tiền thu và giao dịch bù. Mã mới giữ tắt đến khi sẵn sàng.
2. App tài xế cũ chưa biết voucher nên có thể hiển thị số tiền thu trước giảm.
   Đã cập nhật mã nguồn phần thu tiền/thu nhập của tài xế, nhưng chưa phát hành
   bản native. Chỉ kích hoạt voucher thật sau khi tài xế đã dùng bản tương thích.
3. Push khi app đóng cần FCM/APNs hoạt động và người dùng cấp quyền. Chưa kiểm
   thử trên điện thoại thật hoặc gửi qua Firebase production. Cần test Android
   và iOS: đang mở, chạy nền, đóng app, chạm mở đúng đơn/bài viết, đăng xuất và
   đổi tài khoản. Không bảo đảm nhận khi hệ điều hành chặn quyền hoặc force-stop.
4. Bố cục bản đồ đã kiểm tra bằng vị trí khung. Tải tile từ máy chủ bản đồ thật
   chưa được xác nhận trong môi trường kiểm thử bị hạn chế mạng.

Ảnh kiểm thử dùng dữ liệu giả nằm ở `frontend/qa/screenshots/benefits/`.

## Cập nhật trên VPS

Tại repository `/opt/app_LamNguyenShip`, cập nhật nhánh master rồi chạy:

```bash
bash scripts/update-customer-web.sh --with-benefits
```

Chế độ này build `frontend`, `admin-app`, `driver-app` vào thư mục tạm, kiểm tra
đủ index.html, sao lưu từng `dist`, cài dependency backend và restart đúng tiến
trình PM2 có executable `backend/server.js` của repository. Sau khi API health
đạt, cài tài nguyên trước và index.html sau, giữ asset cũ cho tab đang mở.
Không chạy script bằng `source`; chạy bằng `bash` để lỗi chỉ kết thúc script,
không kết thúc phiên đăng nhập VPS. Không cần file tar.gz ở `/tmp`.

Hai chế độ script đã qua 10 kiểm thử giả lập: thành công, không tìm thấy backend,
lỗi build, lỗi cài dependency và lỗi health. Chế độ mặc định vẫn chỉ cập nhật
frontend/backend như trước. Chế độ `--with-benefits` có thêm admin và tài xế web.
Giữ voucher tắt đến khi tài xế đã dùng app tương thích.
