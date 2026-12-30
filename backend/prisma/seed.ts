import "dotenv/config";
import { hash } from "bcryptjs";
import {
  ApprovalStatus,
  AttendanceResponse,
  BookingSlotStatus,
  BookingSource,
  BookingStatus,
  CostSplitType,
  MatchRequestStatus,
  MatchStatus,
  MatchMode,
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

  // 6b. Thêm dữ liệu cụm sân APPROVED phủ khắp các quận TP.HCM
  const extraComplexes: Array<{
    name: string;
    description: string;
    address: string;
    district: string;
    lat: number;
    lng: number;
    openTime: string;
    closeTime: string;
    amenities: string[];
    offPeak5: number;
    peak5: number;
    weekendPeak5: number;
    offPeak7?: number;
    peak7?: number;
    weekendPeak7?: number;
    includePitch7?: boolean;
    surface?: PitchSurface;
  }> = [
    {
      name: "Sân Bóng Quang Trung Arena",
      description:
        "Mặt cỏ FIFA mềm êm, hệ thống đèn LED chống chói, khu vực ngồi chờ thoáng mát.",
      address: "685 Quang Trung, Phường 11, Gò Vấp",
      district: "Gò Vấp",
      lat: 10.8362,
      lng: 106.6548,
      openTime: "06:00",
      closeTime: "23:00",
      amenities: ["Bãi giữ xe", "Đèn LED", "Nước uống", "Phòng thay đồ"],
      offPeak5: 230000,
      peak5: 330000,
      weekendPeak5: 380000,
      includePitch7: true,
      offPeak7: 420000,
      peak7: 580000,
      weekendPeak7: 640000,
    },
    {
      name: "Sân Bóng Đá Thanh Đa",
      description:
        "Không gian mát mẻ ven sông, thích hợp đá giao hữu buổi chiều tối và cuối tuần.",
      address: "27 Bình Quới, Phường 27, Bình Thạnh",
      district: "Bình Thạnh",
      lat: 10.8185,
      lng: 106.7279,
      openTime: "06:00",
      closeTime: "23:00",
      amenities: ["Bãi giữ xe", "Căng tin", "Đèn LED", "Cho thuê giày"],
      offPeak5: 240000,
      peak5: 360000,
      weekendPeak5: 410000,
      includePitch7: true,
      offPeak7: 440000,
      peak7: 620000,
      weekendPeak7: 680000,
    },
    {
      name: "Sân Bóng D2 Riverside",
      description:
        "Cụm sân trung tâm Bình Thạnh gần ngã tư Hàng Xanh, dễ hẹn kèo sau giờ làm.",
      address: "112 Nguyễn Gia Trí, Phường 25, Bình Thạnh",
      district: "Bình Thạnh",
      lat: 10.8021,
      lng: 106.7145,
      openTime: "06:00",
      closeTime: "23:00",
      amenities: ["Bãi giữ xe", "Wifi miễn phí", "Phòng thay đồ", "Nước uống"],
      offPeak5: 260000,
      peak5: 390000,
      weekendPeak5: 440000,
      surface: PitchSurface.ARTIFICIAL_TURF,
    },
    {
      name: "Sân Bóng Làng Đại Học",
      description:
        "Giá sinh viên dễ chịu, mặt sân thoát nước tốt, đông anh em cáp kèo mỗi tối.",
      address: "18 Đường Võ Trường Toản, Linh Trung, Thủ Đức",
      district: "Thủ Đức",
      lat: 10.8704,
      lng: 106.8031,
      openTime: "06:00",
      closeTime: "23:00",
      amenities: ["Bãi giữ xe", "Căng tin", "Nước uống"],
      offPeak5: 180000,
      peak5: 280000,
      weekendPeak5: 320000,
      includePitch7: true,
      offPeak7: 340000,
      peak7: 490000,
      weekendPeak7: 550000,
    },
    {
      name: "Sân Bóng Hiệp Bình Chánh",
      description:
        "Sân cỏ nhân tạo mới thay cuối năm, có mái che khu vực nghỉ giữa hiệp.",
      address: "320 Phạm Văn Đồng, Hiệp Bình Chánh, Thủ Đức",
      district: "Thủ Đức",
      lat: 10.8271,
      lng: 106.7204,
      openTime: "06:00",
      closeTime: "23:00",
      amenities: ["Bãi giữ xe", "Đèn LED", "Phòng thay đồ", "Wifi miễn phí"],
      offPeak5: 220000,
      peak5: 340000,
      weekendPeak5: 380000,
    },
    {
      name: "Sân Bóng Tao Đàn Mini",
      description:
        "Nằm ngay trung tâm Quận 1, di chuyển thuận tiện, mặt sân Futsal chuẩn thi đấu.",
      address: "01 Huyền Trân Công Chúa, Bến Thành, Quận 1",
      district: "Quận 1",
      lat: 10.7745,
      lng: 106.6929,
      openTime: "06:00",
      closeTime: "23:00",
      amenities: ["Bãi giữ xe", "Đèn LED", "Phòng thay đồ", "Cho thuê giày"],
      offPeak5: 320000,
      peak5: 480000,
      weekendPeak5: 540000,
      surface: PitchSurface.FUTSAL,
    },
    {
      name: "Sân Bóng Cầu Ông Lãnh",
      description:
        "Sân 5 người và sân 7 ghép ngay trung tâm, phù hợp team văn phòng Quận 1.",
      address: "156 Võ Văn Kiệt, Cầu Ông Lãnh, Quận 1",
      district: "Quận 1",
      lat: 10.7618,
      lng: 106.6956,
      openTime: "06:00",
      closeTime: "23:00",
      amenities: ["Bãi giữ xe", "Căng tin", "Nước uống", "Wifi miễn phí"],
      offPeak5: 300000,
      peak5: 450000,
      weekendPeak5: 500000,
      includePitch7: true,
      offPeak7: 550000,
      peak7: 780000,
      weekendPeak7: 850000,
    },
    {
      name: "Sân Bóng Kỳ Đồng Park",
      description:
        "Khu sân sạch đẹp ngay Quận 3, bãi giữ xe rộng rãi, an ninh tốt.",
      address: "24 Kỳ Đồng, Phường 9, Quận 3",
      district: "Quận 3",
      lat: 10.7819,
      lng: 106.6805,
      openTime: "06:00",
      closeTime: "23:00",
      amenities: ["Bãi giữ xe", "Đèn LED", "Phòng thay đồ", "Nước uống"],
      offPeak5: 290000,
      peak5: 430000,
      weekendPeak5: 490000,
    },
    {
      name: "Sân Bóng Phú Mỹ Hưng Arena",
      description:
        "Cụm sân tiêu chuẩn cao tại Quận 7, cỏ nhân tạo dày êm, ánh sáng cực đều.",
      address: "88 Nguyễn Văn Linh, Tân Phong, Quận 7",
      district: "Quận 7",
      lat: 10.7297,
      lng: 106.7061,
      openTime: "06:00",
      closeTime: "23:00",
      amenities: [
        "Bãi giữ xe",
        "Đèn LED",
        "Căng tin",
        "Phòng thay đồ",
        "Wifi miễn phí",
      ],
      offPeak5: 280000,
      peak5: 420000,
      weekendPeak5: 480000,
      includePitch7: true,
      offPeak7: 520000,
      peak7: 720000,
      weekendPeak7: 800000,
    },
    {
      name: "Sân Bóng Nam Sài Gòn",
      description:
        "Mặt sân thoáng rộng, có khu vực để ô tô và xe máy miễn phí.",
      address: "412 Huỳnh Tấn Phát, Bình Thuận, Quận 7",
      district: "Quận 7",
      lat: 10.7438,
      lng: 106.7302,
      openTime: "06:00",
      closeTime: "23:00",
      amenities: ["Bãi giữ xe", "Nước uống", "Đèn LED"],
      offPeak5: 240000,
      peak5: 360000,
      weekendPeak5: 400000,
    },
    {
      name: "Sân Bóng Cộng Hòa Turf",
      description:
        "Sân gần sân bay Tân Sơn Nhất, dễ di chuyển từ Tân Bình và Phú Nhuận.",
      address: "205 Cộng Hòa, Phường 13, Tân Bình",
      district: "Tân Bình",
      lat: 10.8016,
      lng: 106.6475,
      openTime: "06:00",
      closeTime: "23:00",
      amenities: ["Bãi giữ xe", "Đèn LED", "Căng tin", "Phòng thay đồ"],
      offPeak5: 260000,
      peak5: 380000,
      weekendPeak5: 430000,
      includePitch7: true,
      offPeak7: 480000,
      peak7: 650000,
      weekendPeak7: 720000,
    },
    {
      name: "Sân Bóng Rạch Miễu Mini",
      description:
        "Nằm cạnh khu thể thao Rạch Miễu, sân đẹp, có khu vực uống nước mát mẻ.",
      address: "01 Hoa Phượng, Phường 2, Phú Nhuận",
      district: "Phú Nhuận",
      lat: 10.7995,
      lng: 106.6889,
      openTime: "06:00",
      closeTime: "23:00",
      amenities: ["Bãi giữ xe", "Đèn LED", "Nước uống", "Cho thuê giày"],
      offPeak5: 270000,
      peak5: 400000,
      weekendPeak5: 460000,
    },
  ];

  for (const cfg of extraComplexes) {
    let complex = await prisma.pitchComplex.findFirst({
      where: { name: cfg.name, ownerId: owner.id },
    });
    if (!complex) {
      complex = await prisma.pitchComplex.create({
        data: {
          ownerId: owner.id,
          name: cfg.name,
          description: cfg.description,
          address: cfg.address,
          district: cfg.district,
          city: "TP. Hồ Chí Minh",
          lat: cfg.lat,
          lng: cfg.lng,
          openTime: cfg.openTime,
          closeTime: cfg.closeTime,
          amenities: cfg.amenities,
          imageUrls: [],
          approvalStatus: ApprovalStatus.APPROVED,
        },
      });
    }

    const p5a = await prisma.pitch.upsert({
      where: { complexId_name: { complexId: complex.id, name: "Sân 5A" } },
      update: {},
      create: {
        complexId: complex.id,
        name: "Sân 5A",
        pitchType: 5,
        surface: cfg.surface ?? PitchSurface.ARTIFICIAL_TURF,
        isActive: true,
      },
    });
    const p5b = await prisma.pitch.upsert({
      where: { complexId_name: { complexId: complex.id, name: "Sân 5B" } },
      update: {},
      create: {
        complexId: complex.id,
        name: "Sân 5B",
        pitchType: 5,
        surface: cfg.surface ?? PitchSurface.ARTIFICIAL_TURF,
        isActive: true,
      },
    });

    await seedPricingIfEmpty(p5a.id, cfg.offPeak5, cfg.peak5, cfg.weekendPeak5);
    await seedPricingIfEmpty(p5b.id, cfg.offPeak5, cfg.peak5, cfg.weekendPeak5);

    if (cfg.includePitch7 && cfg.offPeak7 && cfg.peak7 && cfg.weekendPeak7) {
      const p7 = await prisma.pitch.upsert({
        where: { complexId_name: { complexId: complex.id, name: "Sân 7A" } },
        update: {},
        create: {
          complexId: complex.id,
          name: "Sân 7A",
          pitchType: 7,
          surface: cfg.surface ?? PitchSurface.ARTIFICIAL_TURF,
          isActive: true,
        },
      });
      await seedPricingIfEmpty(
        p7.id,
        cfg.offPeak7,
        cfg.peak7,
        cfg.weekendPeak7,
      );
      await prisma.pitchLink.upsert({
        where: {
          parentPitchId_childPitchId: {
            parentPitchId: p7.id,
            childPitchId: p5a.id,
          },
        },
        update: {},
        create: { parentPitchId: p7.id, childPitchId: p5a.id },
      });
      await prisma.pitchLink.upsert({
        where: {
          parentPitchId_childPitchId: {
            parentPitchId: p7.id,
            childPitchId: p5b.id,
          },
        },
        update: {},
        create: { parentPitchId: p7.id, childPitchId: p5b.id },
      });
    }
  }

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
          mode: MatchMode.VERSUS_TEAM,
          skillLevel: SkillLevel.INTERMEDIATE,
          jerseyColor: "Đỏ",
          costSplitType: CostSplitType.SPLIT_50_50,
          status: MatchStatus.LOOKING_FOR_OPPONENT,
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

      const chatRoom = await tx.chatRoom.create({
        data: { matchId: match.id },
      });

      await tx.chatMessage.create({
        data: {
          roomId: chatRoom.id,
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
