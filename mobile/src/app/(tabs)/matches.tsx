import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { listMatchesApi, listMyMatchesApi } from "@/features/matches/matches.api";
import { listMyPickupApplicationsApi, listPickupApi } from "@/features/pickup/pickup.api";
import { listMyTeamsApi } from "@/features/teams/teams.api";
import { getApiErrorMessage } from "@/services/api";
import { useAuthStore } from "@/store/auth.store";
import type { MatchItem, MatchMode, MatchStatus, PickupPost, PickupPostStatus, PlayerPosition, SkillLevel } from "@/types/api";
import { formatVnTimeRange, formatVnd, matchModeLabel, matchStatusLabel, pickupStatusLabel, skillLevelLabel } from "@/utils/format";

type Section = "MATCH" | "PICKUP" | "MINE";
const levels: { v: "" | SkillLevel; l: string }[] = [{ v: "", l: "Mọi trình độ" }, { v: "BEGINNER", l: "Mới chơi" }, { v: "INTERMEDIATE", l: "Trung bình" }, { v: "ADVANCED", l: "Nâng cao" }, { v: "SEMI_PRO", l: "Bán chuyên" }];
const positions: { v: "" | PlayerPosition; l: string }[] = [{ v: "", l: "Mọi vị trí" }, { v: "GK", l: "Thủ môn" }, { v: "DF", l: "Hậu vệ" }, { v: "MF", l: "Tiền vệ" }, { v: "FW", l: "Tiền đạo" }];

