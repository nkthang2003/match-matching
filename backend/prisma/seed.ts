import "dotenv/config";
import { hash } from "bcryptjs";
import {
  ApprovalStatus,
  AttendanceResponse,
  BookingSlotStatus,
  BookingSource,
  BookingStatus,
  ChatRoomType,
  CostSplitType,
  MatchRequestStatus,
  MatchStatus,
  MatchType,
  PaymentProvider,
  PaymentStatus,
  PickupApplicationStatus,
  PickupPostStatus,
  PitchSurface,
  PlayerPosition,
  PreferredFoot,
  SkillLevel,
  TeamRole,
  UserRole,
  UserStatus,
} from "@prisma/client";
import { prisma } from "../src/config/db";

const DEFAULT_PASSWORD = "Password123!";

/**
 * Tạo mốc thời gian theo múi giờ Việt Nam (+07:00),
 * không phụ thuộc timezone của máy Windows đang chạy.
 */
function vnDateTime(daysAhead: number, hour: number, minute = 0): Date {
  const vnNow = new Date(
    Date.now() + 7 * 60 * 60 * 1000 + daysAhead * 24 * 60 * 60 * 1000,
  );
  const datePart = vnNow.toISOString().slice(0, 10);
  const hh = String(hour).padStart(2, "0");
  const mm = String(minute).padStart(2, "0");
  return new Date(`${datePart}T${hh}:${mm}:00+07:00`);
}

async function seedPricingIfEmpty(
  pitchId: string,
  offPeakPrice: number,
  peakPrice: number,
  weekendPeakPrice: number,
) {
  const count = await prisma.pitchPricingRule.count({ where: { pitchId } });
  if (count > 0) return;

  await prisma.pitchPricingRule.createMany({
    data: [
      {
        pitchId,
        dayOfWeek: [1, 2, 3, 4, 5],
        startTime: "06:00",
        endTime: "17:00",
        pricePerHour: offPeakPrice,
        label: "Giờ thấp điểm (T2-T6)",
      },
      {
        pitchId,
        dayOfWeek: [1, 2, 3, 4, 5],
        startTime: "17:00",
        endTime: "23:00",
        pricePerHour: peakPrice,
        label: "Giờ vàng (T2-T6)",
      },
      {
        pitchId,
        dayOfWeek: [0, 6],
        startTime: "06:00",
        endTime: "17:00",
        pricePerHour: peakPrice,
        label: "Ban ngày (T7-CN)",
      },
      {
        pitchId,
        dayOfWeek: [0, 6],
        startTime: "17:00",
        endTime: "23:00",
        pricePerHour: weekendPeakPrice,
        label: "Giờ vàng (T7-CN)",
      },
    ],
  });
}

