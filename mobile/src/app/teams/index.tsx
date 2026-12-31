import { useQuery } from "@tanstack/react-query";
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
} from "@/features/teams/teams.api";
import { getApiErrorMessage } from "@/services/api";
import type { MyTeamItem, SkillLevel } from "@/types/api";

const MAX_TEAMS = 5;
const LEVEL: Record<SkillLevel, string> = {
  BEGINNER: "Mới chơi",
  INTERMEDIATE: "Trung bình",
  ADVANCED: "Nâng cao",
  SEMI_PRO: "Bán chuyên",
};

export default function TeamsScreen() {
  const router = useRouter();
  const query = useQuery({ queryKey: ["teams", "me"], queryFn: listMyTeamsApi });
  const invitationsQuery = useQuery({
    queryKey: ["teams", "invitations", "me"],
    queryFn: listMyTeamInvitationsApi,
  });

  if (query.isLoading)
    return (
      <Center>
        <ActivityIndicator size="large" color="#0F8A43" />
      </Center>
    );
  if (query.error)
    return (
      <Center>
        <Text style={s.error}>
          {getApiErrorMessage(query.error, "Không tải được danh sách đội.")}
        </Text>
        <Pressable style={s.button} onPress={() => void query.refetch()}>
          <Text style={s.buttonText}>Thử lại</Text>
        </Pressable>
      </Center>
    );

  const items = query.data ?? [];
  const pendingInvites = invitationsQuery.data?.length ?? 0;
  const atLimit = items.length >= MAX_TEAMS;

  function handleCreatePress() {
    if (atLimit) {
      Alert.alert(
        "Đã đạt giới hạn",
        `Mỗi người chỉ được tham gia tối đa ${MAX_TEAMS} đội bóng. Hãy rời một đội trước khi tạo đội mới.`,
      );
      return;
    }
    router.push("/teams/create");
  }

  return (
    <SafeAreaView style={s.root} edges={["bottom"]}>
      <Stack.Screen
        options={{
          headerShown: true,
          title: "Đội bóng của tôi",
          headerTintColor: "#0F8A43",
          headerRight: () => (
            <Pressable onPress={handleCreatePress}>
              <Text style={[s.headerAction, atLimit && s.headerDisabled]}>
                Tạo đội
              </Text>
            </Pressable>
          ),
        }}
      />

      <FlatList
        data={items}
        keyExtractor={(i) => i.id}
        contentContainerStyle={[s.list, !items.length && s.emptyList]}
        refreshControl={
          <RefreshControl
            refreshing={query.isRefetching || invitationsQuery.isRefetching}
            onRefresh={() => {
              void query.refetch();
              void invitationsQuery.refetch();
            }}
            tintColor="#0F8A43"
          />
        }
        ListHeaderComponent={
          <View style={s.headerStack}>
            <Pressable
              style={[s.inviteBanner, pendingInvites > 0 && s.inviteBannerHot]}
              onPress={() => router.push("/teams/invitations" as never)}
            >
              <View style={s.inviteCopy}>
                <Text
                  style={[
                    s.inviteTitle,
                    pendingInvites > 0 && s.inviteTitleHot,
                  ]}
                >
                  Lời mời vào đội
                  {pendingInvites > 0 ? ` (${pendingInvites})` : ""}
                </Text>
                <Text style={s.inviteSub}>
                  {pendingInvites > 0
                    ? "Chạm để đồng ý hoặc từ chối lời mời đang chờ."
                    : "Hiện chưa có lời mời nào đang chờ duyệt."}
                </Text>
              </View>
              <Text style={s.chevron}>›</Text>
            </Pressable>

            <Text style={[s.quotaText, atLimit && s.quotaWarn]}>
              Đang tham gia {items.length}/{MAX_TEAMS} đội bóng
            </Text>
          </View>
        }
        renderItem={({ item }) => (
          <TeamCard
            item={item}
            onPress={() =>
              router.push({ pathname: "/teams/[id]", params: { id: item.id } })
            }
          />
        )}
        ListEmptyComponent={
          <View style={s.empty}>
            <Text style={s.emptyTitle}>Bạn chưa tham gia đội nào</Text>
            <Text style={s.muted}>
              Tạo đội mới hoặc chấp nhận lời mời để bắt đầu quản lý thành viên.
            </Text>
            <Pressable style={s.button} onPress={handleCreatePress}>
              <Text style={s.buttonText}>Tạo đội bóng</Text>
            </Pressable>
          </View>
        }
      />
    </SafeAreaView>
  );
}

function TeamCard({
  item,
  onPress,
}: {
  item: MyTeamItem;
  onPress: () => void;
}) {
  return (
    <Pressable style={s.card} onPress={onPress}>
      <PresetAvatar
        value={item.logoUrl}
        fallbackText={item.name}
        size={48}
        defaultBg="#E6F5EC"
        defaultTextColor="#0F8A43"
      />
      <View style={s.body}>
        <View style={s.top}>
          <Text style={s.name} numberOfLines={1}>
            {item.name}
          </Text>
          <Text style={s.role}>
            {item.myRole === "CAPTAIN" ? "Đội trưởng" : "Thành viên"}
          </Text>
        </View>
        <Text style={s.meta}>
          {LEVEL[item.skillLevel]}
          {item.area ? ` · ${item.area}` : ""}
        </Text>
        <Text style={s.muted}>{item._count.members} thành viên</Text>
      </View>
      <Text style={s.chevron}>›</Text>
    </Pressable>
  );
}

function Center({ children }: { children: React.ReactNode }) {
  return <View style={s.center}>{children}</View>;
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F5F7F6" },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 12,
    backgroundColor: "#F5F7F6",
  },
  list: { padding: 16, gap: 12 },
  emptyList: { flexGrow: 1 },
  headerStack: { gap: 8, marginBottom: 4 },
  inviteBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#DCE5DF",
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  inviteBannerHot: {
    backgroundColor: "#F0FDF4",
    borderColor: "#86EFAC",
  },
  inviteCopy: { flex: 1, gap: 2 },
  inviteTitle: { fontSize: 15, fontWeight: "800", color: "#14201A" },
  inviteTitleHot: { color: "#0A6631" },
  inviteSub: { fontSize: 12, color: "#64748B" },
  quotaText: { fontSize: 12, fontWeight: "700", color: "#64748B" },
  quotaWarn: { color: "#B91C1C" },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "white",
    borderWidth: 1,
    borderColor: "#DCE5DF",
    borderRadius: 14,
    padding: 14,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "#E6F5EC",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { fontSize: 20, fontWeight: "900", color: "#0F8A43" },
  body: { flex: 1, gap: 3 },
  top: { flexDirection: "row", alignItems: "center", gap: 8 },
  name: { flex: 1, fontSize: 16, fontWeight: "800", color: "#14201A" },
  role: {
    fontSize: 10,
    fontWeight: "800",
    color: "#0A6631",
    backgroundColor: "#E6F5EC",
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 99,
  },
  meta: { fontSize: 13, color: "#475569" },
  muted: { fontSize: 12, color: "#64748B", textAlign: "center" },
  chevron: { fontSize: 24, color: "#94A3B8" },
  empty: { alignItems: "center", gap: 10, paddingVertical: 40 },
  emptyTitle: { fontSize: 17, fontWeight: "800", color: "#14201A" },
  button: {
    backgroundColor: "#0F8A43",
    borderRadius: 9,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  buttonText: { color: "white", fontWeight: "800" },
  error: { color: "#DC2626", textAlign: "center" },
  headerAction: { color: "#0F8A43", fontWeight: "800" },
  headerDisabled: { color: "#94A3B8" },
});
