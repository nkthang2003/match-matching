import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Redirect, Stack } from "expo-router";
import { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  CollectPaymentModal,
  type CollectPaymentTarget,
} from "@/components/owner/collect-payment-modal";
import { checkInBookingApi } from "@/features/bookings/bookings.api";
import { getApiErrorMessage } from "@/services/api";
import { useAuthStore } from "@/store/auth.store";
import type { CheckInBooking } from "@/types/api";
import { formatVnd, formatVnDateTime } from "@/utils/format";

type InputMode = "bookingCode" | "qrToken";

export default function OwnerCheckInScreen() {
  const user = useAuthStore((state) => state.user);
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<InputMode>("bookingCode");
  const [value, setValue] = useState("");
  const [result, setResult] = useState<CheckInBooking | null>(null);
  const [collectTarget, setCollectTarget] =
    useState<CollectPaymentTarget | null>(null);

  const checkIn = useMutation({
    mutationFn: () => checkInBookingApi({ [mode]: value.trim() }),
    onMutate: () => setResult(null),
    onSuccess: (booking) => {
      setResult(booking);
      setValue("");
      void queryClient.invalidateQueries({ queryKey: ["bookings"] });
    },
  });

  if (user && user.role !== "OWNER" && user.role !== "ADMIN") {
    return <Redirect href="/profile" />;
  }

  function changeMode(next: InputMode) {
    if (checkIn.isPending) return;
    setMode(next);
    setValue("");
    setResult(null);
    checkIn.reset();
  }

  return (
    <SafeAreaView style={styles.safe} edges={["bottom"]}>
      <Stack.Screen options={{ headerShown: true, title: "Check-in đơn đặt sân" }} />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.card}>
            <Text style={styles.title}>Check-in thủ công</Text>
            <Text style={styles.muted}>
              Nhập mã trên thẻ đặt sân của khách. Mỗi đơn chỉ có thể check-in một lần.
            </Text>
            <View style={styles.tabs}>
              <Pressable
                style={[styles.tab, mode === "bookingCode" && styles.tabActive]}
                onPress={() => changeMode("bookingCode")}
              >
                <Text style={[styles.tabText, mode === "bookingCode" && styles.tabTextActive]}>
                  Mã đặt sân
                </Text>
              </Pressable>
              <Pressable
                style={[styles.tab, mode === "qrToken" && styles.tabActive]}
                onPress={() => changeMode("qrToken")}
              >
                <Text style={[styles.tabText, mode === "qrToken" && styles.tabTextActive]}>
                  QR token
                </Text>
              </Pressable>
            </View>
            <Text style={styles.label}>
              {mode === "bookingCode" ? "Booking code" : "QR token"}
            </Text>
            <TextInput
              value={value}
              onChangeText={(text) => {
                setValue(text);
                if (checkIn.error) checkIn.reset();
              }}
              style={styles.input}
              placeholder={mode === "bookingCode" ? "Ví dụ: PM-20261231-A1B2C3" : "Dán qrToken của đơn đặt sân"}
              placeholderTextColor="#94A3B8"
              autoCapitalize={mode === "bookingCode" ? "characters" : "none"}
              autoCorrect={false}
              editable={!checkIn.isPending}
              returnKeyType="done"
              onSubmitEditing={() => {
                if (value.trim() && !checkIn.isPending) checkIn.mutate();
              }}
            />
            {checkIn.error ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorTitle}>Không thể check-in</Text>
                <Text style={styles.errorText}>
                  {getApiErrorMessage(checkIn.error, "Mã không hợp lệ hoặc đơn chưa sẵn sàng để check-in.")}
                </Text>
              </View>
            ) : null}
            <Pressable
              style={[styles.button, (!value.trim() || checkIn.isPending) && styles.disabled]}
              disabled={!value.trim() || checkIn.isPending}
              onPress={() => checkIn.mutate()}
            >
              {checkIn.isPending ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.buttonText}>Xác nhận check-in</Text>
              )}
            </Pressable>
          </View>

          {result ? (
            <CheckInResult
              booking={result}
              onCollect={() => {
                const paid = (result.payments ?? [])
                  .filter((p) => p.status === "SUCCEEDED")
                  .reduce((sum, p) => sum + p.amount, 0);
                const remaining = Math.max(0, result.totalAmount - paid);
                setCollectTarget({
                  id: result.id,
                  bookingCode: result.bookingCode,
                  customerName: result.user.fullName,
                  totalAmount: result.totalAmount,
                  paidAmount: paid,
                  remainingAmount: remaining,
                });
              }}
            />
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>

      <CollectPaymentModal
        visible={Boolean(collectTarget)}
        target={collectTarget}
        onClose={() => setCollectTarget(null)}
        onSuccess={(res) => {
          setResult((prev) =>
            prev
              ? {
                  ...prev,
                  payments: res.booking.payments ?? prev.payments,
                }
              : prev,
          );
          void queryClient.invalidateQueries({ queryKey: ["bookings"] });
          void queryClient.invalidateQueries({ queryKey: ["owner", "bookings"] });
        }}
      />
    </SafeAreaView>
  );
}

