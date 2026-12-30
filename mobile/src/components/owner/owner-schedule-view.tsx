import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { OperatingHoursModal } from "@/components/owner/operating-hours-modal";
import { checkInBookingApi } from "@/features/bookings/bookings.api";
import {
  cancelOwnerBookingApi,
  createManualBookingApi,
  listOwnerBookingsApi,
  listOwnerComplexesApi,
} from "@/features/owner/owner.api";
import { getApiErrorMessage } from "@/services/api";
import type {
  ApprovalStatus,
  BookingSource,
  BookingStatus,
  OwnerBookingItem,
  OwnerComplex,
  OwnerPitch,
  OwnerPricingRule,
} from "@/types/api";
import {
  addDaysToVnDate,
  formatVnTime,
  formatVnd,
  getDurationMinutes,
  getVnDateString,
  getVnDayChipLabel,
} from "@/utils/format";

const ACTIVE_BOOKING_STATUSES: BookingStatus[] = [
  "HOLD",
  "PENDING_CONFIRM",
  "CONFIRMED",
  "CHECKED_IN",
];

const TIMELINE_BOOKING_STATUSES: BookingStatus[] = [
  ...ACTIVE_BOOKING_STATUSES,
  "COMPLETED",
];

const APPROVAL_META: Record<
  ApprovalStatus,
  { label: string; bg: string; color: string }
> = {
  APPROVED: { label: "Đã duyệt", bg: "#DCFCE7", color: "#166534" },
  PENDING: { label: "Chờ duyệt", bg: "#FEF3C7", color: "#92400E" },
  REJECTED: { label: "Từ chối", bg: "#FEE2E2", color: "#991B1B" },
};

const SOURCE_LABELS: Record<string, string> = {
  ONLINE: "Khách online",
  WALK_IN: "Khách vãng lai",
  OWNER_BLOCK: "Khóa sân thủ công",
};

const STATUS_META: Record<
  BookingStatus,
  { label: string; bg: string; color: string }
> = {
  HOLD: { label: "Giữ chỗ", bg: "#FEF3C7", color: "#92400E" },
  PENDING_CONFIRM: { label: "Chờ xác nhận", bg: "#FEF3C7", color: "#92400E" },
  CONFIRMED: { label: "Đã xác nhận", bg: "#DCFCE7", color: "#166534" },
  CHECKED_IN: { label: "Đã check-in", bg: "#DBEAFE", color: "#1E40AF" },
  COMPLETED: { label: "Hoàn thành", bg: "#E2E8F0", color: "#334155" },
  CANCELLED: { label: "Đã hủy", bg: "#FEE2E2", color: "#991B1B" },
  EXPIRED: { label: "Hết hạn", bg: "#F1F5F9", color: "#64748B" },
};

function parseTimeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

function formatMinutes(minutes: number): string {
  const h = String(Math.floor(minutes / 60)).padStart(2, "0");
  const m = String(minutes % 60).padStart(2, "0");
  return `${h}:${m}`;
}

function vnDayOfWeek(dateStr: string): number {
  return new Date(`${dateStr}T12:00:00+07:00`).getUTCDay();
}

function vnTimestampMs(dateStr: string, minutes: number): number {
  const dayStart = new Date(`${dateStr}T00:00:00+07:00`).getTime();
  return dayStart + minutes * 60_000;
}

function vnIsoFromMinutes(dateStr: string, minutes: number): string {
  if (minutes >= 1440) {
    const nextDate = addDaysToVnDate(dateStr, 1);
    const rem = minutes - 1440;
    return `${nextDate}T${formatMinutes(rem)}:00+07:00`;
  }
  return `${dateStr}T${formatMinutes(minutes)}:00+07:00`;
}

function findPricingRule(
  rules: OwnerPricingRule[],
  dayOfWeek: number,
  minute: number,
): OwnerPricingRule | undefined {
  return rules.find(
    (r) =>
      r.dayOfWeek.includes(dayOfWeek) &&
      parseTimeToMinutes(r.startTime) <= minute &&
      parseTimeToMinutes(r.endTime) > minute,
  );
}

function estimateRangePrice(
  rules: OwnerPricingRule[],
  dateStr: string,
  startMin: number,
  endMin: number,
): number | null {
  const dow = vnDayOfWeek(dateStr);
  let total = 0;
  for (let m = startMin; m < endMin; m += 30) {
    const rule = findPricingRule(rules, dow, m);
    if (!rule) return null;
    total += rule.pricePerHour / 2;
  }
  return Math.round(total);
}

type SlotVisualKind =
  | "FREE"
  | "PAST"
  | "INACTIVE"
  | "ONLINE"
  | "WALK_IN"
  | "CHECKED_IN"
  | "COMPLETED"
  | "OWNER_BLOCK"
  | "HOLD"
  | "LINKED";

interface SlotCellInfo {
  startMin: number;
  endMin: number;
  startLabel: string;
  endLabel: string;
  kind: SlotVisualKind;
  booking: OwnerBookingItem | null;
  isLinked: boolean;
  priceHalfHour: number | null;
}

const GRID_COLS = 5;

function getShortCustomerName(booking: OwnerBookingItem): string {
  const raw =
    booking.source === "WALK_IN" ? booking.guestName : booking.user.fullName;
  const parts = (raw ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "...";
  return parts[parts.length - 1];
}

function isSameBookingSlot(
  a: SlotCellInfo | null,
  b: SlotCellInfo | null,
): boolean {
  if (!a?.booking || !b?.booking) return false;
  return a.booking.id === b.booking.id && a.isLinked === b.isLinked;
}

function isSameCustomerSlot(
  a: SlotCellInfo | null,
  b: SlotCellInfo | null,
): boolean {
  if (!a?.booking || !b?.booking) return false;
  if (a.isLinked !== b.isLinked) return false;
  return isSameCustomerBookings(a.booking, b.booking);
}

function chunkSlots<T>(items: T[], size: number): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    rows.push(items.slice(i, i + size));
  }
  return rows;
}

function getShortKindLabel(kind: SlotVisualKind): string {
  switch (kind) {
    case "ONLINE":
      return "Online";
    case "WALK_IN":
      return "V.lai";
    case "CHECKED_IN":
      return "Vào";
    case "COMPLETED":
      return "Xong";
    case "OWNER_BLOCK":
      return "Khóa";
    case "HOLD":
      return "Giữ";
    case "LINKED":
      return "Gộp";
    case "INACTIVE":
      return "Tắt";
    case "PAST":
      return "Qua";
    default:
      return "Trống";
  }
}

function normalizePhone(phone: string | null | undefined): string {
  return (phone ?? "").replace(/\D/g, "");
}

function normalizeName(name: string | null | undefined): string {
  return (name ?? "").trim().toLowerCase().replace(/\s+/g, " ");
}

function isSameCustomerBookings(
  a: OwnerBookingItem,
  b: OwnerBookingItem,
): boolean {
  if (a.source === "OWNER_BLOCK" || b.source === "OWNER_BLOCK") return false;
  if (a.source === "ONLINE" && b.source === "ONLINE") {
    return a.userId === b.userId;
  }
  const phoneA = normalizePhone(
    a.source === "WALK_IN" ? a.guestPhone : a.user.phone,
  );
  const phoneB = normalizePhone(
    b.source === "WALK_IN" ? b.guestPhone : b.user.phone,
  );
  if (phoneA.length >= 8 && phoneB.length >= 8 && phoneA === phoneB) {
    return true;
  }
  const nameA = normalizeName(
    a.source === "WALK_IN" ? a.guestName : a.user.fullName,
  );
  const nameB = normalizeName(
    b.source === "WALK_IN" ? b.guestName : b.user.fullName,
  );
  return Boolean(nameA && nameB && nameA === nameB);
}

