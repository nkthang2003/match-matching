PitchMatch / Kèo Phủi — Mobile Frontend TODO

Trạng thái hiện tại:

Backend: Đã hoàn tất, pass E2E & build, 13 notification triggers phát notification:new qua Socket.io sau khi commit transaction.

Mobile nền tảng: Expo Router (src/app), TypeScript, @tanstack/react-query, Zustand, Axios (single-flight refresh token), expo-secure-store, Socket.io client — tsc, expo lint, expo-doctor (20/20) đều pass.

Đã dựng xong: (auth) (login, register), (tabs) (index Cụm sân, notifications, profile), complex/[id] (chi tiết + lịch trống 30p + giữ chỗ), bookings/index, booking/[id] (đếm ngược HOLD + thanh toán mock/VietQR + thẻ check-in).

1. Chốt mốc hiện tại & Kiểm thử luồng Đặt sân (Ưu tiên ngay)

[x] Git commit mốc đặt sân hiện tại

Chạy git status -s, đảm bảo không lọt file .env hay file tạm.

Commit toàn bộ phần complex/[id], bookings/index, booking/[id].

[x] Đồng bộ môi trường mạng LAN

Kiểm tra mobile/.env đang trỏ đúng IPv4 LAN hiện tại (192.168.1.22:4000).

Test trên điện thoại thật (cùng Wi-Fi): mở http://192.168.1.22:4000/api/v1/health xác nhận trả về OK.

[ ] Test khói End-to-End (E2E) trên Expo Go

[ ] Đăng nhập captain1@pitchmatch.vn / Password123! → vào thẳng tab Cụm sân có dữ liệu DB.

[ ] Tắt hẳn app rồi mở lại → tự khôi phục phiên từ SecureStore (không văng về /login).

[ ] Vào /complex/[id] → đổi ngày, lọc loại sân (5 / 7 / 11), chọn 2 slot 30 phút liên tiếp → bấm Giữ chỗ.

[ ] Tại /booking/[id]: xác nhận đồng hồ đếm ngược HOLD chạy đúng theo giờ VN.

[ ] Test Tạo giao dịch thanh toán (VIETQR & MOCK) → thử Giả lập thanh toán thất bại → tạo lại và Xác nhận thanh toán thành công.

[ ] Xác nhận hiển thị thẻ Check-in (bookingCode + qrToken) và badge tab Thông báo tự nhảy số real-time không cần kéo refresh.

[ ] Quay lại /complex/[id] xác nhận slot sân liên kết (5A/5B ↔ 7A) đã chuyển sang trạng thái Khóa gộp màu vàng.

[ ] Test trường hợp Hủy giữ chỗ trên một đơn HOLD khác → xác nhận sân được nhả lại Trống.

[ ] Vào Tài khoản → Đơn đặt sân của tôi (/bookings) → test lọc theo trạng thái và chạm vào từng đơn.

2. Hoàn thiện cụm Đánh giá (Reviews) & Uy tín (Reliability)

[x] API & Types (src/features/reviews/reviews.api.ts, src/types/api.ts)

[x] Khai báo type cho ReviewItem, CreateReviewPayload, ReliabilityLogItem.

[x] Kết nối các endpoint:

GET /reviews/complexes/:complexId

GET /reviews/players/:userId

GET /reviews/me

GET /reviews/me/reliability-logs

POST /reviews

[x] Hiển thị đánh giá trên complex/[id]

[x] Thêm section danh sách đánh giá (tên người đánh giá, số sao, bình luận, thời gian) + nút xem thêm / phân trang.

[x] Màn hình tạo đánh giá (src/app/reviews/create.tsx hoặc modal)

[x] Cho phép đánh giá cụm sân sau khi đơn CHECKED_IN / COMPLETED.

[x] Cho phép đánh giá đối thủ / người chơi sau trận.

[x] Màn hình lịch sử điểm uy tín (src/app/profile/reliability.tsx)

[x] Hiển thị điểm uy tín hiện tại, giải thích quy tắc cộng/trừ điểm, và danh sách log biến động.

[x] Nối lối tắt "Lịch sử điểm uy tín" ở src/app/(tabs)/profile.tsx.

3. Phân hệ Đội bóng (Teams)

[x] API & Types (src/features/teams/teams.api.ts)

[x] Lấy danh sách đội của tôi, chi tiết đội, tạo đội, cập nhật đội.

[ ] Quản lý thành viên: thêm thành viên, đổi vai trò/vị trí, rời đội/xóa thành viên.

[x] Màn hình Đội bóng (src/app/teams/index.tsx, src/app/teams/[id].tsx, src/app/teams/create.tsx)

