import { Ionicons } from "@expo/vector-icons";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { collectOwnerPaymentApi } from "@/features/owner/owner.api";
import { getApiErrorMessage } from "@/services/api";
import type {
  CollectOwnerPaymentResponse,
  CollectPaymentMethod,
} from "@/types/api";
import { formatVnd } from "@/utils/format";

export interface CollectPaymentTarget {
  id: string;
  bookingCode: string;
  customerName: string;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
}

interface CollectPaymentModalProps {
  visible: boolean;
  target: CollectPaymentTarget | null;
  onClose: () => void;
  onSuccess: (res: CollectOwnerPaymentResponse) => void;
}

const METHODS: { value: CollectPaymentMethod; label: string; icon: "cash-outline" | "ellipsis-horizontal-circle-outline"; color: string; bg: string }[] = [
  { value: "CASH", label: "Tiền mặt", icon: "cash-outline", color: "#0F8A43", bg: "#E6F5EC" },
  { value: "OTHER", label: "Khác", icon: "ellipsis-horizontal-circle-outline", color: "#4F46E5", bg: "#EEF2FF" },
];

export function CollectPaymentModal({
  visible,
  target,
  onClose,
  onSuccess,
}: CollectPaymentModalProps) {
  return (
    <Modal
      visible={visible && Boolean(target)}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      {target ? (
        <CollectPaymentForm
          key={`${target.id}-${target.remainingAmount}`}
          target={target}
          onClose={onClose}
          onSuccess={onSuccess}
        />
      ) : null}
    </Modal>
  );
}

