import { Ionicons } from "@expo/vector-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { listChatRoomsApi, sendChatMessageApi } from "@/features/chat/chat.api";
import {
  cancelMatchApi,
  decideMatchRequestApi,
  getMatchApi,
  getMatchAttendanceApi,
  listMatchRequestsApi,
  sendMatchRequestApi,
  submitMatchAttendanceApi,
  withdrawMatchRequestApi,
} from "@/features/matches/matches.api";
import { listMyPickupApplicationsApi } from "@/features/pickup/pickup.api";
import { listMyTeamsApi } from "@/features/teams/teams.api";
import { getApiErrorMessage } from "@/services/api";
import { useAuthStore } from "@/store/auth.store";
import type { CostSplitType, MatchItem, MatchRequest } from "@/types/api";
import {
  formatVnTimeRange,
  formatVnd,
  matchModeLabel,
  matchRequestStatusLabel,
  matchStatusLabel,
  pickupStatusLabel,
  skillLevelLabel,
} from "@/utils/format";

const COST_SPLIT_LABEL: Record<CostSplitType, string> = {
  SPLIT_50_50: "Chia 50/50",
  SPLIT_60_40: "Chia 60/40",
  HOST_PAYS: "Chủ nhà trả",
  LOSER_PAYS: "Đội thua trả",
  PER_PLAYER: "Theo đầu người",
};

function computeSplitSummary(item: MatchItem) {
  const total = item.booking.totalAmount ?? 0;
  const deposit = item.booking.depositAmount ?? 0;
  const split = item.costSplitType;
  const hostShare =
    split === "SPLIT_50_50"
      ? Math.round(total * 0.5)
      : split === "SPLIT_60_40"
        ? Math.round(total * 0.6)
        : split === "HOST_PAYS"
          ? total
          : null;
  const opponentShare = hostShare !== null ? total - hostShare : null;
  return { total, deposit, split, hostShare, opponentShare };
}

function buildSplitChatMessage(item: MatchItem): string {
  const { total, deposit, split, hostShare, opponentShare } =
    computeSplitSummary(item);
  const lines = [
    `[Chia tiền sân · ${COST_SPLIT_LABEL[split]}]`,
    `${item.hostTeam.name}${item.opponentTeam ? ` vs ${item.opponentTeam.name}` : ""}`,
    `Tổng tiền sân: ${formatVnd(total)}`,
  ];
  if (deposit > 0) lines.push(`Chủ kèo đã cọc trước: ${formatVnd(deposit)}`);
  if (hostShare !== null && opponentShare !== null) {
    lines.push(`• ${item.hostTeam.name} (chủ nhà): ${formatVnd(hostShare)}`);
    lines.push(
      `• ${item.opponentTeam ? item.opponentTeam.name : "Đội khách"}: ${formatVnd(opponentShare)}`,
    );
    if (opponentShare > 0) {
      lines.push(
        `=> Đội khách gửi lại chủ kèo ${formatVnd(opponentShare)} (chuyển khoản riêng hoặc tiền mặt).`,
      );
    }
  } else if (split === "LOSER_PAYS") {
    lines.push(
      `=> Đội thua chịu toàn bộ ${formatVnd(total)} (nếu đội khách thua, gửi lại chủ kèo cả phần cọc).`,
    );
  } else {
    lines.push(
      `=> Chia đều ${formatVnd(total)} theo tổng số người thực tế tham gia.`,
    );
  }
  return lines.join("\n");
}

function isSameColor(a?: string | null, b?: string | null): boolean {
  if (!a || !b) return false;
  const norm = (s: string) =>
    s
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/Đ/g, "D")
      .toLowerCase()
      .trim();
  const na = norm(a);
  const nb = norm(b);
  return Boolean(na && nb && na === nb);
}

