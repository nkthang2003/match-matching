import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useEffect } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { listChatRoomsApi } from "@/features/chat/chat.api";
import { getApiErrorMessage } from "@/services/api";
import { connectSocket } from "@/services/socket";
import { useAuthStore } from "@/store/auth.store";
import type { ChatMessage, ChatRoom } from "@/types/api";
import { formatVnDateTime } from "@/utils/format";

function roomTitle(room: ChatRoom): string {
  const host = room.match.hostTeam?.name;
  const opponent = room.match.opponentTeam?.name;
  if (host && opponent) return `${host} vs ${opponent}`;
  return host ?? room.match.booking?.pitch.complex.name ?? "Phòng chat";
}

export default function ChatTabScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const accessToken = useAuthStore((state) => state.accessToken);
  const rooms = useQuery({
    queryKey: ["chat", "rooms"],
    queryFn: listChatRoomsApi,
  });

  useEffect(() => {
    if (!accessToken) return;
    const socket = connectSocket(accessToken);
    const onMessage = (_message: ChatMessage) => {
      void queryClient.invalidateQueries({ queryKey: ["chat", "rooms"] });
    };
    socket.on("chat:message", onMessage);
    return () => {
      socket.off("chat:message", onMessage);
    };
  }, [accessToken, queryClient]);

  return (
    <SafeAreaView style={styles.root} edges={["bottom"]}>
      <FlatList
        data={rooms.data ?? []}
        keyExtractor={(item) => item.id}
        contentContainerStyle={
          rooms.data?.length ? styles.list : styles.emptyList
        }
        refreshControl={
          <RefreshControl
            refreshing={rooms.isRefetching}
            onRefresh={() => void rooms.refetch()}
            tintColor="#0F8A43"
          />
        }
        renderItem={({ item }) => (
          <Pressable
            style={({ pressed }) => [styles.card, pressed && styles.pressed]}
            onPress={() =>
              router.push({ pathname: "/chat/[roomId]", params: { roomId: item.id } })
            }
          >
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>
                {item.type === "PICKUP" ? "👟" : "⚽"}
              </Text>
            </View>
            <View style={styles.body}>
              <View style={styles.topRow}>
                <Text style={styles.title} numberOfLines={1}>
                  {roomTitle(item)}
                </Text>
                <Text style={styles.time}>
                  {formatVnDateTime(item.lastMessage?.createdAt ?? item.createdAt)}
                </Text>
              </View>
              <Text style={styles.preview} numberOfLines={1}>
                {item.lastMessage
                  ? `${item.lastMessage.sender.fullName}: ${item.lastMessage.content}`
                  : "Chưa có tin nhắn"}
              </Text>
              <Text style={styles.meta}>
                {item.match.booking?.pitch.name ?? item.type} · {item._count.messages} tin nhắn
              </Text>
            </View>
          </Pressable>
        )}
        ListEmptyComponent={
          rooms.isLoading ? (
            <ActivityIndicator size="large" color="#0F8A43" />
          ) : rooms.error ? (
            <View style={styles.center}>
              <Text style={styles.error}>
                {getApiErrorMessage(rooms.error, "Không tải được danh sách phòng chat.")}
              </Text>
              <Pressable style={styles.retry} onPress={() => void rooms.refetch()}>
                <Text style={styles.retryText}>Thử lại</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.center}>
              <Text style={styles.emptyTitle}>Chưa có cuộc trò chuyện</Text>
              <Text style={styles.preview}>
                Phòng chat xuất hiện sau khi kèo hoặc đội vãng lai được ghép.
              </Text>
            </View>
          )
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F5F7F6" },
  list: { padding: 14, gap: 10 },
  emptyList: { flexGrow: 1, justifyContent: "center", padding: 24 },
  card: {
    flexDirection: "row",
    gap: 12,
    padding: 14,
    borderRadius: 14,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#DCE5DF",
  },
  pressed: { opacity: 0.7 },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#E6F5EC",
  },
  avatarText: { fontSize: 21 },
  body: { flex: 1, gap: 5 },
  topRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { flex: 1, fontSize: 15, fontWeight: "800", color: "#14201A" },
  time: { fontSize: 10, color: "#64748B" },
  preview: { fontSize: 13, color: "#64748B" },
  meta: { fontSize: 11, color: "#0F8A43", fontWeight: "600" },
  center: { alignItems: "center", gap: 12 },
  emptyTitle: { fontSize: 17, fontWeight: "800", color: "#14201A" },
  error: { color: "#DC2626", textAlign: "center" },
  retry: { backgroundColor: "#0F8A43", borderRadius: 9, paddingHorizontal: 18, paddingVertical: 10 },
  retryText: { color: "#FFFFFF", fontWeight: "800" },
});
