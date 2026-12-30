import { useQuery } from "@tanstack/react-query";
import { Stack, useRouter } from "expo-router";
import { useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { listMyBookingsApi } from "@/features/bookings/bookings.api";
import { getApiErrorMessage } from "@/services/api";
import type { BookingListItem, BookingStatus } from "@/types/api";
import { formatVnDate, formatVnTime, formatVnd } from "@/utils/format";

const STATUS_FILTERS: { label: string; value?: BookingStatus }[] = [
  { label: "Tất cả" },
  { label: "Giữ chỗ", value: "HOLD" },
  { label: "Đã xác nhận", value: "CONFIRMED" },
  { label: "Đã check-in", value: "CHECKED_IN" },
  { label: "Hoàn tất", value: "COMPLETED" },
  { label: "Đã hủy", value: "CANCELLED" },
  { label: "Hết hạn", value: "EXPIRED" },
];

export const BOOKING_STATUS_META: Record<
  BookingStatus,
  { label: string; bg: string; color: string }
> = {
  HOLD: { label: "Đang giữ chỗ", bg: "#FEF3C7", color: "#92400E" },
  PENDING_CONFIRM: { label: "Chờ xác nhận", bg: "#FEF3C7", color: "#92400E" },
  CONFIRMED: { label: "Đã xác nhận", bg: "#DCFCE7", color: "#166534" },
  CHECKED_IN: { label: "Đã check-in", bg: "#DBEAFE", color: "#1E40AF" },
  COMPLETED: { label: "Hoàn thành", bg: "#E2E8F0", color: "#334155" },
  CANCELLED: { label: "Đã hủy", bg: "#FEE2E2", color: "#991B1B" },
  EXPIRED: { label: "Hết hạn", bg: "#F1F5F9", color: "#64748B" },
};

export default function MyBookingsScreen() {
  const router = useRouter();
  const [statusFilter, setStatusFilter] = useState<BookingStatus | undefined>(
    undefined,
  );

  const { data, isLoading, isRefetching, error, refetch } = useQuery({
    queryKey: ["bookings", "me", { status: statusFilter ?? "ALL" }],
    queryFn: () => listMyBookingsApi({ status: statusFilter, limit: 30 }),
  });

  const items: BookingListItem[] = data?.items ?? [];

  function renderItem({ item }: { item: BookingListItem }) {
    const meta = BOOKING_STATUS_META[item.status];
    const linkedNames = item.slots
      .filter((s) => s.isLinkedBlock && s.pitch?.name)
      .map((s) => s.pitch!.name);

    return (
      <Pressable
        style={styles.card}
        onPress={() =>
          router.push({
            pathname: "/booking/[id]",
            params: { id: item.id },
          })
        }
      >
        <View style={styles.cardTop}>
          <Text style={styles.code}>{item.bookingCode}</Text>
          <View style={[styles.badge, { backgroundColor: meta.bg }]}>
            <Text style={[styles.badgeText, { color: meta.color }]}>
              {meta.label}
            </Text>
          </View>
        </View>

        <Text style={styles.complexName} numberOfLines={1}>
          {item.pitch.complex.name}
        </Text>
        <Text style={styles.meta}>
          {item.pitch.name} (Sân {item.pitch.pitchType}) ·{" "}
          {formatVnDate(item.startAt)} · {formatVnTime(item.startAt)} –{" "}
          {formatVnTime(item.endAt)}
        </Text>

        {linkedNames.length > 0 ? (
          <Text style={styles.linkedText} numberOfLines={1}>
            Tự động khóa: {linkedNames.join(", ")}
          </Text>
        ) : null}

        <View style={styles.cardFooter}>
          <Text style={styles.price}>{formatVnd(item.totalAmount)}</Text>
          {item.status === "HOLD" && item.holdExpiresAt ? (
            <Text style={styles.holdHint}>
              Hết hạn: {formatVnTime(item.holdExpiresAt)}
            </Text>
          ) : item.status === "CHECKED_IN" || item.status === "COMPLETED" ? (
            <Pressable
              style={styles.reviewButton}
              onPress={(event) => {
                event.stopPropagation();
                router.push({
                  pathname: "/reviews/create",
                  params: { bookingId: item.id },
                });
              }}
            >
              <Text style={styles.reviewButtonText}>Đánh giá</Text>
            </Pressable>
          ) : (
            <Text style={styles.viewDetail}>Xem chi tiết ›</Text>
          )}
        </View>
      </Pressable>
    );
  }

  return (
    <View style={styles.root}>
      <Stack.Screen
        options={{
          title: "Đơn đặt sân của tôi",
          headerBackTitle: "Quay lại",
          headerTintColor: "#0F8A43",
          headerTitleStyle: { color: "#14201A", fontWeight: "700" },
        }}
      />

      <View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {STATUS_FILTERS.map((f) => {
            const active = f.value === statusFilter;
            return (
              <Pressable
                key={f.label}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => setStatusFilter(f.value)}
              >
                <Text
                  style={[styles.chipText, active && styles.chipTextActive]}
                >
                  {f.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#0F8A43" />
        </View>
      ) : error ? (
        <View style={styles.center}>
          <Text style={styles.errorText}>
            {getApiErrorMessage(error, "Không tải được danh sách đơn.")}
          </Text>
          <Pressable style={styles.retryBtn} onPress={() => void refetch()}>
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
              refreshing={isRefetching}
              onRefresh={() => void refetch()}
              tintColor="#0F8A43"
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Text style={styles.emptyText}>Chưa có đơn đặt sân nào.</Text>
              <Pressable
                style={styles.retryBtn}
                onPress={() => router.replace("/")}
              >
                <Text style={styles.retryText}>Tìm sân đặt ngay</Text>
              </Pressable>
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F5F7F6" },
  filterRow: { paddingHorizontal: 16, paddingVertical: 12, gap: 8 },
  chip: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#DCE5DF",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  chipActive: { backgroundColor: "#0F8A43", borderColor: "#0F8A43" },
  chipText: { fontSize: 13, fontWeight: "600", color: "#5A6B62" },
  chipTextActive: { color: "#FFFFFF" },
  listContent: { paddingHorizontal: 16, paddingBottom: 24, gap: 12 },
  emptyContainer: { flexGrow: 1, justifyContent: "center" },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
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
  code: { fontSize: 13, fontWeight: "700", color: "#475569" },
  badge: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999 },
  badgeText: { fontSize: 11, fontWeight: "700" },
  complexName: { fontSize: 16, fontWeight: "800", color: "#14201A" },
  meta: { fontSize: 13, color: "#475569" },
  linkedText: { fontSize: 12, color: "#B45309" },
  cardFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 4,
  },
  price: { fontSize: 15, fontWeight: "800", color: "#0F8A43" },
  holdHint: { fontSize: 12, fontWeight: "700", color: "#B45309" },
  viewDetail: { fontSize: 13, fontWeight: "600", color: "#0F8A43" },
  reviewButton: {
    backgroundColor: "#E6F5EC",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  reviewButtonText: { fontSize: 12, fontWeight: "800", color: "#0F8A43" },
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
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 8,
  },
  retryText: { color: "#FFFFFF", fontWeight: "700" },
  emptyBox: { alignItems: "center", gap: 12 },
  emptyText: { fontSize: 14, color: "#64748B" },
});
