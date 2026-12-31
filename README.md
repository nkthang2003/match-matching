# ⚽ MatchMax – Ứng dụng đặt sân & ghép kèo bóng đá

> Đồ án môn **SE405.R11 – Chuyên đề Mobile và Pervasive Computing**
> Trường Đại học Công nghệ Thông tin – ĐHQG TP.HCM (UIT)

---

## 👥 1. Giới thiệu nhóm

| STT | Họ và tên         | MSSV     | Vai trò                                          | GitHub                                       |
| :-: | ----------------- | -------- | ------------------------------------------------ | -------------------------------------------- |
|  1  | Nguyễn Khắc Thắng | 21521431 | Trưởng nhóm – Phân tích, thiết kế, phát triển toàn bộ (Mobile, Backend, Web Admin) | [@nkthang2003](https://github.com/nkthang2003) |

- **Lớp:** SE405.R11
- **Giảng viên hướng dẫn:** Nguyễn Tấn Toàn

---

## 📖 2. Thông tin đồ án

### 2.1. Tên đề tài

**MatchMax – Nền tảng di động đặt sân bóng đá và ghép kèo / tìm người chơi vãng lai.**

### 2.2. Mô tả

Việc tìm sân trống, tìm đội đối thủ hoặc tìm thêm người đá "vãng lai" hiện nay chủ yếu diễn ra thủ công qua các nhóm Facebook, Zalo, gọi điện cho chủ sân… MatchMax gom toàn bộ quy trình đó vào một ứng dụng duy nhất:

- **Người chơi / đội trưởng** tìm cụm sân, xem lịch trống theo từng khung 30 phút, giữ chỗ, thanh toán và nhận mã QR check-in; tạo kèo, bắt kèo với đội khác hoặc đăng tin tuyển người vãng lai.
- **Chủ sân** quản lý cụm sân, sân con, bảng giá theo khung giờ, lịch đặt, check-in bằng QR và thống kê doanh thu.
- **Quản trị viên (Admin)** duyệt cụm sân, quản lý người dùng và theo dõi tổng quan hệ thống qua trang Web Admin.

### 2.3. Chức năng chính

| Nhóm chức năng | Chi tiết |
| --- | --- |
| 🔐 Xác thực | Đăng ký, đăng nhập, JWT Access/Refresh token (tự động refresh), lưu phiên bằng SecureStore, phân quyền `USER` / `OWNER` / `ADMIN` |
| 🏟️ Cụm sân & đặt sân | Danh sách / chi tiết cụm sân, lọc loại sân (5 – 7 – 11 người), lịch trống theo slot 30 phút, **giữ chỗ (HOLD) có đếm ngược**, khóa gộp sân liên kết (5A/5B ↔ 7A), chính sách hủy |
| 💳 Thanh toán | Tạo giao dịch VietQR / MoMo QR / Mock, xác nhận thanh toán, thẻ check-in chứa `bookingCode` + QR |
| 🤝 Kèo đấu | Tạo kèo từ đơn đặt sân, gửi / duyệt yêu cầu bắt kèo, chia chi phí, điểm danh |
| 🏃 Vãng lai (Pickup) | Đăng tin tuyển người theo vị trí, số lượng, phí mỗi người; ứng tuyển & duyệt |
| 👕 Đội bóng | Tạo đội, mời thành viên, quản lý lời mời, vai trò trong đội |
| 💬 Chat real-time | Phòng chat theo kèo / vãng lai qua **Socket.IO**, tự kết nối lại khi mất mạng |
| 🔔 Thông báo | Thông báo real-time trong app + **Push Notification** (Expo), lịch nhắc thi đấu |
| 📅 Lịch cá nhân | Lịch các trận / đơn đặt sân, nhắc lịch trước giờ đá |
| ⭐ Đánh giá & uy tín | Đánh giá cụm sân, điểm uy tín người chơi và lịch sử biến động |
| 🧑‍💼 Chủ sân | Quản lý cụm sân & sân con, giờ hoạt động, bảng giá, lịch đặt, check-in QR (camera), thu tiền tại sân, thống kê doanh thu |
| 🛠️ Admin Web | Tổng quan hệ thống, duyệt cụm sân, quản lý người dùng |

### 2.4. Công nghệ sử dụng

| Thành phần | Công nghệ |
| --- | --- |
| **Mobile** (`/mobile`) | React Native 0.88, Expo SDK 58, Expo Router, TypeScript, TanStack React Query, Zustand, Axios, React Hook Form + Zod, Socket.IO Client, Expo Notifications, Expo Camera, Expo SecureStore |
| **Backend** (`/backend`) | Node.js, Express 5, TypeScript, Prisma ORM, PostgreSQL 16 + PostGIS, Socket.IO, JWT, Zod, node-cron, Expo Server SDK |
| **Web Admin** (`/web`) | HTML, CSS, JavaScript thuần (deploy trên Vercel; backend cũng phục vụ tại `/admin`) |
| **Hạ tầng** | Docker Compose (PostgreSQL + Adminer), Railway (deploy backend), Vercel (deploy Web Admin), EAS Build (build APK), Firebase Cloud Messaging (FCM V1 cho push notification) |

### 2.5. Cấu trúc thư mục

```
match-matching/
├── backend/                # REST API + Socket.IO server
│   ├── prisma/             # schema.prisma, migrations, seed.ts
│   ├── src/
│   │   ├── config/         # env, db, socket
│   │   ├── jobs/           # cron: hết hạn HOLD, chốt sự kiện, nhắc lịch
│   │   ├── middlewares/    # auth, validate, error
│   │   ├── modules/        # auth, complexes, bookings, matches, pickup, teams,
│   │   │                   # chat, notifications, calendar, reviews, owner, admin
│   │   └── utils/          # jwt, vietqr, momo-qr, checkin-qr, vn-time...
│   ├── docker-compose.yml
│   └── .env.example
├── mobile/                 # Ứng dụng Expo (React Native)
│   ├── src/app/            # Màn hình (file-based routing - Expo Router)
│   ├── src/features/       # API client theo từng module
│   ├── src/components/     # UI components
│   ├── src/services/       # axios, socket
│   ├── src/store/          # Zustand store
│   ├── app.json
│   └── eas.json
└── web/                    # Trang quản trị Admin
```

---

## ⚙️ 3. Hướng dẫn cài đặt

### 3.1. Yêu cầu môi trường

- [Node.js](https://nodejs.org/) **>= 20** và npm
- [Docker Desktop](https://www.docker.com/products/docker-desktop/) (để chạy PostgreSQL) – hoặc PostgreSQL 16 có cài PostGIS
- [Git](https://git-scm.com/)
- Điện thoại cài **Expo Go** (Android / iOS) **hoặc** Android Emulator
- Máy tính và điện thoại **kết nối cùng một mạng Wi-Fi** (khi chạy local)

### 3.2. Clone source code

```bash
git clone https://github.com/nkthang2003/match-matching.git
cd match-matching
```

### 3.3. Cài đặt & chạy Backend

```bash
cd backend

# 1. Cài thư viện
npm install

# 2. Tạo file môi trường từ file mẫu
cp .env.example .env          # Windows PowerShell: Copy-Item .env.example .env

# 3. Khởi động PostgreSQL (port 5433) + Adminer (port 8080) bằng Docker
docker compose up -d

# 4. Sinh Prisma Client và chạy migration
npx prisma generate
npx prisma migrate deploy

# 5. Nạp dữ liệu mẫu (tài khoản, cụm sân, đội, kèo...)
npx tsx prisma/seed.ts

# 6. Chạy server ở chế độ development
npm run dev
```

Các biến môi trường trong `backend/.env`:

| Biến | Ý nghĩa | Mặc định |
| --- | --- | --- |
| `PORT` | Cổng chạy server | `4000` |
| `DATABASE_URL` | Chuỗi kết nối PostgreSQL | `postgresql://postgres:postgres_dev_password@localhost:5433/pitch_match?schema=public` |
| `CLIENT_ORIGIN` | CORS origin | `*` |
| `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` | Khóa ký JWT (tối thiểu 16 ký tự) | _cần đổi_ |
| `JWT_ACCESS_EXPIRES_IN` / `JWT_REFRESH_EXPIRES_IN` | Thời hạn token | `30m` / `30d` |
| `TZ` | Múi giờ | `Asia/Ho_Chi_Minh` |

Sau khi chạy thành công:

- API: <http://localhost:4000/api/v1>
- Kiểm tra sức khỏe server: <http://localhost:4000/api/v1/health>
- Web Admin: <http://localhost:4000/admin>
- Adminer (xem CSDL): <http://localhost:8080> — Server `db`, User `postgres`, Password `postgres_dev_password`, Database `pitch_match`

> Build production: `npm run build` rồi `npm start`.

### 3.4. Cài đặt & chạy ứng dụng Mobile

```bash
cd mobile

# 1. Cài thư viện
npm install
```

**2. Cấu hình địa chỉ API** – tạo file `mobile/.env`, thay `192.168.x.x` bằng **địa chỉ IPv4 LAN** của máy đang chạy backend (xem bằng lệnh `ipconfig` trên Windows / `ifconfig` trên macOS/Linux):

```env
EXPO_PUBLIC_API_URL=http://192.168.x.x:4000/api/v1
EXPO_PUBLIC_SOCKET_URL=http://192.168.x.x:4000
```

> Có thể dùng luôn server đã deploy thay vì chạy backend local:
> ```env
> EXPO_PUBLIC_API_URL=https://match-matching-production.up.railway.app/api/v1
> EXPO_PUBLIC_SOCKET_URL=https://match-matching-production.up.railway.app
> ```

**3. Khởi chạy ứng dụng:**

```bash
npx expo start
```

- Quét mã QR bằng ứng dụng **Expo Go** trên điện thoại, hoặc
- Nhấn `a` để mở trên Android Emulator.

> 💡 Kiểm tra trên điện thoại: mở trình duyệt truy cập `http://192.168.x.x:4000/api/v1/health`, nếu trả về `ok` là điện thoại đã kết nối được tới backend.

### 3.5. Build file APK (tùy chọn)

```bash
npm install -g eas-cli
eas login
cd mobile
eas build -p android --profile preview
```

Profile `preview` / `production` trong `eas.json` đã được cấu hình build ra file **.apk** và trỏ tới server production trên Railway.

> **Push notification (FCM V1) trên APK:** Project đã cấu hình `mobile/google-services.json` cho package `com.matchmax.app` trong `mobile/app.json`. Khi build cho tài khoản Expo khác, cần upload **FCM V1 Service Account Key** của Firebase project lên EAS (`eas credentials`).

### 3.6. Chạy & truy cập Web Admin

- **Production (Vercel):** <https://matchmax-admin.vercel.app>
- **Local:** Backend phục vụ sẵn tại <http://localhost:4000/admin>, hoặc chạy riêng:

```bash
cd web
npm run dev      # mở http://localhost:3000
```

### 3.7. Tài khoản dùng thử (dữ liệu seed)

Mật khẩu chung cho tất cả tài khoản: **`Password123!`**

| Vai trò | Email |
| --- | --- |
| Quản trị viên | `admin@pitchmatch.vn` |
| Chủ sân | `owner@pitchmatch.vn` |
| Đội trưởng 1 | `captain1@pitchmatch.vn` |
| Đội trưởng 2 | `captain2@pitchmatch.vn` |
| Người chơi 1 | `player1@pitchmatch.vn` |
| Người chơi 2 | `player2@pitchmatch.vn` |

---

## 🔗 4. Liên kết

- **Repository:** <https://github.com/nkthang2003/match-matching>
- **Backend (deploy trên Railway):** <https://match-matching-production.up.railway.app/api/v1/health>
- **Web Admin (deploy trên Vercel):** <https://matchmax-admin.vercel.app>

---

<p align="center">© 2026 – Nguyễn Khắc Thắng (21521431) – SE405.R11 – UIT</p>
