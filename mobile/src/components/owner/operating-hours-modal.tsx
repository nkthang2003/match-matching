import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { updateOwnerComplexApi } from "@/features/owner/owner.api";
import { getApiErrorMessage } from "@/services/api";
import type { OwnerComplex } from "@/types/api";

function parseTimeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

function formatMinutes(minutes: number): string {
  const h = String(Math.floor(minutes / 60)).padStart(2, "0");
  const m = String(minutes % 60).padStart(2, "0");
  return `${h}:${m}`;
}

const OPEN_OPTIONS: string[] = [];
for (let m = 4 * 60; m <= 20 * 60; m += 30) {
  OPEN_OPTIONS.push(formatMinutes(m));
}

const CLOSE_OPTIONS: string[] = [];
for (let m = 10 * 60; m <= 24 * 60; m += 30) {
  CLOSE_OPTIONS.push(formatMinutes(m));
}

const PRESETS: { label: string; openTime: string; closeTime: string }[] = [
  { label: "05:00 – 22:00", openTime: "05:00", closeTime: "22:00" },
  { label: "06:00 – 23:00", openTime: "06:00", closeTime: "23:00" },
  { label: "06:00 – 24:00", openTime: "06:00", closeTime: "24:00" },
  { label: "07:00 – 22:30", openTime: "07:00", closeTime: "22:30" },
];

interface Props {
  visible: boolean;
  complex: OwnerComplex | null;
  onClose: () => void;
}

export function OperatingHoursModal({ visible, complex, onClose }: Props) {
  return (
    <Modal
      visible={visible && Boolean(complex)}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          accessibilityLabel="Đóng"
          onPress={onClose}
        />
        {visible && complex ? (
          <OperatingHoursModalBody
            key={`${complex.id}-${complex.openTime}-${complex.closeTime}`}
            complex={complex}
            onClose={onClose}
          />
        ) : null}
      </View>
    </Modal>
  );
}

