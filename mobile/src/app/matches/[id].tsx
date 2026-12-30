import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { listChatRoomsApi } from "@/features/chat/chat.api";
import { cancelMatchApi, decideMatchRequestApi, getMatchApi, listMatchRequestsApi, sendMatchRequestApi, withdrawMatchRequestApi } from "@/features/matches/matches.api";
import { updatePickupStatusApi } from "@/features/pickup/pickup.api";
import { listMyTeamsApi } from "@/features/teams/teams.api";
import { getApiErrorMessage } from "@/services/api";
import { useAuthStore } from "@/store/auth.store";
import type { MatchRequest } from "@/types/api";
import { formatVnDateTime, matchModeLabel, matchStatusLabel } from "@/utils/format";

export default function MatchDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const match = useQuery({ queryKey: ["matches", "detail", id], queryFn: () => getMatchApi(id), enabled: Boolean(id) });
  const versus = match.data?.mode === "VERSUS_TEAM";
  const requests = useQuery({ queryKey: ["matches", id, "requests"], queryFn: () => listMatchRequestsApi(id), enabled: Boolean(id && user && versus) });
  const teams = useQuery({ queryKey: ["teams", "me"], queryFn: listMyTeamsApi, enabled: Boolean(versus && user?.role !== "OWNER") });
  const chatRooms = useQuery({ queryKey: ["chat", "rooms"], queryFn: listChatRoomsApi, enabled: Boolean(user && user.role !== "OWNER" && match.data?.chatRoom) });
  const [teamId, setTeamId] = useState<string>();
  const [message, setMessage] = useState("");
  const refresh = () => { void match.refetch(); if (versus) void requests.refetch(); };
  const invalidate = () => { void queryClient.invalidateQueries({ queryKey: ["matches"] }); void queryClient.invalidateQueries({ queryKey: ["pickup"] }); refresh(); };
  const send = useMutation({
    mutationFn: (selectedId: string) =>
      sendMatchRequestApi(id, {
        teamId: selectedId,
        message: message.trim() || undefined,
      }),
    onSuccess: () => {
      setTeamId(undefined);
      setMessage("");
      invalidate();
    },
  });
  const decide = useMutation({ mutationFn: ({ requestId, action }: { requestId: string; action: "accept" | "reject" }) => decideMatchRequestApi(id, requestId, action), onSuccess: invalidate });
  const withdraw = useMutation({
    mutationFn: (requestId: string) => withdrawMatchRequestApi(id, requestId),
    onSuccess: () => {
      send.reset();
      invalidate();
    },
  });
  const cancel = useMutation({ mutationFn: () => cancelMatchApi(id), onSuccess: invalidate });
  const togglePickup = useMutation({
    mutationFn: ({ pickupId, status }: { pickupId: string; status: "OPEN" | "CLOSED" }) =>
      updatePickupStatusApi(pickupId, status),
    onSuccess: invalidate,
  });

  if (match.isLoading) return <Center><ActivityIndicator size="large" color="#0F8A43" /></Center>;
  if (match.error || !match.data) return <Center><Text style={styles.error}>{getApiErrorMessage(match.error, "Không tải được kèo.")}</Text><Action label="Thử lại" onPress={() => void match.refetch()} /></Center>;

  const item = match.data;
  const internal = item.mode === "INTERNAL";
  const isHost = item.creatorId === user?.id;
  const captained = (teams.data ?? []).filter((team) => team.captainId === user?.id && team.id !== item.hostTeamId);
  const blockedTeamIds = new Set(
    (requests.data ?? [])
      .filter((req) => req.status === "PENDING" || req.status === "ACCEPTED")
      .map((req) => req.teamId),
  );
  const availableCaptainedTeams = captained.filter(
    (team) => !blockedTeamIds.has(team.id),
  );
  const activeTeamId = availableCaptainedTeams.some((team) => team.id === teamId)
    ? teamId
    : undefined;
  const pending = send.isPending || decide.isPending || withdraw.isPending || cancel.isPending || togglePickup.isPending;
  const error = send.error || decide.error || withdraw.error || cancel.error || togglePickup.error;
  const active = !["CANCELLED", "COMPLETED"].includes(item.status);
  const canOpenChat = Boolean(
    item.chatRoom &&
      (user?.role === "ADMIN" ||
        isHost ||
        (user?.role !== "OWNER" &&
          chatRooms.data?.some((room) => room.id === item.chatRoom!.id))),
  );

  return <SafeAreaView style={styles.root} edges={["bottom"]}>
    <Stack.Screen options={{ headerShown: true, title: "Chi tiết kèo" }} />
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.card}>
        <View style={styles.between}><Text style={[styles.modeBadge, internal && styles.internalBadge]}>{matchModeLabel(item.mode)}</Text><Text style={styles.badge}>{matchStatusLabel(item.status)}</Text></View>
        <Text style={styles.title}>{item.hostTeam.name}</Text>
        {internal ? <View style={styles.internalInfo}><Text style={styles.heading}>Đá nội bộ</Text><Text style={styles.muted}>Các thành viên tự tổ chức trong đội. Trận này không chia đội A/B và không nhận yêu cầu từ đội đối thủ.</Text></View> : <Text style={styles.versus}>{item.opponentTeam ? `vs ${item.opponentTeam.name}` : "Đang tìm đối thủ"}</Text>}
        <Text>
          {item.skillLevel}
          {!internal ? ` · ${item.costSplitType}` : ""} · Áo{" "}
          {item.jerseyColor ?? "chưa chọn"}
        </Text>
        <Text style={styles.strong}>{formatVnDateTime(item.booking.startAt)}</Text>
        <Text>{item.booking.pitch.name} · {item.booking.pitch.complex.name}</Text>
        <Text style={styles.muted}>{item.booking.pitch.complex.address}, {item.booking.pitch.complex.district}</Text>
        {item.description ? <Text>{item.description}</Text> : null}
      </View>
      {canOpenChat ? <Action label="Phòng chat" onPress={() => router.push((`/chat/${item.chatRoom!.id}`) as never)} /> : null}
      {item.pickupPost ? (
        <Action
          label={isHost ? "Tuyển vãng lai" : "Đăng ký đá vãng lai"}
          secondary
          onPress={() =>
            router.push({
              pathname: "/pickup/[id]",
              params: { id: item.pickupPost!.id },
            })
          }
        />
      ) : null}
      {isHost && item.pickupPost && active ? (
        <Action
          label={
            togglePickup.isPending
              ? "Đang cập nhật..."
              : item.pickupPost.status === "CLOSED"
                ? "Mở lại tuyển vãng lai"
                : "Đóng tuyển vãng lai"
          }
          secondary={item.pickupPost.status !== "CLOSED"}
          disabled={pending}
          onPress={() =>
            togglePickup.mutate({
              pickupId: item.pickupPost!.id,
              status: item.pickupPost!.status === "CLOSED" ? "OPEN" : "CLOSED",
            })
          }
        />
      ) : null}
      {item.booking.status === "CHECKED_IN" && item.creatorId !== user?.id ? <Action label={`Đánh giá ${item.creator.fullName}`} secondary onPress={() => router.push({ pathname: "/reviews/create", params: { bookingId: item.booking.id, playerId: item.creatorId, playerName: item.creator.fullName } })} /> : null}
      {isHost && !item.pickupPost && active ? <Action label="Mở tuyển vãng lai" secondary onPress={() => router.push({ pathname: "/pickup/create", params: { matchId: item.id } })} /> : null}

      {!internal && item.status === "LOOKING_FOR_OPPONENT" && !isHost && availableCaptainedTeams.length > 0 && !requests.isLoading ? <View style={styles.card}>
        <Text style={styles.heading}>Gửi lời mời cáp kèo</Text>
        {availableCaptainedTeams.map((team) => <Pressable key={team.id} style={[styles.select, activeTeamId === team.id && styles.selected]} onPress={() => setTeamId(team.id)}><Text style={activeTeamId === team.id && styles.selectedText}>{team.name}</Text></Pressable>)}
        <TextInput value={message} onChangeText={setMessage} style={styles.input} placeholder="Lời nhắn (không bắt buộc)" />
        <Action label={send.isPending ? "Đang gửi..." : "Gửi lời mời"} disabled={!activeTeamId || pending} onPress={() => { if (activeTeamId) send.mutate(activeTeamId); }} />
      </View> : null}

      {!internal && (isHost || captained.length > 0) ? <View style={styles.card}>
        <Text style={styles.heading}>{isHost ? "Lời mời cáp kèo" : "Lời mời của đội tôi"}</Text>
        {requests.isLoading ? <ActivityIndicator /> : requests.error ? <Text style={styles.error}>{getApiErrorMessage(requests.error, "Không tải được lời mời.")}</Text> : requests.data?.length ? requests.data.map((request) => <RequestRow key={request.id} request={request} isHost={isHost} pending={pending} onDecide={(action) => decide.mutate({ requestId: request.id, action })} onWithdraw={() => withdraw.mutate(request.id)} />) : <Text style={styles.muted}>Chưa có lời mời.</Text>}
      </View> : null}
      {error ? <Text style={styles.error}>{getApiErrorMessage(error, "Thao tác thất bại.")}</Text> : null}
      {isHost && active ? (
        <Action
          danger
          label={cancel.isPending ? "Đang hủy..." : "Hủy kèo"}
          disabled={pending}
          onPress={() =>
            Alert.alert(
              "Xác nhận hủy kèo",
              `Bạn có chắc muốn hủy kèo của ${item.hostTeam.name} (${formatVnDateTime(item.booking.startAt)})? Thao tác này không thể hoàn tác.`,
              [
                { text: "Không", style: "cancel" },
                {
                  text: "Hủy kèo",
                  style: "destructive",
                  onPress: () => cancel.mutate(),
                },
              ],
            )
          }
        />
      ) : null}
    </ScrollView>
  </SafeAreaView>;
}

