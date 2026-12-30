import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { OwnerScheduleView } from "@/components/owner/owner-schedule-view";
import {
  listComplexesApi,
  type ComplexItem,
} from "@/features/pitches/complexes.api";
import { useAuthStore } from "@/store/auth.store";

const DISTRICTS = [
  "Tất cả",
  "Gò Vấp",
  "Bình Thạnh",
  "Thủ Đức",
  "Quận 1",
  "Quận 3",
  "Quận 7",
  "Tân Bình",
  "Phú Nhuận",
];

export default function HomeTabScreen() {
  const role = useAuthStore((s) => s.user?.role);
  if (role === "OWNER" || role === "ADMIN") {
    return <OwnerScheduleView />;
  }
  return <PlayerComplexesScreen />;
}

function PlayerComplexesScreen() {
  const router = useRouter();
  const [district, setDistrict] = useState("Tất cả");
  const [searchInput, setSearchInput] = useState("");
  const [keyword, setKeyword] = useState("");

  const { data, isLoading, isRefetching, error, refetch } = useQuery({
    queryKey: ["complexes", "list", { district, keyword }],
    queryFn: () =>
      listComplexesApi({
        district: district === "Tất cả" ? undefined : district,
        search: keyword || undefined,
        limit: 30,
      }),
  });

  const items: ComplexItem[] = data?.items ?? [];

  function handleSearch() {
    setKeyword(searchInput.trim());
  }

  function renderItem({ item }: { item: ComplexItem }) {
    const pitchCount = item.pitchCount;

    return (
      <Pressable
        style={styles.card}
        onPress={() =>
          router.push({
            pathname: "/complex/[id]",
            params: { id: item.id },
          })
        }
      >
        <View style={styles.cardHeader}>
          <Text style={styles.name} numberOfLines={1}>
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
              ? `Mở cửa: ${item.openTime} - ${item.closeTime}`
              : "Chạm để xem lịch sân trống"}
          </Text>
          {typeof pitchCount === "number" ? (
            <Text style={styles.pitchCount}>{pitchCount} sân</Text>
          ) : null}
        </View>
      </Pressable>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.searchRow}>
        <TextInput
          style={styles.searchInput}
          value={searchInput}
          onChangeText={setSearchInput}
          onSubmitEditing={handleSearch}
          returnKeyType="search"
          placeholder="Tìm tên cụm sân..."
          placeholderTextColor="#64748B"
        />
        <Pressable style={styles.searchBtn} onPress={handleSearch}>
          <Text style={styles.searchBtnText}>Tìm</Text>
        </Pressable>
      </View>

      <View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {DISTRICTS.map((item) => {
            const active = item === district;
            return (
              <Pressable
                key={item}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => setDistrict(item)}
              >
                <Text
                  style={[styles.chipText, active && styles.chipTextActive]}
                >
                  {item}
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
            Không tải được danh sách cụm sân. Kiểm tra kết nối backend.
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
            <Text style={styles.emptyText}>
              Chưa có cụm sân phù hợp bộ lọc hiện tại.
            </Text>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F5F7F6" },
  searchRow: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  searchInput: {
    flex: 1,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#DCE5DF",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: "#14201A",
  },
  searchBtn: {
    backgroundColor: "#0F8A43",
    borderRadius: 10,
    paddingHorizontal: 16,
    justifyContent: "center",
  },
  searchBtnText: { color: "#FFFFFF", fontWeight: "700", fontSize: 14 },
  filterRow: { paddingHorizontal: 16, paddingVertical: 12, gap: 8 },
  chip: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#DCE5DF",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  chipActive: { backgroundColor: "#0F8A43", borderColor: "#0F8A43" },
  chipText: { fontSize: 13, fontWeight: "600", color: "#5A6B62" },
  chipTextActive: { color: "#FFFFFF" },
  listContent: { paddingHorizontal: 16, paddingBottom: 24, gap: 12 },
  emptyContainer: {
    flexGrow: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: "#DCE5DF",
    gap: 6,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  name: { flex: 1, fontSize: 16, fontWeight: "700", color: "#14201A" },
  badge: {
    backgroundColor: "#E6F5EC",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  badgeText: { fontSize: 11, fontWeight: "700", color: "#0A6631" },
  address: { fontSize: 13, color: "#5A6B62", lineHeight: 18 },
  cardFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 4,
  },
  meta: { fontSize: 12, color: "#5A6B62" },
  pitchCount: { fontSize: 12, fontWeight: "700", color: "#0F8A43" },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 12,
  },
  errorText: { fontSize: 14, color: "#C93636", textAlign: "center" },
  retryBtn: {
    backgroundColor: "#0F8A43",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
  },
  retryText: { color: "#FFFFFF", fontWeight: "700" },
  emptyText: { fontSize: 14, color: "#5A6B62" },
});