function CheckInResult({
  booking,
  onCollect,
}: {
  booking: CheckInBooking;
  onCollect: () => void;
}) {
  const paidAmount = (booking.payments ?? [])
    .filter((p) => p.status === "SUCCEEDED")
    .reduce((sum, p) => sum + p.amount, 0);
  const remainingAmount = Math.max(0, booking.totalAmount - paidAmount);

  return (
    <View style={[styles.card, styles.successCard]}>
      <View style={styles.successHeader}>
        <View style={styles.checkCircle}><Text style={styles.checkMark}>✓</Text></View>
        <View style={styles.flex}>
          <Text style={styles.successTitle}>Check-in thành công</Text>
          <Text style={styles.code}>{booking.bookingCode}</Text>
        </View>
        <Text style={styles.status}>{booking.status}</Text>
      </View>
      <Info label="Khách hàng" value={booking.user.fullName} />
      <Info label="Số điện thoại" value={booking.user.phone ?? "Chưa cập nhật"} />
      <Info label="Cụm sân" value={booking.pitch.complex.name} />
      <Info label="Sân" value={`${booking.pitch.name} · sân ${booking.pitch.pitchType} người`} />
      <Info label="Khung giờ" value={`${formatVnDateTime(booking.startAt)} – ${formatVnDateTime(booking.endAt)}`} />
      <Info label="Tổng tiền" value={formatVnd(booking.totalAmount)} highlight />
      <Info label="Đã trả" value={formatVnd(paidAmount)} highlight />
      <Info
        label="Còn lại"
        value={formatVnd(remainingAmount)}
        danger={remainingAmount > 0}
        highlight={remainingAmount === 0}
      />
      {remainingAmount > 0 ? (
        <Pressable style={styles.button} onPress={onCollect}>
          <Text style={styles.buttonText}>
            Thu phần còn lại ({formatVnd(remainingAmount)})
          </Text>
        </Pressable>
      ) : (
        <View style={styles.paidDoneBox}>
          <Text style={styles.paidDoneText}>Đã thu đủ tiền cho đơn này</Text>
        </View>
      )}
    </View>
  );
}

function Info({
  label,
  value,
  highlight,
  danger,
}: {
  label: string;
  value: string;
  highlight?: boolean;
  danger?: boolean;
}) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text
        style={[
          styles.infoValue,
          highlight && styles.highlight,
          danger && styles.dangerText,
        ]}
      >
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#F5F7F6" },
  flex: { flex: 1 },
  content: { padding: 16, paddingBottom: 36, gap: 16 },
  card: { backgroundColor: "#FFFFFF", borderRadius: 14, borderWidth: 1, borderColor: "#DCE5DF", padding: 16, gap: 12 },
  title: { fontSize: 20, fontWeight: "900", color: "#14201A" },
  muted: { color: "#64748B", fontSize: 13, lineHeight: 19 },
  tabs: { flexDirection: "row", backgroundColor: "#EEF2F0", borderRadius: 10, padding: 3 },
  tab: { flex: 1, alignItems: "center", paddingVertical: 9, borderRadius: 8 },
  tabActive: { backgroundColor: "#FFFFFF" },
  tabText: { color: "#64748B", fontWeight: "700" },
  tabTextActive: { color: "#0F8A43" },
  label: { color: "#334155", fontWeight: "700", fontSize: 13 },
  input: { borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 10, paddingHorizontal: 13, paddingVertical: 12, color: "#14201A", fontSize: 15 },
  button: { backgroundColor: "#0F8A43", borderRadius: 10, minHeight: 48, alignItems: "center", justifyContent: "center" },
  buttonText: { color: "#FFFFFF", fontWeight: "800", fontSize: 15 },
  disabled: { opacity: 0.5 },
  errorBox: { backgroundColor: "#FEF2F2", borderRadius: 9, padding: 11, gap: 3 },
  errorTitle: { color: "#B91C1C", fontWeight: "800" },
  errorText: { color: "#B91C1C", fontSize: 13 },
  successCard: { borderColor: "#86EFAC" },
  successHeader: { flexDirection: "row", alignItems: "center", gap: 10, paddingBottom: 4 },
  checkCircle: { width: 38, height: 38, borderRadius: 19, backgroundColor: "#DCFCE7", alignItems: "center", justifyContent: "center" },
  checkMark: { color: "#15803D", fontSize: 22, fontWeight: "900" },
  successTitle: { color: "#15803D", fontWeight: "900", fontSize: 17 },
  code: { color: "#64748B", fontSize: 12 },
  status: { color: "#15803D", backgroundColor: "#DCFCE7", borderRadius: 999, paddingHorizontal: 8, paddingVertical: 4, fontSize: 10, fontWeight: "800" },
  infoRow: { flexDirection: "row", justifyContent: "space-between", gap: 14, borderTopWidth: 1, borderTopColor: "#EEF2F0", paddingTop: 10 },
  infoLabel: { color: "#64748B", fontSize: 13 },
  infoValue: { flex: 1, textAlign: "right", color: "#14201A", fontSize: 13, fontWeight: "700" },
  highlight: { color: "#0F8A43", fontSize: 15 },
  dangerText: { color: "#DC2626", fontSize: 15, fontWeight: "800" },
  paidDoneBox: {
    backgroundColor: "#DCFCE7",
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: "center",
  },
  paidDoneText: { color: "#15803D", fontWeight: "800", fontSize: 13 },
});
