# Ảnh xác nhận giao hàng và người trả ship

## Hành vi đã triển khai

- Người trả ship: công thức dùng chung giữa driver, frontend khách/shop và admin. Shop trả => thu khách tiền hàng, ứng shop = tiền hàng trừ phí; khách trả => thu khách tiền hàng cộng phí, ứng shop đủ tiền hàng. Nếu ứng âm thì tài xế nhận phần chênh lệch từ shop. Đơn ghép dùng người trả tại từng điểm; AloFood dùng tiền món. Không đổi tỷ lệ chiết khấu/thưởng.
- Trên app mới, từ trang chủ hoặc chi tiết, tài xế đã lấy hàng mới được hoàn thành. Bấm hoàn thành mở màn chụp trực tiếp 1–2 ảnh, cho xem trước/chụp lại. Thiếu ảnh không thể gửi; upload thất bại giữ ảnh trong phiên đang mở để thử lại. Đóng/tải lại app thì chụp lại, không lưu ảnh nhạy cảm vào localStorage.
- Native dùng `@capacitor/camera` 7.0.5, camera trực tiếp và `saveToGallery: false`; kết quả Base64 chỉ xử lý trong bộ nhớ, không lưu Base64 vào database. Web dùng getUserMedia, cần HTTPS và quyền camera. Khi đóng màn chụp, camera dừng và URL tạm được giải phóng.
- Mỗi ảnh phía client được nén JPEG tối đa 450 KiB; hai ảnh cùng trường ghi chú dưới mức 1 MiB thường gặp ở proxy. Backend nhận tối đa 2 ảnh, mỗi ảnh tối đa 5 MiB, giải mã kiểm tra JPEG/PNG/WebP tĩnh, giới hạn 40 triệu pixel, xoay đúng hướng, thu gọn tối đa 1600px và mã hóa lại JPEG không kèm EXIF.
- API hoàn thành nhận multipart, trường `photos` 1–2 file và `lateReason` nếu có. Kiểm tra tài xế được giao đơn và trạng thái ở server; chế độ tương thích cũng nhận JSON không ảnh của app cũ. Lưu ảnh và metadata trước khi chuyển trạng thái nguyên tử; yêu cầu gửi lại với đơn đã hoàn thành không tính thêm công nợ/thưởng.
- Admin > Quản lý đơn hàng > đơn hoàn tất > **Ảnh giao hàng**: xem 1–2 ảnh, phóng to, thời gian gửi/hết hạn. Đơn cũ không có ảnh vẫn xem lịch sử bình thường.
- Phiên bản native mới: **1.8.38, build 128**. Backend mặc định chưa bắt buộc ảnh để app cũ tiếp tục hoàn thành đơn trong giai đoạn chờ duyệt store. App mới vẫn chụp ảnh để kiểm thử đầy đủ.

## Bật/tắt bắt buộc ảnh khi phát hành

Công tắc chỉ nằm phía máy chủ: `DELIVERY_PROOF_REQUIRED`.

| Giá trị | App cũ không gửi ảnh | App mới/TestFlight gửi ảnh |
|---|---|---|
| Không khai báo hoặc `false` (mặc định) | Hoàn thành như trước, giữ công nợ/thưởng | Vẫn kiểm tra/lưu ảnh, admin xem, tự xóa sau 72 giờ |
| `true` | Chặn hoàn thành khi chưa có ảnh | Phải có 1–2 ảnh hợp lệ và đã lấy hàng |

Trong giai đoạn chờ App Store/Google Play, để `DELIVERY_PROOF_REQUIRED=false` trong `backend/.env`. Nếu không khai báo thì bản backend mới cũng mặc định false. **Phải pull và restart backend mới; sửa Git không thay đổi VPS đang chạy.** Không sửa client, không tắt API upload hay tác vụ dọn ảnh. Ảnh sai định dạng/quá dung lượng/quá 2 ảnh vẫn bị từ chối ngay cả khi chưa bắt buộc.

Sau khi hai bản store sẵn sàng và tài xế cập nhật, đổi thành `DELIVERY_PROOF_REQUIRED=true` rồi restart backend. Nếu PM2 đang giữ biến này trong environment, cập nhật cùng giá trị khi restart:

```bash
# Hiện tại: sau khi cập nhật mã, giữ chế độ tương thích (thay TEN_BACKEND bằng process đúng).
DELIVERY_PROOF_REQUIRED=false pm2 restart TEN_BACKEND --update-env
# Chỉ chạy về sau khi muốn bắt buộc ảnh; đồng thời đổi backend/.env thành true.
DELIVERY_PROOF_REQUIRED=true pm2 restart TEN_BACKEND --update-env
```

Không tự bật theo ngày hoặc tự bật chỉ vì upload TestFlight thành công. JSON/header từ app không thể thay công tắc phía server. Chế độ tương thích giữ cả các trạng thái hoàn thành mà API cũ từng nhận, tránh chặn ứng dụng chưa cập nhật.

## Dữ liệu và xóa tự động

