import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useEffect, useMemo } from "react";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { PresetAvatar } from "@/components/ui/preset-avatar";
import { listChatRoomsApi } from "@/features/chat/chat.api";
import { listMyMatchesApi } from "@/features/matches/matches.api";
import { getApiErrorMessage } from "@/services/api";
import { connectSocket } from "@/services/socket";
import { useAuthStore } from "@/store/auth.store";
import type { ChatMessage, ChatRoom } from "@/types/api";
import { formatVnDateTime, matchModeLabel } from "@/utils/format";

function roomTitle(room: ChatRoom): string {
  const host = room.match.hostTeam?.name ?? "Đội bóng";
  if (room.match.mode === "INTERNAL") return `${host} · Đá nội bộ`;
  return room.match.opponentTeam ? `${host} vs ${room.match.opponentTeam.name}` : `${host} · Chờ đối thủ`;
}

export default function ChatTabScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const accessToken = useAuthStore((state) => state.accessToken);
  const rooms = useQuery({ queryKey: ["chat", "rooms"], queryFn: listChatRoomsApi });
  const matches = useQuery({ queryKey: ["matches", "me"], queryFn: listMyMatchesApi });
  const pickupMatchIds = useMemo(() => new Set((matches.data ?? []).filter((match) => match.pickupPost).map((match) => match.id)), [matches.data]);

  useEffect(() => {
    if (!accessToken) return;
    const socket = connectSocket(accessToken);
    const onMessage = (_message: ChatMessage) => { void queryClient.invalidateQueries({ queryKey: ["chat", "rooms"] }); };
    socket.on("chat:message", onMessage);
    return () => { socket.off("chat:message", onMessage); };
  }, [accessToken, queryClient]);

  const refresh = () => { void rooms.refetch(); void matches.refetch(); };
  return <SafeAreaView style={styles.root} edges={["bottom"]}>
    <FlatList
      data={rooms.data ?? []}
      keyExtractor={(item) => item.id}
      contentContainerStyle={rooms.data?.length ? styles.list : styles.emptyList}
      refreshControl={<RefreshControl refreshing={rooms.isRefetching || matches.isRefetching} onRefresh={refresh} tintColor="#0F8A43" />}
      renderItem={({ item }) => {
        const internal = item.match.mode === "INTERNAL";
        const hasPickup = pickupMatchIds.has(item.matchId);
        return <Pressable style={({ pressed }) => [styles.card, pressed && styles.pressed]} onPress={() => router.push({ pathname: "/chat/[roomId]", params: { roomId: item.id } })}>
          {item.match.hostTeam?.logoUrl ? (
            <PresetAvatar
              value={item.match.hostTeam.logoUrl}
              fallbackText={item.match.hostTeam.name}
              size={46}
              defaultBg={internal ? "#F3E8FF" : "#E6F5EC"}
              defaultTextColor={internal ? "#7E22CE" : "#0F8A43"}
            />
          ) : (
            <View style={[styles.avatar, internal ? styles.internalAvatar : styles.versusAvatar]}><Text style={styles.avatarText}>{internal ? "🏃" : "⚽"}</Text></View>
          )}
          <View style={styles.body}>
            <View style={styles.topRow}>
              <View style={styles.badges}><View style={[styles.typeBadge, internal ? styles.internalBadge : styles.versusBadge]}><Text style={[styles.typeBadgeText, internal ? styles.internalBadgeText : styles.versusBadgeText]}>{matchModeLabel(item.match.mode)}</Text></View>{hasPickup ? <View style={styles.pickupBadge}><Text style={styles.pickupBadgeText}>Có tuyển vãng lai</Text></View> : null}</View>
              <Text style={styles.time}>{formatVnDateTime(item.lastMessage?.createdAt ?? item.createdAt)}</Text>
            </View>
            <Text style={styles.title} numberOfLines={1}>{roomTitle(item)}</Text>
            <Text style={styles.preview} numberOfLines={1}>{item.lastMessage ? `${item.lastMessage.sender.fullName}: ${item.lastMessage.content}` : internal ? "Trao đổi để tổ chức trận nội bộ" : "Trao đổi chung cho trận đấu"}</Text>
            <Text style={styles.meta} numberOfLines={1}>
              {item.match.booking
                ? `${item.match.booking.pitch.complex.name} · ${item.match.booking.pitch.name}`
                : "Chưa gắn sân"}{" "}
              · {item._count.messages} tin nhắn
            </Text>
          </View>
        </Pressable>;
      }}
      ListEmptyComponent={rooms.isLoading ? <ActivityIndicator size="large" color="#0F8A43" /> : rooms.error ? <View style={styles.center}><Text style={styles.error}>{getApiErrorMessage(rooms.error, "Không tải được danh sách phòng chat.")}</Text><Pressable style={styles.retry} onPress={refresh}><Text style={styles.retryText}>Thử lại</Text></Pressable></View> : <View style={styles.center}><Text style={styles.emptyTitle}>Chưa có cuộc trò chuyện</Text><Text style={styles.preview}>Phòng chat chung xuất hiện khi bạn tham gia một kèo.</Text></View>}
    />
  </SafeAreaView>;
}

const styles = StyleSheet.create({ root: { flex: 1, backgroundColor: "#F5F7F6" }, list: { padding: 14, gap: 10 }, emptyList: { flexGrow: 1, justifyContent: "center", padding: 24 }, card: { flexDirection: "row", gap: 12, padding: 14, borderRadius: 14, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#DCE5DF" }, pressed: { opacity: 0.7 }, avatar: { width: 48, height: 48, borderRadius: 14, alignItems: "center", justifyContent: "center" }, versusAvatar: { backgroundColor: "#DBEAFE" }, internalAvatar: { backgroundColor: "#F3E8FF" }, avatarText: { fontSize: 21 }, body: { flex: 1, gap: 5 }, topRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }, badges: { flexDirection: "row", flexWrap: "wrap", gap: 5, flex: 1 }, typeBadge: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 }, versusBadge: { backgroundColor: "#DBEAFE" }, internalBadge: { backgroundColor: "#F3E8FF" }, typeBadgeText: { fontSize: 10, fontWeight: "900", letterSpacing: 0.4 }, versusBadgeText: { color: "#1D4ED8" }, internalBadgeText: { color: "#7E22CE" }, pickupBadge: { backgroundColor: "#FEF3C7", borderRadius: 999, paddingHorizontal: 7, paddingVertical: 3 }, pickupBadgeText: { color: "#B45309", fontSize: 9, fontWeight: "800" }, title: { fontSize: 15, fontWeight: "800", color: "#14201A" }, time: { fontSize: 10, color: "#64748B" }, preview: { fontSize: 13, color: "#64748B" }, meta: { fontSize: 11, color: "#0F8A43", fontWeight: "600" }, center: { alignItems: "center", gap: 12 }, emptyTitle: { fontSize: 17, fontWeight: "800", color: "#14201A" }, error: { color: "#DC2626", textAlign: "center" }, retry: { backgroundColor: "#0F8A43", borderRadius: 9, paddingHorizontal: 18, paddingVertical: 10 }, retryText: { color: "#FFFFFF", fontWeight: "800" } });
