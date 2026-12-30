import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { QrCode } from "@/components/ui/qr-code";
import {
  cancelHoldBookingApi,
  getBookingByIdApi,
  initiateBookingPaymentApi,
  mockConfirmPaymentApi,
} from "@/features/bookings/bookings.api";
import { getApiErrorMessage } from "@/services/api";
import { useAuthStore } from "@/store/auth.store";
import type {
  BookingStatus,
  PaymentInstructions,
  PaymentItem,
  PaymentProvider,
} from "@/types/api";
import {
  formatCountdown,
  formatVnDate,
  formatVnDateTime,
  formatVnTime,
  formatVnd,
  getDurationMinutes,
} from "@/utils/format";

const STATUS_META: Record<
  BookingStatus,
  { label: string; bg: string; color: string }
> = {
  HOLD: { label: "Đang giữ chỗ", bg: "#FEF3C7", color: "#92400E" },
  PENDING_CONFIRM: { label: "Chờ xác nhận", bg: "#FEF3C7", color: "#92400E" },
  CONFIRMED: { label: "Đã xác nhận", bg: "#DCFCE7", color: "#166534" },
  CHECKED_IN: { label: "Đã check-in", bg: "#DBEAFE", color: "#1E40AF" },
  COMPLETED: { label: "Hoàn thành", bg: "#E2E8F0", color: "#334155" },
  CANCELLED: { label: "Đã hủy", bg: "#FEE2E2", color: "#991B1B" },
  EXPIRED: { label: "Hết hạn", bg: "#F1F5F9", color: "#64748B" },
};

const PAYMENT_STATUS_LABEL: Record<string, string> = {
  PENDING: "Chờ thanh toán",
  SUCCEEDED: "Thành công",
  FAILED: "Thất bại",
  REFUNDED: "Đã hoàn tiền",
};

const DEMO_PROVIDERS: { label: string; value: PaymentProvider }[] = [
  { label: "VIETQR (demo)", value: "VIETQR" },
  { label: "MOCK", value: "MOCK" },
];

