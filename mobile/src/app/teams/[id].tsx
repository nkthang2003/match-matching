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
import {
  PresetAvatar,
  PresetAvatarPicker,
  TEAM_LOGO_PRESETS,
} from "@/components/ui/preset-avatar";
import {
  cancelTeamInvitationApi,
  getTeamApi,
  inviteTeamMemberApi,
  listTeamInvitationsApi,
  removeTeamMemberApi,
  updateTeamApi,
} from "@/features/teams/teams.api";
import { getApiErrorMessage } from "@/services/api";
import { useAuthStore } from "@/store/auth.store";
import type { SkillLevel, TeamMember } from "@/types/api";

const LEVELS: { value: SkillLevel; label: string }[] = [
  { value: "BEGINNER", label: "Mới chơi" },
  { value: "INTERMEDIATE", label: "Trung bình" },
  { value: "ADVANCED", label: "Nâng cao" },
  { value: "SEMI_PRO", label: "Bán chuyên" },
];

export default function TeamDetailScreen() {
  const p = useLocalSearchParams<{ id?: string | string[] }>();
  const id = Array.isArray(p.id) ? (p.id[0] ?? "") : (p.id ?? "");
  const router = useRouter();
  const user = useAuthStore((x) => x.user);
  const client = useQueryClient();

  const [email, setEmail] = useState("");
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState("");
  const [area, setArea] = useState("");
  const [color, setColor] = useState("");
  const [logo, setLogo] = useState<string | null>(null);
  const [level, setLevel] = useState<SkillLevel>("INTERMEDIATE");

  const query = useQuery({
    queryKey: ["teams", "detail", id],
    queryFn: () => getTeamApi(id),
    enabled: Boolean(id),
  });
  const team = query.data;
  const isCaptain = team?.captainId === user?.id;

  const invitationsQuery = useQuery({
    queryKey: ["teams", id, "invitations"],
    queryFn: () => listTeamInvitationsApi(id),
    enabled: Boolean(id && isCaptain),
  });

  const refresh = () => {
    void client.invalidateQueries({ queryKey: ["teams"] });
  };

  const update = useMutation({
    mutationFn: () =>
      updateTeamApi(id, {
        name: name.trim(),
        skillLevel: level,
        area: area.trim() || undefined,
        jerseyColor: color.trim() || undefined,
        logoUrl: logo,
      }),
    onSuccess: () => {
      setEditing(false);
      refresh();
    },
    onError: (e) => Alert.alert("Không thể cập nhật", getApiErrorMessage(e)),
  });

  const invite = useMutation({
    mutationFn: () => inviteTeamMemberApi(id, email.trim()),
    onSuccess: (inv) => {
      setEmail("");
      setInviteError(null);
      refresh();
      Alert.alert(
        "Đã gửi lời mời",
        `Đã gửi lời mời tới ${inv.invitedUser?.fullName ?? "người dùng"}. Họ cần đồng ý trước khi vào đội.`,
      );
    },
    onError: (e) => {
      const msg = getApiErrorMessage(e, "Không thể gửi lời mời");
      setInviteError(msg);
      Alert.alert("Không thể gửi lời mời", msg);
    },
  });

  const cancelInvite = useMutation({
    mutationFn: (invitationId: string) =>
      cancelTeamInvitationApi(id, invitationId),
    onSuccess: refresh,
    onError: (e) => Alert.alert("Không thể hủy lời mời", getApiErrorMessage(e)),
  });

  const remove = useMutation({
    mutationFn: (userId: string) => removeTeamMemberApi(id, userId),
    onSuccess: (_data, userId) => {
      refresh();
      if (userId === user?.id) {
        if (router.canGoBack()) {
          router.back();
        } else {
          router.replace("/teams" as never);
        }
      }
    },
    onError: (e, userId) =>
      Alert.alert(
        userId === user?.id ? "Không thể rời đội" : "Không thể xóa thành viên",
        getApiErrorMessage(e),
      ),
  });

  function confirmRemove(member: TeamMember) {
    const self = member.userId === user?.id;
    Alert.alert(
      self ? "Xác nhận rời đội" : "Xóa thành viên",
      self
        ? `Bạn có chắc chắn muốn rời khỏi đội "${team?.name ?? "này"}" không?`
        : `Xóa ${member.user.fullName} khỏi đội?`,
      [
        { text: "Hủy", style: "cancel" },
        {
          text: self ? "Rời đội" : "Xóa",
          style: "destructive",
          onPress: () => remove.mutate(member.userId),
        },
      ],
    );
  }

  function beginEdit() {
    if (!team) return;
    setName(team.name);
    setArea(team.area ?? "");
    setColor(team.jerseyColor ?? "");
    setLogo(team.logoUrl ?? null);
    setLevel(team.skillLevel);
    setEditing(true);
  }

  if (query.isLoading)
    return (
      <Center>
        <ActivityIndicator size="large" color="#0F8A43" />
      </Center>
    );
  if (query.error || !team)
    return (
      <Center>
        <Text style={s.error}>
          {getApiErrorMessage(query.error, "Không tải được chi tiết đội.")}
        </Text>
        <Pressable style={s.primary} onPress={() => void query.refetch()}>
          <Text style={s.primaryText}>Thử lại</Text>
        </Pressable>
      </Center>
    );

  const pendingInvites = invitationsQuery.data ?? [];
  const currentMember = team.members.find((m) => m.userId === user?.id);
  const canLeaveTeam = Boolean(
    !isCaptain && currentMember && currentMember.role !== "CAPTAIN",
  );

  return (
    <SafeAreaView style={s.root} edges={["bottom"]}>
      <Stack.Screen
        options={{
          headerShown: true,
          title: team.name,
          headerTintColor: "#0F8A43",
          headerRight: isCaptain
            ? () => (
                <Pressable onPress={() => (editing ? setEditing(false) : beginEdit())}>
                  <Text style={s.action}>{editing ? "Hủy" : "Chỉnh sửa"}</Text>
                </Pressable>
              )
            : undefined,
        }}
      />
      <ScrollView
        style={s.scroll}
        contentContainerStyle={s.content}
        keyboardShouldPersistTaps="handled"
      >
        <View style={s.hero}>
          <PresetAvatar
            value={team.logoUrl}
            fallbackText={team.name}
            size={64}
            defaultBg="#0F8A43"
            defaultTextColor="#FFFFFF"
          />
          <Text style={s.teamName}>{team.name}</Text>
          <Text style={s.meta}>
            {LEVELS.find((x) => x.value === team.skillLevel)?.label}
            {team.area ? ` · ${team.area}` : ""}
          </Text>
          <Text style={s.meta}>
            {team._count.members} thành viên
            {team.jerseyColor ? ` · Áo ${team.jerseyColor}` : ""}
          </Text>
        </View>

        {editing ? (
          <View style={s.card}>
            <Text style={s.heading}>Cập nhật đội</Text>
            <Input label="Tên đội" value={name} set={setName} />
            <Input label="Khu vực" value={area} set={setArea} />
            <Input label="Màu áo" value={color} set={setColor} />
            <Text style={s.label}>Logo đội bóng</Text>
            <PresetAvatarPicker
              presets={TEAM_LOGO_PRESETS}
              selected={logo}
              onSelect={setLogo}
              fallbackText={name || team.name}
            />
            <View style={s.levels}>
              {LEVELS.map((x) => (
                <Pressable
                  key={x.value}
                  style={[s.chip, level === x.value && s.chipOn]}
                  onPress={() => setLevel(x.value)}
                >
                  <Text style={[s.chipText, level === x.value && s.chipTextOn]}>
                    {x.label}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Pressable
              style={[s.primary, update.isPending && s.disabled]}
              disabled={update.isPending || name.trim().length < 2}
              onPress={() => update.mutate()}
            >
              {update.isPending ? (
                <ActivityIndicator color="white" />
              ) : (
                <Text style={s.primaryText}>Lưu thay đổi</Text>
              )}
            </Pressable>
          </View>
        ) : null}

        {isCaptain ? (
          <View style={s.card}>
            <Text style={s.heading}>Mời thành viên bằng email</Text>
            <Text style={s.help}>
              Người được mời sẽ nhận thông báo để đồng ý hoặc từ chối trước khi
              vào đội. Mỗi người chỉ được tham gia tối đa 5 đội.
            </Text>
            <View style={s.invite}>
              <TextInput
                style={[s.input, { flex: 1 }]}
                value={email}
                onChangeText={(text) => {
                  setEmail(text);
                  if (inviteError) setInviteError(null);
                }}
                autoCapitalize="none"
                keyboardType="email-address"
                placeholder="email@example.com"
                placeholderTextColor="#94A3B8"
              />
              <Pressable
                style={[
                  s.primary,
                  (invite.isPending || !email.trim()) && s.disabled,
                ]}
                disabled={invite.isPending || !email.trim()}
                onPress={() => {
                  setInviteError(null);
                  invite.mutate();
                }}
              >
                {invite.isPending ? (
                  <ActivityIndicator color="white" />
                ) : (
                  <Text style={s.primaryText}>Gửi lời mời</Text>
                )}
              </Pressable>
            </View>
            {inviteError ? <Text style={s.error}>{inviteError}</Text> : null}

            {pendingInvites.length > 0 ? (
              <View style={s.pendingBlock}>
                <Text style={s.pendingTitle}>
                  Đang chờ phản hồi ({pendingInvites.length})
                </Text>
                {pendingInvites.map((inv, idx) => (
                  <View key={inv.id}>
                    {idx > 0 ? <View style={s.divider} /> : null}
                    <View style={s.member}>
                      <PresetAvatar
                        value={inv.invitedUser?.avatarUrl}
                        fallbackText={inv.invitedUser?.fullName ?? "?"}
                        size={38}
                        defaultBg="#FEF3C7"
                        defaultTextColor="#B45309"
                      />
                      <View style={s.memberBody}>
                        <Text style={s.memberName}>
                          {inv.invitedUser?.fullName ?? "Người dùng"}
                        </Text>
                        <Text style={s.meta} numberOfLines={1}>
                          {inv.invitedUser?.email ?? "Chờ chấp nhận"}
                        </Text>
                      </View>
                      <Pressable
                        disabled={cancelInvite.isPending}
                        onPress={() => cancelInvite.mutate(inv.id)}
                      >
                        <Text style={s.remove}>Hủy mời</Text>
                      </Pressable>
                    </View>
                  </View>
                ))}
              </View>
            ) : null}
          </View>
        ) : null}

        <View style={s.card}>
          <Text style={s.heading}>Thành viên</Text>
          {team.members.map((member, index) => (
            <View key={member.userId}>
              <View style={s.member}>
                <PresetAvatar
                  value={member.user.avatarUrl}
                  fallbackText={member.user.fullName}
                  size={40}
                  defaultBg="#E6F5EC"
                  defaultTextColor="#0F8A43"
                />
                <View style={s.memberBody}>
                  <Text style={s.memberName}>{member.user.fullName}</Text>
                  <Text style={s.meta}>
                    {member.role === "CAPTAIN" ? "Đội trưởng" : "Thành viên"}
                    {member.user.playerProfile?.skillLevel
                      ? ` · ${member.user.playerProfile.skillLevel}`
                      : ""}
                  </Text>
                </View>
                {isCaptain && member.role !== "CAPTAIN" ? (
                  <Pressable
                    disabled={remove.isPending}
                    onPress={() => confirmRemove(member)}
                  >
                    <Text style={s.remove}>Xóa</Text>
                  </Pressable>
                ) : null}
              </View>
              {index < team.members.length - 1 ? (
                <View style={s.divider} />
              ) : null}
            </View>
          ))}
        </View>

        {!isCaptain ? (
          <Text style={s.help}>
            Chỉ đội trưởng có thể sửa thông tin, mời hoặc xóa thành viên.
            {canLeaveTeam ? " Bạn có thể rời đội bằng nút ở cuối màn hình." : ""}
          </Text>
        ) : null}
      </ScrollView>

      {canLeaveTeam && currentMember ? (
        <View style={s.leaveFooter}>
          <Pressable
            style={[s.leaveButton, remove.isPending && s.disabled]}
            disabled={remove.isPending}
            onPress={() => confirmRemove(currentMember)}
          >
            {remove.isPending ? (
              <ActivityIndicator color="#DC2626" />
            ) : (
              <Text style={s.leaveButtonText}>Rời đội</Text>
            )}
          </Pressable>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

function Input({
  label,
  value,
  set,
}: {
  label: string;
  value: string;
  set: (v: string) => void;
}) {
  return (
    <View style={{ gap: 5 }}>
      <Text style={s.label}>{label}</Text>
      <TextInput
        style={s.input}
        value={value}
        onChangeText={set}
        placeholderTextColor="#94A3B8"
      />
    </View>
  );
}

function Center({ children }: { children: React.ReactNode }) {
  return <View style={s.center}>{children}</View>;
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F5F7F6" },
  scroll: { flex: 1 },
  content: { padding: 16, gap: 14, paddingBottom: 24 },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 12,
    backgroundColor: "#F5F7F6",
  },
  hero: { alignItems: "center", gap: 4, padding: 10 },
  avatar: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: "#0F8A43",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { fontSize: 30, fontWeight: "900", color: "white" },
  teamName: { fontSize: 21, fontWeight: "900", color: "#14201A", marginTop: 5 },
  meta: { fontSize: 12, color: "#64748B" },
  card: {
    backgroundColor: "white",
    borderWidth: 1,
    borderColor: "#DCE5DF",
    borderRadius: 14,
    padding: 14,
    gap: 11,
  },
  heading: { fontSize: 15, fontWeight: "800", color: "#14201A" },
  help: { fontSize: 12, lineHeight: 18, color: "#64748B" },
  label: { fontSize: 12, fontWeight: "700", color: "#475569" },
  input: {
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 9,
    paddingHorizontal: 11,
    paddingVertical: 10,
    color: "#14201A",
  },
  invite: { flexDirection: "row", gap: 8 },
  primary: {
    backgroundColor: "#0F8A43",
    borderRadius: 9,
    paddingHorizontal: 14,
    paddingVertical: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryText: { color: "white", fontWeight: "800" },
  disabled: { opacity: 0.55 },
  levels: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: {
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 99,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  chipOn: { backgroundColor: "#0F8A43", borderColor: "#0F8A43" },
  chipText: { fontSize: 11, fontWeight: "700", color: "#475569" },
  chipTextOn: { color: "white" },
  pendingBlock: {
    borderTopWidth: 1,
    borderTopColor: "#EEF2F0",
    paddingTop: 10,
    gap: 6,
  },
  pendingTitle: { fontSize: 12.5, fontWeight: "800", color: "#B45309" },
  pendingAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#FEF3C7",
    alignItems: "center",
    justifyContent: "center",
  },
  pendingAvatarText: { fontWeight: "900", color: "#B45309" },
  member: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 4,
  },
  smallAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#E6F5EC",
    alignItems: "center",
    justifyContent: "center",
  },
  smallAvatarText: { fontWeight: "900", color: "#0F8A43" },
  memberBody: { flex: 1, gap: 2 },
  memberName: { fontSize: 14, fontWeight: "700", color: "#14201A" },
  divider: { height: 1, backgroundColor: "#EEF2F0", marginVertical: 7 },
  remove: { fontSize: 12, fontWeight: "800", color: "#DC2626" },
  leaveFooter: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 12,
    backgroundColor: "#FFFFFF",
    borderTopWidth: 1,
    borderTopColor: "#DCE5DF",
  },
  leaveButton: {
    borderWidth: 1,
    borderColor: "#FECACA",
    backgroundColor: "#FEF2F2",
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: "center",
    justifyContent: "center",
  },
  leaveButtonText: { fontSize: 14, fontWeight: "800", color: "#DC2626" },
  error: { color: "#DC2626", textAlign: "center" },
  action: { color: "#0F8A43", fontWeight: "800" },
});