function DashedCutEdge({
  side,
  color,
}: {
  side: "left" | "right";
  color: string;
}) {
  return (
    <View
      pointerEvents="none"
      style={[
        styles.dashedEdge,
        side === "left" ? styles.dashedEdgeLeft : styles.dashedEdgeRight,
      ]}
    >
      {[0, 1, 2, 3].map((i) => (
        <View
          key={i}
          style={[styles.dashSegment, { backgroundColor: color }]}
        />
      ))}
    </View>
  );
}

function getBlockTheme(kind: SlotVisualKind) {
  switch (kind) {
    case "ONLINE":
      return {
        bg: "#E8F7EE",
        border: "#86EFAC",
        accent: "#0F8A43",
        title: "#064E3B",
        meta: "#166534",
        badgeBg: "#0F8A43",
        badgeText: "#FFFFFF",
        label: "Online",
      };
    case "WALK_IN":
      return {
        bg: "#FFF7ED",
        border: "#FDBA74",
        accent: "#EA580C",
        title: "#7C2D12",
        meta: "#9A3412",
        badgeBg: "#EA580C",
        badgeText: "#FFFFFF",
        label: "Vãng lai",
      };
    case "CHECKED_IN":
      return {
        bg: "#EFF6FF",
        border: "#93C5FD",
        accent: "#2563EB",
        title: "#1E3A8A",
        meta: "#1D4ED8",
        badgeBg: "#2563EB",
        badgeText: "#FFFFFF",
        label: "Đã check-in",
      };
    case "COMPLETED":
      return {
        bg: "#F8FAFC",
        border: "#CBD5E1",
        accent: "#475569",
        title: "#1E293B",
        meta: "#475569",
        badgeBg: "#475569",
        badgeText: "#FFFFFF",
        label: "Hoàn thành",
      };
    case "OWNER_BLOCK":
      return {
        bg: "#F1F5F9",
        border: "#CBD5E1",
        accent: "#64748B",
        title: "#334155",
        meta: "#475569",
        badgeBg: "#475569",
        badgeText: "#FFFFFF",
        label: "Khóa sân",
      };
    case "HOLD":
      return {
        bg: "#FFFBEB",
        border: "#FCD34D",
        accent: "#D97706",
        title: "#78350F",
        meta: "#92400E",
        badgeBg: "#D97706",
        badgeText: "#FFFFFF",
        label: "Giữ chỗ",
      };
    case "LINKED":
      return {
        bg: "#F5F3FF",
        border: "#C4B5FD",
        accent: "#7C3AED",
        title: "#4C1D95",
        meta: "#5B21B6",
        badgeBg: "#7C3AED",
        badgeText: "#FFFFFF",
        label: "Khóa gộp",
      };
    default:
      return {
        bg: "#FFFFFF",
        border: "#DCE5DF",
        accent: "#0F8A43",
        title: "#14201A",
        meta: "#475569",
        badgeBg: "#E6F5EC",
        badgeText: "#0A6631",
        label: "Trống",
      };
  }
}