export default function BookingDetailScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();
  const user = useAuthStore((s) => s.user);
  const isOwnerRole = user?.role === "OWNER" || user?.role === "ADMIN";
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const bookingId = Array.isArray(params.id)
    ? (params.id[0] ?? "")
    : (params.id ?? "");

  const [selectedProvider, setSelectedProvider] =
    useState<PaymentProvider>("VIETQR");
  const [localPayment, setLocalPayment] = useState<PaymentItem | null>(null);
  const [instructions, setInstructions] = useState<PaymentInstructions | null>(
    null,
  );
  const [nowMs, setNowMs] = useState(() => Date.now());
  const expiredRefetchedRef = useRef(false);

  const {
    data: booking,
    isLoading,
    isRefetching,
    error,
    refetch,
  } = useQuery({
    queryKey: ["bookings", "detail", bookingId],
    queryFn: () => getBookingByIdApi(bookingId),
    enabled: Boolean(bookingId),
  });

  useEffect(() => {
    expiredRefetchedRef.current = false;
  }, [booking?.id, booking?.status, booking?.holdExpiresAt]);

  useEffect(() => {
    if (booking?.status !== "HOLD" || !booking.holdExpiresAt) return;
    const expiresMs = new Date(booking.holdExpiresAt).getTime();

    const timer = setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (current >= expiresMs && !expiredRefetchedRef.current) {
        expiredRefetchedRef.current = true;
        void queryClient.invalidateQueries({
          queryKey: ["bookings", "detail", bookingId],
        });
        void queryClient.invalidateQueries({ queryKey: ["bookings", "me"] });
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [booking?.status, booking?.holdExpiresAt, bookingId, queryClient]);

  const payMutation = useMutation({
    mutationFn: (provider: PaymentProvider) =>
      initiateBookingPaymentApi(bookingId, provider),
    onSuccess: (res) => {
      setLocalPayment(res.payment);
      setInstructions(res.paymentInstructions);
      void queryClient.invalidateQueries({
        queryKey: ["bookings", "detail", bookingId],
      });
    },
    onError: (err) => {
      Alert.alert(
        "Không tạo được giao dịch",
        getApiErrorMessage(err, "Vui lòng thử lại."),
      );
      void refetch();
    },
  });

  const confirmMutation = useMutation({
    mutationFn: ({
      paymentId,
      outcome,
    }: {
      paymentId: string;
      outcome: "SUCCEEDED" | "FAILED";
    }) => mockConfirmPaymentApi(paymentId, outcome),
    onSuccess: (res, vars) => {
      setLocalPayment(null);
      setInstructions(null);
      void queryClient.invalidateQueries({
        queryKey: ["bookings", "detail", bookingId],
      });
      void queryClient.invalidateQueries({ queryKey: ["bookings", "me"] });
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });

      if (vars.outcome === "SUCCEEDED" && res.booking.status === "CONFIRMED") {
        Alert.alert(
          "Thanh toán thành công",
          "Đơn đặt sân đã được xác nhận. Bạn có thể dùng mã check-in khi tới sân.",
        );
      } else if (vars.outcome === "FAILED") {
        Alert.alert(
          "Thanh toán thất bại (demo)",
          "Đơn vẫn đang giữ chỗ nếu chưa hết hạn. Bạn có thể tạo giao dịch mới để thanh toán lại.",
        );
      }
    },
    onError: (err) => {
      setLocalPayment(null);
      setInstructions(null);
      Alert.alert(
        "Xác nhận không thành công",
        getApiErrorMessage(err, "Giao dịch không thể hoàn tất."),
      );
      void refetch();
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
  });

  const cancelMutation = useMutation({
    mutationFn: () => cancelHoldBookingApi(bookingId),
    onSuccess: () => {
      setLocalPayment(null);
      setInstructions(null);
      void queryClient.invalidateQueries({
        queryKey: ["bookings", "detail", bookingId],
      });
      void queryClient.invalidateQueries({ queryKey: ["bookings", "me"] });
      void queryClient.invalidateQueries({
        queryKey: ["complexes", "availability"],
      });
    },
    onError: (err) => {
      Alert.alert(
        "Không hủy được đơn",
        getApiErrorMessage(err, "Vui lòng thử lại."),
      );
      void refetch();
    },
  });

  const pendingPayment = useMemo(() => {
    if (localPayment?.status === "PENDING") return localPayment;
    return booking?.payments?.find((p) => p.status === "PENDING") ?? null;
  }, [booking?.payments, localPayment]);

  const remainingMs =
    booking?.status === "HOLD" && booking.holdExpiresAt
      ? new Date(booking.holdExpiresAt).getTime() - nowMs
      : 0;
  const isHoldExpired = booking?.status === "HOLD" && remainingMs <= 0;

  function handleCancelHold() {
    Alert.alert(
      "Hủy giữ chỗ",
      "Sân sẽ được nhả lại ngay cho người khác đặt. Bạn chắc chắn muốn hủy?",
      [
        { text: "Không", style: "cancel" },
        {
          text: "Hủy giữ chỗ",
          style: "destructive",
          onPress: () => cancelMutation.mutate(),
        },
      ],
    );
  }

  return (
    <View style={styles.root}>
      <Stack.Screen
        options={{
          title: booking ? booking.bookingCode : "Chi tiết đơn đặt sân",
          headerBackTitle: "Quay lại",
          headerTintColor: "#0F8A43",
          headerTitleStyle: { color: "#14201A", fontWeight: "700" },
        }}
      />

      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#0F8A43" />
        </View>
      ) : error || !booking ? (
        <View style={styles.center}>
          <Text style={styles.errorText}>
            {getApiErrorMessage(error, "Không tìm thấy đơn đặt sân.")}
          </Text>
          <Pressable style={styles.primaryBtn} onPress={() => void refetch()}>
            <Text style={styles.primaryBtnText}>Thử lại</Text>
          </Pressable>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[
            styles.content,
            { paddingBottom: Math.max(insets.bottom, 24) + 12 },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={isRefetching}
              onRefresh={() => void refetch()}
              tintColor="#0F8A43"
            />
          }
        >
          <View style={styles.card}>
            <View style={styles.topRow}>
              <Text style={styles.codeLabel}>{booking.bookingCode}</Text>
              <View
                style={[
                  styles.statusBadge,
                  { backgroundColor: STATUS_META[booking.status].bg },
                ]}
              >
                <Text
                  style={[
                    styles.statusText,
                    { color: STATUS_META[booking.status].color },
                  ]}
                >
                  {STATUS_META[booking.status].label}
                </Text>
              </View>
            </View>

            <Pressable
              onPress={() =>
                router.push({
                  pathname: "/complex/[id]",
                  params: { id: booking.pitch.complex.id },
                })
              }
            >
              <Text style={styles.complexName}>
                {booking.pitch.complex.name} ›
              </Text>
            </Pressable>
            <Text style={styles.address}>
              {booking.pitch.complex.address}, {booking.pitch.complex.district}
            </Text>

            <View style={styles.divider} />

            <View style={styles.row}>
              <Text style={styles.label}>Sân</Text>
              <Text style={styles.value}>
                {booking.pitch.name} (Sân {booking.pitch.pitchType})
              </Text>
            </View>
            <View style={styles.row}>
              <Text style={styles.label}>Ngày đá</Text>
              <Text style={styles.value}>{formatVnDate(booking.startAt)}</Text>
            </View>
            <View style={styles.row}>
              <Text style={styles.label}>Khung giờ</Text>
              <Text style={styles.value}>
                {formatVnTime(booking.startAt)} – {formatVnTime(booking.endAt)}{" "}
                ({getDurationMinutes(booking.startAt, booking.endAt)} phút)
              </Text>
            </View>
            <View style={styles.row}>
              <Text style={styles.label}>Tổng tiền</Text>
              <Text style={[styles.value, styles.price]}>
                {formatVnd(booking.totalAmount)}
              </Text>
            </View>
            {booking.note ? (
              <View style={styles.noteBox}>
                <Text style={styles.noteLabel}>Ghi chú:</Text>
                <Text style={styles.noteText}>{booking.note}</Text>
              </View>
            ) : null}
          </View>

          {booking.slots && booking.slots.some((s) => s.isLinkedBlock) ? (
            <View style={styles.linkedCard}>
              <Text style={styles.linkedTitle}>Sân liên kết đã khóa kèm</Text>
              <Text style={styles.linkedBody}>
                {booking.slots
                  .filter((s) => s.isLinkedBlock)
                  .map((s) => s.pitch?.name ?? s.pitchId)
                  .join(", ")}
              </Text>
            </View>
          ) : null}

          {booking.status === "HOLD" && booking.userId === user?.id ? (
            <View style={styles.holdCard}>
              <View style={styles.countdownRow}>
                <Text style={styles.countdownLabel}>
                  {isHoldExpired
                    ? "Thời gian giữ chỗ đã hết"
                    : "Thời gian giữ chỗ còn lại"}
                </Text>
                <Text style={styles.countdownValue}>
                  {formatCountdown(remainingMs)}
                </Text>
              </View>

              {!isHoldExpired ? (
                pendingPayment ? (
                  <View style={styles.paymentBox}>
                    <Text style={styles.sectionTitle}>
                      Giao dịch chờ xác nhận ({pendingPayment.provider})
                    </Text>
                    <Text style={styles.paymentLine}>
                      Số tiền:{" "}
                      <Text style={styles.bold}>
                        {formatVnd(pendingPayment.amount)}
                      </Text>
                    </Text>
                    <Text style={styles.paymentLine}>
                      Nội dung CK:{" "}
                      <Text style={styles.bold}>
                        {instructions?.transferContent ?? booking.bookingCode}
                      </Text>
                    </Text>
                    {instructions?.qrPayload ? (
                      <View style={styles.payloadBox}>
                        <Text style={styles.payloadLabel}>
                          Payload VietQR (demo):
                        </Text>
                        <Text style={styles.payloadText} selectable>
                          {instructions.qrPayload}
                        </Text>
                      </View>
                    ) : null}

                    <Pressable
                      style={[
                        styles.primaryBtn,
                        confirmMutation.isPending && styles.disabledBtn,
                      ]}
                      disabled={confirmMutation.isPending}
                      onPress={() =>
                        confirmMutation.mutate({
                          paymentId: pendingPayment.id,
                          outcome: "SUCCEEDED",
                        })
                      }
                    >
                      {confirmMutation.isPending ? (
                        <ActivityIndicator color="#FFFFFF" />
                      ) : (
                        <Text style={styles.primaryBtnText}>
                          Xác nhận thanh toán thành công (Demo)
                        </Text>
                      )}
                    </Pressable>

                    <Pressable
                      style={[
                        styles.secondaryDangerBtn,
                        confirmMutation.isPending && styles.disabledBtn,
                      ]}
                      disabled={confirmMutation.isPending}
                      onPress={() =>
                        confirmMutation.mutate({
                          paymentId: pendingPayment.id,
                          outcome: "FAILED",
                        })
                      }
                    >
                      <Text style={styles.secondaryDangerText}>
                        Giả lập thanh toán thất bại
                      </Text>
                    </Pressable>
                  </View>
                ) : (
                  <View style={styles.paymentBox}>
                    <Text style={styles.sectionTitle}>
                      Chọn phương thức thanh toán
                    </Text>
                    <View style={styles.providerRow}>
                      {DEMO_PROVIDERS.map((p) => {
                        const active = p.value === selectedProvider;
                        return (
                          <Pressable
                            key={p.value}
                            style={[
                              styles.providerChip,
                              active && styles.providerChipActive,
                            ]}
                            onPress={() => setSelectedProvider(p.value)}
                          >
                            <Text
                              style={[
                                styles.providerText,
                                active && styles.providerTextActive,
                              ]}
                            >
                              {p.label}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>

                    <Pressable
                      style={[
                        styles.primaryBtn,
                        payMutation.isPending && styles.disabledBtn,
                      ]}
                      disabled={payMutation.isPending}
                      onPress={() => payMutation.mutate(selectedProvider)}
                    >
                      {payMutation.isPending ? (
                        <ActivityIndicator color="#FFFFFF" />
                      ) : (
                        <Text style={styles.primaryBtnText}>
                          Tạo giao dịch thanh toán
                        </Text>
                      )}
                    </Pressable>
                  </View>
                )
              ) : (
                <Pressable
                  style={styles.primaryBtn}
                  onPress={() =>
                    router.push({
                      pathname: "/complex/[id]",
                      params: { id: booking.pitch.complex.id },
                    })
                  }
                >
                  <Text style={styles.primaryBtnText}>
                    Chọn lại khung giờ khác
                  </Text>
                </Pressable>
              )}

              <Pressable
                style={[
                  styles.cancelHoldBtn,
                  cancelMutation.isPending && styles.disabledBtn,
                ]}
                disabled={cancelMutation.isPending}
                onPress={handleCancelHold}
              >
                <Text style={styles.cancelHoldText}>
                  {cancelMutation.isPending ? "Đang hủy..." : "Hủy giữ chỗ"}
                </Text>
              </Pressable>
            </View>
          ) : null}

          {booking.status === "CONFIRMED" || booking.status === "CHECKED_IN" ? (
            <View style={styles.passCard}>
              <Text style={styles.passTitle}>Thẻ Check-in sân bóng</Text>
              <Text style={styles.passHint}>
                Đưa mã QR hoặc mã đặt sân bên dưới cho chủ sân quét để
                check-in.
              </Text>
              <View style={styles.qrFrame}>
                <QrCode value={booking.qrToken} size={204} />
              </View>
              <View style={styles.codeBox}>
                <Text style={styles.codeBoxLabel}>MÃ ĐẶT SÂN</Text>
                <Text style={styles.codeBoxValue} selectable>
                  {booking.bookingCode}
                </Text>
              </View>
            </View>
          ) : null}

          {booking.payments && booking.payments.length > 0 ? (
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Lịch sử thanh toán</Text>
              {booking.payments.map((payment, idx) => (
                <View key={payment.id}>
                  {idx > 0 ? <View style={styles.divider} /> : null}
                  <View style={styles.paymentHistoryRow}>
                    <View style={styles.flex}>
                      <Text style={styles.paymentHistoryTitle}>
                        {payment.provider} ·{" "}
                        {PAYMENT_STATUS_LABEL[payment.status] ?? payment.status}
                      </Text>
                      <Text style={styles.paymentHistoryTime}>
                        {formatVnDateTime(payment.paidAt ?? payment.createdAt)}
                      </Text>
                    </View>
                    <Text style={styles.paymentHistoryAmount}>
                      {formatVnd(payment.amount)}
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          ) : null}

          <Pressable
            style={styles.allBookingsLink}
            onPress={() =>
              router.push((isOwnerRole ? "/owner-bookings" : "/bookings") as never)
            }
          >
            <Text style={styles.allBookingsText}>
              {isOwnerRole
                ? "Về danh sách đơn đặt của sân"
                : "Xem tất cả đơn đặt sân của tôi"}
            </Text>
          </Pressable>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F5F7F6" },
  flex: { flex: 1 },
  content: { padding: 16, gap: 14 },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 12,
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#DCE5DF",
    padding: 16,
    gap: 8,
  },
  topRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  codeLabel: { fontSize: 13, fontWeight: "700", color: "#64748B" },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  statusText: { fontSize: 12, fontWeight: "700" },
  complexName: { fontSize: 18, fontWeight: "800", color: "#0F8A43" },
  address: { fontSize: 13, color: "#475569", lineHeight: 19 },
  divider: { height: 1, backgroundColor: "#EEF2F0", marginVertical: 4 },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
  },
  label: { fontSize: 14, color: "#64748B" },
  value: {
    fontSize: 14,
    fontWeight: "600",
    color: "#14201A",
    flexShrink: 1,
    textAlign: "right",
  },
  price: { fontSize: 16, fontWeight: "800", color: "#0F8A43" },
  noteBox: {
    backgroundColor: "#F8FAFC",
    borderRadius: 8,
    padding: 10,
    gap: 2,
    marginTop: 4,
  },
  noteLabel: { fontSize: 12, fontWeight: "700", color: "#475569" },
  noteText: { fontSize: 13, color: "#14201A" },
  linkedCard: {
    backgroundColor: "#FFFBEB",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#FCD34D",
    padding: 12,
    gap: 2,
  },
  linkedTitle: { fontSize: 13, fontWeight: "700", color: "#92400E" },
  linkedBody: { fontSize: 13, color: "#78350F" },
  holdCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#FCD34D",
    padding: 16,
    gap: 12,
  },
  countdownRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: "#FFFBEB",
    borderRadius: 10,
    padding: 12,
  },
  countdownLabel: { fontSize: 13, fontWeight: "700", color: "#92400E" },
  countdownValue: {
    fontSize: 22,
    fontWeight: "800",
    color: "#B45309",
    fontVariant: ["tabular-nums"],
  },
  paymentBox: { gap: 10 },
  sectionTitle: { fontSize: 15, fontWeight: "700", color: "#14201A" },
  providerRow: { flexDirection: "row", gap: 8 },
  providerChip: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: "center",
  },
  providerChipActive: { backgroundColor: "#E6F5EC", borderColor: "#0F8A43" },
  providerText: { fontSize: 13, fontWeight: "700", color: "#475569" },
  providerTextActive: { color: "#0A6631" },
  paymentLine: { fontSize: 14, color: "#334155" },
  bold: { fontWeight: "800", color: "#14201A" },
  payloadBox: {
    backgroundColor: "#F8FAFC",
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 10,
    gap: 3,
  },
  payloadLabel: { fontSize: 11, fontWeight: "700", color: "#64748B" },
  payloadText: { fontSize: 12, color: "#0F172A", fontFamily: "monospace" },
  primaryBtn: {
    backgroundColor: "#0F8A43",
    borderRadius: 10,
    paddingVertical: 13,
    paddingHorizontal: 16,
    alignItems: "center",
  },
  primaryBtnText: { color: "#FFFFFF", fontSize: 14, fontWeight: "800" },
  secondaryDangerBtn: {
    borderWidth: 1,
    borderColor: "#FCA5A5",
    backgroundColor: "#FEF2F2",
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: "center",
  },
  secondaryDangerText: { color: "#B91C1C", fontSize: 14, fontWeight: "700" },
  cancelHoldBtn: {
    paddingVertical: 10,
    alignItems: "center",
  },
  cancelHoldText: { color: "#DC2626", fontSize: 14, fontWeight: "700" },
  disabledBtn: { opacity: 0.6 },
  passCard: {
    backgroundColor: "#14201A",
    borderRadius: 16,
    padding: 18,
    gap: 12,
  },
  passTitle: { fontSize: 17, fontWeight: "800", color: "#FFFFFF" },
  passHint: { fontSize: 12, color: "#CBD5E1", lineHeight: 18 },
  qrFrame: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 4,
  },
  codeBox: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    padding: 14,
    alignItems: "center",
    gap: 4,
  },
  codeBoxLabel: {
    fontSize: 11,
    fontWeight: "700",
    color: "#64748B",
    letterSpacing: 1,
  },
  codeBoxValue: {
    fontSize: 22,
    fontWeight: "800",
    color: "#0F8A43",
    fontFamily: "monospace",
    letterSpacing: 1,
  },
  paymentHistoryRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 6,
    gap: 10,
  },
  paymentHistoryTitle: { fontSize: 13, fontWeight: "700", color: "#14201A" },
  paymentHistoryTime: { fontSize: 12, color: "#64748B" },
  paymentHistoryAmount: { fontSize: 14, fontWeight: "800", color: "#0F8A43" },
  allBookingsLink: { alignItems: "center", paddingVertical: 8 },
  allBookingsText: { fontSize: 14, fontWeight: "700", color: "#0F8A43" },
  errorText: { fontSize: 14, color: "#DC2626", textAlign: "center" },
});
