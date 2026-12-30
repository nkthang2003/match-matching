import { useInfiniteQuery } from "@tanstack/react-query";
import { Stack } from "expo-router";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { listMyReliabilityLogsApi } from "@/features/reviews/reviews.api";
import { getApiErrorMessage } from "@/services/api";
import type { ReliabilityLogItem } from "@/types/api";

export default function ReliabilityScreen() {
  const query = useInfiniteQuery({
    queryKey: ["reviews", "reliability"],
    initialPageParam: 1,
    queryFn: ({ pageParam }) => listMyReliabilityLogsApi({ page: pageParam, limit: 20 }),
    getNextPageParam: (last) => last.pagination.page < last.pagination.totalPages ? last.pagination.page + 1 : undefined,
  });
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];
  const score = query.data?.pages[0]?.reliabilityScore ?? 100;

  if (query.isLoading) return <Center><ActivityIndicator size="large" color="#0F8A43" /></Center>;
  if (query.error) return <Center><Text style={styles.error}>{getApiErrorMessage(query.error, "Không tải được lịch sử uy tín.")}</Text><Pressable style={styles.button} onPress={() => void query.refetch()}><Text style={styles.buttonText}>Thử lại</Text></Pressable></Center>;

  return (
    <SafeAreaView style={styles.root} edges={["bottom"]}>
      <Stack.Screen options={{ headerShown: true, title: "Lịch sử điểm uy tín", headerTintColor: "#0F8A43" }} />
      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.content}
        onEndReached={() => { if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage(); }}
        onEndReachedThreshold={0.3}
        refreshing={query.isRefetching && !query.isFetchingNextPage}
        onRefresh={() => void query.refetch()}
        ListHeaderComponent={<><View style={styles.scoreCard}><Text style={styles.scoreLabel}>Điểm uy tín hiện tại</Text><Text style={styles.score}>{score}/100</Text></View><View style={styles.rules}><Text style={styles.title}>Điểm uy tín hoạt động thế nào?</Text><Text style={styles.rule}>Điểm thay đổi khi hệ thống ghi nhận các sự kiện như tham gia đúng hẹn, vắng mặt hoặc hủy kèo. Mỗi thay đổi bên dưới ghi rõ lý do và mức cộng/trừ do backend áp dụng.</Text></View><Text style={styles.heading}>Biến động gần đây</Text></>}
        renderItem={({ item }) => <LogRow item={item} />}
        ListEmptyComponent={<Text style={styles.empty}>Chưa có biến động điểm uy tín.</Text>}
        ListFooterComponent={query.isFetchingNextPage ? <ActivityIndicator color="#0F8A43" /> : undefined}
      />
    </SafeAreaView>
  );
}

function Center({ children }: { children: React.ReactNode }) { return <View style={styles.center}>{children}</View>; }
function LogRow({ item }: { item: ReliabilityLogItem }) {
  const positive = item.delta >= 0;
  return <View style={styles.log}><View style={styles.logBody}><Text style={styles.logReason}>{item.reason}</Text><Text style={styles.date}>{new Date(item.createdAt).toLocaleString("vi-VN")}</Text></View><Text style={[styles.delta, positive ? styles.positive : styles.negative]}>{positive ? "+" : ""}{item.delta}</Text></View>;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F5F7F6" }, content: { padding: 16, gap: 10, paddingBottom: 32 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 12, backgroundColor: "#F5F7F6" },
  scoreCard: { backgroundColor: "#0F8A43", borderRadius: 16, padding: 22, alignItems: "center", gap: 4 }, scoreLabel: { color: "#D1FAE5", fontSize: 14 }, score: { color: "white", fontSize: 36, fontWeight: "900" },
  rules: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#DCE5DF", borderRadius: 14, padding: 14, gap: 6 }, title: { fontSize: 15, fontWeight: "800", color: "#14201A" }, rule: { fontSize: 13, lineHeight: 20, color: "#475569" }, heading: { fontSize: 15, fontWeight: "800", color: "#14201A", marginTop: 6 },
  log: { flexDirection: "row", alignItems: "center", backgroundColor: "white", borderWidth: 1, borderColor: "#DCE5DF", borderRadius: 12, padding: 14, gap: 12 }, logBody: { flex: 1, gap: 4 }, logReason: { fontSize: 14, fontWeight: "700", color: "#14201A" }, date: { fontSize: 12, color: "#64748B" }, delta: { fontSize: 18, fontWeight: "900" }, positive: { color: "#0F8A43" }, negative: { color: "#DC2626" },
  empty: { textAlign: "center", color: "#64748B", padding: 24 }, error: { color: "#DC2626", textAlign: "center" }, button: { backgroundColor: "#0F8A43", borderRadius: 9, paddingHorizontal: 18, paddingVertical: 10 }, buttonText: { color: "white", fontWeight: "700" },
});
