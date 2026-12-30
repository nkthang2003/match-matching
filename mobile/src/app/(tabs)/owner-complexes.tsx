import { useQuery } from "@tanstack/react-query";
import { Redirect, useRouter } from "expo-router";
import { useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { OperatingHoursModal } from "@/components/owner/operating-hours-modal";
import { listOwnerComplexesApi } from "@/features/owner/owner.api";
import { getApiErrorMessage } from "@/services/api";
import { useAuthStore } from "@/store/auth.store";
import type { ApprovalStatus, OwnerComplex } from "@/types/api";

const APPROVAL_META: Record<
  ApprovalStatus,
  { label: string; bg: string; color: string }
> = {
  APPROVED: { label: "Đã duyệt", bg: "#DCFCE7", color: "#166534" },
  PENDING: { label: "Chờ duyệt", bg: "#FEF3C7", color: "#92400E" },
  REJECTED: { label: "Từ chối", bg: "#FEE2E2", color: "#991B1B" },
};

export default function OwnerComplexesTabScreen() {
  const router = useRouter();
  const role = useAuthStore((s) => s.user?.role);
  const [editingHoursComplex, setEditingHoursComplex] =
    useState<OwnerComplex | null>(null);

  const isOwner = role === "OWNER" || role === "ADMIN";

  const complexesQuery = useQuery({
    queryKey: ["owner", "complexes"],
    queryFn: listOwnerComplexesApi,
    enabled: isOwner,
  });

  if (role && !isOwner) {
    return <Redirect href="/" />;
  }

  const items = complexesQuery.data ?? [];

  function renderItem({ item }: { item: OwnerComplex }) {
    const approval = APPROVAL_META[item.approvalStatus];
    const activePitches = item.pitches.filter((p) => p.isActive).length;
    const pitchTypes = Array.from(
      new Set(item.pitches.map((p) => p.pitchType)),
    ).sort((a, b) => a - b);

    return (
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.name} numberOfLines={2}>
            {item.name}
          </Text>
          <View style={[styles.badge, { backgroundColor: approval.bg }]}>
            <Text style={[styles.badgeText, { color: approval.color }]}>
              {approval.label}
            </Text>
          </View>
        </View>

        <Text style={styles.address}>
          {item.address}, {item.district}, {item.city}
        </Text>

        <View style={styles.hoursBox}>
          <View style={styles.hoursLeft}>
            <Text style={styles.hoursLabel}>Giờ hoạt động</Text>
            <Text style={styles.hoursValue}>
              {item.openTime} – {item.closeTime}
            </Text>
          </View>
          <Pressable
            style={styles.hoursEditBtn}
            onPress={() => setEditingHoursComplex(item)}
          >
            <Text style={styles.hoursEditText}>Đổi giờ</Text>
          </Pressable>
        </View>

        <View style={styles.pitchStatsRow}>
          <Text style={styles.statText}>
            {activePitches}/{item.pitches.length} sân đang mở
          </Text>
          {pitchTypes.length > 0 ? (
            <Text style={styles.statText}>
              Loại: {pitchTypes.map((t) => `Sân ${t}`).join(", ")}
            </Text>
          ) : (
            <Text style={styles.warnText}>Chưa có sân con</Text>
          )}
        </View>

        <View style={styles.actionsRow}>
          <Pressable
            style={styles.secondaryBtn}
            onPress={() =>
              router.push({
                pathname: "/owner/complex-form" as never,
                params: { id: item.id },
              })
            }
          >
            <Text style={styles.secondaryBtnText}>Sửa thông tin</Text>
          </Pressable>
          <Pressable
            style={styles.primaryBtn}
            onPress={() =>
              router.push({
                pathname: "/owner/pitch-manage" as never,
                params: { complexId: item.id },
              })
            }
          >
            <Text style={styles.primaryBtnText}>Quản lý sân & giá</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {complexesQuery.isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#0F8A43" />
        </View>
      ) : complexesQuery.error ? (
        <View style={styles.center}>
          <Text style={styles.errorText}>
            {getApiErrorMessage(
              complexesQuery.error,
              "Không tải được danh sách cụm sân.",
            )}
          </Text>
          <Pressable
            style={styles.primaryBtn}
            onPress={() => void complexesQuery.refetch()}
          >
            <Text style={styles.primaryBtnText}>Thử lại</Text>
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
              refreshing={complexesQuery.isRefetching}
              onRefresh={() => void complexesQuery.refetch()}
              tintColor="#0F8A43"
            />
          }
          ListHeaderComponent={
            items.length > 0 ? (
              <Pressable
                style={styles.addBanner}
                onPress={() => router.push("/owner/complex-form" as never)}
              >
                <Text style={styles.addBannerText}>＋ Thêm cụm sân mới</Text>
              </Pressable>
            ) : undefined
          }
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Text style={styles.emptyEmoji}>🏟️</Text>
              <Text style={styles.emptyTitle}>Chưa có cụm sân nào</Text>
              <Text style={styles.emptyText}>
                Thêm cụm sân của bạn để thiết lập giờ đóng/mở cửa, sân con và
                bảng giá thuê sân.
              </Text>
              <Pressable
                style={styles.primaryBtn}
                onPress={() => router.push("/owner/complex-form" as never)}
              >
                <Text style={styles.primaryBtnText}>＋ Tạo cụm sân đầu tiên</Text>
              </Pressable>
            </View>
          }
        />
      )}

      <OperatingHoursModal
        visible={Boolean(editingHoursComplex)}
        complex={editingHoursComplex}
        onClose={() => setEditingHoursComplex(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F5F7F6" },
  listContent: { padding: 16, gap: 12, paddingBottom: 28 },
  emptyContainer: {
    flexGrow: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  addBanner: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "#0F8A43",
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: "center",
  },
  addBannerText: { color: "#0F8A43", fontWeight: "800", fontSize: 14 },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#DCE5DF",
    padding: 15,
    gap: 10,
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 10,
  },
  name: { flex: 1, fontSize: 17, fontWeight: "800", color: "#14201A" },
  badge: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 },
  badgeText: { fontSize: 11, fontWeight: "700" },
  address: { fontSize: 13, color: "#475569", lineHeight: 19 },
  hoursBox: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#F0FDF4",
    borderWidth: 1,
    borderColor: "#BBF7D0",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  hoursLeft: { gap: 1 },
  hoursLabel: { fontSize: 11, fontWeight: "600", color: "#166534" },
  hoursValue: {
    fontSize: 18,
    fontWeight: "900",
    color: "#0F8A43",
    fontVariant: ["tabular-nums"],
  },
  hoursEditBtn: {
    backgroundColor: "#0F8A43",
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  hoursEditText: { color: "#FFFFFF", fontSize: 13, fontWeight: "800" },
  pitchStatsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  statText: { fontSize: 12, fontWeight: "600", color: "#475569" },
  warnText: { fontSize: 12, fontWeight: "700", color: "#B45309" },
  actionsRow: { flexDirection: "row", gap: 8, marginTop: 2 },
  secondaryBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: "center",
  },
  secondaryBtnText: { fontSize: 13, fontWeight: "700", color: "#334155" },
  primaryBtn: {
    flex: 1.2,
    backgroundColor: "#0F8A43",
    borderRadius: 10,
    paddingVertical: 11,
    paddingHorizontal: 14,
    alignItems: "center",
  },
  primaryBtnText: { fontSize: 13, fontWeight: "800", color: "#FFFFFF" },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 12,
  },
  errorText: { fontSize: 14, color: "#DC2626", textAlign: "center" },
  emptyBox: { alignItems: "center", gap: 10, paddingHorizontal: 20 },
  emptyEmoji: { fontSize: 42 },
  emptyTitle: { fontSize: 18, fontWeight: "800", color: "#14201A" },
  emptyText: {
    fontSize: 13,
    color: "#64748B",
    textAlign: "center",
    lineHeight: 20,
  },
});
