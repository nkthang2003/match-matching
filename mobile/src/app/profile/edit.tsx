import { useMutation } from "@tanstack/react-query";
import { Stack, useRouter } from "expo-router";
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
  USER_AVATAR_PRESETS,
} from "@/components/ui/preset-avatar";
import { updateProfileApi } from "@/features/auth/auth.api";
import { getApiErrorMessage } from "@/services/api";
import { useAuthStore } from "@/store/auth.store";
import type { PlayerPosition, SkillLevel } from "@/types/api";

const SKILL_OPTIONS: { value: SkillLevel; label: string }[] = [
  { value: "BEGINNER", label: "Mới chơi" },
  { value: "INTERMEDIATE", label: "Trung bình" },
  { value: "ADVANCED", label: "Nâng cao" },
  { value: "SEMI_PRO", label: "Bán chuyên" },
];

const POSITION_OPTIONS: { value: PlayerPosition; label: string }[] = [
  { value: "GK", label: "Thủ môn" },
  { value: "DF", label: "Hậu vệ" },
  { value: "MF", label: "Tiền vệ" },
  { value: "FW", label: "Tiền đạo" },
];

export default function ProfileEditScreen() {
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const updateUser = useAuthStore((state) => state.updateUser);
  const isOwner = user?.role === "OWNER" || user?.role === "ADMIN";
  const roleLabel =
    user?.role === "ADMIN" ? "Quản trị viên" : isOwner ? "Chủ cụm sân" : "Cầu thủ";
  const [fullName, setFullName] = useState(user?.fullName ?? "");
  const [phone, setPhone] = useState(user?.phone ?? "");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(
    user?.avatarUrl ?? null,
  );
  const [skillLevel, setSkillLevel] = useState<SkillLevel>(
    (user?.playerProfile?.skillLevel as SkillLevel | undefined) ??
      "INTERMEDIATE",
  );
  const [preferredPositions, setPreferredPositions] = useState<
    PlayerPosition[]
  >(
    (user?.playerProfile?.preferredPositions as
      | PlayerPosition[]
      | undefined) ?? [],
  );

  const mutation = useMutation({
    mutationFn: updateProfileApi,
    onSuccess: (updatedUser) => {
      updateUser(updatedUser);
      Alert.alert("Đã cập nhật", "Thông tin hồ sơ đã được lưu.", [
        { text: "Xong", onPress: () => router.back() },
      ]);
    },
    onError: (error) => {
      Alert.alert(
        "Không thể cập nhật hồ sơ",
        getApiErrorMessage(error, "Vui lòng kiểm tra thông tin và thử lại."),
      );
    },
  });

  function togglePosition(position: PlayerPosition) {
    setPreferredPositions((current) =>
      current.includes(position)
        ? current.filter((item) => item !== position)
        : [...current, position],
    );
  }

  function submit() {
    const normalizedName = fullName.trim();
    if (normalizedName.length < 2) {
      Alert.alert("Họ tên chưa hợp lệ", "Họ tên cần có ít nhất 2 ký tự.");
      return;
    }

    mutation.mutate(
      isOwner
        ? {
            fullName: normalizedName,
            phone: phone.trim() || null,
            avatarUrl,
          }
        : {
            fullName: normalizedName,
            phone: phone.trim() || null,
            avatarUrl,
            skillLevel,
            preferredPositions,
          },
    );
  }

  return (
    <SafeAreaView style={styles.root} edges={["bottom"]}>
      <Stack.Screen
        options={{
          headerShown: true,
          title: isOwner ? "Hồ sơ chủ sân" : "Cập nhật hồ sơ",
        }}
      />
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.card}>
          <View style={styles.avatarPreviewRow}>
            <PresetAvatar
              value={avatarUrl}
              fallbackText={fullName || user?.fullName || "U"}
              size={58}
            />
            <View style={styles.avatarPreviewInfo}>
              <Text style={styles.infoTitle}>Ảnh đại diện</Text>
              <Text style={styles.hint}>
                Chọn một biểu tượng có sẵn làm avatar cá nhân.
              </Text>
            </View>
          </View>
          <PresetAvatarPicker
            presets={USER_AVATAR_PRESETS}
            selected={avatarUrl}
            onSelect={setAvatarUrl}
            fallbackText={fullName || user?.fullName || "U"}
          />
        </View>

        <View style={styles.card}>
          <FieldLabel label="Họ và tên" />
          <TextInput
            value={fullName}
            onChangeText={setFullName}
            maxLength={100}
            autoCapitalize="words"
            placeholder="Nhập họ và tên"
            placeholderTextColor="#94A3B8"
            style={styles.input}
          />

          <FieldLabel label="Email" />
          <View style={[styles.input, styles.readonly]}>
            <Text style={styles.readonlyText}>{user?.email}</Text>
          </View>
          <Text style={styles.hint}>Email đăng nhập không thể thay đổi.</Text>

          <FieldLabel label="Số điện thoại" />
          <TextInput
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            maxLength={13}
            placeholder="Ví dụ: 0901234567"
            placeholderTextColor="#94A3B8"
            style={styles.input}
          />
          <Text style={styles.hint}>Để trống nếu muốn xóa số điện thoại.</Text>

          {isOwner ? (
            <>
              <FieldLabel label="Vai trò tài khoản" />
              <View style={[styles.input, styles.readonly]}>
                <Text style={styles.roleValue}>{roleLabel}</Text>
              </View>
            </>
          ) : null}
        </View>

        {isOwner ? (
          <View style={styles.card}>
            <Text style={styles.infoTitle}>Quản lý cụm sân & giờ hoạt động</Text>
            <Text style={styles.hint}>
              Tên cụm sân, địa chỉ, giờ mở/đóng cửa, sân con và bảng giá được
              cập nhật trong mục Quản lý sân.
            </Text>
            <Pressable
              style={styles.manageBtn}
              onPress={() => router.push("/owner-complexes" as never)}
            >
              <Text style={styles.manageBtnText}>Mở Quản lý sân ›</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.card}>
            <FieldLabel label="Trình độ" />
            <View style={styles.options}>
              {SKILL_OPTIONS.map((option) => {
                const active = skillLevel === option.value;
                return (
                  <Pressable
                    key={option.value}
                    style={[styles.chip, active && styles.chipActive]}
                    onPress={() => setSkillLevel(option.value)}
                  >
                    <Text
                      style={[styles.chipText, active && styles.chipTextActive]}
                    >
                      {option.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <FieldLabel label="Vị trí sở trường" />
            <Text style={styles.hint}>Có thể chọn nhiều vị trí.</Text>
            <View style={styles.options}>
              {POSITION_OPTIONS.map((option) => {
                const active = preferredPositions.includes(option.value);
                return (
                  <Pressable
                    key={option.value}
                    style={[styles.chip, active && styles.chipActive]}
                    onPress={() => togglePosition(option.value)}
                  >
                    <Text
                      style={[styles.chipText, active && styles.chipTextActive]}
                    >
                      {option.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}

        <Pressable
          disabled={mutation.isPending}
          onPress={submit}
          style={[
            styles.submitButton,
            mutation.isPending && styles.disabled,
          ]}
        >
          {mutation.isPending ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.submitText}>Lưu thay đổi</Text>
          )}
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

function FieldLabel({ label }: { label: string }) {
  return <Text style={styles.label}>{label}</Text>;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F5F7F6" },
  content: { padding: 16, gap: 16, paddingBottom: 36 },
  card: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#DCE5DF",
    backgroundColor: "#FFFFFF",
    padding: 16,
    gap: 9,
  },
  label: {
    fontSize: 13,
    fontWeight: "800",
    color: "#334155",
    marginTop: 4,
  },
  input: {
    minHeight: 46,
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: "#14201A",
    backgroundColor: "#FFFFFF",
  },
  readonly: { justifyContent: "center", backgroundColor: "#F1F5F9" },
  readonlyText: { color: "#64748B" },
  roleValue: { color: "#0A6631", fontWeight: "700" },
  infoTitle: { fontSize: 14, fontWeight: "800", color: "#14201A" },
  manageBtn: {
    alignSelf: "flex-start",
    backgroundColor: "#E6F5EC",
    borderWidth: 1,
    borderColor: "#86EFAC",
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginTop: 2,
  },
  manageBtnText: { fontSize: 13, fontWeight: "800", color: "#0A6631" },
  hint: { fontSize: 12, lineHeight: 18, color: "#64748B" },
  options: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 999,
    paddingHorizontal: 13,
    paddingVertical: 9,
    backgroundColor: "#FFFFFF",
  },
  chipActive: { borderColor: "#0F8A43", backgroundColor: "#E6F5EC" },
  chipText: { fontSize: 13, fontWeight: "700", color: "#475569" },
  chipTextActive: { color: "#0A6631" },
  submitButton: {
    minHeight: 50,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#0F8A43",
  },
  submitText: { color: "#FFFFFF", fontSize: 15, fontWeight: "800" },
  disabled: { opacity: 0.6 },
  avatarPreviewRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 4,
  },
  avatarPreviewInfo: {
    flex: 1,
    gap: 2,
  },
});