[x] Danh sách đội bóng đang tham gia (hiển thị vai trò Đội trưởng / Thành viên).

[ ] Form tạo đội mới (tên đội, trình độ, khu vực, màu áo, mô tả).

[ ] Chi tiết đội: danh sách thành viên, thêm thành viên (mời qua email/SĐT), nút rời đội.

[x] Nối lối tắt "Đội bóng của tôi" ở src/app/(tabs)/profile.tsx.

4. Phân hệ Cáp kèo (Matches)

[x] API & Types (src/features/matches/matches.api.ts)

[ ] Danh sách kèo (lọc khu vực, loại sân, trình độ, thời gian, loại chia tiền).

[x] Chi tiết kèo, tạo kèo mới (từ đơn đặt sân hoặc tự chọn), hủy kèo.

[x] Quản lý lời mời / yêu cầu bắt kèo: gửi yêu cầu (POST), chấp nhận (accept), từ chối (reject).

[x] Giao diện & Điều hướng

[x] Cân nhắc thêm tab Kèo bóng (src/app/(tabs)/matches.tsx) vào bottom tabs để người dùng truy cập nhanh.

[x] Màn chi tiết kèo (src/app/matches/[id].tsx): thông tin đội chủ nhà, sân, giờ đá, cách chia tiền (SPLIT_50_50, SPLIT_60_40, HOST_PAYS, LOSER_PAYS, PER_PLAYER), danh sách yêu cầu đang chờ (cho chủ kèo duyệt/từ chối).

[x] Màn tạo kèo (src/app/matches/create.tsx).

[x] Nút Mở Chat phòng kèo sau khi đã ghép kèo thành công.

[x] Đảm bảo nhận thông báo real-time và invalidate query ["matches"] khi có biến động.

5. Phân hệ Tuyển cầu thủ vãng lai (Pickup)

[x] API & Types (src/features/pickup/pickup.api.ts)

[x] Danh sách bài đăng tuyển người vãng lai (lọc theo vị trí, trình độ, khu vực, ngày).

[x] Chi tiết bài đăng, tạo bài đăng, đóng/hủy bài đăng.

[x] Luồng ứng tuyển: gửi đơn ứng tuyển, xem danh sách đơn ứng tuyển của tôi, hủy đơn.

[x] Luồng chủ bài duyệt: chấp nhận / từ chối ứng viên.

[x] Giao diện & Điều hướng

[x] Tích hợp thành sub-tab Vãng lai chung với tab Kèo bóng (hoặc tab riêng nếu gọn).

[x] Màn chi tiết bài tuyển (src/app/pickup/[id].tsx): số slot còn thiếu, phí mỗi người, vị trí cần tuyển, form ứng tuyển nhanh / danh sách ứng viên (cho chủ bài).

[x] Màn tạo bài tuyển vãng lai (src/app/pickup/create.tsx).

6. Phân hệ Chat Real-time (Socket.io)

[x] API & Types (src/features/chat/chat.api.ts)

[x] Danh sách phòng chat của tôi.

[x] Lịch sử tin nhắn theo phòng (có phân trang / load tin nhắn cũ khi cuộn lên).

[x] Gửi tin nhắn qua REST hoặc Socket.io (đồng bộ id/optimistic update để không bị nhân đôi tin nhắn).

[x] Tích hợp Socket.io

[x] Join/leave room khi vào/rời màn chi tiết phòng chat.

[x] Lắng nghe chat:message (và sự kiện typing/read nếu backend hỗ trợ) → cập nhật cache React Query hoặc state cục bộ ngay lập tức.

[x] Tự động reconnect & join lại room nếu mất mạng tạm thời.

[x] Giao diện & Điều hướng

[ ] Danh sách hội thoại (src/app/(tabs)/chat.tsx hoặc src/app/chat/index.tsx): hiển thị tin nhắn cuối, thời gian, badge chưa đọc.

[x] Màn phòng chat (src/app/chat/[roomId].tsx): bong bóng chat trái/phải, xử lý KeyboardAvoidingView mượt trên cả Android & iOS, cuộn xuống cuối khi có tin mới.

7. Tính năng cho Chủ sân (OWNER) & Check-in QR

[x] Phân quyền giao diện theo user.role

[x] Ở tab profile.tsx, chỉ hiển thị khu vực Quản lý chủ sân khi role === "OWNER" hoặc "ADMIN".

[x] Màn hình Check-in (src/app/owner/check-in.tsx)

[x] Chế độ nhập tay bookingCode hoặc qrToken → gọi POST /bookings/check-in.

