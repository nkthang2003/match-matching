import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "../contexts/AuthContext";
import { getApiErrorMessage } from "../services/api";
import { listComplexes } from "../services/complexes.service";
import { colors, radius, spacing } from "../theme";
import type { ComplexSummary } from "../types/api";

const DISTRICT_FILTERS = [
  "Tất cả",
  "Gò Vấp",
  "Bình Thạnh",
  "Thủ Đức",
  "Quận 1",
  "Quận 7",
];

export function ComplexListScreen() {
  const {
    user,
    unreadCount,
    latestNotification,
    clearLatestNotification,
    refreshUnreadCount,
    logout,
  } = useAuth();

  const [selectedDistrict, setSelectedDistrict] = useState("Tất cả");
  const [searchText, setSearchText] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [items, setItems] = useState<ComplexSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);

      try {
        const res = await listComplexes({
          district:
            selectedDistrict === "Tất cả" ? undefined : selectedDistrict,
          q: appliedQuery || undefined,
          limit: 30,
        });
        setItems(res.items ?? []);
        if (isRefresh) {
          await refreshUnreadCount();
        }
      } catch (err) {
        setError(getApiErrorMessage(err, "Không tải được danh sách cụm sân."));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [appliedQuery, refreshUnreadCount, selectedDistrict],
  );

  useEffect(() => {
    // This legacy screen owns its request state and loads when filters change.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadData(false);
  }, [loadData]);

  function renderItem({ item }: { item: ComplexSummary }) {
    const pitchCount = item._count?.pitches ?? item.pitches?.length;

    return (
      <Pressable
        style={styles.card}
        onPress={() =>
          Alert.alert(
            item.name,
            "Sẵn sàng nối màn chi tiết cụm sân & bảng lịch trống (availability) ở bước tiếp theo.",
          )
        }
      >
        <View style={styles.cardTop}>
          <Text style={styles.complexName} numberOfLines={1}>
            {item.name}
          </Text>
          {item.district ? (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{item.district}</Text>
            </View>
          ) : null}
        </View>

        {item.address ? (
          <Text style={styles.address} numberOfLines={2}>
            {item.address}
          </Text>
        ) : null}

        <View style={styles.cardFooter}>
          <Text style={styles.meta}>
            {item.openTime && item.closeTime
              ? `Giờ mở cửa: ${item.openTime} - ${item.closeTime}`
              : "Chạm để xem lịch sân trống"}
          </Text>
          {typeof pitchCount === "number" ? (
            <Text style={styles.metaStrong}>{pitchCount} sân</Text>
          ) : null}
        </View>
      </Pressable>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.header}>
        <View style={styles.flex}>
          <Text style={styles.greeting}>Xin chào, {user?.fullName}</Text>
          <Text style={styles.role}>{user?.role}</Text>
        </View>

        <View style={styles.headerActions}>
          <View style={styles.notifBadge}>
            <Text style={styles.notifText}>TB: {unreadCount}</Text>
          </View>
          <Pressable style={styles.logoutBtn} onPress={() => void logout()}>
            <Text style={styles.logoutText}>Đăng xuất</Text>
          </Pressable>
        </View>
      </View>

      {latestNotification ? (
        <Pressable style={styles.toast} onPress={clearLatestNotification}>
          <Text style={styles.toastTitle}>{latestNotification.title}</Text>
          <Text style={styles.toastBody} numberOfLines={2}>
            {latestNotification.body}
          </Text>
        </Pressable>
      ) : null}

      <View style={styles.searchRow}>
        <TextInput
          style={styles.searchInput}
          value={searchText}
          onChangeText={setSearchText}
          onSubmitEditing={() => setAppliedQuery(searchText.trim())}
          returnKeyType="search"
          placeholder="Tìm tên cụm sân..."
          placeholderTextColor={colors.textSecondary}
        />
        <Pressable
          style={styles.searchBtn}
          onPress={() => setAppliedQuery(searchText.trim())}
        >
          <Text style={styles.searchBtnText}>Tìm</Text>
        </Pressable>
      </View>

      <View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {DISTRICT_FILTERS.map((district) => {
            const active = district === selectedDistrict;
            return (
              <Pressable
                key={district}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => setSelectedDistrict(district)}
              >
                <Text
                  style={[styles.chipText, active && styles.chipTextActive]}
                >
                  {district}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : error ? (
        <View style={styles.center}>
          <Text style={styles.errorText}>{error}</Text>
          <Pressable
            style={styles.retryBtn}
            onPress={() => void loadData(false)}
          >
            <Text style={styles.retryText}>Thử lại</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void loadData(true)}
              tintColor={colors.primary}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Text style={styles.emptyText}>
                Không tìm thấy cụm sân phù hợp bộ lọc hiện tại.
              </Text>
            </View>
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  greeting: { fontSize: 17, fontWeight: "700", color: colors.text },
  role: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  notifBadge: {
    backgroundColor: colors.primarySoft,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
  },
  notifText: { color: colors.primaryDark, fontSize: 12, fontWeight: "700" },
  logoutBtn: {
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.sm,
  },
  logoutText: { color: colors.textSecondary, fontSize: 12, fontWeight: "600" },
  toast: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    backgroundColor: colors.warningSoft,
    borderWidth: 1,
    borderColor: colors.warning,
    borderRadius: radius.sm,
    padding: spacing.md,
  },
  toastTitle: { fontSize: 13, fontWeight: "700", color: colors.text },
  toastBody: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  searchRow: {
    flexDirection: "row",
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
  searchInput: {
    flex: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    fontSize: 14,
    color: colors.text,
  },
  searchBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.lg,
    justifyContent: "center",
  },
  searchBtnText: { color: colors.white, fontWeight: "700", fontSize: 14 },
  filterRow: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    gap: spacing.sm,
  },
  chip: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 7,
  },
  chipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  chipText: { fontSize: 13, color: colors.textSecondary, fontWeight: "600" },
  chipTextActive: { color: colors.white },
  listContent: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xl,
    gap: spacing.md,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.xs + 2,
  },
  cardTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  complexName: { fontSize: 16, fontWeight: "700", color: colors.text, flex: 1 },
  badge: {
    backgroundColor: colors.primarySoft,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  badgeText: { fontSize: 11, fontWeight: "700", color: colors.primaryDark },
  address: { fontSize: 13, color: colors.textSecondary, lineHeight: 18 },
  cardFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: spacing.xs,
  },
  meta: { fontSize: 12, color: colors.textSecondary },
  metaStrong: { fontSize: 12, fontWeight: "700", color: colors.primary },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.xl,
    gap: spacing.md,
  },
  errorText: { fontSize: 14, color: colors.danger, textAlign: "center" },
  retryBtn: {
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm + 2,
    borderRadius: radius.sm,
  },
  retryText: { color: colors.white, fontWeight: "700" },
  emptyBox: { paddingVertical: spacing.xl * 2, alignItems: "center" },
  emptyText: { color: colors.textSecondary, fontSize: 14 },
});
