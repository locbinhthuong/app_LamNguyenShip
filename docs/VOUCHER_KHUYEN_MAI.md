# Voucher trong bài khuyến mãi

- Admin → Quản lý Marketing → Tạo và quản lý mã giảm phí ship: nhập tối đa 50 mã, mỗi dòng một mã; các mã tạo cùng lúc dùng chung mức giảm, ngày hiệu lực, dịch vụ và hạng được dùng. Mã trùng được bỏ qua, không ghi đè mã cũ; kết quả liệt kê mã chưa tạo được để thử lại.
- Đăng tin mới → Khuyến mãi: chọn nhiều mã đã tạo để đính kèm. Khách xem và sao chép trong tab Thông báo. Bài khuyến mãi giữ cơ chế hết hạn 3 ngày; thời hạn voucher theo cấu hình riêng.
- Mỗi tài khoản dùng mỗi mã đúng một lần, tính khi tạo đơn thành công. Xem giá không tiêu hao lượt. Đơn đã hủy cũng không hoàn lượt. Mã đã dùng ẩn khỏi ưu đãi cá nhân và các thẻ mã đính kèm khuyến mãi.
- Nhập mã bằng bộ chọn của bài khuyến mãi; mã tự gõ trong nội dung văn bản không phải thẻ voucher và không tự xóa khỏi nội dung.
- Mã dùng rồi được backend từ chối kể cả gửi API trực tiếp. Bản ghi VoucherUse dùng khóa tài khoản+mã; đơn có unique voucherUseKey chống hai yêu cầu đồng thời. Không yêu cầu MongoDB replica set/transaction. Mã đã xuất hiện trong đơn cũ cũng được coi là đã dùng.
- Nếu tạo đơn thất bại, chỉ giải phóng lượt khi xác nhận chưa có đơn được lưu. Yêu cầu gián đoạn được đối chiếu sau 10 phút khi khách tải ưu đãi/nhập mã lại; lượt thành công không có TTL.
- Tên mã đã tạo không sửa được; sửa giá/điều kiện không xóa lịch sử sử dụng. Muốn mã mới cần tạo mã khác.
- Một mã áp dụng cho một đơn (đơn ghép nhiều điểm vẫn là một đơn). Khi tạo nhiều đơn độc lập, cần đặt riêng đơn dùng voucher hoặc bỏ mã, tránh tạo nửa chừng.
- Chỉ giảm cước vận chuyển; COD, tiền hàng, phụ thu giữ nguyên. AloShipp bù phần giảm; thu nhập gốc tài xế giữ nguyên.
- Hạng Đồng màu đồng, Bạc xám xanh, Vàng màu vàng, VIP tím. Mốc điểm và cách cộng điểm không đổi.

## Triển khai web

```bash
cd /opt/app_LamNguyenShip &&
git pull --ff-only origin master &&
bash scripts/update-customer-web.sh --with-benefits
```

Lệnh cập nhật backend và các bản web khách hàng/cửa hàng, admin, tài xế; không chạy GitHub Actions hoặc phát hành APK/IPA. Chỉ kích hoạt voucher thật khi tài xế sử dụng phiên bản đã hỗ trợ số tiền thu sau voucher.