function RequestRow({ request, isHost, pending, onDecide, onWithdraw }: { request: MatchRequest; isHost: boolean; pending: boolean; onDecide: (action: "accept" | "reject") => void; onWithdraw: () => void }) { return <View style={styles.request}><View style={styles.between}><Text style={styles.strong}>{request.team.name}</Text><Text style={styles.badge}>{request.status}</Text></View>{request.message ? <Text>{request.message}</Text> : null}<Text style={styles.muted}>Đội trưởng: {request.team.captain?.fullName ?? "-"}</Text>{request.status === "PENDING" ? isHost ? <View style={styles.row}><Action label="Chấp nhận" disabled={pending} onPress={() => onDecide("accept")} /><Action label="Từ chối" secondary disabled={pending} onPress={() => onDecide("reject")} /></View> : <Action label="Rút lời mời" secondary disabled={pending} onPress={onWithdraw} /> : null}</View>; }
function Action({ label, onPress, secondary, danger, disabled }: { label: string; onPress: () => void; secondary?: boolean; danger?: boolean; disabled?: boolean }) { return <Pressable disabled={disabled} style={[styles.action, secondary && styles.secondary, danger && styles.danger, disabled && styles.disabled]} onPress={onPress}><Text style={[styles.actionText, secondary && styles.secondaryText]}>{label}</Text></Pressable>; }
function Center({ children }: { children: React.ReactNode }) { return <SafeAreaView style={styles.center}>{children}</SafeAreaView>; }

