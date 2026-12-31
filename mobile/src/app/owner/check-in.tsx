import { Ionicons } from "@expo/vector-icons";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CameraView, useCameraPermissions } from "expo-camera";
import { Redirect, Stack } from "expo-router";
import { useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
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
  const [permission, requestPermission] = useCameraPermissions();
  const [scannerOpen, setScannerOpen] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const scanLockRef = useRef(false);
  const [mode, setMode] = useState<InputMode>("bookingCode");
  const [value, setValue] = useState("");
  const [result, setResult] = useState<CheckInBooking | null>(null);
  const [collectTarget, setCollectTarget] =
    useState<CollectPaymentTarget | null>(null);

  const checkIn = useMutation({
    mutationFn: (payload: { bookingCode?: string; qrToken?: string }) =>
      checkInBookingApi(payload),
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

  function submitManual() {
    const trimmed = value.trim();
    if (!trimmed || checkIn.isPending) return;
    checkIn.mutate({ [mode]: trimmed });
  }

  async function openScanner() {
    if (checkIn.isPending) return;
    try {
      const current = permission?.granted
        ? permission
        : await requestPermission();
      if (!current?.granted) {
        Alert.alert(
          "Chưa có quyền camera",
          "Vui lòng cấp quyền truy cập camera trong Cài đặt để quét mã QR check-in của khách.",
        );
        return;
      }
      scanLockRef.current = false;
      setTorchOn(false);
      checkIn.reset();
      setScannerOpen(true);
    } catch {
      Alert.alert(
        "Không mở được camera",
        "Vui lòng thử lại hoặc nhập mã đặt sân thủ công bên dưới.",
      );
    }
  }

  function handleBarcodeScanned({ data }: { data: string }) {
    if (scanLockRef.current) return;
    const raw = (data ?? "").trim();
    if (!raw) return;
    scanLockRef.current = true;
    setScannerOpen(false);
    setTorchOn(false);

    if (raw.startsWith("PM-")) {
      setMode("bookingCode");
      setValue(raw);
      checkIn.mutate({ bookingCode: raw });
      return;
    }
    setMode("qrToken");
    setValue(raw);
    checkIn.mutate({ qrToken: raw });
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
            <Text style={styles.title}>Quét mã QR check-in</Text>
            <Text style={styles.muted}>
              Dùng camera để quét thẻ check-in QR trên điện thoại của khách (tự
              động nhận diện cả mã QR động 2 phút lẫn mã đặt sân).
            </Text>
            <Pressable
              style={[styles.scanButton, checkIn.isPending && styles.disabled]}
              disabled={checkIn.isPending}
              onPress={() => void openScanner()}
            >
              <Ionicons name="qr-code-outline" size={20} color="#FFFFFF" />
              <Text style={styles.buttonText}>Mở camera quét mã QR</Text>
            </Pressable>
          </View>

          <View style={styles.card}>
            <Text style={styles.subTitle}>Hoặc check-in thủ công</Text>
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
              onSubmitEditing={submitManual}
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
              onPress={submitManual}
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

      <Modal
        visible={scannerOpen}
        animationType="slide"
        onRequestClose={() => {
          setScannerOpen(false);
          setTorchOn(false);
        }}
      >
        <View style={styles.scannerRoot}>
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            enableTorch={torchOn}
            barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
            onBarcodeScanned={handleBarcodeScanned}
          />
          <View style={styles.scannerOverlay}>
            <View style={styles.scannerTopBar}>
              <Pressable
                style={styles.scannerIconBtn}
                onPress={() => {
                  setScannerOpen(false);
                  setTorchOn(false);
                }}
              >
                <Ionicons name="close" size={24} color="#FFFFFF" />
              </Pressable>
              <Text style={styles.scannerTitle}>Quét mã QR check-in</Text>
              <Pressable
                style={[
                  styles.scannerIconBtn,
                  torchOn && styles.scannerIconBtnOn,
                ]}
                onPress={() => setTorchOn((prev) => !prev)}
              >
                <Ionicons
                  name={torchOn ? "flash" : "flash-outline"}
                  size={21}
                  color="#FFFFFF"
                />
              </Pressable>
            </View>

            <View style={styles.scannerFrameWrap}>
              <View style={styles.scannerFrame}>
                <View style={[styles.corner, styles.cornerTL]} />
                <View style={[styles.corner, styles.cornerTR]} />
                <View style={[styles.corner, styles.cornerBL]} />
                <View style={[styles.corner, styles.cornerBR]} />
              </View>
            </View>

            <Text style={styles.scannerHint}>
              Đưa mã QR trên thẻ đặt sân của khách vào giữa khung hình
            </Text>
          </View>
        </View>
      </Modal>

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
  subTitle: { fontSize: 16, fontWeight: "800", color: "#14201A" },
  scanButton: {
    flexDirection: "row",
    gap: 8,
    backgroundColor: "#0F8A43",
    borderRadius: 11,
    minHeight: 50,
    alignItems: "center",
    justifyContent: "center",
  },
  scannerRoot: { flex: 1, backgroundColor: "#000000" },
  scannerOverlay: {
    flex: 1,
    justifyContent: "space-between",
    paddingTop: 52,
    paddingBottom: 48,
    paddingHorizontal: 20,
    backgroundColor: "rgba(0, 0, 0, 0.25)",
  },
  scannerTopBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  scannerIconBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "rgba(15, 23, 42, 0.6)",
    alignItems: "center",
    justifyContent: "center",
  },
  scannerIconBtnOn: { backgroundColor: "#0F8A43" },
  scannerTitle: { color: "#FFFFFF", fontSize: 16, fontWeight: "800" },
  scannerFrameWrap: { alignItems: "center", justifyContent: "center" },
  scannerFrame: { width: 248, height: 248, position: "relative" },
  corner: {
    position: "absolute",
    width: 34,
    height: 34,
    borderColor: "#22C55E",
  },
  cornerTL: {
    top: 0,
    left: 0,
    borderTopWidth: 4,
    borderLeftWidth: 4,
    borderTopLeftRadius: 10,
  },
  cornerTR: {
    top: 0,
    right: 0,
    borderTopWidth: 4,
    borderRightWidth: 4,
    borderTopRightRadius: 10,
  },
  cornerBL: {
    bottom: 0,
    left: 0,
    borderBottomWidth: 4,
    borderLeftWidth: 4,
    borderBottomLeftRadius: 10,
  },
  cornerBR: {
    bottom: 0,
    right: 0,
    borderBottomWidth: 4,
    borderRightWidth: 4,
    borderBottomRightRadius: 10,
  },
  scannerHint: {
    color: "#FFFFFF",
    fontSize: 13.5,
    fontWeight: "600",
    textAlign: "center",
    backgroundColor: "rgba(15, 23, 42, 0.55)",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    overflow: "hidden",
  },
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
