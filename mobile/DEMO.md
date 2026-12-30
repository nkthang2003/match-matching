# Kịch bản demo PitchMatch Mobile

## Chuẩn bị

- Backend chạy tại `http://192.168.1.22:4000` và điện thoại cùng Wi-Fi.
- Mở `http://192.168.1.22:4000/api/v1/health` trên điện thoại, kết quả phải có `"status":"ok"`.
- Chạy ứng dụng bằng `npx expo start`, sau đó mở bằng Expo Go.
- Mật khẩu chung cho tài khoản seed: `Password123!`.
- Thiết bị A: `captain1@pitchmatch.vn`.
- Thiết bị B: `captain2@pitchmatch.vn`.
- Chủ sân: `owner@pitchmatch.vn`.

## Luồng 1: Đặt sân và thanh toán

1. Đăng nhập captain1, xác nhận tab Cụm sân có dữ liệu.
2. Tắt hẳn rồi mở lại ứng dụng, xác nhận phiên đăng nhập được khôi phục.
3. Mở một cụm sân, đổi ngày và lọc loại sân.
4. Chọn hai slot 30 phút liên tiếp, bấm **Giữ chỗ**.
5. Xác nhận đồng hồ HOLD giảm theo thời gian Việt Nam.
6. Tạo giao dịch VIETQR hoặc MOCK.
7. Với MOCK, mô phỏng thất bại, tạo lại giao dịch và xác nhận thành công.
8. Xác nhận thẻ check-in hiển thị `bookingCode` và `qrToken`.
9. Quay lại cụm sân, xác nhận sân liên kết hiển thị **Khóa gộp**.
10. Tạo một HOLD khác rồi hủy, xác nhận slot trở lại **Trống**.
11. Mở Tài khoản → Đơn đặt sân của tôi, thử bộ lọc và mở chi tiết đơn.

## Luồng 2: Đội, kèo và vãng lai

1. Trên thiết bị A, mở Tài khoản → Đội bóng của tôi, tạo đội hoặc dùng đội seed.
2. Mở tab Kèo đấu, tạo kèo từ đơn `CONFIRMED` hoặc `CHECKED_IN`.
3. Nếu cần người vãng lai, tạo bài tuyển với số lượng, vị trí và phí mỗi người.
4. Trên thiết bị B, mở kèo và gửi yêu cầu bắt kèo hoặc ứng tuyển vãng lai.
5. Trên thiết bị A, xác nhận badge Thông báo cập nhật real-time, mở thông báo và duyệt yêu cầu.
6. Trên cả hai thiết bị, mở phòng chat từ chi tiết kèo/vãng lai và gửi tin nhắn qua lại.
7. Tắt Wi-Fi ngắn hạn rồi bật lại, xác nhận socket kết nối lại và phòng chat tiếp tục nhận tin.

## Luồng 3: Check-in và đánh giá

1. Đăng nhập tài khoản owner.
2. Mở Tài khoản → Quản lý chủ sân → Check-in đơn đặt sân.
3. Nhập `bookingCode` hoặc `qrToken` của đơn đã thanh toán.
4. Xác nhận kết quả hiển thị khách, sân, khung giờ, số tiền và trạng thái `CHECKED_IN`.
5. Đăng nhập lại captain1, mở đơn và chọn đánh giá cụm sân.
6. Gửi số sao và bình luận, sau đó mở chi tiết cụm sân để xác nhận đánh giá xuất hiện.
7. Mở Tài khoản → Lịch sử điểm uy tín để kiểm tra điểm hiện tại và log biến động.

## Tiêu chí kết thúc

- `npx tsc --noEmit` trả exit code 0.
- `npx expo lint` trả exit code 0.
- `npx expo-doctor` báo 20/20 checks passed.
- Không có thao tác mutation nào tạo bản ghi trùng khi bấm liên tục.
- Màn danh sách đều có trạng thái tải, rỗng, lỗi và thử lại.
