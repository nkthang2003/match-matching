import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { PresetAvatar } from "@/components/ui/preset-avatar";
import { useAuthStore } from "@/store/auth.store";

const ROLE_LABELS: Record<string, string> = {
  USER: "Cầu thủ",
  OWNER: "Chủ cụm sân",
  ADMIN: "Quản trị viên",
};

export default function ProfileTabScreen() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const [loggingOut, setLoggingOut] = useState(false);

  const initial = user?.fullName?.trim()?.charAt(0)?.toUpperCase() || "U";
  const roleLabel = user?.role ? (ROLE_LABELS[user.role] ?? user.role) : "";
  const isOwner = user?.role === "OWNER" || user?.role === "ADMIN";
  const profile = isOwner ? null : user?.playerProfile;

  function confirmLogout() {
    Alert.alert("Đăng xuất", "Bạn có chắc muốn đăng xuất khỏi tài khoản này?", [
      { text: "Hủy", style: "cancel" },
      {
        text: "Đăng xuất",
        style: "destructive",
        onPress: async () => {
          setLoggingOut(true);
          try {
            await logout();
          } finally {
            setLoggingOut(false);
          }
        },
      },
    ]);
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.headerCard}>
        <PresetAvatar
          value={user?.avatarUrl}
          fallbackText={initial}
          size={60}
        />
        <View style={styles.headerInfo}>
          <Text style={styles.name}>{user?.fullName ?? "Người dùng"}</Text>
          <Text style={styles.email}>{user?.email}</Text>
          {roleLabel ? (
            <View style={styles.roleBadge}>
              <Text style={styles.roleText}>{roleLabel}</Text>
            </View>
          ) : null}
        </View>
      </View>

      <View style={styles.section}>
        <View style={styles.sectionHeadingRow}>
          <Text style={[styles.sectionTitle, styles.sectionHeadingTitle]}>
            Thông tin cá nhân
          </Text>
          <Pressable
            style={({ pressed }) => [
              styles.editBtn,
              pressed && styles.editBtnPressed,
            ]}
            onPress={() => router.push("/profile/edit")}
            hitSlop={6}
          >
            <Text style={styles.editBtnText}>Xem hồ sơ ›</Text>
          </Pressable>
        </View>
        <View style={styles.row}>
          <Text style={styles.rowLabel}>Số điện thoại</Text>
          <Text style={styles.rowValue}>{user?.phone ?? "Chưa cập nhật"}</Text>
        </View>
        {profile ? (
          <>
            <View style={styles.divider} />
            <View style={styles.row}>
              <Text style={styles.rowLabel}>Điểm uy tín</Text>
              <Text style={[styles.rowValue, styles.score]}>
                {profile.reliabilityScore ?? 100}/100
              </Text>
            </View>
            {profile.skillLevel ? (
              <>
                <View style={styles.divider} />
                <View style={styles.row}>
                  <Text style={styles.rowLabel}>Trình độ</Text>
                  <Text style={styles.rowValue}>{profile.skillLevel}</Text>
                </View>
              </>
            ) : null}
            {profile.preferredPositions &&
            profile.preferredPositions.length > 0 ? (
              <>
                <View style={styles.divider} />
                <View style={styles.row}>
                  <Text style={styles.rowLabel}>Vị trí sở trường</Text>
                  <Text style={styles.rowValue}>
                    {profile.preferredPositions.join(", ")}
                  </Text>
                </View>
              </>
            ) : null}
          </>
        ) : null}
      </View>

      {isOwner ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Quản lý chủ sân</Text>
          {(
            [
              {
                title: "Lịch sân hôm nay",
                hint: "Xem lưới giờ trống, tạo đơn vãng lai và khóa sân",
                href: "/",
                icon: "calendar-outline",
                color: "#0F8A43",
                bg: "#E6F5EC",
              },
              {
                title: "Danh sách đơn đặt sân",
                hint: "Lọc theo ngày, trạng thái và cụm sân",
                href: "/owner-bookings",
                icon: "receipt-outline",
                color: "#1D4ED8",
                bg: "#DBEAFE",
              },
              {
                title: "Quản lý cụm sân & giờ mở cửa",
                hint: "Đổi giờ đóng mở cửa, thêm sân và chỉnh bảng giá",
                href: "/owner-complexes",
                icon: "business-outline",
                color: "#7E22CE",
                bg: "#F3E8FF",
              },
              {
                title: "Báo cáo doanh thu",
                hint: "Doanh thu ngày/tuần/tháng, giờ vàng và top sân",
                href: "/owner/revenue",
                icon: "stats-chart-outline",
                color: "#0F766E",
                bg: "#CCFBF1",
              },
              {
                title: "Check-in đơn đặt sân",
                hint: "Nhập bookingCode hoặc qrToken của khách",
                href: "/owner/check-in",
                icon: "qr-code-outline",
                color: "#B45309",
                bg: "#FEF3C7",
              },
            ] as const
          ).map((item, idx) => (
            <View key={item.href}>
              {idx > 0 ? <View style={styles.divider} /> : null}
              <Pressable
                style={({ pressed }) => [
                  styles.menuRow,
                  pressed && styles.menuRowPressed,
                ]}
                onPress={() => router.push(item.href as never)}
              >
                <View style={[styles.menuIconBox, { backgroundColor: item.bg }]}>
                  <Ionicons name={item.icon} size={19} color={item.color} />
                </View>
                <View style={styles.ownerMenuText}>
                  <Text style={styles.menuText}>{item.title}</Text>
                  <Text style={styles.ownerHint}>{item.hint}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
              </Pressable>
            </View>
          ))}
        </View>
      ) : (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Lối tắt</Text>
          {(
            [
              {
                label: "Lịch của tôi",
                href: "/calendar",
                icon: "calendar-outline",
                color: "#1D4ED8",
                bg: "#DBEAFE",
              },
              {
                label: "Đơn đặt sân của tôi",
                href: "/bookings",
                icon: "receipt-outline",
                color: "#0F8A43",
                bg: "#E6F5EC",
              },
              {
                label: "Đội bóng của tôi",
                href: "/teams",
                icon: "people-outline",
                color: "#7E22CE",
                bg: "#F3E8FF",
              },
              {
                label: "Lịch sử điểm uy tín",
                href: "/profile/reliability",
                icon: "shield-checkmark-outline",
                color: "#B45309",
                bg: "#FEF3C7",
              },
            ] as const
          ).map((item, idx) => (
            <View key={item.href}>
              {idx > 0 ? <View style={styles.divider} /> : null}
              <Pressable
                style={({ pressed }) => [
                  styles.menuRow,
                  pressed && styles.menuRowPressed,
                ]}
                onPress={() => router.push(item.href as never)}
              >
                <View style={[styles.menuIconBox, { backgroundColor: item.bg }]}>
                  <Ionicons name={item.icon} size={19} color={item.color} />
                </View>
                <Text style={[styles.menuText, styles.menuLabelFlex]}>
                  {item.label}
                </Text>
                <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
              </Pressable>
            </View>
          ))}
        </View>
      )}

      <Pressable
        style={[styles.logoutBtn, loggingOut && styles.logoutDisabled]}
        disabled={loggingOut}
        onPress={confirmLogout}
      >
        {loggingOut ? (
          <ActivityIndicator color="#DC2626" />
        ) : (
          <Text style={styles.logoutText}>Đăng xuất</Text>
        )}
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F5F7F6" },
  content: { padding: 16, gap: 16 },
  headerCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: "#DCE5DF",
    gap: 14,
  },
  avatar: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: "#0F8A43",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { fontSize: 24, fontWeight: "800", color: "#FFFFFF" },
  headerInfo: { flex: 1, gap: 4 },
  name: { fontSize: 18, fontWeight: "700", color: "#14201A" },
  email: { fontSize: 13, color: "#5A6B62" },
  roleBadge: {
    alignSelf: "flex-start",
    backgroundColor: "#E6F5EC",
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    marginTop: 2,
  },
  roleText: { fontSize: 11, fontWeight: "700", color: "#0A6631" },
  section: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: "#DCE5DF",
  },
  sectionHeadingRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    marginBottom: 8,
  },
  sectionHeadingTitle: { marginBottom: 0 },
  sectionTitle: {
    fontSize: 13,
    fontWeight: "700",
    color: "#64748B",
    marginBottom: 8,
  },
  editBtn: {
    backgroundColor: "#E6F5EC",
    borderWidth: 1,
    borderColor: "#86EFAC",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  editBtnPressed: { opacity: 0.72 },
  editBtnText: { fontSize: 12, fontWeight: "800", color: "#0A6631" },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 10,
    gap: 12,
  },
  rowLabel: { fontSize: 14, color: "#5A6B62" },
  rowValue: {
    fontSize: 14,
    fontWeight: "600",
    color: "#14201A",
    flexShrink: 1,
    textAlign: "right",
  },
  score: { color: "#0F8A43", fontWeight: "800" },
  divider: { height: 1, backgroundColor: "#EEF2F0" },
  menuRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 11,
    gap: 12,
  },
  menuRowPressed: { opacity: 0.7 },
  menuIconBox: {
    width: 38,
    height: 38,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  menuLabelFlex: { flex: 1 },
  menuText: { fontSize: 14, fontWeight: "700", color: "#14201A" },
  ownerMenuText: { flex: 1, gap: 2 },
  ownerHint: { fontSize: 12, color: "#64748B" },
  logoutBtn: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#FECACA",
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: 4,
  },
  logoutDisabled: { opacity: 0.6 },
  logoutText: { fontSize: 15, fontWeight: "700", color: "#DC2626" },
});
