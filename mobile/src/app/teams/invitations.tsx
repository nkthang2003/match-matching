import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Stack, useRouter } from "expo-router";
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
import { SafeAreaView } from "react-native-safe-area-context";
import { PresetAvatar } from "@/components/ui/preset-avatar";
import {
  listMyTeamInvitationsApi,
  listMyTeamsApi,
  respondTeamInvitationApi,
} from "@/features/teams/teams.api";
import { getApiErrorMessage } from "@/services/api";
import type { SkillLevel, TeamInvitation } from "@/types/api";
import { formatVnDateTime } from "@/utils/format";

const MAX_TEAMS = 5;
const LEVEL_LABEL: Record<SkillLevel, string> = {
  BEGINNER: "Mới chơi",
  INTERMEDIATE: "Trung bình",
  ADVANCED: "Nâng cao",
  SEMI_PRO: "Bán chuyên",
};

export default function TeamInvitationsScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const invitationsQuery = useQuery({
    queryKey: ["teams", "invitations", "me"],
    queryFn: listMyTeamInvitationsApi,
  });

  const myTeamsQuery = useQuery({
    queryKey: ["teams", "me"],
    queryFn: listMyTeamsApi,
  });

  const teamCount = myTeamsQuery.data?.length ?? 0;
  const atLimit = teamCount >= MAX_TEAMS;

  const respondMutation = useMutation({
    mutationFn: ({
      invitationId,
      action,
    }: {
      invitationId: string;
      action: "ACCEPT" | "REJECT";
      teamId?: string;
    }) => respondTeamInvitationApi(invitationId, action),
    onSuccess: (_res, vars) => {
      void queryClient.invalidateQueries({ queryKey: ["teams"] });
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
      if (vars.action === "ACCEPT") {
        Alert.alert(
          "Đã gia nhập đội bóng",
          "Bạn đã trở thành thành viên của đội.",
          vars.teamId
            ? [
                { text: "Đóng", style: "cancel" },
                {
                  text: "Xem đội",
                  onPress: () =>
                    router.push({
                      pathname: "/teams/[id]",
                      params: { id: vars.teamId! },
                    }),
                },
              ]
            : undefined,
        );
      } else {
        Alert.alert("Đã từ chối", "Lời mời vào đội đã được từ chối.");
      }
    },
    onError: (err) => {
      Alert.alert(
        "Không thể xử lý",
        getApiErrorMessage(err, "Vui lòng thử lại."),
      );
      void invitationsQuery.refetch();
    },
  });

  const items = invitationsQuery.data ?? [];

  function renderItem({ item }: { item: TeamInvitation }) {
    const team = item.team;
    const isBusy = respondMutation.isPending;

    return (
      <View style={styles.card}>
        <View style={styles.cardTop}>
          <PresetAvatar
            value={team?.logoUrl}
            fallbackText={team?.name ?? "T"}
            size={48}
            defaultBg="#E6F5EC"
            defaultTextColor="#0F8A43"
          />
          <View style={styles.flex}>
            <Text style={styles.teamName} numberOfLines={1}>
              {team?.name ?? "Đội bóng"}
            </Text>
            <Text style={styles.meta}>
              {team ? LEVEL_LABEL[team.skillLevel] : ""}
              {team?.area ? ` · ${team.area}` : ""}
              {team?._count?.members !== undefined
                ? ` · ${team._count.members} thành viên`
                : ""}
            </Text>
            <Text style={styles.sub}>
              Người mời: {item.invitedBy?.fullName ?? "Đội trưởng"} ·{" "}
              {formatVnDateTime(item.createdAt)}
            </Text>
          </View>
        </View>

        <View style={styles.actionsRow}>
          <Pressable
            style={[styles.rejectBtn, isBusy && styles.disabled]}
            disabled={isBusy}
            onPress={() =>
              respondMutation.mutate({
                invitationId: item.id,
                action: "REJECT",
              })
            }
          >
            <Text style={styles.rejectText}>Từ chối</Text>
          </Pressable>
          <Pressable
            style={[styles.acceptBtn, (isBusy || atLimit) && styles.disabled]}
            disabled={isBusy || atLimit}
            onPress={() =>
              respondMutation.mutate({
                invitationId: item.id,
                action: "ACCEPT",
                teamId: team?.id,
              })
            }
          >
            {isBusy && respondMutation.variables?.invitationId === item.id ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <Text style={styles.acceptText}>Đồng ý</Text>
            )}
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.root} edges={["bottom"]}>
      <Stack.Screen
        options={{
          headerShown: true,
          title: "Lời mời vào đội",
          headerTintColor: "#0F8A43",
        }}
      />

      <View style={[styles.limitBanner, atLimit && styles.limitBannerWarn]}>
        <Text style={[styles.limitText, atLimit && styles.limitTextWarn]}>
          Bạn đang tham gia {teamCount}/{MAX_TEAMS} đội bóng
          {atLimit
            ? " — hãy rời một đội để đồng ý lời mời mới."
            : "."}
        </Text>
      </View>

      {invitationsQuery.isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#0F8A43" />
        </View>
      ) : invitationsQuery.error ? (
        <View style={styles.center}>
          <Text style={styles.errorText}>
            {getApiErrorMessage(
              invitationsQuery.error,
              "Không tải được danh sách lời mời.",
            )}
          </Text>
          <Pressable
            style={styles.acceptBtn}
            onPress={() => void invitationsQuery.refetch()}
          >
            <Text style={styles.acceptText}>Thử lại</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={[
            styles.list,
            items.length === 0 && styles.emptyList,
          ]}
          refreshControl={
            <RefreshControl
              refreshing={invitationsQuery.isRefetching}
              onRefresh={() => {
                void invitationsQuery.refetch();
                void myTeamsQuery.refetch();
              }}
              tintColor="#0F8A43"
            />
          }
          ListEmptyComponent={
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>Không có lời mời nào</Text>
              <Text style={styles.meta}>
                Khi đội trưởng mời bạn vào đội, lời mời sẽ xuất hiện ở đây để
                bạn đồng ý hoặc từ chối.
              </Text>
            </View>
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F5F7F6" },
  flex: { flex: 1, gap: 2 },
  limitBanner: {
    marginHorizontal: 16,
    marginTop: 12,
    backgroundColor: "#E6F5EC",
    borderWidth: 1,
    borderColor: "#86EFAC",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  limitBannerWarn: {
    backgroundColor: "#FEF2F2",
    borderColor: "#FCA5A5",
  },
  limitText: { fontSize: 12.5, fontWeight: "700", color: "#0A6631" },
  limitTextWarn: { color: "#B91C1C" },
  list: { padding: 16, gap: 12 },
  emptyList: { flexGrow: 1, justifyContent: "center" },
  card: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#DCE5DF",
    borderRadius: 14,
    padding: 14,
    gap: 12,
  },
  cardTop: { flexDirection: "row", alignItems: "center", gap: 12 },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "#E6F5EC",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { fontSize: 20, fontWeight: "900", color: "#0F8A43" },
  teamName: { fontSize: 16, fontWeight: "800", color: "#14201A" },
  meta: { fontSize: 12.5, color: "#475569", textAlign: "left" },
  sub: { fontSize: 11.5, color: "#64748B" },
  actionsRow: { flexDirection: "row", gap: 10 },
  rejectBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#FCA5A5",
    backgroundColor: "#FEF2F2",
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: "center",
  },
  rejectText: { fontSize: 14, fontWeight: "800", color: "#B91C1C" },
  acceptBtn: {
    flex: 1.4,
    backgroundColor: "#0F8A43",
    borderRadius: 10,
    paddingVertical: 11,
    paddingHorizontal: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  acceptText: { fontSize: 14, fontWeight: "800", color: "#FFFFFF" },
  disabled: { opacity: 0.5 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 24 },
  errorText: { fontSize: 14, color: "#DC2626", textAlign: "center" },
  empty: { alignItems: "center", gap: 6, paddingHorizontal: 20 },
  emptyTitle: { fontSize: 17, fontWeight: "800", color: "#14201A" },
});
