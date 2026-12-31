import { Ionicons } from "@expo/vector-icons";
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
import {
  CollectPaymentModal,
  type CollectPaymentTarget,
} from "@/components/owner/collect-payment-modal";
import { QrCode } from "@/components/ui/qr-code";
import {
  cancelHoldBookingApi,
  getBookingByIdApi,
  getCheckInQrApi,
  initiateBookingPaymentApi,
  initiateRemainingPaymentApi,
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

const PAYMENT_PROVIDER_LABEL: Record<string, string> = {
  VIETQR: "VietQR",
  MOMO: "MoMo",
  VNPAY: "VNPay",
  CASH: "Tiền mặt",
  OTHER: "Khác",
  MOCK: "MOCK",
};

const QR_REFRESH_COOLDOWN_MS = 10_000;

const DEMO_PROVIDERS: { label: string; value: PaymentProvider }[] = [
  { label: "VietQR", value: "VIETQR" },
  { label: "MoMo", value: "MOMO" },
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
  const [qrRefreshCooldownUntil, setQrRefreshCooldownUntil] = useState(0);
  const [collectTarget, setCollectTarget] =
    useState<CollectPaymentTarget | null>(null);
  const expiredRefetchedRef = useRef(false);
  const lastRefreshedQrExpiryRef = useRef<string | null>(null);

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
      booking && booking.status !== "HOLD"
        ? initiateRemainingPaymentApi(
            bookingId,
            provider === "MOMO" ? "MOMO" : "VIETQR",
          )
        : initiateBookingPaymentApi(bookingId, provider),
    onSuccess: (res) => {
      setSelectedProvider(res.payment.provider);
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
      isRemaining,
    }: {
      paymentId: string;
      outcome: "SUCCEEDED" | "FAILED";
      isRemaining?: boolean;
    }) => mockConfirmPaymentApi(paymentId, outcome),
    onSuccess: (res, vars) => {
      setLocalPayment(null);
      setInstructions(null);
      void queryClient.invalidateQueries({
        queryKey: ["bookings", "detail", bookingId],
      });
      void queryClient.invalidateQueries({
        queryKey: ["bookings", "payment-instructions", bookingId],
      });
      void queryClient.invalidateQueries({ queryKey: ["owner", "bookings"] });
      void queryClient.invalidateQueries({ queryKey: ["bookings", "me"] });
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });

      if (vars.outcome === "SUCCEEDED") {
        if (vars.isRemaining) {
          Alert.alert(
            "Đã thanh toán phần còn lại",
            "Hệ thống đã tự động cập nhật cho chủ sân (hình thức và thời gian thanh toán).",
          );
        } else if (res.booking.status === "CONFIRMED") {
          Alert.alert(
            "Thanh toán thành công",
            "Đơn đặt sân đã được xác nhận. Bạn có thể dùng mã check-in khi tới sân.",
          );
        }
      } else if (vars.outcome === "FAILED") {
        Alert.alert(
          "Thanh toán thất bại (demo)",
          vars.isRemaining
            ? "Bạn có thể chọn lại VietQR hoặc MoMo để thanh toán phần còn lại."
            : "Đơn vẫn đang giữ chỗ nếu chưa hết hạn. Bạn có thể tạo giao dịch mới để thanh toán lại.",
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
    mutationFn: (reason?: string) => cancelHoldBookingApi(bookingId, reason),
    onSuccess: (updated) => {
      setLocalPayment(null);
      setInstructions(null);
      void queryClient.invalidateQueries({
        queryKey: ["bookings", "detail", bookingId],
      });
      void queryClient.invalidateQueries({
        queryKey: ["bookings", "payment-instructions", bookingId],
      });
      void queryClient.invalidateQueries({ queryKey: ["bookings", "me"] });
      void queryClient.invalidateQueries({ queryKey: ["owner", "bookings"] });
      void queryClient.invalidateQueries({ queryKey: ["matches"] });
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
      void queryClient.invalidateQueries({
        queryKey: ["complexes", "availability"],
      });
      if ((updated.refundAmount ?? 0) > 0) {
        Alert.alert(
          "Đã hủy đơn đặt sân",
          `Dự kiến hoàn ${updated.refundPercent ?? 0}% (${formatVnd(updated.refundAmount ?? 0)}). Yêu cầu đã chuyển sang trạng thái chờ Admin hoàn tiền.`,
        );
      } else if (updated.cancelledAt) {
        Alert.alert(
          "Đã hủy đơn đặt sân",
          "Khung giờ đã được mở trống lại.",
        );
      }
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

  const localMatchedInstructions =
    instructions &&
    pendingPayment &&
    instructions.provider === pendingPayment.provider
      ? instructions
      : null;

  const serverMatchedInstructions =
    booking?.pendingPaymentInstructions &&
    pendingPayment &&
    booking.pendingPaymentInstructions.provider === pendingPayment.provider
      ? booking.pendingPaymentInstructions
      : null;

  const hydrateInstructionsQuery = useQuery({
    queryKey: [
      "bookings",
      "payment-instructions",
      bookingId,
      pendingPayment?.id,
    ],
    queryFn: () =>
      (booking && booking.status !== "HOLD"
        ? initiateRemainingPaymentApi(
            bookingId,
            pendingPayment!.provider === "MOMO" ? "MOMO" : "VIETQR",
          )
        : initiateBookingPaymentApi(bookingId, pendingPayment!.provider)
      ).then((res) => res.paymentInstructions),
    enabled: Boolean(
      bookingId &&
        booking &&
        (booking.status === "HOLD" ||
          booking.status === "CONFIRMED" ||
          booking.status === "CHECKED_IN" ||
          booking.status === "COMPLETED") &&
        booking.userId === user?.id &&
        (pendingPayment?.provider === "VIETQR" ||
          pendingPayment?.provider === "MOMO") &&
        !localMatchedInstructions?.qrPayload &&
        !serverMatchedInstructions?.qrPayload,
    ),
    staleTime: 10_000,
    retry: 1,
  });

  const activeInstructions =
    localMatchedInstructions ??
    serverMatchedInstructions ??
    (hydrateInstructionsQuery.data?.provider === pendingPayment?.provider
      ? hydrateInstructionsQuery.data
      : null);

  const paidAmount = useMemo(() => {
    return (booking?.payments ?? [])
      .filter((p) => p.status === "SUCCEEDED")
      .reduce((sum, p) => sum + p.amount, 0);
  }, [booking?.payments]);

  const remainingAmount = useMemo(() => {
    if (!booking) return 0;
    return Math.max(0, booking.totalAmount - paidAmount);
  }, [booking, paidAmount]);

  const checkInQrQuery = useQuery({
    queryKey: ["bookings", "check-in-qr", bookingId],
    queryFn: () => getCheckInQrApi(bookingId),
    enabled: Boolean(
      bookingId &&
        booking?.status === "CONFIRMED" &&
        booking.userId === user?.id &&
        !booking.checkInQr,
    ),
    staleTime: 0,
    retry: 1,
  });

  const activeCheckInQr = checkInQrQuery.data ?? booking?.checkInQr ?? null;
  const checkInExpiresMs = activeCheckInQr
    ? new Date(activeCheckInQr.expiresAt).getTime()
    : 0;
  const checkInTotalMs =
    (activeCheckInQr?.refreshIntervalSeconds ?? 120) * 1000;
  const checkInRemainingMs =
    activeCheckInQr && checkInExpiresMs > 0
      ? Math.max(0, checkInExpiresMs - nowMs)
      : 0;
  const checkInProgress =
    checkInTotalMs > 0
      ? Math.min(1, Math.max(0, checkInRemainingMs / checkInTotalMs))
      : 0;
  const qrRefreshCooldownSec = Math.max(
    0,
    Math.ceil((qrRefreshCooldownUntil - nowMs) / 1000),
  );
  const isQrRefreshCoolingDown = qrRefreshCooldownSec > 0;

  useEffect(() => {
    if (booking?.status !== "CONFIRMED" || booking.userId !== user?.id) return;
    const expiryIso = activeCheckInQr?.expiresAt ?? null;
    const timer = setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (
        expiryIso &&
        current >= new Date(expiryIso).getTime() &&
        lastRefreshedQrExpiryRef.current !== expiryIso
      ) {
        lastRefreshedQrExpiryRef.current = expiryIso;
        void checkInQrQuery.refetch();
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [
    booking?.status,
    booking?.userId,
    user?.id,
    activeCheckInQr?.expiresAt,
    checkInQrQuery,
  ]);

  const remainingMs =
    booking?.status === "HOLD" && booking.holdExpiresAt
      ? new Date(booking.holdExpiresAt).getTime() - nowMs
      : 0;
  const isHoldExpired = booking?.status === "HOLD" && remainingMs <= 0;

  const isBeforeKickoff = booking
    ? new Date(booking.startAt).getTime() > nowMs
    : false;
  const canCancelConfirmed = Boolean(
    booking &&
      booking.status === "CONFIRMED" &&
      booking.source === "ONLINE" &&
      booking.userId === user?.id &&
      isBeforeKickoff,
  );
  const liveRefundPreview = useMemo(() => {
    if (!booking || !canCancelConfirmed) return null;
    const hoursBefore =
      (new Date(booking.startAt).getTime() - nowMs) / (60 * 60 * 1000);
    const refundPercent = hoursBefore >= 24 ? 100 : hoursBefore >= 8 ? 50 : 0;
    const refundAmount = Math.round((paidAmount * refundPercent) / 100);
    const tier =
      refundPercent === 100
        ? "FULL"
        : refundPercent === 50
          ? "PARTIAL"
          : "NONE";
    return { hoursBefore, refundPercent, refundAmount, tier };
  }, [booking, canCancelConfirmed, nowMs, paidAmount]);

  function handleCancelConfirmed() {
    if (!booking || !liveRefundPreview) return;
    const summary =
      liveRefundPreview.refundAmount > 0
        ? `Hoàn ${liveRefundPreview.refundPercent}% (${formatVnd(liveRefundPreview.refundAmount)}) — Admin sẽ xử lý hoàn tiền.`
        : "Hủy sát giờ (< 8 giờ trước giờ đá) nên sẽ MẤT TOÀN BỘ TIỀN CỌC đã trả.";
    Alert.alert(
      "Xác nhận hủy đơn đã đặt",
      `Bạn chắc chắn muốn hủy đơn ${booking.bookingCode}?\n\n${summary}\n\nNếu đơn có gắn kèo đấu, kèo cũng sẽ tự động hủy.`,
      [
        { text: "Không", style: "cancel" },
        {
          text: "Xác nhận hủy",
          style: "destructive",
          onPress: () => cancelMutation.mutate(undefined),
        },
      ],
    );
  }

  function handleCancelHold() {
    Alert.alert(
      "Hủy giữ chỗ",
      "Sân sẽ được nhả lại ngay cho người khác đặt. Bạn chắc chắn muốn hủy?",
      [
        { text: "Không", style: "cancel" },
        {
          text: "Hủy giữ chỗ",
          style: "destructive",
          onPress: () => cancelMutation.mutate(undefined),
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
            <View style={styles.row}>
              <Text style={styles.label}>Đã trả</Text>
              <Text style={[styles.value, styles.paidAmount]}>
                {formatVnd(paidAmount)}
              </Text>
            </View>
            <View style={styles.row}>
              <Text style={styles.label}>Còn lại</Text>
              <Text
                style={[
                  styles.value,
                  remainingAmount > 0
                    ? styles.remainingAmount
                    : styles.paidAmount,
                ]}
              >
                {formatVnd(remainingAmount)}
              </Text>
            </View>
            {isOwnerRole &&
            booking.source !== "OWNER_BLOCK" &&
            remainingAmount > 0 &&
            (booking.status === "CONFIRMED" ||
              booking.status === "CHECKED_IN" ||
              booking.status === "COMPLETED") ? (
              <Pressable
                style={styles.collectBalanceBtn}
                onPress={() =>
                  setCollectTarget({
                    id: booking.id,
                    bookingCode: booking.bookingCode,
                    customerName: booking.guestName ?? "Khách đặt sân",
                    totalAmount: booking.totalAmount,
                    paidAmount,
                    remainingAmount,
                  })
                }
              >
                <Text style={styles.collectBalanceBtnText}>
                  Xác nhận thu phần còn lại ({formatVnd(remainingAmount)})
                </Text>
              </Pressable>
            ) : null}
            {booking.note ? (
              <View style={styles.noteBox}>
                <Text style={styles.noteLabel}>Ghi chú:</Text>
                <Text style={styles.noteText}>{booking.note}</Text>
              </View>
            ) : null}
          </View>

          {booking.userId === user?.id &&
          booking.source !== "OWNER_BLOCK" &&
          remainingAmount > 0 &&
          (booking.status === "CONFIRMED" ||
            booking.status === "CHECKED_IN" ||
            booking.status === "COMPLETED") ? (
            <View style={styles.remainingCard}>
              <View style={styles.remainingHeader}>
                <Text style={styles.sectionTitle}>
                  Thanh toán phần còn lại
                </Text>
                <Text style={styles.remainingCardAmount}>
                  {formatVnd(remainingAmount)}
                </Text>
              </View>
              <Text style={styles.qrPaymentHint}>
                Trả qua VietQR hoặc MoMo để hệ thống tự cập nhật cho chủ sân
                (không cần chủ sân xác nhận).
              </Text>
              {pendingPayment &&
              (pendingPayment.provider === "VIETQR" ||
                pendingPayment.provider === "MOMO") ? (
                <View style={styles.paymentBox}>
                  <View style={styles.providerRow}>
                    {DEMO_PROVIDERS.map((p) => {
                      const active = p.value === pendingPayment.provider;
                      const isBusy =
                        payMutation.isPending || confirmMutation.isPending;
                      return (
                        <Pressable
                          key={p.value}
                          style={[
                            styles.providerChip,
                            active &&
                              (p.value === "MOMO"
                                ? styles.providerChipMomoActive
                                : styles.providerChipActive),
                            isBusy && styles.disabledBtn,
                          ]}
                          disabled={isBusy}
                          onPress={() => {
                            if (active) return;
                            setSelectedProvider(p.value);
                            payMutation.mutate(p.value);
                          }}
                        >
                          {payMutation.isPending &&
                          selectedProvider === p.value &&
                          !active ? (
                            <ActivityIndicator
                              size="small"
                              color={p.value === "MOMO" ? "#A50064" : "#0F8A43"}
                            />
                          ) : (
                            <Text
                              style={[
                                styles.providerText,
                                active &&
                                  (p.value === "MOMO"
                                    ? styles.providerTextMomoActive
                                    : styles.providerTextActive),
                              ]}
                            >
                              {p.label}
                            </Text>
                          )}
                        </Pressable>
                      );
                    })}
                  </View>
                  <Text style={styles.paymentLine}>
                    Nội dung CK:{" "}
                    <Text style={styles.bold}>
                      {activeInstructions?.transferContent ??
                        booking.bookingCode}
                    </Text>
                  </Text>
                  {activeInstructions?.qrPayload ? (
                    <View
                      style={[
                        styles.qrPaymentCard,
                        pendingPayment.provider === "MOMO" &&
                          styles.momoPaymentCard,
                      ]}
                    >
                      <Text
                        style={[
                          styles.qrPaymentBrand,
                          pendingPayment.provider === "MOMO" &&
                            styles.momoPaymentBrand,
                        ]}
                      >
                        {pendingPayment.provider === "MOMO"
                          ? "MoMo · Thanh toán phần còn lại"
                          : "VietQR · Thanh toán phần còn lại"}
                      </Text>
                      <View style={styles.paymentQrFrame}>
                        <QrCode
                          value={activeInstructions.qrPayload}
                          size={232}
                          color={
                            pendingPayment.provider === "MOMO"
                              ? "#A50064"
                              : "#000000"
                          }
                          accessibilityLabel={
                            pendingPayment.provider === "MOMO"
                              ? "Mã QR MoMo thanh toán phần còn lại"
                              : "Mã QR VietQR thanh toán phần còn lại"
                          }
                        />
                      </View>
                      {activeInstructions.bankName ||
                      activeInstructions.accountNo ? (
                        <View style={styles.bankMetaBox}>
                          {activeInstructions.bankName ? (
                            <Text style={styles.bankMetaLine}>
                              {pendingPayment.provider === "MOMO"
                                ? "Ví điện tử: "
                                : "Ngân hàng: "}
                              <Text style={styles.bold}>
                                {activeInstructions.bankName}
                              </Text>
                            </Text>
                          ) : null}
                          {activeInstructions.accountNo ? (
                            <Text style={styles.bankMetaLine}>
                              {pendingPayment.provider === "MOMO"
                                ? "SĐT MoMo: "
                                : "Số TK: "}
                              <Text style={styles.bold} selectable>
                                {activeInstructions.accountNo}
                              </Text>
                            </Text>
                          ) : null}
                          {activeInstructions.accountName ? (
                            <Text style={styles.bankMetaLine}>
                              {pendingPayment.provider === "MOMO"
                                ? "Tên ví: "
                                : "Chủ TK: "}
                              <Text style={styles.bold}>
                                {activeInstructions.accountName}
                              </Text>
                            </Text>
                          ) : null}
                        </View>
                      ) : null}
                      <Text style={styles.qrPaymentHint}>
                        Quét mã để xem trước thông tin chuyển khoản. Nút xác
                        nhận bên dưới chỉ để giả lập (Demo).
                      </Text>
                    </View>
                  ) : hydrateInstructionsQuery.isLoading ||
                    hydrateInstructionsQuery.isFetching ? (
                    <View style={styles.qrLoadingBox}>
                      <ActivityIndicator
                        color={
                          pendingPayment.provider === "MOMO"
                            ? "#A50064"
                            : "#0F8A43"
                        }
                      />
                      <Text style={styles.qrPaymentHint}>
                        Đang tạo mã QR thanh toán...
                      </Text>
                    </View>
                  ) : (
                    <View style={styles.qrLoadingBox}>
                      <Text style={styles.errorText}>
                        Không tải được mã QR thanh toán.
                      </Text>
                      <Pressable
                        style={styles.secondaryBtn}
                        onPress={() => {
                          void refetch();
                          void hydrateInstructionsQuery.refetch();
                        }}
                      >
                        <Text style={styles.secondaryBtnText}>
                          Tải lại mã QR
                        </Text>
                      </Pressable>
                    </View>
                  )}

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
                        isRemaining: true,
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
                        isRemaining: true,
                      })
                    }
                  >
                    <Text style={styles.secondaryDangerText}>
                      Giả lập thanh toán thất bại
                    </Text>
                  </Pressable>
                </View>
              ) : (
                <View style={styles.providerRow}>
                  {DEMO_PROVIDERS.map((p) => {
                    const isCreating =
                      payMutation.isPending && selectedProvider === p.value;
                    const isMomo = p.value === "MOMO";
                    return (
                      <Pressable
                        key={p.value}
                        style={[
                          styles.providerChip,
                          isMomo
                            ? styles.providerChipMomoActive
                            : styles.providerChipActive,
                          payMutation.isPending && styles.disabledBtn,
                        ]}
                        disabled={payMutation.isPending}
                        onPress={() => {
                          setSelectedProvider(p.value);
                          payMutation.mutate(p.value);
                        }}
                      >
                        {isCreating ? (
                          <ActivityIndicator
                            size="small"
                            color={isMomo ? "#A50064" : "#0F8A43"}
                          />
                        ) : (
                          <Text
                            style={[
                              styles.providerText,
                              isMomo
                                ? styles.providerTextMomoActive
                                : styles.providerTextActive,
                            ]}
                          >
                            {p.label}
                          </Text>
                        )}
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </View>
          ) : null}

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
                      Đổi phương thức thanh toán
                    </Text>
                    <View style={styles.providerRow}>
                      {DEMO_PROVIDERS.map((p) => {
                        const active = p.value === pendingPayment.provider;
                        const isBusy =
                          payMutation.isPending || confirmMutation.isPending;
                        return (
                          <Pressable
                            key={p.value}
                            style={[
                              styles.providerChip,
                              active &&
                                (p.value === "MOMO"
                                  ? styles.providerChipMomoActive
                                  : styles.providerChipActive),
                              isBusy && styles.disabledBtn,
                            ]}
                            disabled={isBusy}
                            onPress={() => {
                              if (active) return;
                              setSelectedProvider(p.value);
                              payMutation.mutate(p.value);
                            }}
                          >
                            {payMutation.isPending &&
                            selectedProvider === p.value &&
                            !active ? (
                              <ActivityIndicator
                                size="small"
                                color={
                                  p.value === "MOMO" ? "#A50064" : "#0F8A43"
                                }
                              />
                            ) : (
                              <Text
                                style={[
                                  styles.providerText,
                                  active &&
                                    (p.value === "MOMO"
                                      ? styles.providerTextMomoActive
                                      : styles.providerTextActive),
                                ]}
                              >
                                {p.label}
                              </Text>
                            )}
                          </Pressable>
                        );
                      })}
                    </View>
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
                        {activeInstructions?.transferContent ??
                          booking.bookingCode}
                      </Text>
                    </Text>
                    {pendingPayment.provider === "VIETQR" ||
                    pendingPayment.provider === "MOMO" ? (
                      activeInstructions?.qrPayload ? (
                        <View
                          style={[
                            styles.qrPaymentCard,
                            pendingPayment.provider === "MOMO" &&
                              styles.momoPaymentCard,
                          ]}
                        >
                          <Text
                            style={[
                              styles.qrPaymentBrand,
                              pendingPayment.provider === "MOMO" &&
                                styles.momoPaymentBrand,
                            ]}
                          >
                            {pendingPayment.provider === "MOMO"
                              ? "MoMo · Mã QR test"
                              : "VietQR · NAPAS 247"}
                          </Text>
                          <View style={styles.paymentQrFrame}>
                            <QrCode
                              value={activeInstructions.qrPayload}
                              size={232}
                              color={
                                pendingPayment.provider === "MOMO"
                                  ? "#A50064"
                                  : "#000000"
                              }
                              accessibilityLabel={
                                pendingPayment.provider === "MOMO"
                                  ? "Mã QR thanh toán MoMo test"
                                  : "Mã QR thanh toán VietQR"
                              }
                            />
                          </View>
                          {activeInstructions.bankName ||
                          activeInstructions.accountNo ? (
                            <View style={styles.bankMetaBox}>
                              {activeInstructions.bankName ? (
                                <Text style={styles.bankMetaLine}>
                                  {pendingPayment.provider === "MOMO"
                                    ? "Ví điện tử: "
                                    : "Ngân hàng: "}
                                  <Text style={styles.bold}>
                                    {activeInstructions.bankName}
                                  </Text>
                                </Text>
                              ) : null}
                              {activeInstructions.accountNo ? (
                                <Text style={styles.bankMetaLine}>
                                  {pendingPayment.provider === "MOMO"
                                    ? "SĐT MoMo: "
                                    : "Số TK: "}
                                  <Text style={styles.bold} selectable>
                                    {activeInstructions.accountNo}
                                  </Text>
                                </Text>
                              ) : null}
                              {activeInstructions.accountName ? (
                                <Text style={styles.bankMetaLine}>
                                  {pendingPayment.provider === "MOMO"
                                    ? "Tên ví: "
                                    : "Chủ TK: "}
                                  <Text style={styles.bold}>
                                    {activeInstructions.accountName}
                                  </Text>
                                </Text>
                              ) : null}
                            </View>
                          ) : null}
                          <Text style={styles.qrPaymentHint}>
                            {pendingPayment.provider === "MOMO"
                              ? "Quét mã bằng ứng dụng MoMo (dữ liệu ví demo). Nút xác nhận bên dưới chỉ để giả lập (Demo)."
                              : "Quét mã bằng app ngân hàng hỗ trợ VietQR. Nút xác nhận bên dưới chỉ để giả lập (Demo)."}
                          </Text>
                        </View>
                      ) : hydrateInstructionsQuery.isLoading ||
                        hydrateInstructionsQuery.isFetching ? (
                        <View style={styles.qrLoadingBox}>
                          <ActivityIndicator
                            color={
                              pendingPayment.provider === "MOMO"
                                ? "#A50064"
                                : "#0F8A43"
                            }
                          />
                          <Text style={styles.qrPaymentHint}>
                            Đang tạo mã QR thanh toán...
                          </Text>
                        </View>
                      ) : (
                        <View style={styles.qrLoadingBox}>
                          <Text style={styles.errorText}>
                            {hydrateInstructionsQuery.error
                              ? getApiErrorMessage(
                                  hydrateInstructionsQuery.error,
                                  "Không tải được mã QR thanh toán.",
                                )
                              : "Chưa nhận được mã QR từ server (hãy thử tải lại hoặc khởi động lại backend)."}
                          </Text>
                          <Pressable
                            style={styles.secondaryBtn}
                            onPress={() => {
                              void refetch();
                              void hydrateInstructionsQuery.refetch();
                            }}
                          >
                            <Text style={styles.secondaryBtnText}>
                              Tải lại mã QR
                            </Text>
                          </Pressable>
                        </View>
                      )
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
                    <Text style={styles.qrPaymentHint}>
                      Nhấn chọn VietQR hoặc MoMo để hiện mã QR thanh toán ngay.
                    </Text>
                    <View style={styles.providerRow}>
                      {DEMO_PROVIDERS.map((p) => {
                        const isCreating =
                          payMutation.isPending && selectedProvider === p.value;
                        const isMomo = p.value === "MOMO";
                        return (
                          <Pressable
                            key={p.value}
                            style={[
                              styles.providerChip,
                              isMomo && styles.providerChipMomoActive,
                              !isMomo && styles.providerChipActive,
                              payMutation.isPending && styles.disabledBtn,
                            ]}
                            disabled={payMutation.isPending}
                            onPress={() => {
                              setSelectedProvider(p.value);
                              payMutation.mutate(p.value);
                            }}
                          >
                            {isCreating ? (
                              <ActivityIndicator
                                size="small"
                                color={isMomo ? "#A50064" : "#0F8A43"}
                              />
                            ) : (
                              <Text
                                style={[
                                  styles.providerText,
                                  isMomo
                                    ? styles.providerTextMomoActive
                                    : styles.providerTextActive,
                                ]}
                              >
                                {p.label}
                              </Text>
                            )}
                          </Pressable>
                        );
                      })}
                    </View>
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
              <View style={styles.passHeaderRow}>
                <Text style={styles.passTitle}>Thẻ Check-in sân bóng</Text>
                {booking.status === "CHECKED_IN" ? (
                  <View style={styles.checkedInPill}>
                    <Ionicons
                      name="checkmark-circle"
                      size={14}
                      color="#86EFAC"
                    />
                    <Text style={styles.checkedInPillText}>Đã check-in</Text>
                  </View>
                ) : null}
              </View>
              <Text style={styles.passHint}>
                {booking.status === "CHECKED_IN"
                  ? "Đơn đặt sân này đã được chủ sân xác nhận check-in thành công."
                  : "Đưa mã QR hoặc mã đặt sân bên dưới cho chủ sân quét. Mã QR tự đổi mỗi 2 phút để chống chụp màn hình."}
              </Text>
              {booking.status === "CONFIRMED" &&
              booking.userId === user?.id ? (
                <>
                  <View style={styles.qrFrame}>
                    {activeCheckInQr?.qrPayload ? (
                      <QrCode
                        value={activeCheckInQr.qrPayload}
                        size={208}
                        accessibilityLabel="Mã QR check-in động"
                      />
                    ) : (
                      <View style={styles.passQrLoading}>
                        <ActivityIndicator color="#86EFAC" />
                        <Text style={styles.passHint}>
                          Đang tạo mã QR check-in...
                        </Text>
                      </View>
                    )}
                  </View>
                  {activeCheckInQr ? (
                    <View style={styles.qrRefreshBlock}>
                      <View style={styles.qrProgressTrack}>
                        <View
                          style={[
                            styles.qrProgressFill,
                            { width: `${Math.round(checkInProgress * 100)}%` },
                          ]}
                        />
                      </View>
                      <View style={styles.qrRefreshMetaRow}>
                        <Text style={styles.qrRefreshText}>
                          Tự làm mới sau{" "}
                          <Text style={styles.qrRefreshCountdown}>
                            {formatCountdown(checkInRemainingMs)}
                          </Text>
                        </Text>
                        <Pressable
                          style={[
                            styles.qrRefreshBtn,
                            (checkInQrQuery.isFetching ||
                              isQrRefreshCoolingDown) &&
                              styles.disabledBtn,
                          ]}
                          disabled={
                            checkInQrQuery.isFetching || isQrRefreshCoolingDown
                          }
                          onPress={() => {
                            const clickedAt = Date.now();
                            setNowMs(clickedAt);
                            setQrRefreshCooldownUntil(
                              clickedAt + QR_REFRESH_COOLDOWN_MS,
                            );
                            lastRefreshedQrExpiryRef.current = null;
                            void checkInQrQuery.refetch().then((res) => {
                              setNowMs(Date.now());
                              if (res.isError) {
                                setQrRefreshCooldownUntil(0);
                                Alert.alert(
                                  "Không làm mới được mã QR",
                                  getApiErrorMessage(
                                    res.error,
                                    "Vui lòng thử lại.",
                                  ),
                                );
                              }
                            });
                          }}
                        >
                          {checkInQrQuery.isFetching ? (
                            <ActivityIndicator size="small" color="#86EFAC" />
                          ) : (
                            <>
                              <Ionicons
                                name="refresh"
                                size={13}
                                color="#86EFAC"
                              />
                              <Text style={styles.qrRefreshBtnText}>
                                {isQrRefreshCoolingDown
                                  ? `Làm mới (${qrRefreshCooldownSec}s)`
                                  : "Làm mới"}
                              </Text>
                            </>
                          )}
                        </Pressable>
                      </View>
                    </View>
                  ) : null}
                </>
              ) : null}
              <View style={styles.codeBox}>
                <Text style={styles.codeBoxLabel}>MÃ ĐẶT SÂN</Text>
                <Text style={styles.codeBoxValue} selectable>
                  {booking.bookingCode}
                </Text>
              </View>
            </View>
          ) : null}

          {booking.status === "CANCELLED" &&
          (booking.refundStatus && booking.refundStatus !== "NONE"
            ? true
            : booking.source === "ONLINE" && booking.cancelledAt) ? (
            <View style={styles.refundCard}>
              <View style={styles.topRow}>
                <Text style={styles.sectionTitle}>Trạng thái hoàn cọc</Text>
                <View
                  style={[
                    styles.statusBadge,
                    booking.refundStatus === "COMPLETED"
                      ? { backgroundColor: "#DCFCE7" }
                      : booking.refundStatus === "PENDING"
                        ? { backgroundColor: "#FEF3C7" }
                        : booking.refundStatus === "REJECTED"
                          ? { backgroundColor: "#FEE2E2" }
                          : { backgroundColor: "#F1F5F9" },
                  ]}
                >
                  <Text
                    style={[
                      styles.statusText,
                      booking.refundStatus === "COMPLETED"
                        ? { color: "#166534" }
                        : booking.refundStatus === "PENDING"
                          ? { color: "#92400E" }
                          : booking.refundStatus === "REJECTED"
                            ? { color: "#991B1B" }
                            : { color: "#475569" },
                    ]}
                  >
                    {booking.refundStatus === "COMPLETED"
                      ? "Đã hoàn tiền"
                      : booking.refundStatus === "PENDING"
                        ? "Chờ Admin hoàn tiền"
                        : booking.refundStatus === "REJECTED"
                          ? "Từ chối hoàn tiền"
                          : "Mất cọc (0%)"}
                  </Text>
                </View>
              </View>
              <View style={styles.row}>
                <Text style={styles.label}>Mức hoàn tiền</Text>
                <Text
                  style={[
                    styles.value,
                    (booking.refundAmount ?? 0) > 0
                      ? styles.paidAmount
                      : styles.remainingAmount,
                  ]}
                >
                  {booking.refundPercent ?? 0}% ·{" "}
                  {formatVnd(booking.refundAmount ?? 0)}
                </Text>
              </View>
              {booking.cancelledAt ? (
                <View style={styles.row}>
                  <Text style={styles.label}>Thời gian hủy</Text>
                  <Text style={styles.value}>
                    {formatVnDateTime(booking.cancelledAt)}
                  </Text>
                </View>
              ) : null}
              {booking.refundedAt ? (
                <View style={styles.row}>
                  <Text style={styles.label}>Thời gian hoàn</Text>
                  <Text style={styles.value}>
                    {formatVnDateTime(booking.refundedAt)}
                  </Text>
                </View>
              ) : null}
              {booking.cancelReason ? (
                <Text style={styles.paymentHistoryNote}>
                  Ghi chú: {booking.cancelReason}
                </Text>
              ) : null}
            </View>
          ) : null}

          {canCancelConfirmed && liveRefundPreview ? (
            <View style={styles.policyCard}>
              <Text style={styles.sectionTitle}>Chính sách hủy & hoàn cọc</Text>
              <View
                style={[
                  styles.policyRow,
                  liveRefundPreview.tier === "FULL" && styles.policyRowActive,
                ]}
              >
                <Text style={styles.policyText}>Trước giờ đá ≥ 24 giờ</Text>
                <Text style={styles.policyRate}>Hoàn 100%</Text>
              </View>
              <View
                style={[
                  styles.policyRow,
                  liveRefundPreview.tier === "PARTIAL" &&
                    styles.policyRowActive,
                ]}
              >
                <Text style={styles.policyText}>Trước giờ đá 8 – 24 giờ</Text>
                <Text style={styles.policyRateWarn}>Hoàn 50%</Text>
              </View>
              <View
                style={[
                  styles.policyRow,
                  liveRefundPreview.tier === "NONE" && styles.policyRowDanger,
                ]}
              >
                <Text style={styles.policyText}>Sát giờ (&lt; 8 giờ)</Text>
                <Text style={styles.policyRateDanger}>Mất cọc (0%)</Text>
              </View>
              <Text style={styles.policyEstimate}>
                Hủy ngay bây giờ:{" "}
                <Text
                  style={
                    liveRefundPreview.refundAmount > 0
                      ? styles.paidAmount
                      : styles.remainingAmount
                  }
                >
                  {liveRefundPreview.refundAmount > 0
                    ? `Hoàn ${liveRefundPreview.refundPercent}% (${formatVnd(liveRefundPreview.refundAmount)})`
                    : "Không được hoàn cọc (0đ)"}
                </Text>
              </Text>
              <Pressable
                style={[
                  styles.secondaryDangerBtn,
                  cancelMutation.isPending && styles.disabledBtn,
                ]}
                disabled={cancelMutation.isPending}
                onPress={handleCancelConfirmed}
              >
                {cancelMutation.isPending ? (
                  <ActivityIndicator color="#B91C1C" />
                ) : (
                  <Text style={styles.secondaryDangerText}>
                    Hủy đơn đặt sân
                  </Text>
                )}
              </Pressable>
            </View>
          ) : null}

          {booking.payments && booking.payments.length > 0 ? (
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Lịch sử thanh toán</Text>
              {booking.payments.map((payment, idx) => {
                const rawNote =
                  typeof payment.rawPayload?.note === "string"
                    ? payment.rawPayload.note
                    : "";
                return (
                  <View key={payment.id}>
                    {idx > 0 ? <View style={styles.divider} /> : null}
                    <View style={styles.paymentHistoryRow}>
                      <View style={styles.flex}>
                        <Text style={styles.paymentHistoryTitle}>
                          {PAYMENT_PROVIDER_LABEL[payment.provider] ??
                            payment.provider}{" "}
                          ·{" "}
                          {PAYMENT_STATUS_LABEL[payment.status] ??
                            payment.status}
                        </Text>
                        <Text style={styles.paymentHistoryTime}>
                          {formatVnDateTime(payment.paidAt ?? payment.createdAt)}
                        </Text>
                        {rawNote ? (
                          <Text style={styles.paymentHistoryNote}>
                            Ghi chú: {rawNote}
                          </Text>
                        ) : null}
                      </View>
                      <Text style={styles.paymentHistoryAmount}>
                        {formatVnd(payment.amount)}
                      </Text>
                    </View>
                  </View>
                );
              })}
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

      <CollectPaymentModal
        visible={Boolean(collectTarget)}
        target={collectTarget}
        onClose={() => setCollectTarget(null)}
        onSuccess={() => {
          void queryClient.invalidateQueries({
            queryKey: ["bookings", "detail", bookingId],
          });
          void queryClient.invalidateQueries({ queryKey: ["owner", "bookings"] });
          void queryClient.invalidateQueries({ queryKey: ["bookings", "me"] });
        }}
      />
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
  paidAmount: { fontSize: 15, fontWeight: "700", color: "#0F8A43" },
  remainingAmount: { fontSize: 16, fontWeight: "800", color: "#DC2626" },
  collectBalanceBtn: {
    marginTop: 4,
    backgroundColor: "#DC2626",
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: "center",
  },
  collectBalanceBtnText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "800",
  },
  remainingCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#FCA5A5",
    padding: 16,
    gap: 10,
  },
  remainingHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  remainingCardAmount: {
    fontSize: 17,
    fontWeight: "900",
    color: "#DC2626",
  },
  paymentHistoryNote: {
    fontSize: 12,
    color: "#475569",
    fontStyle: "italic",
    marginTop: 2,
  },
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
  providerChipMomoActive: { backgroundColor: "#FDF2F8", borderColor: "#A50064" },
  providerText: { fontSize: 13, fontWeight: "700", color: "#475569" },
  providerTextActive: { color: "#0A6631" },
  providerTextMomoActive: { color: "#A50064" },
  paymentLine: { fontSize: 14, color: "#334155" },
  bold: { fontWeight: "800", color: "#14201A" },
  qrPaymentCard: {
    alignItems: "center",
    backgroundColor: "#F8FAFC",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#DCE5DF",
    padding: 14,
    gap: 10,
  },
  momoPaymentCard: {
    backgroundColor: "#FDF2F8",
    borderColor: "#F9A8D4",
  },
  qrPaymentBrand: {
    fontSize: 13,
    fontWeight: "900",
    color: "#0F8A43",
    letterSpacing: 0.6,
  },
  momoPaymentBrand: {
    color: "#A50064",
  },
  paymentQrFrame: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 8,
  },
  bankMetaBox: {
    width: "100%",
    backgroundColor: "#FFFFFF",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 10,
    gap: 4,
  },
  bankMetaLine: { fontSize: 13, color: "#334155" },
  qrPaymentHint: {
    fontSize: 12,
    color: "#64748B",
    textAlign: "center",
    lineHeight: 17,
  },
  qrLoadingBox: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 16,
    gap: 10,
  },
  secondaryBtn: {
    borderWidth: 1,
    borderColor: "#0F8A43",
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 9,
    backgroundColor: "#FFFFFF",
  },
  secondaryBtnText: { color: "#0F8A43", fontSize: 13, fontWeight: "700" },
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
  passHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  passTitle: { fontSize: 17, fontWeight: "800", color: "#FFFFFF" },
  checkedInPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(34, 197, 94, 0.2)",
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  checkedInPillText: {
    fontSize: 11,
    fontWeight: "800",
    color: "#86EFAC",
  },
  passHint: { fontSize: 12, color: "#CBD5E1", lineHeight: 18 },
  qrFrame: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 4,
  },
  passQrLoading: {
    width: 208,
    height: 208,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  qrRefreshBlock: { gap: 8 },
  qrProgressTrack: {
    height: 4,
    backgroundColor: "rgba(255, 255, 255, 0.16)",
    borderRadius: 999,
    overflow: "hidden",
  },
  qrProgressFill: {
    height: "100%",
    backgroundColor: "#22C55E",
    borderRadius: 999,
  },
  qrRefreshMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  qrRefreshText: {
    fontSize: 12,
    color: "#CBD5E1",
    fontWeight: "600",
  },
  qrRefreshCountdown: {
    color: "#86EFAC",
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  qrRefreshBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(134, 239, 172, 0.45)",
    backgroundColor: "rgba(34, 197, 94, 0.12)",
  },
  qrRefreshBtnText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#86EFAC",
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
  refundCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#DCE5DF",
    padding: 16,
    gap: 8,
  },
  policyCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#DCE5DF",
    padding: 16,
    gap: 8,
  },
  policyRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  policyRowActive: {
    backgroundColor: "#F0FDF4",
    borderColor: "#86EFAC",
  },
  policyRowDanger: {
    backgroundColor: "#FEF2F2",
    borderColor: "#FCA5A5",
  },
  policyText: { fontSize: 13, fontWeight: "600", color: "#334155" },
  policyRate: { fontSize: 13, fontWeight: "800", color: "#0F8A43" },
  policyRateWarn: { fontSize: 13, fontWeight: "800", color: "#B45309" },
  policyRateDanger: { fontSize: 13, fontWeight: "800", color: "#DC2626" },
  policyEstimate: { fontSize: 13, color: "#475569", marginTop: 2 },
  allBookingsLink: { alignItems: "center", paddingVertical: 8 },
  allBookingsText: { fontSize: 14, fontWeight: "700", color: "#0F8A43" },
  errorText: { fontSize: 14, color: "#DC2626", textAlign: "center" },
});