export default function MatchesTab() {
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const [nowMs] = useState(() => Date.now());
  const [section, setSection] = useState<Section>("MATCH");
  const [matchMode, setMatchMode] = useState<"" | MatchMode>("");
  const [level, setLevel] = useState<"" | SkillLevel>("");
  const [district, setDistrict] = useState("");
  const [date, setDate] = useState("");
  const [matchStatus, setMatchStatus] = useState<"" | MatchStatus>("LOOKING_FOR_OPPONENT");
  const [pickupStatus, setPickupStatus] = useState<"" | PickupPostStatus>("OPEN");
  const [position, setPosition] = useState<"" | PlayerPosition>("");
  const myTeams = useQuery({
    queryKey: ["teams", "me"],
    queryFn: listMyTeamsApi,
    enabled: Boolean(user && user.role !== "OWNER"),
  });
  const myTeamIds = new Set((myTeams.data ?? []).map((team) => team.id));
  const isCaptainOfAnyTeam = Boolean(
    user && (myTeams.data ?? []).some((team) => team.captainId === user.id),
  );
  const matches = useInfiniteQuery({
    queryKey: ["matches", "list", matchMode, matchStatus, level, district, date],
    queryFn: ({ pageParam }) => listMatchesApi({ mode: matchMode || undefined, status: matchStatus || undefined, skillLevel: level || undefined, district: district.trim() || undefined, date: date.trim() || undefined, page: pageParam, limit: 12 }),
    initialPageParam: 1,
    getNextPageParam: (page) => page.pagination && page.pagination.page < page.pagination.totalPages ? page.pagination.page + 1 : undefined,
    enabled: section === "MATCH",
  });
  const pickup = useInfiniteQuery({
    queryKey: ["pickup", "list", pickupStatus, position, level, district, date],
    queryFn: ({ pageParam }) => listPickupApi({ status: pickupStatus || undefined, position: position || undefined, skillLevel: level || undefined, district: district.trim() || undefined, date: date.trim() || undefined, page: pageParam, limit: 12 }),
    initialPageParam: 1,
    getNextPageParam: (page) => page.pagination && page.pagination.page < page.pagination.totalPages ? page.pagination.page + 1 : undefined,
    enabled: section === "PICKUP",
  });
  const mine = useQuery({ queryKey: ["matches", "me"], queryFn: listMyMatchesApi, enabled: section === "MINE" });
  const myApps = useQuery({
    queryKey: ["pickup", "me", "applications"],
    queryFn: listMyPickupApplicationsApi,
    enabled: Boolean(user && user.role !== "OWNER"),
  });
  const myAppByPostId = new Map(
    (myApps.data ?? []).map((app) => [app.pickupPostId, app]),
  );

  type MyTag = { label: string; tone: "mine" | "pending" | "accepted" | "rejected" };
  function getMyTag(m: MatchItem, pickupPostId?: string): MyTag | null {
    if (user && m.creatorId === user.id) return { label: "Của bạn", tone: "mine" };
    if (
      myTeamIds.has(m.hostTeamId) ||
      (m.opponentTeamId && myTeamIds.has(m.opponentTeamId))
    ) {
      return { label: "Đội bạn", tone: "mine" };
    }
    if (m.myTeamRequestStatus === "ACCEPTED") {
      return { label: "Đã chốt kèo", tone: "accepted" };
    }
    if (m.myTeamRequestStatus === "PENDING") {
      return { label: "Đã gửi lời mời", tone: "pending" };
    }
    if (m.myTeamRequestStatus === "REJECTED") {
      return { label: "Bị từ chối", tone: "rejected" };
    }
    if (pickupPostId) {
      const app = myAppByPostId.get(pickupPostId);
      if (app?.status === "APPROVED") return { label: "Đã duyệt", tone: "accepted" };
      if (app?.status === "PENDING") return { label: "Chờ duyệt", tone: "pending" };
      if (app?.status === "WAITLISTED") return { label: "Danh sách chờ", tone: "pending" };
    }
    return null;
  }
  const query = section === "MATCH" ? matches : section === "PICKUP" ? pickup : mine;
  const infinite = section === "MATCH" ? matches : pickup;
  const data: (MatchItem | PickupPost)[] = section === "MATCH" ? matches.data?.pages.flatMap((page) => page.items) ?? [] : section === "PICKUP" ? pickup.data?.pages.flatMap((page) => page.items) ?? [] : mine.data ?? [];
  const refresh = () => { void query.refetch(); if (section === "MINE") void myApps.refetch(); };

  return <SafeAreaView style={styles.root} edges={["bottom"]}>
    <View style={styles.segment}>{[["MATCH", "Kèo bóng"], ["PICKUP", "Vãng lai"], ["MINE", "Của tôi"]].map(([value, label]) => <Pressable key={value} style={[styles.segmentItem, section === value && styles.segmentOn]} onPress={() => setSection(value as Section)}><Text style={[styles.segmentText, section === value && styles.segmentTextOn]}>{label}</Text></Pressable>)}</View>
    {section !== "MINE" ? <View><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
      {section === "MATCH" ? <><Chips values={[{ v: "", l: "Mọi hình thức" }, { v: "VERSUS_TEAM", l: "Đối đầu" }, { v: "INTERNAL", l: "Nội bộ" }]} value={matchMode} onChange={(value) => setMatchMode(value as typeof matchMode)} /><Chips values={[{ v: "", l: "Tất cả" }, { v: "LOOKING_FOR_OPPONENT", l: "Đang tìm đối thủ" }, { v: "SCHEDULED", l: "Đã lên lịch" }, { v: "IN_PROGRESS", l: "Đang diễn ra" }, { v: "COMPLETED", l: "Đã hoàn thành" }, { v: "CANCELLED", l: "Đã hủy" }]} value={matchStatus} onChange={(value) => setMatchStatus(value as typeof matchStatus)} /></> : <><Chips values={[{ v: "", l: "Tất cả" }, { v: "OPEN", l: "Đang mở" }, { v: "FULL", l: "Đã đủ" }, { v: "CLOSED", l: "Đã đóng" }]} value={pickupStatus} onChange={(value) => setPickupStatus(value as typeof pickupStatus)} /><Chips values={positions} value={position} onChange={(value) => setPosition(value as typeof position)} /></>}
      <Chips values={levels} value={level} onChange={(value) => setLevel(value as typeof level)} />
    </ScrollView><View style={styles.searchRow}><TextInput value={district} onChangeText={setDistrict} placeholder="Quận/huyện" style={styles.input} /><TextInput value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" style={styles.input} /></View></View> : null}
    {section === "MINE" && myApps.data?.length ? <View style={styles.notice}><Text style={styles.noticeText}>Đơn vãng lai của tôi: {myApps.data.length}</Text>{myApps.data.map((application) => <Pressable key={application.id} style={styles.appLinkRow} onPress={() => router.push({ pathname: "/pickup/[id]", params: { id: application.pickupPostId } })}><Badge text={application.status} /><Text style={styles.link} numberOfLines={1}>{application.pickupPost?.match.booking.pitch.complex.name ?? "Kèo vãng lai"}</Text></Pressable>)}</View> : null}
    {query.isLoading ? <Center><ActivityIndicator size="large" color="#0F8A43" /></Center> : query.error ? <Center><Text style={styles.error}>{getApiErrorMessage(query.error, "Không tải được dữ liệu.")}</Text><Button label="Thử lại" onPress={refresh} /></Center> : <FlatList<MatchItem | PickupPost> data={data} keyExtractor={(item) => item.id} contentContainerStyle={[styles.list, !data.length && styles.grow]} refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={refresh} />} renderItem={({ item }) =>
        section === "PICKUP" ? (
          <PickupCard
            item={item as PickupPost}
            myTag={getMyTag((item as PickupPost).match, item.id)}
            onPress={() =>
              router.push({ pathname: "/pickup/[id]", params: { id: item.id } })
            }
          />
        ) : (
          <MatchCard
            item={item as MatchItem}
            isPast={new Date((item as MatchItem).booking.endAt).getTime() <= nowMs}
            myTag={getMyTag(
              item as MatchItem,
              (item as MatchItem).pickupPost?.id,
            )}
            onPress={() =>
              router.push({
                pathname: "/matches/[id]",
                params: { id: item.id },
              })
            }
          />
        )
      } ListEmptyComponent={<Center><Text style={styles.emptyTitle}>Không có kết quả phù hợp</Text><Text style={styles.muted}>Hãy đổi bộ lọc hoặc kéo xuống để tải lại.</Text></Center>} ListFooterComponent={section !== "MINE" && infinite.hasNextPage ? <Button label={infinite.isFetchingNextPage ? "Đang tải..." : "Tải thêm"} disabled={infinite.isFetchingNextPage} onPress={() => void infinite.fetchNextPage()} /> : undefined} />}
    {isCaptainOfAnyTeam ? (
      <Pressable style={styles.fab} onPress={() => router.push("/matches/create")}><Text style={styles.fabText}>＋ Tạo kèo</Text></Pressable>
    ) : null}
  </SafeAreaView>;
}