async function main() {
  console.log("Đang nạp dữ liệu mẫu...");
  const passwordHash = await hash(DEFAULT_PASSWORD, 10);

  // 1. Tài khoản mẫu (Admin, Owner, Captain, Player)
  const admin = await prisma.user.upsert({
    where: { email: "admin@pitchmatch.vn" },
    update: {},
    create: {
      email: "admin@pitchmatch.vn",
      phone: "0900000001",
      passwordHash,
      fullName: "Quản Trị Hệ Thống",
      role: UserRole.ADMIN,
      status: UserStatus.ACTIVE,
    },
  });

  const owner = await prisma.user.upsert({
    where: { email: "owner@pitchmatch.vn" },
    update: {},
    create: {
      email: "owner@pitchmatch.vn",
      phone: "0900000002",
      passwordHash,
      fullName: "Nguyễn Minh Chủ Sân",
      role: UserRole.OWNER,
      status: UserStatus.ACTIVE,
    },
  });

  const captain1 = await prisma.user.upsert({
    where: { email: "captain1@pitchmatch.vn" },
    update: {},
    create: {
      email: "captain1@pitchmatch.vn",
      phone: "0900000003",
      passwordHash,
      fullName: "Trần Quốc Huy",
      role: UserRole.USER,
      status: UserStatus.ACTIVE,
    },
  });

  const captain2 = await prisma.user.upsert({
    where: { email: "captain2@pitchmatch.vn" },
    update: {},
    create: {
      email: "captain2@pitchmatch.vn",
      phone: "0900000004",
      passwordHash,
      fullName: "Lê Hoàng Nam",
      role: UserRole.USER,
      status: UserStatus.ACTIVE,
    },
  });

  const player1 = await prisma.user.upsert({
    where: { email: "player1@pitchmatch.vn" },
    update: {},
    create: {
      email: "player1@pitchmatch.vn",
      phone: "0900000005",
      passwordHash,
      fullName: "Phạm Đức Anh",
      role: UserRole.USER,
      status: UserStatus.ACTIVE,
    },
  });

  const player2 = await prisma.user.upsert({
    where: { email: "player2@pitchmatch.vn" },
    update: {},
    create: {
      email: "player2@pitchmatch.vn",
      phone: "0900000006",
      passwordHash,
      fullName: "Võ Thành Tài",
      role: UserRole.USER,
      status: UserStatus.ACTIVE,
    },
  });

  // 2. Hồ sơ cầu thủ
  const profiles = [
    {
      userId: captain1.id,
      preferredPositions: [PlayerPosition.MF, PlayerPosition.FW],
      skillLevel: SkillLevel.INTERMEDIATE,
      preferredFoot: PreferredFoot.RIGHT,
      homeArea: "Gò Vấp",
      reliabilityScore: 100,
      bio: "Đội trưởng FC Bão Đêm, đá vui vẻ giữ chân.",
    },
    {
      userId: captain2.id,
      preferredPositions: [PlayerPosition.DF, PlayerPosition.MF],
      skillLevel: SkillLevel.INTERMEDIATE,
      preferredFoot: PreferredFoot.BOTH,
      homeArea: "Thủ Đức",
      reliabilityScore: 98,
      bio: "Nhận kèo giao hữu tối thứ 3 - thứ 6.",
    },
    {
      userId: player1.id,
      preferredPositions: [PlayerPosition.GK],
      skillLevel: SkillLevel.ADVANCED,
      preferredFoot: PreferredFoot.RIGHT,
      homeArea: "Gò Vấp",
      reliabilityScore: 100,
      bio: "Chuyên bắt gôn sân 5 và sân 7.",
    },
    {
      userId: player2.id,
      preferredPositions: [PlayerPosition.DF, PlayerPosition.MF],
      skillLevel: SkillLevel.BEGINNER,
      preferredFoot: PreferredFoot.LEFT,
      homeArea: "Bình Thạnh",
      reliabilityScore: 95,
      bio: "Hay đi đá vãng lai buổi tối sau giờ làm.",
    },
  ];

  for (const p of profiles) {
    await prisma.playerProfile.upsert({
      where: { userId: p.userId },
      update: {},
      create: p,
    });
  }

  // 3. Đội bóng mẫu & thành viên
  let team1 = await prisma.team.findFirst({
    where: { name: "FC Bão Đêm", captainId: captain1.id },
  });
  if (!team1) {
    team1 = await prisma.team.create({
      data: {
        name: "FC Bão Đêm",
        jerseyColor: "Đỏ",
        skillLevel: SkillLevel.INTERMEDIATE,
        area: "Gò Vấp",
        captainId: captain1.id,
      },
    });
  }

  let team2 = await prisma.team.findFirst({
    where: { name: "FC Phượng Hoàng", captainId: captain2.id },
  });
  if (!team2) {
    team2 = await prisma.team.create({
      data: {
        name: "FC Phượng Hoàng",
        jerseyColor: "Xanh dương",
        skillLevel: SkillLevel.INTERMEDIATE,
        area: "Thủ Đức",
        captainId: captain2.id,
      },
    });
  }

  await prisma.teamMember.upsert({
    where: { teamId_userId: { teamId: team1.id, userId: captain1.id } },
    update: {},
    create: { teamId: team1.id, userId: captain1.id, role: TeamRole.CAPTAIN },
  });
  await prisma.teamMember.upsert({
    where: { teamId_userId: { teamId: team1.id, userId: player1.id } },
    update: {},
    create: { teamId: team1.id, userId: player1.id, role: TeamRole.MEMBER },
  });
  await prisma.teamMember.upsert({
    where: { teamId_userId: { teamId: team2.id, userId: captain2.id } },
    update: {},
    create: { teamId: team2.id, userId: captain2.id, role: TeamRole.CAPTAIN },
  });

  // 4. Cụm sân mẫu (1 cụm APPROVED có sân ghép 5A + 5B -> 7A, 1 cụm PENDING để test Admin)
  let complex1 = await prisma.pitchComplex.findFirst({
    where: { name: "Cụm Sân Bóng Đá Hoàng Gia", ownerId: owner.id },
  });
  if (!complex1) {
    complex1 = await prisma.pitchComplex.create({
      data: {
        ownerId: owner.id,
        name: "Cụm Sân Bóng Đá Hoàng Gia",
        description:
          "Cỏ nhân tạo đạt chuẩn, đèn LED sáng rõ, có bãi giữ xe máy và canteen.",
        address: "123 Đường Số 10, Phường 11, Gò Vấp",
        district: "Gò Vấp",
        city: "TP. Hồ Chí Minh",
        lat: 10.8384,
        lng: 106.6657,
        openTime: "06:00",
        closeTime: "23:00",
        amenities: [
          "Bãi giữ xe",
          "Canteen",
          "Phòng thay đồ",
          "Cho thuê áo bib",
          "Wifi miễn phí",
        ],
        imageUrls: [],
        approvalStatus: ApprovalStatus.APPROVED,
      },
    });
  }

  let complex2 = await prisma.pitchComplex.findFirst({
    where: { name: "Sân Bóng Linh Xuân", ownerId: owner.id },
  });
  if (!complex2) {
    complex2 = await prisma.pitchComplex.create({
      data: {
        ownerId: owner.id,
        name: "Sân Bóng Linh Xuân",
        description: "Cụm sân mới mở đang chờ quản trị viên phê duyệt.",
        address: "45 Quốc Lộ 1K, Linh Xuân, Thủ Đức",
        district: "Thủ Đức",
        city: "TP. Hồ Chí Minh",
        lat: 10.8752,
        lng: 106.7644,
        openTime: "06:00",
        closeTime: "22:30",
        amenities: ["Bãi giữ xe", "Nước uống"],
        imageUrls: [],
        approvalStatus: ApprovalStatus.PENDING,
      },
    });
  }

  // 5. Các sân con & sân ghép
  const pitch5A = await prisma.pitch.upsert({
    where: { complexId_name: { complexId: complex1.id, name: "Sân 5A" } },
    update: {},
    create: {
      complexId: complex1.id,
      name: "Sân 5A",
      pitchType: 5,
      surface: PitchSurface.ARTIFICIAL_TURF,
      isActive: true,
    },
  });

  const pitch5B = await prisma.pitch.upsert({
    where: { complexId_name: { complexId: complex1.id, name: "Sân 5B" } },
    update: {},
    create: {
      complexId: complex1.id,
      name: "Sân 5B",
      pitchType: 5,
      surface: PitchSurface.ARTIFICIAL_TURF,
      isActive: true,
    },
  });

  const pitch7A = await prisma.pitch.upsert({
    where: { complexId_name: { complexId: complex1.id, name: "Sân 7A" } },
    update: {},
    create: {
      complexId: complex1.id,
      name: "Sân 7A",
      pitchType: 7,
      surface: PitchSurface.ARTIFICIAL_TURF,
      isActive: true,
    },
  });

  const pitch5Sub = await prisma.pitch.upsert({
    where: { complexId_name: { complexId: complex2.id, name: "Sân 5-01" } },
    update: {},
    create: {
      complexId: complex2.id,
      name: "Sân 5-01",
      pitchType: 5,
      surface: PitchSurface.ARTIFICIAL_TURF,
      isActive: true,
    },
  });

  // Liên kết ghép sân: 7A gồm 5A + 5B
  await prisma.pitchLink.upsert({
    where: {
      parentPitchId_childPitchId: {
        parentPitchId: pitch7A.id,
        childPitchId: pitch5A.id,
      },
    },
    update: {},
    create: { parentPitchId: pitch7A.id, childPitchId: pitch5A.id },
  });

  await prisma.pitchLink.upsert({
    where: {
      parentPitchId_childPitchId: {
        parentPitchId: pitch7A.id,
        childPitchId: pitch5B.id,
      },
    },
    update: {},
    create: { parentPitchId: pitch7A.id, childPitchId: pitch5B.id },
  });

  // 6. Bảng giá theo khung giờ
  await seedPricingIfEmpty(pitch5A.id, 250000, 350000, 400000);
  await seedPricingIfEmpty(pitch5B.id, 250000, 350000, 400000);
  await seedPricingIfEmpty(pitch7A.id, 450000, 600000, 650000);
  await seedPricingIfEmpty(pitch5Sub.id, 220000, 320000, 360000);

  // 7. Booking demo PM-DEMO-001 trên Sân 7A (1 slot chính + 2 slot khóa chéo Sân 5A, 5B)
  const existingBooking = await prisma.booking.findUnique({
    where: { bookingCode: "PM-DEMO-001" },
  });

  if (!existingBooking) {
    const startAt = vnDateTime(2, 18, 0);
    const endAt = vnDateTime(2, 19, 30);

    await prisma.$transaction(async (tx) => {
      const booking = await tx.booking.create({
        data: {
          bookingCode: "PM-DEMO-001",
          userId: captain1.id,
          pitchId: pitch7A.id,
          source: BookingSource.ONLINE,
          startAt,
          endAt,
          totalAmount: 900000, // 600k/giờ * 1.5h
          depositAmount: 300000,
          status: BookingStatus.CONFIRMED,
          qrToken: "QR-DEMO-001",
          note: "Đặt sân 7A giao hữu kết hợp tuyển thêm 3 bạn vãng lai.",
        },
      });

      await tx.bookingSlot.createMany({
        data: [
          {
            bookingId: booking.id,
            pitchId: pitch7A.id,
            startAt,
            endAt,
            status: BookingSlotStatus.CONFIRMED,
            isLinkedBlock: false,
          },
          {
            bookingId: booking.id,
            pitchId: pitch5A.id,
            startAt,
            endAt,
            status: BookingSlotStatus.BLOCKED,
            isLinkedBlock: true,
          },
          {
            bookingId: booking.id,
            pitchId: pitch5B.id,
            startAt,
            endAt,
            status: BookingSlotStatus.BLOCKED,
            isLinkedBlock: true,
          },
        ],
      });

      await tx.payment.create({
        data: {
          bookingId: booking.id,
          amount: 300000,
          provider: PaymentProvider.MOCK,
          providerTxnId: "MOCK-SEED-001",
          status: PaymentStatus.SUCCEEDED,
          paidAt: new Date(),
        },
      });

      const match = await tx.match.create({
        data: {
          bookingId: booking.id,
          creatorId: captain1.id,
          hostTeamId: team1.id,
          matchType: MatchType.BOTH,
          skillLevel: SkillLevel.INTERMEDIATE,
          jerseyColor: "Đỏ",
          costSplitType: CostSplitType.SPLIT_50_50,
          status: MatchStatus.OPEN,
          description:
            "Tìm kèo giao hữu nhẹ nhàng, thiếu thêm 3 anh em đá phụ.",
        },
      });

      await tx.matchRequest.create({
        data: {
          matchId: match.id,
          teamId: team2.id,
          message: "FC Phượng Hoàng xin giao lưu tối hôm đó nhé!",
          jerseyColor: "Xanh dương",
          status: MatchRequestStatus.PENDING,
        },
      });

      const pickupPost = await tx.pickupPost.create({
        data: {
          matchId: match.id,
          totalNeeded: 3,
          approvedCount: 1,
          feePerPlayer: 50000,
          neededPositions: [PlayerPosition.DF, PlayerPosition.MF],
          autoApprove: false,
          note: "Mang giày đinh TF, có mặt trước 15 phút.",
          status: PickupPostStatus.OPEN,
        },
      });

      await tx.pickupApplication.create({
        data: {
          pickupPostId: pickupPost.id,
          userId: player2.id,
          position: PlayerPosition.DF,
          note: "Mình chạy cánh trái hoặc trung vệ đều ổn.",
          status: PickupApplicationStatus.APPROVED,
          confirmedAt: new Date(),
        },
      });

      await tx.chatRoom.create({
        data: { matchId: match.id, type: ChatRoomType.FRIENDLY },
      });

      const pickupRoom = await tx.chatRoom.create({
        data: { matchId: match.id, type: ChatRoomType.PICKUP },
      });

      await tx.chatMessage.create({
        data: {
          roomId: pickupRoom.id,
          senderId: captain1.id,
          content: "Chào anh em vãng lai, 17h45 có mặt ở Sân 7A nhé!",
        },
      });

      await tx.matchAttendance.createMany({
        data: [
          {
            matchId: match.id,
            teamId: team1.id,
            userId: captain1.id,
            response: AttendanceResponse.GOING,
          },
          {
            matchId: match.id,
            teamId: team1.id,
            userId: player1.id,
            response: AttendanceResponse.GOING,
          },
        ],
      });

      await tx.notification.create({
        data: {
          userId: captain1.id,
          type: "MATCH_REQUEST_RECEIVED",
          title: "Có lời mời cáp kèo mới",
          body: "FC Phượng Hoàng đã gửi lời mời giao hữu cho kèo Sân 7A.",
          data: { matchId: match.id, bookingCode: booking.bookingCode },
          isRead: false,
        },
      });
    });

    console.log(
      "Đã tạo booking mẫu PM-DEMO-001 (Sân 7A + khóa chéo 5A, 5B) và kèo/vãng lai đi kèm.",
    );
  } else {
    console.log("Booking PM-DEMO-001 đã tồn tại, bỏ qua bước tạo trùng.");
  }

  console.log("Seed hoàn tất!");
  console.log("Tài khoản test (mật khẩu chung: Password123!):");
  console.log(`  - Admin   : ${admin.email}`);
  console.log(`  - Owner   : ${owner.email}`);
  console.log(`  - Captain : ${captain1.email} / ${captain2.email}`);
  console.log(`  - Player  : ${player1.email} / ${player2.email}`);
}

main()
  .catch((err) => {
    console.error("Lỗi khi chạy seed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