const styles = StyleSheet.create({ root: { flex: 1, backgroundColor: "#F5F7F6" }, content: { padding: 16, gap: 12, paddingBottom: 40 }, center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 10 }, card: { backgroundColor: "white", borderWidth: 1, borderColor: "#DCE5DF", borderRadius: 14, padding: 14, gap: 8 }, between: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }, title: { fontSize: 20, fontWeight: "900", color: "#14201A" }, heading: { fontSize: 16, fontWeight: "900", color: "#14201A" }, versus: { fontSize: 17, fontWeight: "800", color: "#0F8A43" }, strong: { fontWeight: "800" }, muted: { color: "#64748B", fontSize: 13, lineHeight: 19 }, badge: { fontSize: 11, fontWeight: "800", color: "#0A6631", backgroundColor: "#E6F5EC", padding: 5, borderRadius: 8 }, modeBadge: { fontSize: 11, fontWeight: "900", color: "#1D4ED8", backgroundColor: "#DBEAFE", paddingHorizontal: 8, paddingVertical: 5, borderRadius: 99, overflow: "hidden" }, internalBadge: { color: "#7E22CE", backgroundColor: "#F3E8FF" }, internalInfo: { backgroundColor: "#FAF5FF", borderRadius: 10, padding: 11, gap: 4 }, input: { borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 9, padding: 10 }, select: { borderWidth: 1, borderColor: "#CBD5E1", padding: 10, borderRadius: 9 }, selected: { backgroundColor: "#0F8A43", borderColor: "#0F8A43" }, selectedText: { color: "white", fontWeight: "800" }, action: { backgroundColor: "#0F8A43", paddingHorizontal: 15, paddingVertical: 11, borderRadius: 9, alignItems: "center", flexShrink: 1 }, actionText: { color: "white", fontWeight: "800" }, secondary: { backgroundColor: "white", borderWidth: 1, borderColor: "#0F8A43" }, secondaryText: { color: "#0F8A43" }, danger: { backgroundColor: "#DC2626" }, disabled: { opacity: 0.5 }, error: { color: "#DC2626", textAlign: "center" }, request: { paddingVertical: 10, gap: 6, borderTopWidth: 1, borderTopColor: "#E2E8F0" }, row: { flexDirection: "row", gap: 8 } });