[ ] (Tùy chọn nâng cao) Cài expo-camera để quét mã QR thật và cài react-native-qrcode-svg + react-native-svg ở booking/[id] để vẽ mã QR (kiểm tra kỹ tương thích với React 19 / Expo SDK 58 trước khi cài).

[x] Hiển thị kết quả check-in rõ ràng (tên khách, sân, khung giờ, số tiền, trạng thái).

8. Hoàn thiện trải nghiệm người dùng (UX/UI Polish) & Dọn dẹp kỹ thuật

[x] Cập nhật hồ sơ cá nhân (src/app/profile/edit.tsx)

[x] Chỉnh sửa họ tên, SĐT, trình độ (skillLevel), vị trí sở trường (preferredPositions).

[x] Thông báo (src/app/(tabs)/notifications.tsx)

[x] Deep-link khi chạm vào thông báo: tự điều hướng đến đúng màn /booking/[id], /matches/[id], /pickup/[id], hoặc /chat/[roomId] dựa trên notification.type và notification.data.

[x] Dọn dẹp các file cũ không còn dùng trong mobile/src/

[x] Rà soát và xóa (sau khi xác nhận không còn file nào import):

src/contexts/AuthContext.tsx

src/navigation/AppNavigator.tsx

src/screens/ComplexListScreen.tsx, LoginScreen.tsx, RegisterScreen.tsx

src/services/auth.service.ts, complexes.service.ts, notifications.service.ts

src/utils/storage.ts

src/components/app-tabs.tsx, app-tabs.web.tsx (nếu không dùng template gốc)

[x] Xử lý trường hợp biên (Edge Cases)

[x] Trạng thái mất mạng / backend tắt (thông báo lỗi thân thiện + nút thử lại).

[x] Loading skeleton / empty state đồng nhất trên mọi danh sách.

[x] Chặn bấm nút liên tục khi mutation đang isPending (tránh tạo đơn/tin nhắn trùng).

[x] SafeAreaView / useSafeAreaInsets chuẩn trên máy tai thỏ, Dynamic Island và thanh điều hướng Android.

9. Kiểm tra cuối & Chuẩn bị Demo / Báo cáo

[x] Kiểm tra chất lượng code

[x] npx tsc --noEmit — Exit Code 0.

[x] npx expo lint — Exit Code 0.

[x] npx expo-doctor — 20/20 checks passed.

[ ] Kịch bản demo tổng thể (2 thiết bị hoặc 1 máy thật + 1 emulator/web)

[ ] Thiết bị A (captain1): Tìm sân → Giữ chỗ → Thanh toán VietQR demo → Xem thẻ check-in.

[ ] Thiết bị A: Tạo đội / Mở kèo giao hữu hoặc bài tuyển vãng lai từ sân vừa đặt.

[ ] Thiết bị B (captain2): Nhận thông báo → Bắt kèo / Ứng tuyển vãng lai → Thiết bị A duyệt real-time.

[ ] Cả 2 thiết bị nhắn tin real-time trong phòng chat của kèo.

[ ] Tài khoản owner: Check-in đơn đặt sân bằng bookingCode / qrToken.

[ ] Thiết bị A: Đánh giá cụm sân và xem cập nhật điểm sao trên trang chi tiết cụm sân.

## Ghi chú cập nhật thực hiện

- Mốc đặt sân đã được commit tại `6dcaee4`.
- Cấu hình LAN và health API đã được kiểm tra từ máy phát triển; các mục E2E trên điện thoại thật vẫn để trống để kiểm thử thủ công.
- Backend đã bổ sung `PATCH /api/v1/auth/me` để cập nhật họ tên, SĐT, trình độ và vị trí sở trường. Màn `profile/edit` đã kết nối API và đồng bộ lại auth store sau khi lưu.
- Backend chưa có API đổi vai trò/vị trí thành viên đội hoặc mời thành viên bằng SĐT. Các mục phụ thuộc các API này vẫn để trống.
- Backend chưa có bộ lọc kèo theo loại sân/cách chia tiền và chưa có unread count/read receipt cho chat. Các mục yêu cầu đầy đủ các khả năng này vẫn để trống.
- Camera quét QR và thư viện vẽ QR là phần tùy chọn, chưa cài đặt.
- Kịch bản kiểm thử demo đã được ghi tại `mobile/DEMO.md`; các mục demo đa thiết bị vẫn để trống đến khi chạy trên thiết bị thật.
- Đã kiểm tra: TypeScript exit code 0, Expo lint exit code 0, Expo Doctor 20/20, Android bundle thành công và smoke test các API đọc chính thành công.

