# Kế hoạch thực thi đã duyệt

1. Loại hàng và phụ phí: chỉ chọn NORMAL/CAKE/FLOWERS/BULKY; bánh kem/bó hoa
   +5.000đ một lần; bảng phí cồng kềnh do admin cấu hình theo kích thước/kg.
   Đưa địa chỉ ra ngoài bản đồ. Kiểm thử backend, admin và web rồi mới bước 2.
2. Voucher mọi dịch vụ: chỉ giảm ship, không COD. AloShipp bù phần giảm,
   tài xế giữ nguyên thu nhập. Admin tạo mã, giá trị, hạn, phạm vi, hạng được dùng.
   Kiểm thử báo giá, áp mã, hủy/sửa đơn, đồng thời và đối soát rồi mới bước 3.
3. Thành viên: mỗi đơn hoàn thành +10 điểm một lần. Đồng <1.000;
   Bạc 1.000–<5.000; Vàng 5.000–10.000; VIP >10.000. Kiểm thử mốc và retry.
4. Header: logo trái, avatar/tên, chuông mini chung dữ liệu với tab Thông báo.
   Chuông rung + âm báo hiện có. Push trạng thái đơn và tin admin, click đúng nội dung,
   quyền thông báo, đăng ký thiết bị, tránh trùng, hỗ trợ khi không mở app.
5. Build/hồi quy các luồng, báo cáo và chuẩn bị bản web để kiểm thử. Không tự chạy
   Action hay phát hành native. Push ngoài app thực tế cần thiết bị cấp quyền,
   cấu hình FCM/APNs hợp lệ và kiểm thử điện thoại; không giả vờ đã gửi production.

## Tiến độ

- Bước 1: hoàn thành; unit/API, admin lưu cấu hình và 3 luồng web đã qua kiểm thử.
- Bước 2: hoàn thành; kiểm thử API tạo/hoàn thành đơn thật trên DB test, đối soát,
  retry, các dịch vụ, 7 luồng web voucher và admin lưu mã đều đạt.
- Bước 3: hoàn thành; mốc hạng, cộng một lần, hủy/khôi phục và đổi người đặt đã test;
  trang tài khoản khách/shop hiển thị điểm và ưu đãi.
- Bước 4: hoàn thành mã nguồn; chuông mini/read-state và hàng đợi push đã test.
  Push production/điện thoại thật còn cần xác minh khi triển khai bản tương thích.
- Bước 5: hoàn thành kiểm thử cục bộ và build ba app. Bộ tổng hợp 56/56 đạt;
  19 kiểm thử liên quan thay đổi cuối đã chạy lại đạt. Chưa phát hành.
- Báo cáo: BAO_CAO_UU_DAI_KHACH_HANG.md.
- Đã chốt bổ sung: AloShipp chịu toàn bộ tiền giảm voucher, tài xế không bị giảm thu nhập.