function Chips({ values, value, onChange }: { values: { v: string; l: string }[]; value: string; onChange: (value: string) => void }) { return <View style={styles.chips}>{values.map((item) => <Pressable key={item.v} style={[styles.chip, value === item.v && styles.chipOn]} onPress={() => onChange(item.v)}><Text style={[styles.chipText, value === item.v && styles.chipTextOn]}>{item.l}</Text></Pressable>)}</View>; }
function tagCardStyle(tone?: "mine" | "pending" | "accepted" | "rejected") {
  if (tone === "pending") return styles.cardPending;
  if (tone === "accepted") return styles.cardAccepted;
  if (tone === "rejected") return styles.cardRejected;
  if (tone === "mine") return styles.cardMine;
  return undefined;
}
function tagBadgeStyle(tone: "mine" | "pending" | "accepted" | "rejected") {
  if (tone === "pending") return styles.pendingBadge;
  if (tone === "accepted") return styles.acceptedBadge;
  if (tone === "rejected") return styles.rejectedBadge;
  return styles.mineBadge;
}
function MatchCard({
  item,
  isPast,
  myTag,
  onPress,
}: {
  item: MatchItem;
  isPast?: boolean;
  myTag?: { label: string; tone: "mine" | "pending" | "accepted" | "rejected" } | null;
  onPress: () => void;
}) {
  const internal = item.mode === "INTERNAL";
  const showPast =
    Boolean(isPast) &&
    item.status !== "CANCELLED" &&
    item.status !== "COMPLETED";
  return (
    <Pressable style={[styles.card, tagCardStyle(myTag?.tone), showPast && styles.cardPast]} onPress={onPress}>
      <View style={styles.between}>
        <View style={styles.badgeGroup}>
          <View style={[styles.modeBadge, internal && styles.internalBadge]}>
            <Text style={[styles.modeBadgeText, internal && styles.internalBadgeText]}>
              {matchModeLabel(item.mode)}
            </Text>
          </View>
          {myTag ? (
            <View style={[styles.mineBadge, tagBadgeStyle(myTag.tone)]}>
              <Text style={styles.mineBadgeText}>{myTag.label}</Text>
            </View>
          ) : null}
        </View>
        <Badge
          text={showPast ? "Đã qua giờ" : matchStatusLabel(item.status)}
          rawStatus={showPast ? "PAST" : item.status}
        />
      </View>
      <Text style={styles.title}>{internal ? `${item.hostTeam.name} · Đá nội bộ` : item.hostTeam.name}</Text>
      <Text style={styles.meta}>
        {internal ? "Thành viên tự tổ chức trong đội" : item.opponentTeam ? `vs ${item.opponentTeam.name}` : "Đang tìm đối thủ"} · {skillLevelLabel(item.skillLevel)}
      </Text>
      <Place match={item} />
      <Text style={styles.muted}>
        {item.pickupPost ? "Có tuyển vãng lai" : internal ? "Không nhận lời mời đối thủ" : `${item._count.requests} lời mời`}
      </Text>
    </Pressable>
  );
}
function PickupCard({
  item,
  myTag,
  onPress,
}: {
  item: PickupPost;
  myTag?: { label: string; tone: "mine" | "pending" | "accepted" | "rejected" } | null;
  onPress: () => void;
}) {
  const internal = item.match.mode === "INTERNAL";
  return (
    <Pressable style={[styles.card, tagCardStyle(myTag?.tone)]} onPress={onPress}>
      <View style={styles.between}>
        <View style={styles.badgeGroup}>
          <View style={[styles.modeBadge, internal && styles.internalBadge]}>
            <Text style={[styles.modeBadgeText, internal && styles.internalBadgeText]}>
              {matchModeLabel(item.match.mode)}
            </Text>
          </View>
          {myTag ? (
            <View style={[styles.mineBadge, tagBadgeStyle(myTag.tone)]}>
              <Text style={styles.mineBadgeText}>{myTag.label}</Text>
            </View>
          ) : null}
        </View>
        <Badge text={pickupStatusLabel(item.status)} rawStatus={item.status} />
      </View>
      <Text style={styles.title}>{internal ? `${item.match.hostTeam.name} · Đá nội bộ` : item.match.hostTeam.name}</Text>
      <Place match={item.match} />
      <Text style={styles.meta}>Còn {item.remainingSlots} / {item.totalNeeded} chỗ · {formatVnd(item.feePerPlayer)}/người</Text>
      <Text style={styles.muted}>Vị trí: {item.neededPositions.join(", ") || "Không giới hạn"}</Text>
    </Pressable>
  );
}
function Place({ match }: { match: MatchItem }) { return <Text style={styles.meta}>{formatVnTimeRange(match.booking.startAt, match.booking.endAt)} · {match.booking.pitch.complex.name}, {match.booking.pitch.complex.district}</Text>; }
function Badge({ text, rawStatus }: { text: string; rawStatus?: string }) {
  const key = rawStatus ?? text;
  const isDanger = key === "CANCELLED" || key === "REJECTED" || key === "NO_SHOW" || key === "CLOSED";
  const isWarn = key === "PENDING" || key === "WAITLISTED" || key === "FULL";
  const isMuted = key === "PAST";
  return <Text style={[styles.badge, isDanger && styles.badgeDanger, isWarn && styles.badgeWarn, isMuted && styles.badgeMuted]}>{text}</Text>;
}
function Button({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) { return <Pressable disabled={disabled} style={[styles.button, disabled && styles.disabled]} onPress={onPress}><Text style={styles.buttonText}>{label}</Text></Pressable>; }
function Center({ children }: { children: React.ReactNode }) { return <View style={styles.center}>{children}</View>; }

const styles = StyleSheet.create({ root: { flex: 1, backgroundColor: "#F5F7F6" }, segment: { flexDirection: "row", margin: 12, padding: 4, borderRadius: 12, backgroundColor: "#E2E8F0" }, segmentItem: { flex: 1, padding: 9, alignItems: "center", borderRadius: 9 }, segmentOn: { backgroundColor: "white" }, segmentText: { fontWeight: "700", color: "#64748B" }, segmentTextOn: { color: "#0F8A43" }, filters: { paddingHorizontal: 12, gap: 8 }, chips: { flexDirection: "row", gap: 6 }, chip: { paddingHorizontal: 10, paddingVertical: 7, borderRadius: 99, borderWidth: 1, borderColor: "#CBD5E1", backgroundColor: "white" }, chipOn: { backgroundColor: "#0F8A43", borderColor: "#0F8A43" }, chipText: { fontSize: 12, color: "#475569" }, chipTextOn: { color: "white", fontWeight: "700" }, searchRow: { flexDirection: "row", gap: 8, padding: 12 }, input: { flex: 1, backgroundColor: "white", borderWidth: 1, borderColor: "#DCE5DF", borderRadius: 9, paddingHorizontal: 11, paddingVertical: 9 }, list: { padding: 12, paddingBottom: 90, gap: 10 }, grow: { flexGrow: 1 }, card: { backgroundColor: "white", borderWidth: 1, borderColor: "#DCE5DF", borderRadius: 14, padding: 14, gap: 6 }, cardMine: { backgroundColor: "#F0F7FF", borderColor: "#93C5FD", borderLeftWidth: 4, borderLeftColor: "#2563EB" }, cardPending: { backgroundColor: "#FFFBEB", borderColor: "#FCD34D", borderLeftWidth: 4, borderLeftColor: "#D97706" }, cardAccepted: { backgroundColor: "#ECFDF5", borderColor: "#6EE7B7", borderLeftWidth: 4, borderLeftColor: "#0F8A43" }, cardRejected: { backgroundColor: "#FEF2F2", borderColor: "#FCA5A5", borderLeftWidth: 4, borderLeftColor: "#DC2626" }, cardPast: { opacity: 0.72 }, badgeGroup: { flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap", flex: 1 }, mineBadge: { backgroundColor: "#2563EB", borderRadius: 99, paddingHorizontal: 8, paddingVertical: 4 }, pendingBadge: { backgroundColor: "#D97706" }, acceptedBadge: { backgroundColor: "#0F8A43" }, rejectedBadge: { backgroundColor: "#DC2626" }, mineBadgeText: { color: "#FFFFFF", fontSize: 10, fontWeight: "900" }, between: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }, title: { fontSize: 16, fontWeight: "800", color: "#14201A" }, meta: { fontSize: 13, color: "#334155" }, muted: { fontSize: 12, color: "#64748B" }, badge: { fontSize: 10, fontWeight: "800", color: "#0A6631", backgroundColor: "#E6F5EC", paddingHorizontal: 7, paddingVertical: 4, borderRadius: 99, overflow: "hidden" }, badgeDanger: { color: "#B91C1C", backgroundColor: "#FEE2E2" }, badgeWarn: { color: "#92400E", backgroundColor: "#FEF3C7" }, badgeMuted: { color: "#475569", backgroundColor: "#E2E8F0" }, appLinkRow: { flexDirection: "row", alignItems: "center", gap: 6 }, modeBadge: { backgroundColor: "#DBEAFE", borderRadius: 99, paddingHorizontal: 8, paddingVertical: 4 }, modeBadgeText: { color: "#1D4ED8", fontSize: 10, fontWeight: "900" }, internalBadge: { backgroundColor: "#F3E8FF" }, internalBadgeText: { color: "#7E22CE" }, center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 10 }, emptyTitle: { fontWeight: "800", fontSize: 16 }, error: { color: "#DC2626", textAlign: "center" }, button: { backgroundColor: "#0F8A43", paddingHorizontal: 18, paddingVertical: 10, borderRadius: 9, alignItems: "center", margin: 12 }, buttonText: { color: "white", fontWeight: "800" }, disabled: { opacity: 0.5 }, fab: { position: "absolute", right: 18, bottom: 18, backgroundColor: "#0F8A43", paddingHorizontal: 16, paddingVertical: 12, borderRadius: 24, elevation: 4 }, fabText: { color: "white", fontWeight: "900" }, notice: { marginHorizontal: 12, padding: 10, borderRadius: 10, backgroundColor: "#E6F5EC", gap: 4 }, noticeText: { fontWeight: "800", color: "#0A6631" }, link: { color: "#0F766E", fontSize: 12 } });