- Ảnh nằm ở `backend/private/order-proofs`, ngoài `/uploads` công khai. Có thể cấu hình `ORDER_PROOF_DIR` thành đường dẫn tuyệt đối. Các process backend phục vụ cùng API phải dùng chung thư mục lưu ảnh và cùng quyền đọc/ghi/xóa.
- Order lưu `deliveryProof.photos` (ID, số byte), `count`, `uploadedAt`, `expiresAt`, `deletedAt`. Không lưu file ảnh trong MongoDB. Ảnh chỉ được đọc qua API có xác thực bởi admin/manager/staff hợp lệ hoặc tài xế đang phụ trách đơn đó.
- Hạn lưu = **72 giờ từ lúc máy chủ nhận ảnh**. API ngừng cho xem ngay khi hết hạn. Tác vụ chạy lúc backend khởi động và mỗi 60 giây, xóa file rồi xóa danh sách ảnh khỏi đơn, giữ số lượng và mốc thời gian phục vụ lịch sử. Không dùng TTL trên Order vì TTL sẽ xóa cả đơn.
- File xóa lỗi giữ metadata để retry, không báo đã xóa thành công. File mồ côi từ request đứt, crash hoặc đơn bị xóa được dọn sau khoảng đệm 1 giờ tránh xóa nhầm request đang xử lý. Việc xóa file vật lý có độ trễ theo chu kỳ; nếu VPS dừng, tác vụ chạy bù lúc khởi động.
- File được trả với `Cache-Control: private, no-store`; admin đang mở ảnh sẽ tự ẩn khi hết hạn. **Loại thư mục ảnh này khỏi các backup/snapshot dài hạn và không cache các API `/api/orders/*/delivery-photos*` tại Nginx/CDN** nếu yêu cầu không giữ thêm bản sao sau 3 ngày. Ứng dụng không kiểm soát bản ảnh admin đã tải/chụp màn hình riêng.

## Cập nhật VPS

Repository đã biết: `/opt/app_LamNguyenShip`. Node >=18.17 (môi trường CI hiện dùng Node 22). Backend cần cài gói mới `sharp`, không chỉ build driver.

```bash
cd /opt/app_LamNguyenShip &&
git pull --ff-only origin master &&
bash scripts/update-driver-delivery-proof.sh
```

Script chỉ nhận diện và restart các process PM2 chạy đúng `backend/server.js` trong repository này, build cả frontend/admin/driver. Nếu VPS dùng systemd/Docker hoặc PM2 chạy qua wrapper npm, script dừng trước khi cài/build. Khi đó thực hiện phần cài/build dưới đây rồi restart **đúng dịch vụ backend thực tế** bằng trình quản lý hiện có; không dùng `pm2 restart all`:

```bash
npm --prefix backend ci --omit=dev
npm --prefix frontend ci --legacy-peer-deps
npm --prefix frontend run build
npm --prefix admin-app ci --legacy-peer-deps
npm --prefix admin-app run build
npm --prefix driver-app ci --legacy-peer-deps
npm --prefix driver-app run build
```

Nginx đã trỏ đúng các thư mục `dist`, nên không cần reload chỉ vì thay bundle. Nếu gặp HTTP 413, kiểm tra giới hạn request thực tế ở proxy. Ảnh từ app mới đã được giới hạn dưới 1 MiB mỗi request.

Chưa chạy lệnh trên VPS. Không kích hoạt workflow phát hành native vì workflow hiện tại có bước upload App Store. Commit sử dụng `[skip ci]`. Cần build/sync/cài native 1.8.38 rồi kiểm thử camera trên Android/iPhone trước khi phân phối cho tài xế; cập nhật VPS không thay được APK/IPA đã cài.

## Kiểm chứng

- `node --test shared/orderSettlement.test.mjs backend/tests/orderPayments.test.cjs backend/tests/deliveryProof.integration.test.cjs`: 23 kiểm tra đạt. Database tạm riêng, không đọc `.env` hay ghi production.
- API thực trên database tạm: thiếu ảnh/3 ảnh/quá dung lượng/giả ảnh bị chặn; đúng người/đúng trạng thái; lưu 1–2 ảnh và nén; gọi lặp/đồng thời không nhân đôi công nợ/thưởng; sai quyền không xem được; hết hạn bị chặn trước tác vụ dọn; xóa file thật giữ đơn; xóa lỗi retry; dọn mồ côi và chạy bù sau 72 giờ.
- `driver-app/qa/redesign-smoke.cjs`: trình duyệt Chrome thực, camera kiểm thử của Chrome, API giả lập; đủ hai điểm vào hoàn thành, chụp lại/tối đa 2 ảnh, payload multipart dưới 1 MiB, lỗi upload và thử lại, toàn bộ hồi quy giao diện 320/390/440/768px.
- Cùng script với `QA_PHOTO_ONLY=1`: camera bị từ chối quyền và thử lại, dừng camera khi đóng, modal/CTA không tràn ở 320×640, hủy không đổi trạng thái đơn.
- `admin-app/qa/delivery-photos.cjs`: ảnh trong lịch sử, xác thực khi lấy ảnh, phóng to/bàn phím, ảnh hết hạn/đơn cũ/lỗi tải và thử lại, tự ẩn ảnh đang mở khi hết hạn.
- Build production frontend/admin/driver thành công. Capacitor sync nhận camera cho Android và iOS. Máy hiện tại thiếu Android SDK/JDK và không có Xcode, nên chưa build APK/IPA hay thử camera trên điện thoại thật.

Ảnh kiểm thử dùng dữ liệu và camera giả lập: `driver-app/qa/screenshots/21-delivery-proof-camera.png`, `22-proof-camera-320.png`, `admin-app/qa/screenshots/delivery-photos.png`.
