import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import {
  ActivityIndicator,
  Alert,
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
import { getApiErrorMessage } from "@/services/api";

function formatVnDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getHours())}:${pad(d.getMinutes())} · ${pad(d.getDate())}/${pad(
    d.getMonth() + 1,
  )}/${d.getFullYear()}`;
}

function dataString(
  data: NotificationItem["data"],
  ...keys: string[]
): string | undefined {
  for (const key of keys) {
    const value = data?.[key];
    if (typeof value === "string" && value.trim()) return value;
  }
  return undefined;
}

export default function NotificationsTabScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [openingId, setOpeningId] = useState<string | null>(null);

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
    onError: (mutationError) => {
      Alert.alert(
        "Không thể đánh dấu đã đọc",
        getApiErrorMessage(
          mutationError,
          "Vui lòng kiểm tra kết nối và thử lại.",
        ),
      );
    },
  });

  const items: NotificationItem[] = data?.items ?? [];
  const unreadCount = data?.unreadCount ?? 0;

  function openNotificationDestination(item: NotificationItem): boolean {
    const type = item.type.toUpperCase();
    const chatRoomId = dataString(item.data, "chatRoomId", "roomId");
    const pickupPostId = dataString(item.data, "pickupPostId", "pickupId");
    const bookingId = dataString(item.data, "bookingId");
    const matchId = dataString(item.data, "matchId");
    const teamId = dataString(item.data, "teamId");

    if (type === "TEAM_INVITATION") {
      router.navigate("/teams/invitations" as never);
      return true;
    }
    if (type.includes("TEAM") && teamId) {
      router.navigate({ pathname: "/teams/[id]", params: { id: teamId } });
      return true;
    }

    if (type.includes("CHAT") && chatRoomId) {
      router.navigate({ pathname: "/chat/[roomId]", params: { roomId: chatRoomId } });
      return true;
    }
    if (type.includes("PICKUP") && pickupPostId) {
      router.navigate({ pathname: "/pickup/[id]", params: { id: pickupPostId } });
      return true;
    }
    if (
      (type.includes("BOOKING") || type.includes("PAYMENT")) &&
      bookingId
    ) {
      router.navigate({ pathname: "/booking/[id]", params: { id: bookingId } });
      return true;
    }
    if (type.includes("MATCH") && matchId) {
      router.navigate({ pathname: "/matches/[id]", params: { id: matchId } });
      return true;
    }

    // Keep deep links useful for new backend types that reuse existing data keys.
    if (chatRoomId) {
      router.navigate({ pathname: "/chat/[roomId]", params: { roomId: chatRoomId } });
      return true;
    }
    if (pickupPostId) {
      router.navigate({ pathname: "/pickup/[id]", params: { id: pickupPostId } });
      return true;
    }
    if (bookingId) {
      router.navigate({ pathname: "/booking/[id]", params: { id: bookingId } });
      return true;
    }
    if (matchId) {
      router.navigate({ pathname: "/matches/[id]", params: { id: matchId } });
      return true;
    }
    return false;
  }

  async function handleNotificationPress(item: NotificationItem) {
    if (openingId) return;
    setOpeningId(item.id);
    if (!item.isRead) {
      try {
        await markReadMutation.mutateAsync(item.id);
      } catch (mutationError) {
        Alert.alert(
          "Chưa thể đánh dấu đã đọc",
          getApiErrorMessage(
            mutationError,
            "Nội dung vẫn được mở. Hãy thử lại khi có kết nối mạng.",
          ),
        );
      }
    }
    openNotificationDestination(item);
    setOpeningId(null);
  }

  function renderItem({ item }: { item: NotificationItem }) {
    const isOpening = openingId === item.id;
    return (
      <Pressable
        style={({ pressed }) => [
          styles.card,
          !item.isRead && styles.cardUnread,
          pressed && styles.cardPressed,
        ]}
        disabled={openingId !== null}
        onPress={() => void handleNotificationPress(item)}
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
            {isOpening ? (
              <ActivityIndicator size="small" color="#0F8A43" />
            ) : null}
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
            disabled={openingId !== null}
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
            disabled={openingId !== null}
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
            (unreadCount === 0 || markAllMutation.isPending || openingId) &&
              styles.readAllDisabled,
          ]}
          disabled={
            unreadCount === 0 || markAllMutation.isPending || openingId !== null
          }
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
          <Text style={styles.stateText}>Đang tải thông báo...</Text>
        </View>
      ) : error ? (
        <View style={styles.center}>
          <Text style={styles.errorText}>
            {getApiErrorMessage(
              error,
              "Không tải được thông báo. Vui lòng kiểm tra kết nối mạng.",
            )}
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
            <View style={styles.emptyState}>
              <Text style={styles.emptyTitle}>
                {filter === "unread"
                  ? "Bạn đã đọc hết thông báo"
                  : "Chưa có thông báo"}
              </Text>
              <Text style={styles.emptyText}>
                Thông báo về đơn sân, kèo đấu và tin nhắn sẽ xuất hiện tại đây.
              </Text>
            </View>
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
  cardUnread: { backgroundColor: "#F0FDF4", borderColor: "#86EFAC" },
  cardPressed: { opacity: 0.72 },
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
  stateText: { fontSize: 14, color: "#64748B" },
  errorText: { fontSize: 14, color: "#C93636", textAlign: "center" },
  retryBtn: {
    backgroundColor: "#0F8A43",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
  },
  retryText: { color: "#FFFFFF", fontWeight: "700" },
  emptyState: { alignItems: "center", gap: 5, paddingHorizontal: 24 },
  emptyTitle: { fontSize: 15, fontWeight: "700", color: "#334155" },
  emptyText: {
    fontSize: 13,
    lineHeight: 19,
    color: "#64748B",
    textAlign: "center",
  },
});