export function OwnerScheduleView() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();

  const dateOptions = useMemo(() => {
    const today = getVnDateString();
    return Array.from({ length: 7 }, (_, index) => {
      const value = addDaysToVnDate(today, index);
      return { value, ...getVnDayChipLabel(value, index) };
    });
  }, []);

  const [selectedComplexId, setSelectedComplexId] = useState<string | null>(
    null,
  );
  const [selectedDate, setSelectedDate] = useState(dateOptions[0].value);
  const [pitchTypeFilter, setPitchTypeFilter] = useState<number | undefined>(
    undefined,
  );
  const [hoursModalVisible, setHoursModalVisible] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  // Modal chi tiết ô đã đặt
  const [activeBooking, setActiveBooking] = useState<{
    booking: OwnerBookingItem;
    isLinked: boolean;
    pitchName: string;
  } | null>(null);

  // Modal tạo đơn vãng lai / khóa sân
  const [manualSlot, setManualSlot] = useState<{
    pitch: OwnerPitch;
    startMin: number;
  } | null>(null);
  const [manualSource, setManualSource] = useState<"WALK_IN" | "OWNER_BLOCK">(
    "WALK_IN",
  );
  const [durationMin, setDurationMin] = useState(60);
  const [guestName, setGuestName] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [note, setNote] = useState("");

  const complexesQuery = useQuery({
    queryKey: ["owner", "complexes"],
    queryFn: listOwnerComplexesApi,
  });

  const complexes = useMemo(
    () => complexesQuery.data ?? [],
    [complexesQuery.data],
  );

  const activeComplex: OwnerComplex | null = useMemo(
    () =>
      complexes.find((c) => c.id === selectedComplexId) ?? complexes[0] ?? null,
    [complexes, selectedComplexId],
  );

  const bookingsQuery = useQuery({
    queryKey: ["owner", "bookings", activeComplex?.id ?? "", selectedDate],
    queryFn: () =>
      listOwnerBookingsApi({
        complexId: activeComplex!.id,
        date: selectedDate,
        limit: 100,
      }),
    enabled: Boolean(activeComplex?.id),
  });

  const bookings = useMemo(
    () => bookingsQuery.data?.items ?? [],
    [bookingsQuery.data?.items],
  );

  const timelineBookings = useMemo(
    () => bookings.filter((b) => TIMELINE_BOOKING_STATUSES.includes(b.status)),
    [bookings],
  );

  const stats = useMemo(() => {
    let customerBookings = 0;
    let checkedIn = 0;
    let blocked = 0;
    let revenue = 0;

    for (const b of bookings) {
      if (b.status === "CANCELLED" || b.status === "EXPIRED") continue;
      if (b.source === "OWNER_BLOCK") {
        if (ACTIVE_BOOKING_STATUSES.includes(b.status)) blocked += 1;
        continue;
      }
      customerBookings += 1;
      if (b.status === "CHECKED_IN" || b.status === "COMPLETED") {
        checkedIn += 1;
      }
      if (
        b.status === "CONFIRMED" ||
        b.status === "CHECKED_IN" ||
        b.status === "COMPLETED"
      ) {
        revenue += b.totalAmount;
      }
    }

    return { customerBookings, checkedIn, blocked, revenue };
  }, [bookings]);

  const pitchTypes = useMemo(() => {
    const list = activeComplex?.pitches ?? [];
    return Array.from(new Set(list.map((p) => p.pitchType))).sort(
      (a, b) => a - b,
    );
  }, [activeComplex?.pitches]);

  const visiblePitches = useMemo(() => {
    const list = activeComplex?.pitches ?? [];
    if (!pitchTypeFilter) return list;
    return list.filter((p) => p.pitchType === pitchTypeFilter);
  }, [activeComplex?.pitches, pitchTypeFilter]);

  const openMin = activeComplex
    ? parseTimeToMinutes(activeComplex.openTime)
    : 360;
  const closeMin = activeComplex
    ? parseTimeToMinutes(activeComplex.closeTime)
    : 1380;
  const dayOfWeek = vnDayOfWeek(selectedDate);

  function buildSlotsForPitch(pitch: OwnerPitch): SlotCellInfo[] {
    const result: SlotCellInfo[] = [];
    for (let m = openMin; m + 30 <= closeMin; m += 30) {
      const sMs = vnTimestampMs(selectedDate, m);
      const eMs = vnTimestampMs(selectedDate, m + 30);

      let matchedPrimary: OwnerBookingItem | null = null;
      let matchedLinked: OwnerBookingItem | null = null;

      for (const b of timelineBookings) {
        const bStart = new Date(b.startAt).getTime();
        const bEnd = new Date(b.endAt).getTime();
        if (bStart >= eMs || bEnd <= sMs) continue;

        const pitchSlot = b.slots.find((s) => s.pitchId === pitch.id);
        if (pitchSlot) {
          if (!pitchSlot.isLinkedBlock) {
            matchedPrimary = b;
            break;
          }
          if (!matchedLinked) {
            matchedLinked = b;
          }
        } else if (b.pitchId === pitch.id) {
          matchedPrimary = b;
          break;
        }
      }

      const rule = findPricingRule(pitch.pricingRules, dayOfWeek, m);
      const priceHalfHour = rule ? Math.round(rule.pricePerHour / 2) : null;

      let kind: SlotVisualKind = "FREE";
      let booking: OwnerBookingItem | null = null;
      let isLinked = false;

      if (matchedPrimary) {
        booking = matchedPrimary;
        if (matchedPrimary.status === "COMPLETED") {
          kind = "COMPLETED";
        } else if (matchedPrimary.status === "CHECKED_IN") {
          kind = "CHECKED_IN";
        } else if (
          matchedPrimary.status === "HOLD" ||
          matchedPrimary.status === "PENDING_CONFIRM"
        ) {
          kind = "HOLD";
        } else if (matchedPrimary.source === "OWNER_BLOCK") {
          kind = "OWNER_BLOCK";
        } else if (matchedPrimary.source === "WALK_IN") {
          kind = "WALK_IN";
        } else {
          kind = "ONLINE";
        }
      } else if (matchedLinked) {
        booking = matchedLinked;
        isLinked = true;
        kind = "LINKED";
      } else if (!pitch.isActive) {
        kind = "INACTIVE";
      } else if (sMs <= nowMs) {
        kind = "PAST";
      }

      result.push({
        startMin: m,
        endMin: m + 30,
        startLabel: formatMinutes(m),
        endLabel: formatMinutes(m + 30),
        kind,
        booking,
        isLinked,
        priceHalfHour,
      });
    }
    return result;
  }

  function invalidateOwnerData() {
    void queryClient.invalidateQueries({ queryKey: ["owner", "bookings"] });
    void queryClient.invalidateQueries({ queryKey: ["owner", "complexes"] });
    void queryClient.invalidateQueries({ queryKey: ["complexes"] });
    void queryClient.invalidateQueries({ queryKey: ["bookings"] });
  }

  const checkInMutation = useMutation({
    mutationFn: (bookingCode: string) => checkInBookingApi({ bookingCode }),
    onSuccess: (updated) => {
      setActiveBooking(null);
      invalidateOwnerData();
      Alert.alert(
        "Check-in thành công",
        `Đã check-in đơn ${updated.bookingCode} (${updated.user.fullName}).`,
      );
    },
    onError: (err) => {
      Alert.alert(
        "Không thể check-in",
        getApiErrorMessage(err, "Vui lòng kiểm tra trạng thái đơn."),
      );
    },
  });

  const cancelManualMutation = useMutation({
    mutationFn: (bookingId: string) => cancelOwnerBookingApi(bookingId),
    onSuccess: () => {
      setActiveBooking(null);
      invalidateOwnerData();
      Alert.alert("Đã cập nhật", "Khung giờ đã được mở trống trở lại.");
    },
    onError: (err) => {
      Alert.alert(
        "Không thể hủy",
        getApiErrorMessage(err, "Vui lòng thử lại."),
      );
    },
  });

  const createManualMutation = useMutation({
    mutationFn: () => {
      if (!manualSlot) throw new Error("Thiếu thông tin khung giờ");
      const startAt = vnIsoFromMinutes(selectedDate, manualSlot.startMin);
      const endAt = vnIsoFromMinutes(
        selectedDate,
        manualSlot.startMin + durationMin,
      );
      return createManualBookingApi({
        pitchId: manualSlot.pitch.id,
        source: manualSource,
        startAt,
        endAt,
        ...(manualSource === "WALK_IN"
          ? {
              guestName: guestName.trim(),
              ...(guestPhone.trim() ? { guestPhone: guestPhone.trim() } : {}),
            }
          : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
      });
    },
    onSuccess: () => {
      const label =
        manualSource === "WALK_IN"
          ? "Đã tạo đơn khách vãng lai"
          : "Đã khóa khung giờ";
      setManualSlot(null);
      setGuestName("");
      setGuestPhone("");
      setNote("");
      invalidateOwnerData();
      Alert.alert("Thành công", label);
    },
    onError: (err) => {
      Alert.alert(
        "Không thể lưu",
        getApiErrorMessage(
          err,
          "Khung giờ có thể bị trùng hoặc nằm ngoài giờ mở cửa.",
        ),
      );
      void bookingsQuery.refetch();
    },
  });

  function openManualModal(pitch: OwnerPitch, startMin: number) {
    const maxFromClose = Math.max(30, closeMin - startMin);
    setManualSlot({ pitch, startMin });
    setManualSource("WALK_IN");
    setDurationMin(maxFromClose >= 60 ? 60 : 30);
    setGuestName("");
    setGuestPhone("");
    setNote("");
  }

  function confirmCancelManual(booking: OwnerBookingItem) {
    const isBlock = booking.source === "OWNER_BLOCK";
    Alert.alert(
      isBlock ? "Mở khóa khung giờ" : "Hủy đơn khách vãng lai",
      isBlock
        ? `Mở lại khung giờ ${formatVnTime(booking.startAt)} – ${formatVnTime(booking.endAt)} trên ${booking.pitch.name}?`
        : `Hủy đơn ${booking.bookingCode} (${booking.guestName ?? "khách vãng lai"}) và nhả lại khung giờ?`,
      [
        { text: "Không", style: "cancel" },
        {
          text: isBlock ? "Mở khóa" : "Hủy đơn",
          style: "destructive",
          onPress: () => cancelManualMutation.mutate(booking.id),
        },
      ],
    );
  }

  const manualDurations = useMemo(() => {
    if (!manualSlot) return [];
    const candidates =
      manualSource === "OWNER_BLOCK"
        ? [30, 60, 90, 120, 180, 240, 360]
        : [30, 60, 90, 120, 180, 240];
    return candidates.filter((d) => manualSlot.startMin + d <= closeMin);
  }, [manualSlot, manualSource, closeMin]);

  const manualEstimatedPrice = useMemo(() => {
    if (!manualSlot || manualSource !== "WALK_IN") return null;
    return estimateRangePrice(
      manualSlot.pitch.pricingRules,
      selectedDate,
      manualSlot.startMin,
      manualSlot.startMin + durationMin,
    );
  }, [manualSlot, manualSource, selectedDate, durationMin]);

  if (complexesQuery.isLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#0F8A43" />
        <Text style={styles.muted}>Đang tải lịch cụm sân...</Text>
      </View>
    );
  }

  if (complexesQuery.error) {
    return (
      <View style={styles.center}>
        <Text style={styles.errorText}>
          {getApiErrorMessage(
            complexesQuery.error,
            "Không tải được danh sách cụm sân của bạn.",
          )}
        </Text>
        <Pressable
          style={styles.retryBtn}
          onPress={() => void complexesQuery.refetch()}
        >
          <Text style={styles.retryText}>Thử lại</Text>
        </Pressable>
      </View>
    );
  }

  if (!activeComplex) {
    return (
      <View style={styles.center}>
        <Text style={styles.emptyEmoji}>🏟️</Text>
        <Text style={styles.emptyTitle}>Bạn chưa có cụm sân nào</Text>
        <Text style={styles.emptyDesc}>
          Tạo cụm sân đầu tiên để cấu hình giờ mở cửa, sân con, bảng giá và theo
          dõi lịch đặt sân.
        </Text>
        <Pressable
          style={styles.primaryActionBtn}
          onPress={() => router.push("/owner/complex-form" as never)}
        >
          <Text style={styles.primaryActionText}>＋ Tạo cụm sân đầu tiên</Text>
        </Pressable>
      </View>
    );
  }

  const approval = APPROVAL_META[activeComplex.approvalStatus];
  const canSubmitManual =
    Boolean(manualSlot) &&
    (manualSource === "OWNER_BLOCK" || guestName.trim().length > 0) &&
    !createManualMutation.isPending;

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: 28 + insets.bottom },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={complexesQuery.isRefetching || bookingsQuery.isRefetching}
            onRefresh={() => {
              setNowMs(Date.now());
              void complexesQuery.refetch();
              void bookingsQuery.refetch();
            }}
            tintColor="#0F8A43"
          />
        }
      >
        {complexes.length > 1 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.complexSwitchRow}
          >
            {complexes.map((c) => {
              const active = c.id === activeComplex.id;
              return (
                <Pressable
                  key={c.id}
                  style={[styles.switchChip, active && styles.switchChipActive]}
                  onPress={() => {
                    setSelectedComplexId(c.id);
                    setPitchTypeFilter(undefined);
                  }}
                >
                  <Text
                    style={[
                      styles.switchChipText,
                      active && styles.switchChipTextActive,
                    ]}
                    numberOfLines={1}
                  >
                    {c.name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}

        <View style={styles.headerCard}>
          <View style={styles.headerTop}>
            <View style={styles.flex}>
              <Text style={styles.complexName} numberOfLines={1}>
                {activeComplex.name}
              </Text>
              <Text style={styles.complexAddress} numberOfLines={1}>
                {activeComplex.address}, {activeComplex.district}
              </Text>
            </View>
            <View style={[styles.approvalBadge, { backgroundColor: approval.bg }]}>
              <Text style={[styles.approvalText, { color: approval.color }]}>
                {approval.label}
              </Text>
            </View>
          </View>

          <View style={styles.headerActions}>
            <Pressable
              style={styles.hoursPill}
              onPress={() => setHoursModalVisible(true)}
            >
              <Text style={styles.hoursPillText}>
                {activeComplex.openTime} – {activeComplex.closeTime}
              </Text>
              <Text style={styles.hoursEditTag}>Đổi giờ</Text>
            </Pressable>

            <Pressable
              style={styles.pricePill}
              onPress={() =>
                router.push({
                  pathname: "/owner/pitch-manage" as never,
                  params: { complexId: activeComplex.id },
                })
              }
            >
              <Text style={styles.pricePillText}>Bảng giá</Text>
            </Pressable>

            <Pressable
              style={styles.checkInPill}
              onPress={() => router.push("/owner/check-in")}
            >
              <Text style={styles.checkInPillText}>Check-in mã/QR</Text>
            </Pressable>
          </View>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.dateRow}
        >
          {dateOptions.map((item) => {
            const active = item.value === selectedDate;
            return (
              <Pressable
                key={item.value}
                style={[styles.dateChip, active && styles.dateChipActive]}
                onPress={() => setSelectedDate(item.value)}
              >
                <Text style={[styles.dateTop, active && styles.dateTextActive]}>
                  {item.top}
                </Text>
                <Text
                  style={[styles.dateBottom, active && styles.dateTextActive]}
                >
                  {item.bottom}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={styles.kpiRow}>
          <View style={styles.kpiCard}>
            <Text style={styles.kpiValue}>{stats.customerBookings}</Text>
            <Text style={styles.kpiLabel}>Đơn đặt</Text>
          </View>
          <View style={styles.kpiCard}>
            <Text style={[styles.kpiValue, { color: "#1D4ED8" }]}>
              {stats.checkedIn}
            </Text>
            <Text style={styles.kpiLabel}>Check-in</Text>
          </View>
          <View style={styles.kpiCard}>
            <Text style={[styles.kpiValue, { color: "#475569" }]}>
              {stats.blocked}
            </Text>
            <Text style={styles.kpiLabel}>Khóa sân</Text>
          </View>
          <View style={[styles.kpiCard, styles.kpiCardWide]}>
            <Text
              style={[styles.kpiValue, { color: "#0F8A43", fontSize: 15 }]}
              numberOfLines={1}
            >
              {formatVnd(stats.revenue)}
            </Text>
            <Text style={styles.kpiLabel}>Dự kiến thu</Text>
          </View>
        </View>

        {pitchTypes.length > 1 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterRow}
          >
            <Pressable
              style={[
                styles.filterChip,
                pitchTypeFilter === undefined && styles.filterChipActive,
              ]}
              onPress={() => setPitchTypeFilter(undefined)}
            >
              <Text
                style={[
                  styles.filterText,
                  pitchTypeFilter === undefined && styles.filterTextActive,
                ]}
              >
                Tất cả ({activeComplex.pitches.length})
              </Text>
            </Pressable>
            {pitchTypes.map((type) => {
              const active = pitchTypeFilter === type;
              return (
                <Pressable
                  key={type}
                  style={[styles.filterChip, active && styles.filterChipActive]}
                  onPress={() => setPitchTypeFilter(type)}
                >
                  <Text
                    style={[
                      styles.filterText,
                      active && styles.filterTextActive,
                    ]}
                  >
                    Sân {type}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}

        <View style={styles.legendRow}>
          <LegendDot boxStyle={styles.slotFree} label="Trống" />
          <LegendDot boxStyle={styles.slotOnline} label="Online" />
          <LegendDot boxStyle={styles.slotWalkIn} label="Vãng lai" />
          <LegendDot boxStyle={styles.slotCheckedIn} label="Check-in" />
          <LegendDot boxStyle={styles.slotCompleted} label="Hoàn thành" />
          <LegendDot boxStyle={styles.slotBlocked} label="Khóa" />
          <LegendDot boxStyle={styles.slotLinked} label="Gộp" />
          <LegendDot boxStyle={styles.slotHold} label="Giữ chỗ" />
        </View>

        <Text style={styles.tipText}>
          Các ô liên tiếp cùng 1 khách được nối liền thành 1 dải; khi xuống
          hàng hai mép phải/trái sẽ cắt phẳng như 1 khối liền mạch. Chạm ô trống
          để tạo đơn vãng lai hoặc khóa sân.
        </Text>

        {bookingsQuery.isLoading ? (
          <View style={styles.loadingBlock}>
            <ActivityIndicator color="#0F8A43" />
            <Text style={styles.muted}>Đang tải lịch sân ngày {selectedDate}...</Text>
          </View>
        ) : bookingsQuery.error ? (
          <View style={styles.loadingBlock}>
            <Text style={styles.errorText}>
              {getApiErrorMessage(bookingsQuery.error, "Không tải được lịch sân.")}
            </Text>
            <Pressable
              style={styles.retryBtn}
              onPress={() => void bookingsQuery.refetch()}
            >
              <Text style={styles.retryText}>Thử lại</Text>
            </Pressable>
          </View>
        ) : visiblePitches.length === 0 ? (
          <View style={styles.emptyPitchBox}>
            <Text style={styles.emptyPitchTitle}>
              Cụm sân này chưa có sân con nào
            </Text>
            <Text style={styles.muted}>
              Thêm sân 5, sân 7 hoặc sân 11 và cấu hình bảng giá để bắt đầu nhận
              lịch.
            </Text>
            <Pressable
              style={styles.primaryActionBtn}
              onPress={() =>
                router.push({
                  pathname: "/owner/pitch-manage" as never,
                  params: { complexId: activeComplex.id },
                })
              }
            >
              <Text style={styles.primaryActionText}>Quản lý sân & bảng giá</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.pitchList}>
            {visiblePitches.map((pitch) => {
              const slots = buildSlotsForPitch(pitch);
              const occupiedCount = slots.filter(
                (s) => s.booking !== null,
              ).length;

              return (
                <View
                  key={pitch.id}
                  style={[
                    styles.pitchCard,
                    !pitch.isActive && styles.pitchCardInactive,
                  ]}
                >
                  <View style={styles.pitchHeader}>
                    <View style={styles.flex}>
                      <View style={styles.pitchTitleLine}>
                        <Text style={styles.pitchName}>{pitch.name}</Text>
                        <View style={styles.pitchTypeBadge}>
                          <Text style={styles.pitchTypeText}>
                            Sân {pitch.pitchType}
                          </Text>
                        </View>
                        {!pitch.isActive ? (
                          <View style={styles.inactiveBadge}>
                            <Text style={styles.inactiveText}>Tạm ngưng</Text>
                          </View>
                        ) : null}
                      </View>
                      {pitch.parentPitches.length > 0 ? (
                        <Text style={styles.linkHint}>
                          Thuộc sân gộp:{" "}
                          {pitch.parentPitches.map((p) => p.name).join(", ")}
                        </Text>
                      ) : null}
                      {pitch.childPitches.length > 0 ? (
                        <Text style={styles.linkHint}>
                          Gộp từ:{" "}
                          {pitch.childPitches.map((p) => p.name).join(", ")}
                        </Text>
                      ) : null}
                    </View>
                    <Text style={styles.occupiedText}>
                      {occupiedCount}/{slots.length} ô
                    </Text>
                  </View>

                  <View style={styles.ribbonGrid}>
                    {chunkSlots(slots, GRID_COLS).map((row, rowIndex) => (
                      <View key={`${pitch.id}-r-${rowIndex}`} style={styles.gridRow}>
                        {row.map((slot, col) => {
                          const globalIdx = rowIndex * GRID_COLS + col;
                          const prevSlot =
                            globalIdx > 0 ? slots[globalIdx - 1] : null;
                          const nextSlot =
                            globalIdx < slots.length - 1
                              ? slots[globalIdx + 1]
                              : null;

                          const isRowStart = col === 0;
                          const isRowEnd = col === GRID_COLS - 1;

                          const prevSameBooking = isSameBookingSlot(
                            prevSlot,
                            slot,
                          );
                          const nextSameBooking = isSameBookingSlot(
                            slot,
                            nextSlot,
                          );
                          const prevSameCustomer =
                            !prevSameBooking &&
                            isSameCustomerSlot(prevSlot, slot);
                          const nextSameCustomer =
                            !nextSameBooking &&
                            isSameCustomerSlot(slot, nextSlot);

                          const prevConnected =
                            prevSameBooking || prevSameCustomer;
                          const nextConnected =
                            nextSameBooking || nextSameCustomer;

                          const wrappedFromPrev = prevConnected && isRowStart;
                          const wrapsToNext = nextConnected && isRowEnd;

                          const padLeft = isRowStart
                            ? 0
                            : prevConnected
                              ? 0
                              : 2.5;
                          const padRight = isRowEnd
                            ? 0
                            : nextConnected
                              ? 0
                              : 2.5;

                          if (!slot.booking) {
                            const disabled =
                              slot.kind === "PAST" || slot.kind === "INACTIVE";
                            const boxStyle =
                              slot.kind === "FREE"
                                ? styles.cellFree
                                : slot.kind === "PAST"
                                  ? styles.cellPast
                                  : styles.cellInactive;
                            const txtStyle =
                              slot.kind === "FREE"
                                ? styles.cellTextFree
                                : styles.cellTextMuted;
                            const subText =
                              slot.kind === "FREE"
                                ? slot.priceHalfHour !== null
                                  ? `${Math.round(slot.priceHalfHour / 1000)}k`
                                  : "Trống"
                                : getShortKindLabel(slot.kind);

                            return (
                              <View
                                key={`${pitch.id}-${slot.startMin}`}
                                style={[
                                  styles.gridCol,
                                  {
                                    paddingLeft: padLeft,
                                    paddingRight: padRight,
                                  },
                                ]}
                              >
                                <Pressable
                                  style={[styles.ribbonCell, boxStyle]}
                                  disabled={disabled}
                                  onPress={() => {
                                    if (slot.kind === "FREE") {
                                      openManualModal(pitch, slot.startMin);
                                    }
                                  }}
                                >
                                  <Text
                                    style={[styles.slotTime, txtStyle]}
                                    numberOfLines={1}
                                    adjustsFontSizeToFit
                                    minimumFontScale={0.8}
                                  >
                                    {slot.startLabel}
                                  </Text>
                                  <Text
                                    style={[styles.slotSub, txtStyle]}
                                    numberOfLines={1}
                                    adjustsFontSizeToFit
                                    minimumFontScale={0.75}
                                  >
                                    {subText}
                                  </Text>
                                </Pressable>
                              </View>
                            );
                          }

                          const theme = getBlockTheme(slot.kind);
                          const isBlock =
                            slot.booking.source === "OWNER_BLOCK";
                          const subLabel = !prevSameBooking
                            ? getShortKindLabel(slot.kind)
                            : !nextSameBooking
                              ? `-${slot.endLabel}`
                              : isBlock || slot.isLinked
                                ? "..."
                                : getShortCustomerName(slot.booking);

                          const borderLeftWidth = wrappedFromPrev
                            ? 0
                            : prevSameBooking
                              ? 0
                              : prevSameCustomer
                                ? 1
                                : 3;
                          const borderRightWidth = wrapsToNext
                            ? 0
                            : nextSameBooking
                              ? 0
                              : nextSameCustomer
                                ? 0
                                : 1.5;

                          return (
                            <View
                              key={`${pitch.id}-${slot.startMin}`}
                              style={[
                                styles.gridCol,
                                {
                                  paddingLeft: padLeft,
                                  paddingRight: padRight,
                                },
                              ]}
                            >
                              <Pressable
                                style={[
                                  styles.ribbonCell,
                                  {
                                    backgroundColor: theme.bg,
                                    borderTopColor: theme.border,
                                    borderBottomColor: theme.border,
                                    borderTopWidth: 1.5,
                                    borderBottomWidth: 1.5,
                                    borderLeftWidth,
                                    borderLeftColor: prevSameCustomer
                                      ? theme.accent
                                      : !prevConnected
                                        ? theme.accent
                                        : theme.border,
                                    borderRightWidth,
                                    borderRightColor: theme.border,
                                    borderTopLeftRadius: prevConnected ? 0 : 9,
                                    borderBottomLeftRadius: prevConnected
                                      ? 0
                                      : 9,
                                    borderTopRightRadius: nextConnected ? 0 : 9,
                                    borderBottomRightRadius: nextConnected
                                      ? 0
                                      : 9,
                                  },
                                ]}
                                onPress={() =>
                                  setActiveBooking({
                                    booking: slot.booking!,
                                    isLinked: slot.isLinked,
                                    pitchName: pitch.name,
                                  })
                                }
                              >
                                {wrappedFromPrev ? (
                                  <DashedCutEdge
                                    side="left"
                                    color={theme.accent}
                                  />
                                ) : null}
                                {wrapsToNext ? (
                                  <DashedCutEdge
                                    side="right"
                                    color={theme.accent}
                                  />
                                ) : null}
                                <Text
                                  style={[
                                    styles.slotTime,
                                    { color: theme.title },
                                  ]}
                                  numberOfLines={1}
                                  adjustsFontSizeToFit
                                  minimumFontScale={0.8}
                                >
                                  {slot.startLabel}
                                </Text>
                                <Text
                                  style={[
                                    styles.slotSub,
                                    { color: theme.meta },
                                  ]}
                                  numberOfLines={1}
                                  adjustsFontSizeToFit
                                  minimumFontScale={0.75}
                                >
                                  {subLabel}
                                </Text>
                              </Pressable>
                            </View>
                          );
                        })}
                      </View>
                    ))}
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>

      <OperatingHoursModal
        visible={hoursModalVisible}
        complex={activeComplex}
        onClose={() => setHoursModalVisible(false)}
      />

      {/* Modal chi tiết ô đã đặt / đã khóa */}
      <Modal
        visible={Boolean(activeBooking)}
        transparent
        animationType="slide"
        onRequestClose={() => setActiveBooking(null)}
      >
        <View style={styles.backdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            accessibilityLabel="Đóng"
            onPress={() => setActiveBooking(null)}
          />
          <View
            style={[
              styles.modalCard,
              { paddingBottom: Math.max(insets.bottom, 20) },
            ]}
          >
            {activeBooking ? (
              (() => {
                const b = activeBooking.booking;
                const stMeta = STATUS_META[b.status];
                const sourceLabel =
                  SOURCE_LABELS[b.source as BookingSource] ?? b.source;
                const canCheckIn =
                  b.status === "CONFIRMED" && b.source !== "OWNER_BLOCK";
                const canCancelManual =
                  (b.source === "OWNER_BLOCK" || b.source === "WALK_IN") &&
                  (b.status === "CONFIRMED" || b.status === "HOLD");
                const customerName =
                  b.source === "OWNER_BLOCK"
                    ? "Khóa bởi chủ sân"
                    : b.guestName || b.user.fullName;
                const customerPhone =
                  b.source === "OWNER_BLOCK"
                    ? null
                    : b.guestPhone || b.user.phone;

                return (
                  <>
                    <View style={styles.modalHeader}>
                      <View style={styles.flex}>
                        <Text style={styles.modalTitle}>{sourceLabel}</Text>
                        <Text style={styles.modalCode}>{b.bookingCode}</Text>
                      </View>
                      <View
                        style={[
                          styles.statusBadge,
                          { backgroundColor: stMeta.bg },
                        ]}
                      >
                        <Text
                          style={[styles.statusText, { color: stMeta.color }]}
                        >
                          {stMeta.label}
                        </Text>
                      </View>
                    </View>

                    {activeBooking.isLinked ? (
                      <View style={styles.linkedNotice}>
                        <Text style={styles.linkedNoticeText}>
                          {activeBooking.pitchName} bị khóa kèm do đơn đặt trên
                          sân ghép liên quan ({b.pitch.name}).
                        </Text>
                      </View>
                    ) : null}

                    <View style={styles.detailBox}>
                      <DetailRow label="Sân đặt" value={b.pitch.name} />
                      <DetailRow
                        label="Khung giờ"
                        value={`${formatVnTime(b.startAt)} – ${formatVnTime(b.endAt)} (${getDurationMinutes(b.startAt, b.endAt)}p)`}
                      />
                      <DetailRow label="Khách / người tạo" value={customerName} />
                      {customerPhone ? (
                        <DetailRow label="SĐT liên hệ" value={customerPhone} />
                      ) : null}
                      {b.source !== "OWNER_BLOCK" ? (
                        <DetailRow
                          label="Tổng tiền"
                          value={formatVnd(b.totalAmount)}
                          highlight
                        />
                      ) : null}
                      {b.note ? <DetailRow label="Ghi chú" value={b.note} /> : null}
                    </View>

                    <View style={styles.modalBtnGroup}>
                      {canCheckIn ? (
                        <Pressable
                          style={[
                            styles.modalPrimaryBtn,
                            checkInMutation.isPending && styles.disabledBtn,
                          ]}
                          disabled={checkInMutation.isPending}
                          onPress={() => checkInMutation.mutate(b.bookingCode)}
                        >
                          {checkInMutation.isPending ? (
                            <ActivityIndicator color="#FFFFFF" />
                          ) : (
                            <Text style={styles.modalPrimaryText}>
                              Check-in khách ngay
                            </Text>
                          )}
                        </Pressable>
                      ) : null}

                      {canCancelManual ? (
                        <Pressable
                          style={[
                            styles.modalDangerBtn,
                            cancelManualMutation.isPending && styles.disabledBtn,
                          ]}
                          disabled={cancelManualMutation.isPending}
                          onPress={() => confirmCancelManual(b)}
                        >
                          {cancelManualMutation.isPending ? (
                            <ActivityIndicator color="#B91C1C" />
                          ) : (
                            <Text style={styles.modalDangerText}>
                              {b.source === "OWNER_BLOCK"
                                ? "Mở khóa khung giờ"
                                : "Hủy đơn khách vãng lai"}
                            </Text>
                          )}
                        </Pressable>
                      ) : null}

                      <View style={styles.modalRowBtns}>
                        <Pressable
                          style={styles.modalGhostBtn}
                          onPress={() => {
                            const id = b.id;
                            setActiveBooking(null);
                            router.push({
                              pathname: "/booking/[id]",
                              params: { id },
                            });
                          }}
                        >
                          <Text style={styles.modalGhostText}>
                            Xem chi tiết đơn
                          </Text>
                        </Pressable>
                        <Pressable
                          style={styles.modalGhostBtn}
                          onPress={() => setActiveBooking(null)}
                        >
                          <Text style={styles.modalGhostText}>Đóng</Text>
                        </Pressable>
                      </View>
                    </View>
                  </>
                );
              })()
            ) : null}
          </View>
        </View>
      </Modal>

      {/* Modal tạo đơn vãng lai hoặc khóa sân */}
      <Modal
        visible={Boolean(manualSlot)}
        transparent
        animationType="slide"
        onRequestClose={() => setManualSlot(null)}
      >
        <KeyboardAvoidingView
          style={styles.backdrop}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            accessibilityLabel="Đóng"
            onPress={() => setManualSlot(null)}
          />
          <View
            style={[
              styles.modalCard,
              { paddingBottom: Math.max(insets.bottom, 20) },
            ]}
          >
            {manualSlot ? (
              <ScrollView keyboardShouldPersistTaps="handled">
                <View style={styles.modalHeader}>
                  <View style={styles.flex}>
                    <Text style={styles.modalTitle}>
                      {manualSlot.pitch.name} · {formatMinutes(manualSlot.startMin)}
                    </Text>
                    <Text style={styles.modalCode}>
                      Ngày {selectedDate} · Sân {manualSlot.pitch.pitchType}
                    </Text>
                  </View>
                  <Pressable onPress={() => setManualSlot(null)} hitSlop={8}>
                    <Text style={styles.closeIcon}>✕</Text>
                  </Pressable>
                </View>

                <View style={styles.modeTabs}>
                  <Pressable
                    style={[
                      styles.modeTab,
                      manualSource === "WALK_IN" && styles.modeTabActive,
                    ]}
                    onPress={() => {
                      setManualSource("WALK_IN");
                      if (durationMin > 240) setDurationMin(120);
                    }}
                  >
                    <Text
                      style={[
                        styles.modeTabText,
                        manualSource === "WALK_IN" && styles.modeTabTextActive,
                      ]}
                    >
                      Khách vãng lai
                    </Text>
                  </Pressable>
                  <Pressable
                    style={[
                      styles.modeTab,
                      manualSource === "OWNER_BLOCK" && styles.modeTabActive,
                    ]}
                    onPress={() => setManualSource("OWNER_BLOCK")}
                  >
                    <Text
                      style={[
                        styles.modeTabText,
                        manualSource === "OWNER_BLOCK" &&
                          styles.modeTabTextActive,
                      ]}
                    >
                      Khóa sân
                    </Text>
                  </Pressable>
                </View>

                <Text style={styles.fieldLabel}>Thời lượng</Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.durationRow}
                >
                  {manualDurations.map((d) => {
                    const active = d === durationMin;
                    return (
                      <Pressable
                        key={d}
                        style={[
                          styles.durationChip,
                          active && styles.durationChipActive,
                        ]}
                        onPress={() => setDurationMin(d)}
                      >
                        <Text
                          style={[
                            styles.durationText,
                            active && styles.durationTextActive,
                          ]}
                        >
                          {d >= 60 && d % 60 === 0
                            ? `${d / 60} giờ`
                            : `${d} phút`}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>

                <View style={styles.manualSummary}>
                  <Text style={styles.manualSummaryText}>
                    Khung giờ:{" "}
                    <Text style={styles.bold}>
                      {formatMinutes(manualSlot.startMin)} –{" "}
                      {formatMinutes(manualSlot.startMin + durationMin)}
                    </Text>
                  </Text>
                  {manualSource === "WALK_IN" ? (
                    <Text style={styles.manualSummaryText}>
                      Tạm tính:{" "}
                      <Text style={[styles.bold, { color: "#0F8A43" }]}>
                        {manualEstimatedPrice !== null
                          ? formatVnd(manualEstimatedPrice)
                          : "Cần cấu hình bảng giá"}
                      </Text>
                    </Text>
                  ) : (
                    <Text style={styles.muted}>
                      Khung giờ sẽ bị khóa (kể cả sân ghép liên quan) và không
                      cho khách đặt online.
                    </Text>
                  )}
                </View>

                {manualSource === "WALK_IN" ? (
                  <>
                    <Text style={styles.fieldLabel}>Tên khách hàng *</Text>
                    <TextInput
                      style={styles.input}
                      value={guestName}
                      onChangeText={setGuestName}
                      placeholder="VD: Anh Tuấn (FC Hàng Xóm)"
                      placeholderTextColor="#94A3B8"
                    />
                    <Text style={styles.fieldLabel}>Số điện thoại</Text>
                    <TextInput
                      style={styles.input}
                      value={guestPhone}
                      onChangeText={setGuestPhone}
                      placeholder="VD: 0901234567"
                      placeholderTextColor="#94A3B8"
                      keyboardType="phone-pad"
                    />
                  </>
                ) : null}

                <Text style={styles.fieldLabel}>
                  {manualSource === "OWNER_BLOCK" ? "Lý do khóa sân" : "Ghi chú"}
                </Text>
                <TextInput
                  style={[styles.input, styles.noteInput]}
                  value={note}
                  onChangeText={setNote}
                  placeholder={
                    manualSource === "OWNER_BLOCK"
                      ? "VD: Bảo trì mặt cỏ / sửa đèn..."
                      : "VD: Đã thu tiền mặt..."
                  }
                  placeholderTextColor="#94A3B8"
                  multiline
                />

                <View style={styles.modalRowBtns}>
                  <Pressable
                    style={styles.modalGhostBtn}
                    disabled={createManualMutation.isPending}
                    onPress={() => setManualSlot(null)}
                  >
                    <Text style={styles.modalGhostText}>Hủy</Text>
                  </Pressable>
                  <Pressable
                    style={[
                      styles.modalConfirmBtn,
                      !canSubmitManual && styles.disabledBtn,
                    ]}
                    disabled={!canSubmitManual}
                    onPress={() => createManualMutation.mutate()}
                  >
                    {createManualMutation.isPending ? (
                      <ActivityIndicator color="#FFFFFF" />
                    ) : (
                      <Text style={styles.modalPrimaryText}>
                        {manualSource === "WALK_IN"
                          ? "Lưu đơn vãng lai"
                          : "Xác nhận khóa sân"}
                      </Text>
                    )}
                  </Pressable>
                </View>
              </ScrollView>
            ) : null}
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

function LegendDot({ boxStyle, label }: { boxStyle: object; label: string }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendDot, boxStyle]} />
      <Text style={styles.legendLabel}>{label}</Text>
    </View>
  );
}

function DetailRow({
  label,
  value,
  highlight,
}: {
  label: string;
  value: string;
  highlight?: boolean;
}) {
  return (
    <View style={styles.detailRow}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text
        style={[
          styles.detailValue,
          highlight && { color: "#0F8A43", fontSize: 15, fontWeight: "800" },
        ]}
      >
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F5F7F6" },
  flex: { flex: 1 },
  scrollContent: { paddingTop: 12, gap: 12 },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 12,
    backgroundColor: "#F5F7F6",
  },
  emptyEmoji: { fontSize: 42 },
  emptyTitle: { fontSize: 18, fontWeight: "800", color: "#14201A" },
  emptyDesc: {
    fontSize: 13,
    color: "#64748B",
    textAlign: "center",
    lineHeight: 20,
    maxWidth: 300,
  },
  primaryActionBtn: {
    backgroundColor: "#0F8A43",
    borderRadius: 10,
    paddingHorizontal: 18,
    paddingVertical: 12,
    marginTop: 4,
  },
  primaryActionText: { color: "#FFFFFF", fontWeight: "800", fontSize: 14 },
  muted: { fontSize: 13, color: "#64748B" },
  errorText: { fontSize: 14, color: "#DC2626", textAlign: "center" },
  retryBtn: {
    backgroundColor: "#0F8A43",
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  retryText: { color: "#FFFFFF", fontWeight: "700" },
  complexSwitchRow: { paddingHorizontal: 16, gap: 8 },
  switchChip: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#DCE5DF",
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 7,
    maxWidth: 220,
  },
  switchChipActive: { backgroundColor: "#14201A", borderColor: "#14201A" },
  switchChipText: { fontSize: 13, fontWeight: "700", color: "#475569" },
  switchChipTextActive: { color: "#FFFFFF" },
  headerCard: {
    marginHorizontal: 16,
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#DCE5DF",
    padding: 14,
    gap: 10,
  },
  headerTop: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 10,
  },
  complexName: { fontSize: 17, fontWeight: "800", color: "#14201A" },
  complexAddress: { fontSize: 12, color: "#64748B", marginTop: 2 },
  approvalBadge: {
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  approvalText: { fontSize: 11, fontWeight: "700" },
  headerActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 8,
  },
  hoursPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#F0FDF4",
    borderWidth: 1,
    borderColor: "#BBF7D0",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  hoursPillText: { fontSize: 13, fontWeight: "700", color: "#166534" },
  hoursEditTag: {
    fontSize: 11,
    fontWeight: "800",
    color: "#0F8A43",
    textDecorationLine: "underline",
  },
  pricePill: {
    backgroundColor: "#EFF6FF",
    borderWidth: 1,
    borderColor: "#BFDBFE",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  pricePillText: { fontSize: 12, fontWeight: "700", color: "#1D4ED8" },
  checkInPill: {
    backgroundColor: "#14201A",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  checkInPillText: { fontSize: 12, fontWeight: "700", color: "#FFFFFF" },
  dateRow: { paddingHorizontal: 16, gap: 8 },
  dateChip: {
    width: 66,
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#DCE5DF",
    paddingVertical: 9,
    alignItems: "center",
    gap: 2,
  },
  dateChipActive: { backgroundColor: "#0F8A43", borderColor: "#0F8A43" },
  dateTop: { fontSize: 11, fontWeight: "600", color: "#64748B" },
  dateBottom: { fontSize: 13, fontWeight: "800", color: "#14201A" },
  dateTextActive: { color: "#FFFFFF" },
  kpiRow: {
    flexDirection: "row",
    paddingHorizontal: 16,
    gap: 8,
  },
  kpiCard: {
    flex: 1,
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#DCE5DF",
    paddingVertical: 10,
    paddingHorizontal: 6,
    alignItems: "center",
    gap: 2,
  },
  kpiCardWide: { flex: 1.5 },
  kpiValue: { fontSize: 18, fontWeight: "900", color: "#14201A" },
  kpiLabel: { fontSize: 11, color: "#64748B", fontWeight: "600" },
  filterRow: { paddingHorizontal: 16, gap: 8 },
  filterChip: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#DCE5DF",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  filterChipActive: { backgroundColor: "#14201A", borderColor: "#14201A" },
  filterText: { fontSize: 12, fontWeight: "600", color: "#475569" },
  filterTextActive: { color: "#FFFFFF" },
  legendRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    paddingHorizontal: 16,
  },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 5 },
  legendDot: { width: 12, height: 12, borderRadius: 3, borderWidth: 1 },
  legendLabel: { fontSize: 11, color: "#475569", fontWeight: "600" },
  tipText: {
    fontSize: 12,
    color: "#64748B",
    paddingHorizontal: 16,
    lineHeight: 17,
  },
  loadingBlock: { alignItems: "center", padding: 32, gap: 10 },
  emptyPitchBox: {
    marginHorizontal: 16,
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#DCE5DF",
    padding: 20,
    alignItems: "center",
    gap: 8,
  },
  emptyPitchTitle: { fontSize: 15, fontWeight: "800", color: "#14201A" },
  pitchList: { paddingHorizontal: 16, gap: 12 },
  pitchCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#DCE5DF",
    padding: 14,
    gap: 10,
  },
  pitchCardInactive: { opacity: 0.72 },
  pitchHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 8,
  },
  pitchTitleLine: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 6,
  },
  pitchName: { fontSize: 16, fontWeight: "800", color: "#14201A" },
  pitchTypeBadge: {
    backgroundColor: "#E6F5EC",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  pitchTypeText: { fontSize: 11, fontWeight: "700", color: "#0A6631" },
  inactiveBadge: {
    backgroundColor: "#FEE2E2",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  inactiveText: { fontSize: 11, fontWeight: "700", color: "#991B1B" },
  linkHint: { fontSize: 11, color: "#64748B", marginTop: 2 },
  occupiedText: { fontSize: 12, fontWeight: "700", color: "#475569" },
  ribbonGrid: { gap: 6 },
  gridRow: { flexDirection: "row" },
  gridCol: { width: "20%" },
  ribbonCell: {
    height: 46,
    borderRadius: 9,
    paddingHorizontal: 3,
    alignItems: "center",
    justifyContent: "center",
    gap: 1,
    position: "relative",
    overflow: "hidden",
  },
  dashedEdge: {
    position: "absolute",
    top: 3,
    bottom: 3,
    width: 2.5,
    justifyContent: "space-between",
  },
  dashedEdgeLeft: { left: 0 },
  dashedEdgeRight: { right: 0 },
  dashSegment: {
    width: 2.5,
    height: 6,
    borderRadius: 1,
    opacity: 0.75,
  },
  cellFree: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#BBF7D0",
  },
  cellTextFree: { color: "#166534" },
  cellPast: {
    backgroundColor: "#F1F5F9",
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  cellInactive: {
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  cellTextMuted: { color: "#94A3B8" },
  slotTime: { fontSize: 11, fontWeight: "800", fontVariant: ["tabular-nums"] },
  slotSub: { fontSize: 10, fontWeight: "600" },
  slotFree: { backgroundColor: "#FFFFFF", borderColor: "#BBF7D0" },
  slotOnline: { backgroundColor: "#0F8A43", borderColor: "#0F8A43" },
  slotWalkIn: { backgroundColor: "#FFEDD5", borderColor: "#FB923C" },
  slotCheckedIn: { backgroundColor: "#2563EB", borderColor: "#2563EB" },
  slotCompleted: { backgroundColor: "#475569", borderColor: "#475569" },
  slotBlocked: { backgroundColor: "#E2E8F0", borderColor: "#94A3B8" },
  slotHold: { backgroundColor: "#FEF3C7", borderColor: "#F59E0B" },
  slotLinked: { backgroundColor: "#EDE9FE", borderColor: "#A78BFA" },
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.5)",
    justifyContent: "flex-end",
  },
  modalCard: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 18,
    maxHeight: "88%",
    gap: 12,
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 10,
    marginBottom: 4,
  },
  modalTitle: { fontSize: 18, fontWeight: "800", color: "#14201A" },
  modalCode: { fontSize: 12, color: "#64748B", marginTop: 2 },
  closeIcon: { fontSize: 18, fontWeight: "700", color: "#64748B", padding: 4 },
  statusBadge: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  statusText: { fontSize: 12, fontWeight: "700" },
  linkedNotice: {
    backgroundColor: "#EDE9FE",
    borderRadius: 10,
    padding: 10,
  },
  linkedNoticeText: { fontSize: 12, color: "#5B21B6", fontWeight: "600" },
  detailBox: {
    backgroundColor: "#F8FAFC",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 12,
    gap: 8,
  },
  detailRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 12,
  },
  detailLabel: { fontSize: 13, color: "#64748B" },
  detailValue: {
    flex: 1,
    textAlign: "right",
    fontSize: 13,
    fontWeight: "700",
    color: "#14201A",
  },
  modalBtnGroup: { gap: 8, marginTop: 4 },
  modalPrimaryBtn: {
    backgroundColor: "#0F8A43",
    borderRadius: 10,
    minHeight: 46,
    alignItems: "center",
    justifyContent: "center",
  },
  modalPrimaryText: { color: "#FFFFFF", fontWeight: "800", fontSize: 14 },
  modalDangerBtn: {
    backgroundColor: "#FEF2F2",
    borderWidth: 1,
    borderColor: "#FCA5A5",
    borderRadius: 10,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  modalDangerText: { color: "#B91C1C", fontWeight: "800", fontSize: 14 },
  modalRowBtns: { flexDirection: "row", gap: 10, marginTop: 8 },
  modalGhostBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  modalGhostText: { color: "#334155", fontWeight: "700", fontSize: 14 },
  modalConfirmBtn: {
    flex: 2,
    backgroundColor: "#0F8A43",
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  disabledBtn: { opacity: 0.5 },
  modeTabs: {
    flexDirection: "row",
    backgroundColor: "#EEF2F0",
    borderRadius: 10,
    padding: 3,
    marginVertical: 8,
  },
  modeTab: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 9,
    borderRadius: 8,
  },
  modeTabActive: { backgroundColor: "#FFFFFF" },
  modeTabText: { fontSize: 13, fontWeight: "700", color: "#64748B" },
  modeTabTextActive: { color: "#0F8A43" },
  fieldLabel: {
    fontSize: 13,
    fontWeight: "700",
    color: "#334155",
    marginTop: 10,
    marginBottom: 6,
  },
  durationRow: { gap: 8 },
  durationChip: {
    borderWidth: 1,
    borderColor: "#CBD5E1",
    backgroundColor: "#F8FAFC",
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  durationChipActive: { backgroundColor: "#0F8A43", borderColor: "#0F8A43" },
  durationText: { fontSize: 13, fontWeight: "700", color: "#334155" },
  durationTextActive: { color: "#FFFFFF" },
  manualSummary: {
    marginTop: 10,
    backgroundColor: "#F0FDF4",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#BBF7D0",
    padding: 10,
    gap: 3,
  },
  manualSummaryText: { fontSize: 13, color: "#14201A" },
  bold: { fontWeight: "800" },
  input: {
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: "#14201A",
    backgroundColor: "#FFFFFF",
  },
  noteInput: { minHeight: 68, textAlignVertical: "top" },
});
