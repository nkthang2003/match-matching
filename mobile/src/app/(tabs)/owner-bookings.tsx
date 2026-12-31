import { Ionicons } from "@expo/vector-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Redirect, useRouter } from "expo-router";
import { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { checkInBookingApi } from "@/features/bookings/bookings.api";
import {
  cancelOwnerBookingApi,
  listOwnerBookingsApi,
  listOwnerComplexesApi,
} from "@/features/owner/owner.api";
import { getApiErrorMessage } from "@/services/api";
import { useAuthStore } from "@/store/auth.store";
import type { BookingStatus, OwnerBookingItem } from "@/types/api";
import {
  addDaysToVnDate,
  formatVnDate,
  formatVnTime,
  formatVnd,
  getVnDateString,
} from "@/utils/format";

const STATUS_FILTERS: { label: string; value?: BookingStatus }[] = [
  { label: "Tất cả" },
  { label: "Đã xác nhận", value: "CONFIRMED" },
  { label: "Đã check-in", value: "CHECKED_IN" },
  { label: "Giữ chỗ", value: "HOLD" },
  { label: "Hoàn thành", value: "COMPLETED" },
  { label: "Đã hủy", value: "CANCELLED" },
  { label: "Hết hạn", value: "EXPIRED" },
];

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

const SOURCE_META: Record<string, { label: string; bg: string; color: string }> =
  {
    ONLINE: { label: "Online", bg: "#E6F5EC", color: "#0A6631" },
    WALK_IN: { label: "Vãng lai", bg: "#FFEDD5", color: "#9A3412" },
    OWNER_BLOCK: { label: "Khóa sân", bg: "#E2E8F0", color: "#334155" },
  };

export default function OwnerBookingsTabScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const role = useAuthStore((s) => s.user?.role);

  const today = useMemo(() => getVnDateString(), []);
  const dateChips = useMemo(
    () => [
      { label: "Tất cả ngày", value: undefined },
      { label: "Hôm nay", value: today },
      { label: "Ngày mai", value: addDaysToVnDate(today, 1) },
      { label: "Hôm qua", value: addDaysToVnDate(today, -1) },
    ],
    [today],
  );

  const [complexId, setComplexId] = useState<string | undefined>(undefined);
  const [dateFilter, setDateFilter] = useState<string | undefined>(today);
  const [statusFilter, setStatusFilter] = useState<BookingStatus | undefined>(
    undefined,
  );
  const [unpaidOnly, setUnpaidOnly] = useState(false);
  const [complexPickerOpen, setComplexPickerOpen] = useState(false);

  const isOwner = role === "OWNER" || role === "ADMIN";

  const complexesQuery = useQuery({
    queryKey: ["owner", "complexes"],
    queryFn: listOwnerComplexesApi,
    enabled: isOwner,
  });

  const bookingsQuery = useQuery({
    queryKey: [
      "owner",
      "bookings",
      "list",
      { complexId: complexId ?? "ALL", date: dateFilter ?? "ALL", status: statusFilter ?? "ALL" },
    ],
    queryFn: () =>
      listOwnerBookingsApi({
        complexId,
        date: dateFilter,
        status: statusFilter,
        limit: 80,
      }),
    enabled: isOwner,
  });

  function invalidateAll() {
    void queryClient.invalidateQueries({ queryKey: ["owner", "bookings"] });
    void queryClient.invalidateQueries({ queryKey: ["bookings"] });
    void queryClient.invalidateQueries({ queryKey: ["complexes"] });
  }

  const checkInMutation = useMutation({
    mutationFn: (bookingCode: string) => checkInBookingApi({ bookingCode }),
    onSuccess: (b) => {
      invalidateAll();
      Alert.alert(
        "Check-in thành công",
        `Đã check-in đơn ${b.bookingCode} (${b.user.fullName}).`,
      );
    },
    onError: (err) => {
      Alert.alert(
        "Không thể check-in",
        getApiErrorMessage(err, "Vui lòng thử lại."),
      );
    },
  });

  const cancelMutation = useMutation({
    mutationFn: (id: string) => cancelOwnerBookingApi(id),
    onSuccess: () => {
      invalidateAll();
      Alert.alert("Đã cập nhật", "Khung giờ đã được nhả lại.");
    },
    onError: (err) => {
      Alert.alert(
        "Không thể hủy",
        getApiErrorMessage(err, "Vui lòng thử lại."),
      );
    },
  });

  if (role && !isOwner) {
    return <Redirect href="/" />;
  }

  const complexes = complexesQuery.data ?? [];
  const rawItems = bookingsQuery.data?.items ?? [];

  function getPaymentSummary(item: OwnerBookingItem) {
    const paid = (item.payments ?? [])
      .filter((p) => p.status === "SUCCEEDED")
      .reduce((sum, p) => sum + p.amount, 0);
    const remaining = Math.max(0, item.totalAmount - paid);
    return { paid, remaining };
  }

  const items = unpaidOnly
    ? rawItems.filter((item) => {
        if (item.source === "OWNER_BLOCK") return false;
        if (
          item.status !== "CONFIRMED" &&
          item.status !== "CHECKED_IN" &&
          item.status !== "COMPLETED"
        ) {
          return false;
        }
        return getPaymentSummary(item).remaining > 0;
      })
    : rawItems;

  function confirmCancel(item: OwnerBookingItem) {
    const isBlock = item.source === "OWNER_BLOCK";
    Alert.alert(
      isBlock ? "Mở khóa khung giờ" : "Hủy đơn khách vãng lai",
      isBlock
        ? `Mở lại ${formatVnTime(item.startAt)}–${formatVnTime(item.endAt)} trên ${item.pitch.name}?`
        : `Hủy đơn ${item.bookingCode} và mở trống lại sân?`,
      [
        { text: "Không", style: "cancel" },
        {
          text: isBlock ? "Mở khóa" : "Hủy đơn",
          style: "destructive",
          onPress: () => cancelMutation.mutate(item.id),
        },
      ],
    );
  }

  function renderItem({ item }: { item: OwnerBookingItem }) {
    const st = STATUS_META[item.status];
    const src = SOURCE_META[item.source] ?? {
      label: item.source,
      bg: "#F1F5F9",
      color: "#475569",
    };
    const isBlock = item.source === "OWNER_BLOCK";
    const customerName = isBlock
      ? "Khóa sân thủ công"
      : item.guestName || item.user.fullName;
    const customerPhone = isBlock ? null : item.guestPhone || item.user.phone;
    const canCheckIn = item.status === "CONFIRMED" && !isBlock;
    const canCancelManual =
      (item.source === "OWNER_BLOCK" || item.source === "WALK_IN") &&
      (item.status === "CONFIRMED" || item.status === "HOLD");
    const { remaining } = getPaymentSummary(item);

    return (
      <Pressable
        style={styles.card}
        onPress={() =>
          router.push({ pathname: "/booking/[id]", params: { id: item.id } })
        }
      >
        <View style={styles.cardTop}>
          <View style={styles.codeRow}>
            <Text style={styles.code}>{item.bookingCode}</Text>
            <View style={[styles.badge, { backgroundColor: src.bg }]}>
              <Text style={[styles.badgeText, { color: src.color }]}>
                {src.label}
              </Text>
            </View>
          </View>
          <View style={[styles.badge, { backgroundColor: st.bg }]}>
            <Text style={[styles.badgeText, { color: st.color }]}>
              {st.label}
            </Text>
          </View>
        </View>

        <Text style={styles.title} numberOfLines={1}>
          {customerName}
          {customerPhone ? ` · ${customerPhone}` : ""}
        </Text>
        <Text style={styles.meta} numberOfLines={1}>
          {item.pitch.complex.name} · {item.pitch.name} (Sân{" "}
          {item.pitch.pitchType})
        </Text>
        <Text style={styles.meta}>
          {formatVnDate(item.startAt)} · {formatVnTime(item.startAt)} –{" "}
          {formatVnTime(item.endAt)}
        </Text>
        {item.note ? (
          <Text style={styles.note} numberOfLines={2}>
            Ghi chú: {item.note}
          </Text>
        ) : null}

        <View style={styles.cardFooter}>
          <View style={styles.priceBlock}>
            <Text style={styles.price}>
              {isBlock ? "Không tính phí" : formatVnd(item.totalAmount)}
            </Text>
            {!isBlock &&
            (item.status === "CONFIRMED" ||
              item.status === "CHECKED_IN" ||
              item.status === "COMPLETED") ? (
              <Text
                style={
                  remaining > 0 ? styles.remainingText : styles.paidFullText
                }
              >
                {remaining > 0
                  ? `Còn lại: ${formatVnd(remaining)}`
                  : "Đã thu đủ"}
              </Text>
            ) : null}
          </View>
          <View style={styles.inlineActions}>
            {canCheckIn ? (
              <Pressable
                style={styles.checkInBtn}
                disabled={checkInMutation.isPending}
                onPress={(e) => {
                  e.stopPropagation();
                  checkInMutation.mutate(item.bookingCode);
                }}
              >
                <Text style={styles.checkInBtnText}>Check-in</Text>
              </Pressable>
            ) : null}
            {canCancelManual ? (
              <Pressable
                style={styles.cancelBtn}
                disabled={cancelMutation.isPending}
                onPress={(e) => {
                  e.stopPropagation();
                  confirmCancel(item);
                }}
              >
                <Text style={styles.cancelBtnText}>
                  {isBlock ? "Mở khóa" : "Hủy"}
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </Pressable>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.topBar}>
        <Text style={styles.countText}>
          {items.length} đơn{dateFilter ? ` ngày ${dateFilter}` : ""}
        </Text>
        <View style={styles.shortcutRow}>
          <Pressable
            style={styles.revenueShortcut}
            onPress={() => router.push("/owner/revenue")}
          >
            <Text style={styles.revenueShortcutText}>Doanh thu</Text>
          </Pressable>
          <Pressable
            style={styles.qrShortcut}
            onPress={() => router.push("/owner/check-in")}
          >
            <Text style={styles.qrShortcutText}>Check-in QR</Text>
          </Pressable>
        </View>
      </View>

      {complexes.length > 1 ? (
        <View style={styles.dropdownWrap}>
          <Pressable
            style={styles.dropdownBtn}
            onPress={() => setComplexPickerOpen(true)}
          >
            <View style={styles.dropdownLeft}>
              <Ionicons name="business-outline" size={16} color="#0F8A43" />
              <Text style={styles.dropdownText} numberOfLines={1}>
                {complexId
                  ? (complexes.find((c) => c.id === complexId)?.name ??
                    "Cụm sân")
                  : "Tất cả cụm sân"}
              </Text>
            </View>
            <Ionicons name="chevron-down" size={17} color="#64748B" />
          </Pressable>
        </View>
      ) : null}

      <Modal
        visible={complexPickerOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setComplexPickerOpen(false)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setComplexPickerOpen(false)}
        >
          <Pressable style={styles.modalSheet} onPress={() => {}}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Chọn cụm sân</Text>
              <Pressable
                onPress={() => setComplexPickerOpen(false)}
                hitSlop={8}
              >
                <Ionicons name="close" size={22} color="#475569" />
              </Pressable>
            </View>
            <ScrollView style={styles.modalList}>
              <Pressable
                style={[
                  styles.modalOption,
                  complexId === undefined && styles.modalOptionActive,
                ]}
                onPress={() => {
                  setComplexId(undefined);
                  setComplexPickerOpen(false);
                }}
              >
                <Text
                  style={[
                    styles.modalOptionText,
                    complexId === undefined && styles.modalOptionTextActive,
                  ]}
                >
                  Tất cả cụm sân
                </Text>
                {complexId === undefined ? (
                  <Ionicons name="checkmark" size={18} color="#0F8A43" />
                ) : null}
              </Pressable>
              {complexes.map((c) => {
                const active = c.id === complexId;
                return (
                  <Pressable
                    key={c.id}
                    style={[
                      styles.modalOption,
                      active && styles.modalOptionActive,
                    ]}
                    onPress={() => {
                      setComplexId(c.id);
                      setComplexPickerOpen(false);
                    }}
                  >
                    <View style={styles.modalOptionCopy}>
                      <Text
                        style={[
                          styles.modalOptionText,
                          active && styles.modalOptionTextActive,
                        ]}
                        numberOfLines={1}
                      >
                        {c.name}
                      </Text>
                      <Text style={styles.modalOptionSub} numberOfLines={1}>
                        {c.district}
                      </Text>
                    </View>
                    {active ? (
                      <Ionicons name="checkmark" size={18} color="#0F8A43" />
                    ) : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      <View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {dateChips.map((d) => {
            const active = d.value === dateFilter;
            return (
              <Pressable
                key={d.label}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => setDateFilter(d.value)}
              >
                <Text
                  style={[styles.chipText, active && styles.chipTextActive]}
                >
                  {d.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {STATUS_FILTERS.map((s) => {
            const active = !unpaidOnly && s.value === statusFilter;
            return (
              <Pressable
                key={s.label}
                style={[styles.chip, active && styles.chipDarkActive]}
                onPress={() => {
                  setUnpaidOnly(false);
                  setStatusFilter(s.value);
                }}
              >
                <Text
                  style={[styles.chipText, active && styles.chipTextActive]}
                >
                  {s.label}
                </Text>
              </Pressable>
            );
          })}
          <Pressable
            style={[styles.chip, unpaidOnly && styles.chipUnpaidActive]}
            onPress={() => setUnpaidOnly((prev) => !prev)}
          >
            <Text
              style={[
                styles.chipText,
                unpaidOnly && styles.chipUnpaidTextActive,
              ]}
            >
              Chưa thu đủ
            </Text>
          </Pressable>
        </ScrollView>
      </View>

      {bookingsQuery.isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#0F8A43" />
        </View>
      ) : bookingsQuery.error ? (
        <View style={styles.center}>
          <Text style={styles.errorText}>
            {getApiErrorMessage(
              bookingsQuery.error,
              "Không tải được danh sách đơn đặt sân.",
            )}
          </Text>
          <Pressable
            style={styles.retryBtn}
            onPress={() => void bookingsQuery.refetch()}
          >
            <Text style={styles.retryText}>Thử lại</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={[
            styles.listContent,
            items.length === 0 && styles.emptyContainer,
          ]}
          refreshControl={
            <RefreshControl
              refreshing={bookingsQuery.isRefetching}
              onRefresh={() => void bookingsQuery.refetch()}
              tintColor="#0F8A43"
            />
          }
          ListEmptyComponent={
            <Text style={styles.emptyText}>
              Chưa có đơn đặt sân phù hợp bộ lọc hiện tại.
            </Text>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F5F7F6" },
  topBar: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 6,
  },
  countText: { fontSize: 13, fontWeight: "700", color: "#475569", flexShrink: 1 },
  shortcutRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 8,
    flexShrink: 1,
  },
  revenueShortcut: {
    backgroundColor: "#E6F5EC",
    borderWidth: 1,
    borderColor: "#86EFAC",
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  revenueShortcutText: { color: "#0A6631", fontSize: 12, fontWeight: "800" },
  qrShortcut: {
    backgroundColor: "#14201A",
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  qrShortcutText: { color: "#FFFFFF", fontSize: 12, fontWeight: "700" },
  filterRow: { paddingHorizontal: 16, paddingVertical: 5, gap: 8 },
  dropdownWrap: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 6 },
  dropdownBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 11,
    paddingHorizontal: 13,
    paddingVertical: 10,
  },
  dropdownLeft: { flexDirection: "row", alignItems: "center", gap: 8, flex: 1 },
  dropdownText: { fontSize: 13.5, fontWeight: "700", color: "#14201A", flex: 1 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.45)",
    justifyContent: "flex-end",
  },
  modalSheet: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 18,
    paddingBottom: 28,
    maxHeight: "65%",
    gap: 10,
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  modalTitle: { fontSize: 16, fontWeight: "800", color: "#14201A" },
  modalList: { maxHeight: 340 },
  modalOption: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 10,
  },
  modalOptionActive: { backgroundColor: "#ECFDF5" },
  modalOptionCopy: { flex: 1, gap: 2 },
  modalOptionText: { fontSize: 14, fontWeight: "600", color: "#14201A" },
  modalOptionTextActive: { color: "#0A6631", fontWeight: "800" },
  modalOptionSub: { fontSize: 12, color: "#64748B" },
  chip: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#DCE5DF",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  chipActive: { backgroundColor: "#0F8A43", borderColor: "#0F8A43" },
  chipDarkActive: { backgroundColor: "#14201A", borderColor: "#14201A" },
  chipUnpaidActive: { backgroundColor: "#FEF2F2", borderColor: "#DC2626" },
  chipText: { fontSize: 12, fontWeight: "600", color: "#475569" },
  chipTextActive: { color: "#FFFFFF" },
  chipUnpaidTextActive: { color: "#DC2626", fontWeight: "800" },
  listContent: { padding: 16, gap: 10 },
  emptyContainer: {
    flexGrow: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#DCE5DF",
    padding: 14,
    gap: 5,
  },
  cardTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  codeRow: { flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1 },
  code: { fontSize: 12, fontWeight: "800", color: "#64748B" },
  badge: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  badgeText: { fontSize: 10, fontWeight: "800" },
  title: { fontSize: 15, fontWeight: "800", color: "#14201A" },
  meta: { fontSize: 13, color: "#475569" },
  note: { fontSize: 12, color: "#64748B", fontStyle: "italic" },
  cardFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 4,
    gap: 8,
  },
  priceBlock: { gap: 2 },
  price: { fontSize: 14, fontWeight: "800", color: "#0F8A43" },
  remainingText: { fontSize: 12, fontWeight: "800", color: "#DC2626" },
  paidFullText: { fontSize: 11.5, fontWeight: "700", color: "#15803D" },
  inlineActions: { flexDirection: "row", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" },
  checkInBtn: {
    backgroundColor: "#0F8A43",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  checkInBtnText: { color: "#FFFFFF", fontSize: 12, fontWeight: "800" },
  cancelBtn: {
    backgroundColor: "#FEF2F2",
    borderWidth: 1,
    borderColor: "#FCA5A5",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  cancelBtnText: { color: "#B91C1C", fontSize: 12, fontWeight: "700" },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 12,
  },
  errorText: { fontSize: 14, color: "#DC2626", textAlign: "center" },
  retryBtn: {
    backgroundColor: "#0F8A43",
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  retryText: { color: "#FFFFFF", fontWeight: "700" },
  emptyText: { fontSize: 14, color: "#64748B", textAlign: "center" },
});