export default function MatchDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const isOwnerRole = user?.role === "OWNER";
  const [nowMs] = useState(() => Date.now());

  const match = useQuery({
    queryKey: ["matches", "detail", id],
    queryFn: () => getMatchApi(id),
    enabled: Boolean(id),
  });
  const versus = match.data?.mode === "VERSUS_TEAM";

  const requests = useQuery({
    queryKey: ["matches", id, "requests"],
    queryFn: () => listMatchRequestsApi(id),
    enabled: Boolean(id && user && versus),
  });
  const teams = useQuery({
    queryKey: ["teams", "me"],
    queryFn: listMyTeamsApi,
    enabled: Boolean(user && !isOwnerRole),
  });
  const myPickupApps = useQuery({
    queryKey: ["pickup", "me", "applications"],
    queryFn: listMyPickupApplicationsApi,
    enabled: Boolean(user && !isOwnerRole && match.data?.pickupPost),
  });
  const chatRooms = useQuery({
    queryKey: ["chat", "rooms"],
    queryFn: listChatRoomsApi,
    enabled: Boolean(user && !isOwnerRole && match.data?.chatRoom),
  });
  const attendance = useQuery({
    queryKey: ["matches", id, "attendance"],
    queryFn: () => getMatchAttendanceApi(id),
    enabled: Boolean(
      id &&
        user &&
        !isOwnerRole &&
        versus &&
        match.data?.opponentTeamId,
    ),
  });

  const [teamId, setTeamId] = useState<string>();
  const [jerseyColor, setJerseyColor] = useState("");
  const [message, setMessage] = useState("");

  const refresh = () => {
    void match.refetch();
    if (versus) void requests.refetch();
  };
  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["matches"] });
    void queryClient.invalidateQueries({ queryKey: ["pickup"] });
    refresh();
  };

  const send = useMutation({
    mutationFn: (selectedId: string) =>
      sendMatchRequestApi(id, {
        teamId: selectedId,
        message: message.trim() || undefined,
        jerseyColor: jerseyColor.trim() || undefined,
      }),
    onSuccess: () => {
      setTeamId(undefined);
      setJerseyColor("");
      setMessage("");
      invalidate();
      Alert.alert(
        "Đã gửi lời mời",
        "Chủ kèo sẽ nhận được thông báo để duyệt lời mời cáp kèo của đội bạn.",
      );
    },
  });
  const decide = useMutation({
    mutationFn: ({
      requestId,
      action,
    }: {
      requestId: string;
      action: "accept" | "reject";
    }) => decideMatchRequestApi(id, requestId, action),
    onSuccess: invalidate,
  });
  const withdraw = useMutation({
    mutationFn: (requestId: string) => withdrawMatchRequestApi(id, requestId),
    onSuccess: () => {
      send.reset();
      invalidate();
    },
  });
  const cancel = useMutation({
    mutationFn: () => cancelMatchApi(id),
    onSuccess: invalidate,
  });
  const choosePlayTeam = useMutation({
    mutationFn: (selectedTeamId: string) =>
      submitMatchAttendanceApi(id, {
        teamId: selectedTeamId,
        response: "GOING",
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["matches", id, "attendance"],
      });
    },
    onError: (err) => {
      Alert.alert(
        "Không thể đổi đội",
        getApiErrorMessage(err, "Vui lòng thử lại."),
      );
    },
  });
  const shareSplitToChat = useMutation({
    mutationFn: (roomId: string) =>
      sendChatMessageApi(roomId, buildSplitChatMessage(match.data!)),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["chat"] });
      Alert.alert(
        "Đã gửi vào phòng chat",
        "Bảng chia tiền sân đã được gửi vào phòng chat chung của kèo đấu.",
      );
    },
    onError: (err) => {
      Alert.alert(
        "Không gửi được",
        getApiErrorMessage(err, "Vui lòng thử lại."),
      );
    },
  });

  if (match.isLoading) {
    return (
      <Center>
        <ActivityIndicator size="large" color="#0F8A43" />
      </Center>
    );
  }
  if (match.error || !match.data) {
    return (
      <Center>
        <Text style={styles.error}>
          {getApiErrorMessage(match.error, "Không tải được kèo.")}
        </Text>
        <Action label="Thử lại" onPress={() => void match.refetch()} />
      </Center>
    );
  }

  const item = match.data;
  const internal = item.mode === "INTERNAL";
  const isHost = item.creatorId === user?.id;
  const active = !["CANCELLED", "COMPLETED"].includes(item.status);

  const myTeamsList = teams.data ?? [];
  const isHostTeamMember = myTeamsList.some((t) => t.id === item.hostTeamId);
  const isOpponentMember = Boolean(
    item.opponentTeamId &&
      myTeamsList.some((t) => t.id === item.opponentTeamId),
  );
  const myPickupApp = (myPickupApps.data ?? []).find(
    (app) => app.pickupPostId === item.pickupPost?.id,
  );
  const isApprovedPickupPlayer = myPickupApp?.status === "APPROVED";

  const captained = myTeamsList.filter(
    (team) => team.captainId === user?.id && team.id !== item.hostTeamId,
  );
  const blockedTeamIds = new Set(
    (requests.data ?? [])
      .filter((req) => req.status === "PENDING" || req.status === "ACCEPTED")
      .map((req) => req.teamId),
  );
  const availableCaptainedTeams = captained.filter(
    (team) => !blockedTeamIds.has(team.id),
  );
  const activeTeamId = availableCaptainedTeams.some(
    (team) => team.id === teamId,
  )
    ? teamId
    : undefined;
  const selectedRequestTeam = availableCaptainedTeams.find(
    (t) => t.id === activeTeamId,
  );
  const effectiveRequestColor =
    jerseyColor.trim() || selectedRequestTeam?.jerseyColor || "";
  const jerseyConflict = isSameColor(effectiveRequestColor, item.jerseyColor);

  const pending =
    send.isPending ||
    decide.isPending ||
    withdraw.isPending ||
    cancel.isPending;
  const error = send.error || decide.error || withdraw.error || cancel.error;

  const canOpenChat = Boolean(
    item.chatRoom &&
      (user?.role === "ADMIN" ||
        isHost ||
        (!isOwnerRole &&
          chatRooms.data?.some((room) => room.id === item.chatRoom!.id))),
  );

  const pickupPost = item.pickupPost;
  const remainingSlots = pickupPost
    ? Math.max(0, pickupPost.totalNeeded - pickupPost.approvedCount)
    : 0;

  const hasActiveChallengeRequest = (requests.data ?? []).some(
    (req) => req.status === "PENDING" || req.status === "ACCEPTED",
  );
  const canSendRequest =
    !internal &&
    item.status === "LOOKING_FOR_OPPONENT" &&
    !isHost &&
    !isHostTeamMember &&
    !isOpponentMember &&
    !isOwnerRole &&
    availableCaptainedTeams.length > 0 &&
    !requests.isLoading;

  const loadingCaptainState =
    versus && !isHost && !isOwnerRole && (requests.isLoading || teams.isLoading);
  const blockedFromNewPickup =
    hasActiveChallengeRequest ||
    (!internal &&
      item.status === "LOOKING_FOR_OPPONENT" &&
      !isHost &&
      !isHostTeamMember &&
      !isOpponentMember &&
      !isOwnerRole &&
      availableCaptainedTeams.length > 0);

  const showPickupAction = Boolean(
    (isHost && (pickupPost || active)) ||
      (!isHost &&
        !isOwnerRole &&
        pickupPost &&
        (Boolean(myPickupApp) ||
          (!loadingCaptainState &&
            active &&
            pickupPost.status !== "CLOSED" &&
            !isHostTeamMember &&
            !isOpponentMember &&
            !blockedFromNewPickup))),
  );

  const pickupActionLabel = !pickupPost
    ? "Mở tuyển vãng lai"
    : isHost
      ? "Tuyển vãng lai"
      : myPickupApp
        ? "Đơn vãng lai của tôi"
        : "Đăng ký đá vãng lai";

  const pickupActionBadge = pickupPost
    ? pickupPost.status === "CLOSED"
      ? "Đã đóng"
      : pickupPost.status === "FULL"
        ? "Đã đủ"
        : `Còn ${remainingSlots}/${pickupPost.totalNeeded}`
    : null;

  const canReviewHost =
    item.booking.status === "CHECKED_IN" &&
    !isHost &&
    !isOwnerRole &&
    (isOpponentMember || isApprovedPickupPlayer);

  const pendingRequestCount = (requests.data ?? []).filter(
    (r) => r.status === "PENDING",
  ).length;
  const showRequestsCard =
    !internal && (isHost || (requests.data?.length ?? 0) > 0);

  const kickoffDiffMs = new Date(item.booking.startAt).getTime() - nowMs;
  const isUrgentNoOpponent =
    isHost &&
    !internal &&
    item.status === "LOOKING_FOR_OPPONENT" &&
    kickoffDiffMs > 0 &&
    kickoffDiffMs <= 2 * 60 * 60 * 1000;

  const isDualTeamMember = Boolean(
    !internal &&
      item.opponentTeam &&
      isHostTeamMember &&
      isOpponentMember,
  );
  const myAttendanceGoingTeamId = isDualTeamMember
    ? attendance.data?.teams.find((t) =>
        t.roster.some(
          (r) => r.user.id === user?.id && r.response === "GOING",
        ),
      )?.teamId ?? item.hostTeamId
    : null;

  function handleDecide(request: MatchRequest, action: "accept" | "reject") {
    if (action === "accept") {
      const others = pendingRequestCount - 1;
      const overlapCount = request.overlapMemberCount ?? 0;
      const overlapNames = (request.overlapMembers ?? [])
        .slice(0, 3)
        .map((m) => m.fullName)
        .join(", ");
      const overlapWarning =
        overlapCount > 0
          ? `\n\n⚠ Lưu ý: Có ${overlapCount} thành viên đang thuộc cả 2 đội${overlapNames ? ` (${overlapNames}${overlapCount > 3 ? ", ..." : ""})` : ""}. Họ sẽ tự chọn 1 đội để đá trong trận này.`
          : "";
      Alert.alert(
        "Xác nhận chấp nhận đối thủ",
        `Chốt đá với ${request.team.name}?${others > 0 ? ` ${others} lời mời đang chờ còn lại sẽ tự động bị từ chối.` : ""}${overlapWarning}`,
        [
          { text: "Hủy", style: "cancel" },
          {
            text: "Chấp nhận",
            onPress: () => decide.mutate({ requestId: request.id, action }),
          },
        ],
      );
      return;
    }
    Alert.alert(
      "Xác nhận từ chối",
      `Từ chối lời mời cáp kèo của ${request.team.name}?`,
      [
        { text: "Hủy", style: "cancel" },
        {
          text: "Từ chối",
          style: "destructive",
          onPress: () => decide.mutate({ requestId: request.id, action }),
        },
      ],
    );
  }

  function handleWithdraw(request: MatchRequest) {
    Alert.alert(
      "Xác nhận rút lời mời",
      `Bạn muốn rút lời mời cáp kèo của ${request.team.name}?`,
      [
        { text: "Không", style: "cancel" },
        {
          text: "Rút lời mời",
          style: "destructive",
          onPress: () => withdraw.mutate(request.id),
        },
      ],
    );
  }

  function handleCancelMatch() {
    const isScheduled = item.status === "SCHEDULED";
    Alert.alert(
      "Xác nhận hủy kèo",
      isScheduled
        ? `Kèo đã chốt với ${item.opponentTeam?.name ?? "đội đối thủ"}. Hủy kèo sẽ gửi thông báo cho đội đối thủ và cầu thủ vãng lai đã duyệt. Thao tác này không thể hoàn tác.`
        : `Bạn có chắc muốn hủy kèo của ${item.hostTeam.name} (${formatVnTimeRange(item.booking.startAt, item.booking.endAt)})? Thao tác này không thể hoàn tác.`,
      [
        { text: "Không", style: "cancel" },
        {
          text: "Hủy kèo",
          style: "destructive",
          onPress: () => cancel.mutate(),
        },
      ],
    );
  }

  const requestsCard = showRequestsCard
    ? (() => {
        const myReqList = requests.data ?? [];
        const myReqTone = !isHost
          ? myReqList.some((r) => r.status === "ACCEPTED")
            ? "accepted"
            : myReqList.some((r) => r.status === "PENDING")
              ? "pending"
              : myReqList.some((r) => r.status === "REJECTED")
                ? "rejected"
                : "default"
          : null;
        const toneCardStyle =
          myReqTone === "accepted"
            ? styles.myRequestCardAccepted
            : myReqTone === "pending"
              ? styles.myRequestCardPending
              : myReqTone === "rejected"
                ? styles.myRequestCardRejected
                : myReqTone === "default"
                  ? styles.myRequestCardDefault
                  : undefined;
        const toneHeadingStyle =
          myReqTone === "accepted"
            ? styles.myRequestHeadingAccepted
            : myReqTone === "pending"
              ? styles.myRequestHeadingPending
              : myReqTone === "rejected"
                ? styles.myRequestHeadingRejected
                : myReqTone === "default"
                  ? styles.myRequestHeadingDefault
                  : undefined;
        const toneIconColor =
          myReqTone === "accepted"
            ? "#0F8A43"
            : myReqTone === "pending"
              ? "#D97706"
              : myReqTone === "rejected"
                ? "#DC2626"
                : "#2563EB";
        const toneIconName =
          myReqTone === "accepted"
            ? "checkmark-circle-outline"
            : myReqTone === "pending"
              ? "time-outline"
              : myReqTone === "rejected"
                ? "close-circle-outline"
                : "paper-plane-outline";

        return (
          <View style={[styles.card, toneCardStyle]}>
            <View style={styles.myRequestHeader}>
              {!isHost ? (
                <Ionicons name={toneIconName} size={18} color={toneIconColor} />
              ) : null}
              <Text style={[styles.heading, toneHeadingStyle]}>
                {isHost
                  ? `Lời mời cáp kèo (${requests.data?.length ?? 0})`
                  : "Lời mời của đội tôi"}
              </Text>
            </View>
            {requests.isLoading ? (
              <ActivityIndicator color="#0F8A43" />
            ) : requests.error ? (
              <Text style={styles.error}>
                {getApiErrorMessage(requests.error, "Không tải được lời mời.")}
              </Text>
            ) : requests.data?.length ? (
              requests.data.map((request) => (
                <RequestRow
                  key={request.id}
                  request={request}
                  hostJerseyColor={item.jerseyColor}
                  isHost={isHost}
                  pending={pending}
                  onDecide={(action) => handleDecide(request, action)}
                  onWithdraw={() => handleWithdraw(request)}
                />
              ))
            ) : (
              <Text style={styles.muted}>Chưa có lời mời.</Text>
            )}
          </View>
        );
      })()
    : null;

  return (
    <SafeAreaView style={styles.root} edges={["bottom"]}>
      <Stack.Screen options={{ headerShown: true, title: "Chi tiết kèo" }} />
      <ScrollView contentContainerStyle={styles.content}>
        {!isHost ? requestsCard : null}
        <View style={styles.card}>
          <View style={styles.between}>
            <Text style={[styles.modeBadge, internal && styles.internalBadge]}>
              {matchModeLabel(item.mode)}
            </Text>
            <Text
              style={[
                styles.badge,
                item.status === "CANCELLED" && styles.badgeDanger,
                item.status === "LOOKING_FOR_OPPONENT" && styles.badgeWarn,
              ]}
            >
              {matchStatusLabel(item.status)}
            </Text>
          </View>
          <Text style={styles.title}>{item.hostTeam.name}</Text>
          {internal ? (
            <View style={styles.internalInfo}>
              <Text style={styles.heading}>Đá nội bộ</Text>
              <Text style={styles.muted}>
                Các thành viên tự tổ chức trong đội. Trận này không chia đội A/B
                và không nhận yêu cầu từ đội đối thủ.
              </Text>
            </View>
          ) : (
            <Text style={styles.versus}>
              {item.opponentTeam
                ? `vs ${item.opponentTeam.name}`
                : "Đang tìm đối thủ"}
            </Text>
          )}
          <Text style={styles.metaText}>
            {skillLevelLabel(item.skillLevel)}
            {!internal ? ` · ${COST_SPLIT_LABEL[item.costSplitType]}` : ""} · Áo{" "}
            {item.jerseyColor ?? "chưa chọn"}
          </Text>
          <Text style={styles.strong}>
            {formatVnTimeRange(item.booking.startAt, item.booking.endAt)}
          </Text>
          <Text style={styles.metaText}>
            {item.booking.pitch.name} · {item.booking.pitch.complex.name}
          </Text>
          <Text style={styles.muted}>
            {item.booking.pitch.complex.address},{" "}
            {item.booking.pitch.complex.district}
          </Text>
          {item.description ? (
            <Text style={styles.metaText}>{item.description}</Text>
          ) : null}
        </View>

        {isDualTeamMember && item.opponentTeam ? (
          <View style={[styles.card, styles.dualTeamCard]}>
            <View style={styles.myRequestHeader}>
              <Ionicons name="swap-horizontal-outline" size={18} color="#7E22CE" />
              <Text style={[styles.heading, styles.dualTeamHeading]}>
                Bạn thuộc cả 2 đội
              </Text>
            </View>
            <Text style={styles.muted}>
              Mặc định hiển thị theo {item.hostTeam.name}. Chọn đội bạn sẽ ra
              sân trong trận đấu này:
            </Text>
            <View style={styles.dualTeamRow}>
              {[
                { id: item.hostTeamId, label: `${item.hostTeam.name} (Chủ nhà)` },
                { id: item.opponentTeam.id, label: `${item.opponentTeam.name} (Đội khách)` },
              ].map((opt) => {
                const selected = myAttendanceGoingTeamId === opt.id;
                return (
                  <Pressable
                    key={opt.id}
                    disabled={choosePlayTeam.isPending || !active}
                    style={[
                      styles.dualTeamOption,
                      selected && styles.dualTeamOptionOn,
                      !active && styles.disabled,
                    ]}
                    onPress={() => choosePlayTeam.mutate(opt.id)}
                  >
                    <Ionicons
                      name={selected ? "checkmark-circle" : "ellipse-outline"}
                      size={16}
                      color={selected ? "#FFFFFF" : "#64748B"}
                    />
                    <Text
                      style={[
                        styles.dualTeamOptionText,
                        selected && styles.dualTeamOptionTextOn,
                      ]}
                      numberOfLines={1}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}

        {isUrgentNoOpponent ? (
          <View style={styles.urgentBanner}>
            <Ionicons name="time-outline" size={18} color="#92400E" />
            <Text style={styles.urgentText}>
              Sắp tới giờ đá (còn dưới 2 giờ) nhưng chưa có đội đối thủ. Bạn có
              thể mở tuyển thêm vãng lai để đủ người ra sân.
            </Text>
          </View>
        ) : null}

        {canOpenChat || showPickupAction ? (
          <View style={styles.quickActionsCol}>
            {canOpenChat ? (
              <Pressable
                style={[styles.action, styles.quickActionBtn]}
                onPress={() => router.push(`/chat/${item.chatRoom!.id}` as never)}
              >
                <View style={styles.quickActionLeft}>
                  <Ionicons
                    name="chatbubbles-outline"
                    size={18}
                    color="#FFFFFF"
                  />
                  <Text style={styles.actionText}>Phòng chat</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color="#DCFCE7" />
              </Pressable>
            ) : null}
            {showPickupAction ? (
              <Pressable
                style={[
                  styles.action,
                  styles.secondary,
                  styles.quickActionBtn,
                  pickupPost?.status === "CLOSED" && styles.closedPickupBtn,
                ]}
                onPress={() => {
                  if (pickupPost) {
                    router.push({
                      pathname: "/pickup/[id]",
                      params: { id: pickupPost.id },
                    });
                  } else {
                    router.push({
                      pathname: "/pickup/create",
                      params: { matchId: item.id },
                    });
                  }
                }}
              >
                <View style={styles.quickActionLeft}>
                  <Ionicons
                    name="person-add-outline"
                    size={18}
                    color={
                      pickupPost?.status === "CLOSED" ? "#B91C1C" : "#0F8A43"
                    }
                  />
                  <Text
                    style={[
                      styles.actionText,
                      styles.secondaryText,
                      pickupPost?.status === "CLOSED" &&
                        styles.closedPickupText,
                    ]}
                  >
                    {pickupActionLabel}
                  </Text>
                </View>
                <View style={styles.quickActionRight}>
                  {pickupActionBadge ? (
                    <Text
                      style={[
                        styles.pickupPill,
                        pickupPost?.status === "CLOSED" &&
                          styles.pickupPillDanger,
                        pickupPost?.status === "FULL" && styles.pickupPillWarn,
                      ]}
                    >
                      {pickupActionBadge}
                    </Text>
                  ) : null}
                  <Ionicons
                    name="chevron-forward"
                    size={18}
                    color={
                      pickupPost?.status === "CLOSED" ? "#DC2626" : "#0F8A43"
                    }
                  />
                </View>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {!internal && typeof item.booking.totalAmount === "number" ? (
          <CostSplitCard
            item={item}
            canShareToChat={canOpenChat}
            sharing={shareSplitToChat.isPending}
            onShareToChat={() => {
              if (!item.chatRoom) return;
              shareSplitToChat.mutate(item.chatRoom.id);
            }}
          />
        ) : null}

        {canReviewHost ? (
          <Action
            label={`Đánh giá ${item.creator.fullName}`}
            secondary
            onPress={() =>
              router.push({
                pathname: "/reviews/create",
                params: {
                  bookingId: item.booking.id,
                  playerId: item.creatorId,
                  playerName: item.creator.fullName,
                },
              })
            }
          />
        ) : null}

        {canSendRequest ? (
          <View style={styles.card}>
            <Text style={styles.heading}>Gửi lời mời cáp kèo</Text>
            <Text style={styles.fieldLabel}>Chọn đội của bạn</Text>
            {availableCaptainedTeams.map((team) => (
              <Pressable
                key={team.id}
                style={[
                  styles.select,
                  activeTeamId === team.id && styles.selected,
                ]}
                onPress={() => {
                  setTeamId(team.id);
                  if (!jerseyColor.trim() && team.jerseyColor) {
                    setJerseyColor(team.jerseyColor);
                  }
                }}
              >
                <Text
                  style={[
                    styles.selectText,
                    activeTeamId === team.id && styles.selectedText,
                  ]}
                >
                  {team.name}
                  {team.jerseyColor ? ` · Áo ${team.jerseyColor}` : ""}
                </Text>
              </Pressable>
            ))}

            <Text style={styles.fieldLabel}>Màu áo dự kiến</Text>
            <TextInput
              value={jerseyColor}
              onChangeText={setJerseyColor}
              style={styles.input}
              placeholder={
                item.jerseyColor
                  ? `Khác màu áo chủ nhà (${item.jerseyColor})`
                  : "VD: Xanh dương, Trắng..."
              }
              placeholderTextColor="#94A3B8"
            />
            {jerseyConflict ? (
              <View style={styles.conflictBox}>
                <Ionicons name="warning-outline" size={15} color="#B45309" />
                <Text style={styles.conflictText}>
                  Màu áo đang trùng với đội chủ nhà ({item.jerseyColor}). Nên
                  đổi màu áo khác hoặc mang áo bib.
                </Text>
              </View>
            ) : null}

            <Text style={styles.fieldLabel}>Lời nhắn (không bắt buộc)</Text>
            <TextInput
              value={message}
              onChangeText={setMessage}
              style={styles.input}
              placeholder="VD: Giao lưu vui vẻ, đúng giờ nhé!"
              placeholderTextColor="#94A3B8"
            />
            <Action
              label={send.isPending ? "Đang gửi..." : "Gửi lời mời"}
              disabled={!activeTeamId || pending}
              onPress={() => {
                if (activeTeamId) send.mutate(activeTeamId);
              }}
            />
          </View>
        ) : null}

        {isHost ? requestsCard : null}

        {error ? (
          <Text style={styles.error}>
            {getApiErrorMessage(error, "Thao tác thất bại.")}
          </Text>
        ) : null}

        {isHost && active ? (
          <Action
            danger
            label={cancel.isPending ? "Đang hủy..." : "Hủy kèo"}
            disabled={pending}
            onPress={handleCancelMatch}
          />
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function CostSplitCard({
  item,
  canShareToChat,
  sharing,
  onShareToChat,
}: {
  item: MatchItem;
  canShareToChat: boolean;
  sharing: boolean;
  onShareToChat: () => void;
}) {
  const { total, deposit, split, hostShare, opponentShare } =
    computeSplitSummary(item);

  return (
    <View style={styles.splitCard}>
      <View style={styles.between}>
        <Text style={styles.heading}>Cách chia tiền sân</Text>
        <Text style={styles.splitBadge}>{COST_SPLIT_LABEL[split]}</Text>
      </View>

      <View style={styles.splitRow}>
        <Text style={styles.splitLabel}>Tổng tiền sân</Text>
        <Text style={styles.splitValue}>{formatVnd(total)}</Text>
      </View>
      {deposit > 0 ? (
        <View style={styles.splitRow}>
          <Text style={styles.splitLabel}>Chủ kèo đã cọc trước</Text>
          <Text style={styles.splitValueMuted}>{formatVnd(deposit)}</Text>
        </View>
      ) : null}

      <View style={styles.splitDivider} />

      {hostShare !== null && opponentShare !== null ? (
        <>
          <View style={styles.splitRow}>
            <Text style={styles.splitLabel}>
              {item.hostTeam.name} (Chủ nhà)
              {split === "SPLIT_50_50"
                ? " · 50%"
                : split === "SPLIT_60_40"
                  ? " · 60%"
                  : ""}
            </Text>
            <Text style={styles.splitValueGreen}>{formatVnd(hostShare)}</Text>
          </View>
          <View style={styles.splitRow}>
            <Text style={styles.splitLabel}>
              {item.opponentTeam ? item.opponentTeam.name : "Đội khách"}
              {split === "SPLIT_50_50"
                ? " · 50%"
                : split === "SPLIT_60_40"
                  ? " · 40%"
                  : ""}
            </Text>
            <Text style={styles.splitValueGreen}>
              {formatVnd(opponentShare)}
            </Text>
          </View>
          {opponentShare > 0 ? (
            <Text style={styles.splitHighlight}>
              Theo thoả thuận, đội khách gửi lại chủ kèo{" "}
              <Text style={styles.strong}>{formatVnd(opponentShare)}</Text>{" "}
              (chuyển khoản riêng hoặc tiền mặt).
            </Text>
          ) : (
            <Text style={styles.splitHighlight}>
              Đội chủ nhà đài thọ toàn bộ tiền sân.
            </Text>
          )}
        </>
      ) : split === "LOSER_PAYS" ? (
        <Text style={styles.splitHighlight}>
          Đội thua chịu toàn bộ{" "}
          <Text style={styles.strong}>{formatVnd(total)}</Text>. Nếu đội khách
          thua, đội khách gửi lại chủ kèo toàn bộ tiền sân (bao gồm cả phần cọc
          chủ kèo đã ứng trước).
        </Text>
      ) : (
        <Text style={styles.splitHighlight}>
          Chia đều <Text style={styles.strong}>{formatVnd(total)}</Text> theo
          tổng số người thực tế tham gia trận đấu.
        </Text>
      )}

      {item.pickupPost && item.pickupPost.feePerPlayer > 0 ? (
        <Text style={styles.muted}>
          Ghi chú vãng lai: thu {formatVnd(item.pickupPost.feePerPlayer)}/người
          · Trạng thái: {pickupStatusLabel(item.pickupPost.status)}.
        </Text>
      ) : null}

      <Text style={styles.splitDisclaimer}>
        Chủ kèo (người đặt sân) chịu trách nhiệm thanh toán đầy đủ với sân
        bóng. Mức chia trên để 2 đội tham khảo và tự thoả thuận bên ngoài.
      </Text>

      {canShareToChat ? (
        <Pressable
          style={[styles.shareChatBtn, sharing && styles.disabled]}
          disabled={sharing}
          onPress={onShareToChat}
        >
          {sharing ? (
            <ActivityIndicator size="small" color="#1D4ED8" />
          ) : (
            <>
              <Ionicons name="send-outline" size={14} color="#1D4ED8" />
              <Text style={styles.shareChatText}>
                Gửi cách chia tiền vào phòng chat
              </Text>
            </>
          )}
        </Pressable>
      ) : null}
    </View>
  );
}

function RequestRow({
  request,
  hostJerseyColor,
  isHost,
  pending,
  onDecide,
  onWithdraw,
}: {
  request: MatchRequest;
  hostJerseyColor?: string | null;
  isHost: boolean;
  pending: boolean;
  onDecide: (action: "accept" | "reject") => void;
  onWithdraw: () => void;
}) {
  const sameJersey = isSameColor(request.jerseyColor, hostJerseyColor);
  const badgeStyle =
    request.status === "REJECTED"
      ? styles.badgeDanger
      : request.status === "PENDING"
        ? styles.badgeWarn
        : request.status === "WITHDRAWN"
          ? styles.badgeNeutral
          : undefined;

  return (
    <View style={styles.request}>
      <View style={styles.between}>
        <Text style={styles.strong}>{request.team.name}</Text>
        <Text style={[styles.badge, badgeStyle]}>
          {matchRequestStatusLabel(request.status)}
        </Text>
      </View>
      <Text style={styles.muted}>
        Đội trưởng: {request.team.captain?.fullName ?? "-"}
        {request.jerseyColor ? ` · Áo ${request.jerseyColor}` : ""}
      </Text>
      {sameJersey && request.status === "PENDING" ? (
        <Text style={styles.conflictText}>
          ⚠ Trùng màu áo với đội chủ nhà ({hostJerseyColor})
        </Text>
      ) : null}
      {isHost &&
      request.status === "PENDING" &&
      (request.overlapMemberCount ?? 0) > 0 ? (
        <View style={styles.conflictBox}>
          <Ionicons name="people-outline" size={14} color="#B45309" />
          <Text style={styles.conflictText}>
            Trùng {request.overlapMemberCount} thành viên giữa 2 đội
            {request.overlapMembers?.length
              ? `: ${request.overlapMembers
                  .slice(0, 3)
                  .map((m) => m.fullName)
                  .join(", ")}${(request.overlapMemberCount ?? 0) > 3 ? ", ..." : ""}`
              : ""}
          </Text>
        </View>
      ) : null}
      {request.message ? <Text style={styles.metaText}>{request.message}</Text> : null}
      {request.status === "PENDING" ? (
        isHost ? (
          <View style={styles.row}>
            <Action
              label="Chấp nhận"
              disabled={pending}
              onPress={() => onDecide("accept")}
            />
            <Action
              label="Từ chối"
              secondary
              disabled={pending}
              onPress={() => onDecide("reject")}
            />
          </View>
        ) : (
          <Action
            label="Rút lời mời"
            secondary
            disabled={pending}
            onPress={onWithdraw}
          />
        )
      ) : null}
    </View>
  );
}

function Action({
  label,
  onPress,
  secondary,
  danger,
  disabled,
}: {
  label: string;
  onPress: () => void;
  secondary?: boolean;
  danger?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      disabled={disabled}
      style={[
        styles.action,
        secondary && styles.secondary,
        danger && styles.danger,
        disabled && styles.disabled,
      ]}
      onPress={onPress}
    >
      <Text style={[styles.actionText, secondary && styles.secondaryText]}>
        {label}
      </Text>
    </Pressable>
  );
}

function Center({ children }: { children: React.ReactNode }) {
  return <SafeAreaView style={styles.center}>{children}</SafeAreaView>;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F5F7F6" },
  content: { padding: 16, gap: 12, paddingBottom: 40 },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 10,
  },
  card: {
    backgroundColor: "white",
    borderWidth: 1,
    borderColor: "#DCE5DF",
    borderRadius: 14,
    padding: 14,
    gap: 8,
  },
  between: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  title: { fontSize: 20, fontWeight: "900", color: "#14201A" },
  heading: { fontSize: 16, fontWeight: "900", color: "#14201A" },
  versus: { fontSize: 17, fontWeight: "800", color: "#0F8A43" },
  strong: { fontWeight: "800", color: "#14201A" },
  metaText: { fontSize: 13.5, color: "#334155", lineHeight: 19 },
  muted: { color: "#64748B", fontSize: 13, lineHeight: 19 },
  fieldLabel: {
    fontSize: 12.5,
    fontWeight: "700",
    color: "#334155",
    marginTop: 2,
  },
  badge: {
    fontSize: 11,
    fontWeight: "800",
    color: "#0A6631",
    backgroundColor: "#E6F5EC",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    overflow: "hidden",
  },
  badgeDanger: { color: "#B91C1C", backgroundColor: "#FEE2E2" },
  badgeWarn: { color: "#92400E", backgroundColor: "#FEF3C7" },
  badgeNeutral: { color: "#475569", backgroundColor: "#E2E8F0" },
  modeBadge: {
    fontSize: 11,
    fontWeight: "900",
    color: "#1D4ED8",
    backgroundColor: "#DBEAFE",
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 99,
    overflow: "hidden",
  },
  internalBadge: { color: "#7E22CE", backgroundColor: "#F3E8FF" },
  internalInfo: {
    backgroundColor: "#FAF5FF",
    borderRadius: 10,
    padding: 11,
    gap: 4,
  },
  urgentBanner: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    backgroundColor: "#FFFBEB",
    borderWidth: 1,
    borderColor: "#FCD34D",
    borderRadius: 12,
    padding: 12,
  },
  urgentText: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 18,
    color: "#92400E",
    fontWeight: "600",
  },
  quickActionsCol: { gap: 10 },
  quickActionBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderRadius: 12,
    gap: 10,
  },
  quickActionLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flexShrink: 1,
  },
  quickActionRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  pickupPill: {
    fontSize: 11.5,
    fontWeight: "800",
    color: "#0A6631",
    backgroundColor: "#E6F5EC",
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    overflow: "hidden",
  },
  pickupPillDanger: {
    color: "#B91C1C",
    backgroundColor: "#FEE2E2",
  },
  pickupPillWarn: {
    color: "#92400E",
    backgroundColor: "#FEF3C7",
  },
  closedPickupBtn: {
    borderColor: "#FCA5A5",
    backgroundColor: "#FEF2F2",
  },
  closedPickupText: { color: "#B91C1C" },
  splitCard: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#BFDBFE",
    borderRadius: 14,
    padding: 14,
    gap: 8,
  },
  splitBadge: {
    fontSize: 11,
    fontWeight: "800",
    color: "#1D4ED8",
    backgroundColor: "#DBEAFE",
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    overflow: "hidden",
  },
  splitRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
  },
  splitLabel: { fontSize: 13.5, color: "#334155", flexShrink: 1 },
  splitValue: { fontSize: 15, fontWeight: "800", color: "#14201A" },
  splitValueMuted: { fontSize: 14, fontWeight: "700", color: "#64748B" },
  splitValueGreen: { fontSize: 15, fontWeight: "800", color: "#0F8A43" },
  splitDivider: { height: 1, backgroundColor: "#E2E8F0", marginVertical: 2 },
  splitHighlight: {
    fontSize: 13,
    lineHeight: 19,
    color: "#1E3A8A",
    backgroundColor: "#EFF6FF",
    padding: 10,
    borderRadius: 9,
  },
  splitDisclaimer: {
    fontSize: 12,
    lineHeight: 17,
    color: "#64748B",
    fontStyle: "italic",
  },
  shareChatBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: "#93C5FD",
    backgroundColor: "#EFF6FF",
    borderRadius: 9,
    paddingVertical: 9,
    marginTop: 2,
  },
  shareChatText: { fontSize: 13, fontWeight: "700", color: "#1D4ED8" },
  input: {
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 9,
    padding: 10,
    color: "#14201A",
  },
  select: {
    borderWidth: 1,
    borderColor: "#CBD5E1",
    padding: 10,
    borderRadius: 9,
  },
  selectText: { fontSize: 14, color: "#14201A", fontWeight: "600" },
  selected: { backgroundColor: "#0F8A43", borderColor: "#0F8A43" },
  selectedText: { color: "white", fontWeight: "800" },
  conflictBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#FFFBEB",
    borderRadius: 8,
    padding: 8,
  },
  conflictText: { flex: 1, fontSize: 12, color: "#B45309", fontWeight: "600" },
  action: {
    backgroundColor: "#0F8A43",
    paddingHorizontal: 15,
    paddingVertical: 11,
    borderRadius: 9,
    alignItems: "center",
    flexShrink: 1,
  },
  actionText: { color: "white", fontWeight: "800", fontSize: 13.5 },
  secondary: {
    backgroundColor: "white",
    borderWidth: 1,
    borderColor: "#0F8A43",
  },
  secondaryText: { color: "#0F8A43" },
  danger: { backgroundColor: "#DC2626" },
  disabled: { opacity: 0.5 },
  error: { color: "#DC2626", textAlign: "center" },
  request: {
    paddingVertical: 10,
    gap: 6,
    borderTopWidth: 1,
    borderTopColor: "rgba(15, 23, 42, 0.08)",
  },
  myRequestHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  myRequestCardPending: {
    backgroundColor: "#FFFBEB",
    borderColor: "#FCD34D",
    borderLeftWidth: 4,
    borderLeftColor: "#D97706",
  },
  myRequestCardAccepted: {
    backgroundColor: "#ECFDF5",
    borderColor: "#6EE7B7",
    borderLeftWidth: 4,
    borderLeftColor: "#0F8A43",
  },
  myRequestCardRejected: {
    backgroundColor: "#FEF2F2",
    borderColor: "#FCA5A5",
    borderLeftWidth: 4,
    borderLeftColor: "#DC2626",
  },
  myRequestCardDefault: {
    backgroundColor: "#F0F7FF",
    borderColor: "#93C5FD",
    borderLeftWidth: 4,
    borderLeftColor: "#2563EB",
  },
  myRequestHeadingPending: { color: "#92400E" },
  myRequestHeadingAccepted: { color: "#0A6631" },
  myRequestHeadingRejected: { color: "#B91C1C" },
  myRequestHeadingDefault: { color: "#1D4ED8" },
  dualTeamCard: {
    backgroundColor: "#FAF5FF",
    borderColor: "#D8B4FE",
    borderLeftWidth: 4,
    borderLeftColor: "#7E22CE",
  },
  dualTeamHeading: { color: "#6B21A8" },
  dualTeamRow: { gap: 8 },
  dualTeamOption: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#D8B4FE",
    backgroundColor: "#FFFFFF",
  },
  dualTeamOptionOn: {
    backgroundColor: "#7E22CE",
    borderColor: "#7E22CE",
  },
  dualTeamOptionText: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: "700",
    color: "#334155",
  },
  dualTeamOptionTextOn: { color: "#FFFFFF" },
  row: { flexDirection: "row", gap: 8 },
});
