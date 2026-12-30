import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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
import {
  listNotificationsApi,
  markAllNotificationsReadApi,
  markNotificationReadApi,
  type NotificationItem,
} from "@/features/notifications/notifications.api";

function formatVnDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getHours())}:${pad(d.getMinutes())} · ${pad(d.getDate())}/${pad(
    d.getMonth() + 1,
  )}/${d.getFullYear()}`;
}

export default function NotificationsTabScreen() {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<"all" | "unread">("all");

  const { data, isLoading, isRefetching, error, refetch } = useQuery({
    queryKey: ["notifications", "list", { filter }],
    queryFn: () =>
      listNotificationsApi({
        isRead: filter === "unread" ? false : undefined,
        page: 1,
        limit: 30,
      }),
  });

  const markReadMutation = useMutation({
    mutationFn: (id: string) => markNotificationReadApi(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
  });

  const markAllMutation = useMutation({
    mutationFn: markAllNotificationsReadApi,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
  });

  const items: NotificationItem[] = data?.items ?? [];
  const unreadCount = data?.unreadCount ?? 0;

  function renderItem({ item }: { item: NotificationItem }) {
    return (
      <Pressable
        style={[styles.card, !item.isRead && styles.cardUnread]}
        onPress={() => {
          if (!item.isRead && !markReadMutation.isPending) {
            markReadMutation.mutate(item.id);
          }
        }}
      >
        <View style={styles.cardTop}>
          <View style={styles.titleRow}>
            {!item.isRead ? <View style={styles.unreadDot} /> : null}
            <Text
              style={[styles.title, !item.isRead && styles.titleUnread]}
              numberOfLines={2}
            >
              {item.title}
            </Text>
          </View>
          <Text style={styles.time}>{formatVnDateTime(item.createdAt)}</Text>
        </View>
        <Text style={styles.body}>{item.body}</Text>
      </Pressable>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.toolbar}>
        <View style={styles.filterGroup}>
          <Pressable
            style={[styles.chip, filter === "all" && styles.chipActive]}
            onPress={() => setFilter("all")}
          >
            <Text
              style={[
                styles.chipText,
                filter === "all" && styles.chipTextActive,
              ]}
            >
              Tất cả
            </Text>
          </Pressable>
          <Pressable
            style={[styles.chip, filter === "unread" && styles.chipActive]}
            onPress={() => setFilter("unread")}
          >
            <Text
              style={[
                styles.chipText,
                filter === "unread" && styles.chipTextActive,
              ]}
            >
              Chưa đọc{unreadCount > 0 ? ` (${unreadCount})` : ""}
            </Text>
          </Pressable>
        </View>

        <Pressable
          style={[
            styles.readAllBtn,
            (unreadCount === 0 || markAllMutation.isPending) &&
              styles.readAllDisabled,
          ]}
          disabled={unreadCount === 0 || markAllMutation.isPending}
          onPress={() => markAllMutation.mutate()}
        >
          <Text style={styles.readAllText}>
            {markAllMutation.isPending ? "Đang xử lý..." : "Đọc tất cả"}
          </Text>
        </Pressable>
      </View>

      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#0F8A43" />
        </View>
      ) : error ? (
        <View style={styles.center}>
          <Text style={styles.errorText}>Không tải được thông báo.</Text>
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
              {filter === "unread"
                ? "Bạn đã đọc hết thông báo."
                : "Chưa có thông báo nào."}
            </Text>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F5F7F6" },
  toolbar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 8,
  },
  filterGroup: { flexDirection: "row", gap: 8 },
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
  readAllBtn: { paddingHorizontal: 8, paddingVertical: 6 },
  readAllDisabled: { opacity: 0.4 },
  readAllText: { fontSize: 13, fontWeight: "700", color: "#0F8A43" },
  listContent: { paddingHorizontal: 16, paddingBottom: 24, gap: 10 },
  emptyContainer: {
    flexGrow: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: "#DCE5DF",
    gap: 6,
  },
  cardUnread: {
    backgroundColor: "#F0FDF4",
    borderColor: "#86EFAC",
  },
  cardTop: { gap: 4 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#0F8A43",
  },
  title: { flex: 1, fontSize: 14, fontWeight: "600", color: "#14201A" },
  titleUnread: { fontWeight: "700" },
  time: { fontSize: 11, color: "#64748B" },
  body: { fontSize: 13, color: "#334155", lineHeight: 19 },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 12,
  },
  errorText: { fontSize: 14, color: "#C93636" },
  retryBtn: {
    backgroundColor: "#0F8A43",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
  },
  retryText: { color: "#FFFFFF", fontWeight: "700" },
  emptyText: { fontSize: 14, color: "#5A6B62" },
});