function CollectPaymentForm({
  target,
  onClose,
  onSuccess,
}: {
  target: CollectPaymentTarget;
  onClose: () => void;
  onSuccess: (res: CollectOwnerPaymentResponse) => void;
}) {
  const [method, setMethod] = useState<CollectPaymentMethod>("CASH");
  const [note, setNote] = useState("");

  const amount = target.remainingAmount;
  const isValid = amount > 0;

  const mutation = useMutation({
    mutationFn: () =>
      collectOwnerPaymentApi(target.id, {
        amount,
        method,
        ...(note.trim() ? { note: note.trim() } : {}),
      }),
    onSuccess: (res) => {
      onSuccess(res);
      onClose();
    },
    onError: (err) => {
      Alert.alert(
        "Không thể ghi nhận thu tiền",
        getApiErrorMessage(err, "Vui lòng thử lại."),
      );
    },
  });

  const activeMethod = METHODS.find((m) => m.value === method) ?? METHODS[0];

  return (
    <KeyboardAvoidingView
      style={styles.backdrop}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
      <View style={styles.sheet}>
        <View style={styles.header}>
          <View style={styles.headerCopy}>
            <Text style={styles.title}>Thu phần còn lại</Text>
            <Text style={styles.subtitle} numberOfLines={1}>
              {target.bookingCode} · {target.customerName}
            </Text>
          </View>
          <Pressable style={styles.closeBtn} onPress={onClose}>
            <Ionicons name="close" size={20} color="#475569" />
          </Pressable>
        </View>

        <View style={styles.summaryBox}>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Tổng tiền</Text>
            <Text style={styles.summaryValue}>
              {formatVnd(target.totalAmount)}
            </Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Đã trả</Text>
            <Text style={[styles.summaryValue, styles.paidColor]}>
              {formatVnd(target.paidAmount)}
            </Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Còn lại (thu đủ 1 lần)</Text>
            <Text style={[styles.summaryValue, styles.remainingColor]}>
              {formatVnd(target.remainingAmount)}
            </Text>
          </View>
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>Phương thức thu</Text>
          <View style={styles.methodRow}>
            {METHODS.map((item) => {
              const active = item.value === method;
              return (
                <Pressable
                  key={item.value}
                  style={[
                    styles.methodChip,
                    active && {
                      backgroundColor: item.bg,
                      borderColor: item.color,
                    },
                  ]}
                  onPress={() => setMethod(item.value)}
                >
                  <Ionicons
                    name={item.icon}
                    size={16}
                    color={active ? item.color : "#64748B"}
                  />
                  <Text
                    style={[
                      styles.methodText,
                      active && { color: item.color, fontWeight: "800" },
                    ]}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {method === "OTHER" ? (
            <Text style={styles.hint}>
              Dùng cho hình thức thu ngoài hệ thống (chuyển khoản tay, ví khác...).
              Nếu khách trả qua VietQR/MoMo trên app, hệ thống sẽ tự cập nhật.
            </Text>
          ) : null}
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>Ghi chú (không bắt buộc)</Text>
          <TextInput
            style={styles.input}
            value={note}
            onChangeText={setNote}
            placeholder={
              method === "OTHER"
                ? "VD: Chuyển khoản ngoài, ZaloPay..."
                : "VD: Khách trả tiền mặt tại quầy"
            }
            placeholderTextColor="#94A3B8"
          />
        </View>

        <SlideToConfirm
          label={`Trượt để xác nhận thu đủ ${formatVnd(amount)}`}
          color={activeMethod.color}
          bgColor={activeMethod.bg}
          disabled={!isValid || mutation.isPending}
          loading={mutation.isPending}
          resetKey={`${method}-${amount}-${mutation.isError ? mutation.failureCount : 0}`}
          onConfirm={() => mutation.mutate()}
        />
        <Text style={styles.slideHint}>
          Kéo thanh trượt hết sang phải để xác nhận đã nhận tiền
        </Text>
      </View>
    </KeyboardAvoidingView>
  );
}

const SLIDER_HEIGHT = 54;
const THUMB_SIZE = 46;
const SLIDER_PAD = 4;
const CONFIRM_THRESHOLD = 0.85;

function SlideToConfirm({
  label,
  color,
  bgColor,
  disabled,
  loading,
  resetKey,
  onConfirm,
}: {
  label: string;
  color: string;
  bgColor: string;
  disabled: boolean;
  loading: boolean;
  resetKey: string;
  onConfirm: () => void;
}) {
  const [trackWidth, setTrackWidth] = useState(0);
  const [translateX] = useState(() => new Animated.Value(0));
  const [thumbScale] = useState(() => new Animated.Value(1));
  const [nudgeX] = useState(() => new Animated.Value(0));
  const [shimmerProgress] = useState(() => new Animated.Value(0));
  const [chevron1Opacity] = useState(() => new Animated.Value(0.45));
  const [chevron2Opacity] = useState(() => new Animated.Value(1));
  const [isConfirmed, setIsConfirmed] = useState(false);
  const maxSlideRef = useRef(0);
  const disabledRef = useRef(disabled);
  const onConfirmRef = useRef(onConfirm);
  const confirmedRef = useRef(false);
  const lastResetKeyRef = useRef(resetKey);

  useEffect(() => {
    maxSlideRef.current = Math.max(0, trackWidth - THUMB_SIZE - SLIDER_PAD * 2);
  }, [trackWidth]);

  useEffect(() => {
    disabledRef.current = disabled;
  }, [disabled]);

  useEffect(() => {
    onConfirmRef.current = onConfirm;
  }, [onConfirm]);

  useEffect(() => {
    if (disabled || loading || isConfirmed) {
      nudgeX.setValue(0);
      shimmerProgress.setValue(0);
      chevron1Opacity.setValue(0.6);
      chevron2Opacity.setValue(1);
      return;
    }

    const shimmerLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(shimmerProgress, {
          toValue: 1,
          duration: 1800,
          useNativeDriver: true,
        }),
        Animated.delay(500),
        Animated.timing(shimmerProgress, {
          toValue: 0,
          duration: 0,
          useNativeDriver: true,
        }),
      ]),
    );
    shimmerLoop.start();

    const nudgeLoop = Animated.loop(
      Animated.sequence([
        Animated.parallel([
          Animated.timing(nudgeX, {
            toValue: 5,
            duration: 650,
            useNativeDriver: true,
          }),
          Animated.timing(chevron1Opacity, {
            toValue: 1,
            duration: 450,
            useNativeDriver: true,
          }),
          Animated.timing(chevron2Opacity, {
            toValue: 0.45,
            duration: 450,
            useNativeDriver: true,
          }),
        ]),
        Animated.parallel([
          Animated.timing(nudgeX, {
            toValue: 0,
            duration: 650,
            useNativeDriver: true,
          }),
          Animated.timing(chevron1Opacity, {
            toValue: 0.45,
            duration: 450,
            useNativeDriver: true,
          }),
          Animated.timing(chevron2Opacity, {
            toValue: 1,
            duration: 450,
            useNativeDriver: true,
          }),
        ]),
        Animated.delay(350),
      ]),
    );
    nudgeLoop.start();
    return () => {
      nudgeLoop.stop();
      shimmerLoop.stop();
    };
  }, [
    disabled,
    loading,
    isConfirmed,
    nudgeX,
    shimmerProgress,
    chevron1Opacity,
    chevron2Opacity,
  ]);

  useEffect(() => {
    if (lastResetKeyRef.current !== resetKey) {
      lastResetKeyRef.current = resetKey;
      confirmedRef.current = false;
      setIsConfirmed(false);
      Animated.spring(translateX, {
        toValue: 0,
        useNativeDriver: false,
        bounciness: 4,
      }).start();
      Animated.spring(thumbScale, {
        toValue: 1,
        useNativeDriver: false,
        bounciness: 4,
      }).start();
    }
  }, [resetKey, translateX, thumbScale]);

  const [panHandlers, setPanHandlers] = useState<
    ReturnType<typeof PanResponder.create>["panHandlers"] | null
  >(null);

  useEffect(() => {
    const responder = PanResponder.create({
      onStartShouldSetPanResponder: () =>
        !disabledRef.current &&
        !confirmedRef.current &&
        maxSlideRef.current > 0,
      onMoveShouldSetPanResponder: (_, gs) =>
        !disabledRef.current &&
        !confirmedRef.current &&
        maxSlideRef.current > 0 &&
        Math.abs(gs.dx) > 4 &&
        Math.abs(gs.dx) > Math.abs(gs.dy),
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        if (disabledRef.current || confirmedRef.current) return;
        Animated.spring(thumbScale, {
          toValue: 1.09,
          useNativeDriver: false,
          speed: 24,
          bounciness: 6,
        }).start();
      },
      onPanResponderMove: (_, gs) => {
        if (disabledRef.current || confirmedRef.current) return;
        const clamped = Math.max(0, Math.min(maxSlideRef.current, gs.dx));
        translateX.setValue(clamped);
      },
      onPanResponderRelease: (_, gs) => {
        if (disabledRef.current || confirmedRef.current) return;
        const max = maxSlideRef.current;
        if (max > 0 && gs.dx >= max * CONFIRM_THRESHOLD) {
          confirmedRef.current = true;
          setIsConfirmed(true);
          Animated.parallel([
            Animated.timing(translateX, {
              toValue: max,
              duration: 130,
              useNativeDriver: false,
            }),
            Animated.sequence([
              Animated.spring(thumbScale, {
                toValue: 1.14,
                useNativeDriver: false,
                speed: 30,
                bounciness: 8,
              }),
              Animated.spring(thumbScale, {
                toValue: 1,
                useNativeDriver: false,
                speed: 20,
                bounciness: 6,
              }),
            ]),
          ]).start(() => {
            onConfirmRef.current();
          });
        } else {
          Animated.parallel([
            Animated.spring(translateX, {
              toValue: 0,
              useNativeDriver: false,
              bounciness: 6,
            }),
            Animated.spring(thumbScale, {
              toValue: 1,
              useNativeDriver: false,
              speed: 24,
              bounciness: 6,
            }),
          ]).start();
        }
      },
      onPanResponderTerminate: () => {
        if (confirmedRef.current) return;
        Animated.parallel([
          Animated.spring(translateX, {
            toValue: 0,
            useNativeDriver: false,
            bounciness: 5,
          }),
          Animated.spring(thumbScale, {
            toValue: 1,
            useNativeDriver: false,
            speed: 24,
            bounciness: 6,
          }),
        ]).start();
      },
    });
    setPanHandlers(responder.panHandlers);
  }, [translateX, thumbScale]);

  const maxSlide = Math.max(1, trackWidth - THUMB_SIZE - SLIDER_PAD * 2);
  const fillWidth = Animated.add(translateX, THUMB_SIZE + SLIDER_PAD * 2);
  const labelOpacity = translateX.interpolate({
    inputRange: [0, maxSlide * 0.55],
    outputRange: [1, 0],
    extrapolate: "clamp",
  });
  const labelShiftX = translateX.interpolate({
    inputRange: [0, maxSlide * 0.6],
    outputRange: [0, 14],
    extrapolate: "clamp",
  });
  const shimmerTranslateX = shimmerProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [-90, Math.max(trackWidth, 260) + 90],
  });
  const shimmerOpacity = shimmerProgress.interpolate({
    inputRange: [0, 0.15, 0.85, 1],
    outputRange: [0, 0.55, 0.55, 0],
  });

  return (
    <View
      style={[
        styles.sliderTrack,
        { backgroundColor: bgColor, borderColor: color },
        disabled && styles.disabled,
      ]}
      onLayout={(e) => setTrackWidth(e.nativeEvent.layout.width)}
    >
      {!disabled && !loading && !isConfirmed ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.sliderShimmer,
            {
              opacity: shimmerOpacity,
              transform: [
                { translateX: shimmerTranslateX },
                { skewX: "-18deg" },
              ],
            },
          ]}
        >
          <View style={styles.sliderShimmerCore} />
          <View style={styles.sliderShimmerThin} />
        </Animated.View>
      ) : null}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.sliderFill,
          { backgroundColor: color, width: fillWidth },
        ]}
      />
      <Animated.View
        pointerEvents="none"
        style={[
          styles.sliderLabelWrap,
          { opacity: labelOpacity, transform: [{ translateX: labelShiftX }] },
        ]}
      >
        <Text
          style={[styles.sliderLabel, { color }]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.85}
        >
          {label}
        </Text>
      </Animated.View>
      <Animated.View
        style={[
          styles.sliderThumb,
          {
            transform: [{ translateX }, { scale: thumbScale }],
          },
        ]}
        {...(panHandlers ?? {})}
      >
        {loading ? (
          <ActivityIndicator size="small" color={color} />
        ) : isConfirmed ? (
          <Ionicons name="checkmark" size={22} color={color} />
        ) : (
          <Animated.View
            style={[
              styles.chevronPair,
              { transform: [{ translateX: nudgeX }] },
            ]}
          >
            <Animated.View style={{ opacity: chevron1Opacity }}>
              <Ionicons name="chevron-forward" size={18} color={color} />
            </Animated.View>
            <Animated.View
              style={[styles.secondChevron, { opacity: chevron2Opacity }]}
            >
              <Ionicons name="chevron-forward" size={18} color={color} />
            </Animated.View>
          </Animated.View>
        )}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.45)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 18,
    paddingBottom: 28,
    gap: 14,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  headerCopy: { flex: 1, gap: 2 },
  title: { fontSize: 18, fontWeight: "900", color: "#14201A" },
  subtitle: { fontSize: 13, color: "#64748B", fontWeight: "600" },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#F1F5F9",
    alignItems: "center",
    justifyContent: "center",
  },
  summaryBox: {
    backgroundColor: "#F8FAFC",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 12,
    gap: 6,
  },
  summaryRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  summaryLabel: { fontSize: 13, color: "#64748B" },
  summaryValue: { fontSize: 14, fontWeight: "800", color: "#14201A" },
  paidColor: { color: "#0F8A43" },
  remainingColor: { color: "#DC2626", fontSize: 16 },
  field: { gap: 6 },
  labelRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  label: { fontSize: 13, fontWeight: "700", color: "#334155" },
  fillFull: { fontSize: 12, fontWeight: "800", color: "#0F8A43" },
  methodRow: { flexDirection: "row", gap: 8 },
  methodChip: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 10,
    paddingVertical: 10,
    backgroundColor: "#FFFFFF",
  },
  methodText: { fontSize: 12.5, fontWeight: "700", color: "#475569" },
  hint: { fontSize: 12, color: "#64748B" },
  input: {
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 15,
    fontWeight: "700",
    color: "#14201A",
    backgroundColor: "#FFFFFF",
  },
  inputError: { borderColor: "#DC2626" },
  errorText: { fontSize: 12, color: "#DC2626", fontWeight: "600" },
  sliderTrack: {
    height: SLIDER_HEIGHT,
    borderRadius: SLIDER_HEIGHT / 2,
    borderWidth: 1.5,
    justifyContent: "center",
    padding: SLIDER_PAD,
    overflow: "hidden",
    marginTop: 4,
    position: "relative",
  },
  sliderShimmer: {
    position: "absolute",
    top: -6,
    bottom: -6,
    left: 0,
    width: 68,
    flexDirection: "row",
    alignItems: "stretch",
    gap: 6,
  },
  sliderShimmerCore: {
    width: 34,
    backgroundColor: "rgba(255, 255, 255, 0.75)",
  },
  sliderShimmerThin: {
    width: 10,
    backgroundColor: "rgba(255, 255, 255, 0.45)",
  },
  sliderFill: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    borderRadius: SLIDER_HEIGHT / 2,
    opacity: 0.22,
  },
  sliderLabelWrap: {
    ...StyleSheet.absoluteFill,
    justifyContent: "center",
    alignItems: "center",
    paddingLeft: THUMB_SIZE + 12,
    paddingRight: 16,
  },
  sliderLabel: {
    fontSize: 13.5,
    fontWeight: "800",
  },
  sliderThumb: {
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: THUMB_SIZE / 2,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.18,
    shadowRadius: 4,
    elevation: 4,
  },
  chevronPair: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  secondChevron: {
    marginLeft: -10,
  },
  slideHint: {
    fontSize: 11.5,
    color: "#64748B",
    textAlign: "center",
    marginTop: -6,
  },
  disabled: { opacity: 0.5 },
});