function OperatingHoursModalBody({
  complex,
  onClose,
}: {
  complex: OwnerComplex;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const [openTime, setOpenTime] = useState(complex.openTime || "06:00");
  const [closeTime, setCloseTime] = useState(complex.closeTime || "23:00");

  const mutation = useMutation({
    mutationFn: () =>
      updateOwnerComplexApi(complex.id, { openTime, closeTime }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["owner", "complexes"] });
      void queryClient.invalidateQueries({ queryKey: ["complexes"] });
      Alert.alert(
        "Đã cập nhật giờ hoạt động",
        `${complex.name} hiện mở cửa từ ${openTime} đến ${closeTime}.`,
      );
      onClose();
    },
    onError: (err) => {
      Alert.alert(
        "Không thể cập nhật",
        getApiErrorMessage(err, "Vui lòng kiểm tra lại giờ mở/đóng cửa."),
      );
    },
  });

  const openMin = parseTimeToMinutes(openTime);
  const closeMin = parseTimeToMinutes(closeTime);
  const invalid = closeMin <= openMin;
  const totalHours = invalid ? 0 : (closeMin - openMin) / 60;

  return (
    <View style={[styles.card, { paddingBottom: Math.max(insets.bottom, 20) }]}>
      <View style={styles.header}>
        <View style={styles.flex}>
          <Text style={styles.title}>Điều chỉnh giờ mở / đóng cửa</Text>
          <Text style={styles.subtitle} numberOfLines={1}>
            {complex.name}
          </Text>
        </View>
        <Pressable onPress={onClose} hitSlop={8}>
          <Text style={styles.closeIcon}>✕</Text>
        </Pressable>
      </View>

      <View style={styles.summaryBox}>
        <Text style={styles.summaryLabel}>Khung giờ hoạt động mới</Text>
        <Text style={styles.summaryValue}>
          {openTime} – {closeTime}
        </Text>
        <Text style={[styles.summaryHint, invalid && styles.errorText]}>
          {invalid
            ? "Giờ đóng cửa phải lớn hơn giờ mở cửa"
            : `Tổng cộng ${Number.isInteger(totalHours) ? totalHours : totalHours.toFixed(1)} giờ / ngày`}
        </Text>
      </View>

      <Text style={styles.sectionLabel}>Chọn nhanh</Text>
      <View style={styles.presetRow}>
        {PRESETS.map((p) => {
          const active = p.openTime === openTime && p.closeTime === closeTime;
          return (
            <Pressable
              key={p.label}
              style={[styles.presetChip, active && styles.chipActive]}
              onPress={() => {
                setOpenTime(p.openTime);
                setCloseTime(p.closeTime);
              }}
            >
              <Text style={[styles.presetText, active && styles.chipTextActive]}>
                {p.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={styles.sectionLabel}>Giờ mở cửa</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.timeRow}
      >
        {OPEN_OPTIONS.map((t) => {
          const active = t === openTime;
          return (
            <Pressable
              key={`open-${t}`}
              style={[styles.timeChip, active && styles.chipActive]}
              onPress={() => setOpenTime(t)}
            >
              <Text style={[styles.timeText, active && styles.chipTextActive]}>
                {t}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <Text style={styles.sectionLabel}>Giờ đóng cửa</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.timeRow}
      >
        {CLOSE_OPTIONS.map((t) => {
          const active = t === closeTime;
          const disabled = parseTimeToMinutes(t) <= openMin;
          return (
            <Pressable
              key={`close-${t}`}
              disabled={disabled}
              style={[
                styles.timeChip,
                active && styles.chipActive,
                disabled && styles.chipDisabled,
              ]}
              onPress={() => setCloseTime(t)}
            >
              <Text
                style={[
                  styles.timeText,
                  active && styles.chipTextActive,
                  disabled && styles.timeTextDisabled,
                ]}
              >
                {t}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <View style={styles.actions}>
        <Pressable
          style={styles.cancelBtn}
          disabled={mutation.isPending}
          onPress={onClose}
        >
          <Text style={styles.cancelText}>Hủy</Text>
        </Pressable>
        <Pressable
          style={[
            styles.saveBtn,
            (invalid || mutation.isPending) && styles.disabledBtn,
          ]}
          disabled={invalid || mutation.isPending}
          onPress={() => mutation.mutate()}
        >
          {mutation.isPending ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.saveText}>Lưu giờ hoạt động</Text>
          )}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.48)",
    justifyContent: "flex-end",
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 18,
    gap: 12,
  },
  header: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12,
  },
  title: { fontSize: 18, fontWeight: "800", color: "#14201A" },
  subtitle: { fontSize: 13, color: "#64748B", marginTop: 2 },
  closeIcon: { fontSize: 18, color: "#64748B", fontWeight: "700", padding: 4 },
  summaryBox: {
    backgroundColor: "#F0FDF4",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#BBF7D0",
    padding: 14,
    alignItems: "center",
    gap: 2,
  },
  summaryLabel: { fontSize: 12, color: "#166534", fontWeight: "600" },
  summaryValue: {
    fontSize: 24,
    fontWeight: "900",
    color: "#0F8A43",
    fontVariant: ["tabular-nums"],
  },
  summaryHint: { fontSize: 12, color: "#15803D" },
  errorText: { color: "#DC2626", fontWeight: "700" },
  sectionLabel: { fontSize: 13, fontWeight: "700", color: "#334155" },
  presetRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  presetChip: {
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  presetText: { fontSize: 12, fontWeight: "700", color: "#334155" },
  timeRow: { gap: 8, paddingVertical: 2 },
  timeChip: {
    minWidth: 64,
    alignItems: "center",
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: "#DCE5DF",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  timeText: { fontSize: 13, fontWeight: "700", color: "#14201A" },
  chipActive: { backgroundColor: "#0F8A43", borderColor: "#0F8A43" },
  chipTextActive: { color: "#FFFFFF" },
  chipDisabled: { opacity: 0.35 },
  timeTextDisabled: { color: "#94A3B8" },
  actions: { flexDirection: "row", gap: 10, marginTop: 6 },
  cancelBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 10,
    paddingVertical: 13,
    alignItems: "center",
  },
  cancelText: { fontSize: 14, fontWeight: "700", color: "#475569" },
  saveBtn: {
    flex: 2,
    backgroundColor: "#0F8A43",
    borderRadius: 10,
    paddingVertical: 13,
    alignItems: "center",
  },
  saveText: { fontSize: 14, fontWeight: "800", color: "#FFFFFF" },
  disabledBtn: { opacity: 0.5 },
});