10. Lịch cá nhân & nhắc lịch
[x] Thêm types và API cho sự kiện lịch, nhắc lịch và device token theo contract backend `/api/v1/calendar` và `/api/v1/notifications/device-tokens`.
[x] Thêm màn `src/app/calendar/index.tsx`: lịch tháng nội bộ, chọn ngày, chuyển tháng, lọc Đặt sân/Trận đấu/Vãng lai và đầy đủ trạng thái tải/lỗi/trống/làm mới.
[x] Hiển thị thẻ sự kiện với giờ, địa điểm, địa chỉ, trạng thái và điều hướng theo `route`/`sourceIds` backend trả về.
[x] Thêm nhắc lịch 24 giờ/2 giờ/30 phút; backend là nguồn dữ liệu chính và local notification là phương án dự phòng có chống trùng/hủy theo `reminderId` hoặc stable key.
[x] Chỉ xin quyền thông báo từ thao tác bật nhắc lịch; tạo Android channel trước quyền/token; đăng ký token khi đã có quyền và xử lý notification tap/cold start.
[x] Thêm lối tắt "Lịch của tôi" tại tab Tài khoản và config plugin `expo-notifications` trong `app.json`.
[x] Unregister Expo token theo best effort trước khi xóa phiên đăng nhập.
[ ] Kiểm thử local notification 24 giờ/2 giờ/30 phút trên thiết bị vật lý bằng native development build.
[ ] Kiểm thử remote push token và notification tap/cold start trên thiết bị vật lý.

Ghi chú giới hạn thông báo:
- `app.json` chưa có EAS `projectId`, vì vậy đăng ký Expo push token được bỏ qua an toàn cho đến khi dự án được liên kết EAS. Local reminder không phụ thuộc `projectId`.
- `expo-notifications` là native module và vừa được thêm config plugin; cần tạo lại development build (`npx expo run:android|ios` hoặc EAS development build). Không dùng Expo Go để xác nhận luồng này.

11. Redesign hình thức trận đấu & phòng chat thống nhất
[x] Đồng bộ contract mobile sang `MatchMode` (`VERSUS_TEAM` / `INTERNAL`), trường `mode` và trạng thái `LOOKING_FOR_OPPONENT` / `SCHEDULED`.
[x] Bắt buộc chọn đơn sân `CONFIRMED` hoặc `CHECKED_IN` và đội chủ nhà do người tạo làm đội trưởng.
[x] Tách “Tuyển thêm cầu thủ vãng lai” thành tùy chọn độc lập cho cả hai hình thức; gửi cấu hình qua object `pickup` tùy chọn.
[x] Cập nhật bộ lọc, thẻ kèo, chi tiết và nhãn trạng thái tiếng Việt; trận nội bộ không hiển thị luồng yêu cầu đối thủ hay giao diện chia đội.
[x] Đồng bộ một `chatRoom` cho mỗi trận; danh sách chat dùng nhãn ĐỐI ĐẦU/NỘI BỘ, tiêu đề theo hình thức và chỉ báo tuyển vãng lai.
[x] Cập nhật chi tiết tuyển vãng lai mở đúng phòng chat chung và lịch hiển thị nhãn trạng thái trận mới.
[x] Rà soát runtime không còn contract cũ `MatchType`, `matchType`, `chatRooms`, `ChatRoomType`, `FRIENDLY`, `BOTH`, `MATCHED`.
[ ] Test tạo kèo ĐỐI ĐẦU từ booking CONFIRMED và CHECKED_IN trên thiết bị thật, sau đó gửi/chấp nhận/từ chối/rút lời mời bằng hai tài khoản đội trưởng.
[ ] Test tạo kèo NỘI BỘ trên thiết bị thật, xác nhận không có lời mời đối thủ và không xuất hiện nội dung “tìm đối thủ”.
[ ] Test bật/tắt tuyển vãng lai ở cả hai hình thức; kiểm tra số lượng, phí, vị trí, tự duyệt, ghi chú và quyền vào phòng chat chung sau khi được duyệt.
[ ] Test danh sách chat trên nhiều tài khoản: mỗi trận chỉ có một phòng, tiêu đề/nhãn đúng hình thức và chỉ báo “Có tuyển vãng lai” đúng dữ liệu.
[ ] Test notification deep-link, lịch cá nhân, nhắc lịch và mở chi tiết cho cả trận đối đầu lẫn nội bộ trên thiết bị vật lý.
[ ] Test Android/iOS với bàn phím, cuộn, vùng an toàn và các trạng thái tải/lỗi/trống sau redesign.
