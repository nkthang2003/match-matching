import { Ionicons } from "@expo/vector-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Redirect, Stack, useLocalSearchParams } from "expo-router";
import { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import {
  createOwnerPitchApi,
  listOwnerComplexesApi,
  replacePitchLinksApi,
  replacePricingRulesApi,
  updateOwnerPitchApi,
} from "@/features/owner/owner.api";
import { getApiErrorMessage } from "@/services/api";
import { useAuthStore } from "@/store/auth.store";
import type {
  OwnerPitch,
  PitchSurface,
  PricingRuleInput,
} from "@/types/api";
import {
  formatNumberDots,
  formatVnd,
  parseDigitsNumber,
} from "@/utils/format";

const PITCH_TYPES = [5, 7, 11];
const SURFACES: { value: PitchSurface; label: string }[] = [
  { value: "ARTIFICIAL_TURF", label: "Cỏ nhân tạo" },
  { value: "FUTSAL", label: "Futsal" },
  { value: "NATURAL_GRASS", label: "Cỏ tự nhiên" },
];
const SURFACE_LABEL: Record<PitchSurface, string> = {
  ARTIFICIAL_TURF: "Cỏ nhân tạo",
  FUTSAL: "Futsal",
  NATURAL_GRASS: "Cỏ tự nhiên",
};

const DAYS = [
  { v: 1, l: "T2" },
  { v: 2, l: "T3" },
  { v: 3, l: "T4" },
  { v: 4, l: "T5" },
  { v: 5, l: "T6" },
  { v: 6, l: "T7" },
  { v: 0, l: "CN" },
];

function formatDaysLabel(days: number[]): string {
  const unique = Array.from(new Set(days));
  if (unique.length === 7) return "Cả tuần";
  const hasWeekdays =
    unique.length === 5 && [1, 2, 3, 4, 5].every((d) => unique.includes(d));
  if (hasWeekdays) return "T2–T6";
  const hasWeekend =
    unique.length === 2 && unique.includes(0) && unique.includes(6);
  if (hasWeekend) return "T7–CN";
  const order = [1, 2, 3, 4, 5, 6, 0];
  const map: Record<number, string> = {
    0: "CN",
    1: "T2",
    2: "T3",
    3: "T4",
    4: "T5",
    5: "T6",
    6: "T7",
  };
  return order
    .filter((d) => unique.includes(d))
    .map((d) => map[d])
    .join(", ");
}

function shiftHalfHour(hhmm: string, deltaMinutes: number): string {
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return hhmm;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (Number.isNaN(h) || Number.isNaN(m)) return hhmm;
  const total = Math.max(0, Math.min(24 * 60, h * 60 + m + deltaMinutes));
  const nextH = Math.floor(total / 60);
  const nextM = total % 60;
  return `${String(nextH).padStart(2, "0")}:${String(nextM).padStart(2, "0")}`;
}

function formatPricePerSlot(pricePerHour: number): string {
  return formatVnd(Math.round(pricePerHour / 2));
}

export default function OwnerPitchManageScreen() {
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();
  const role = useAuthStore((s) => s.user?.role);
  const params = useLocalSearchParams<{ complexId?: string | string[] }>();
  const complexId = Array.isArray(params.complexId)
    ? params.complexId[0]
    : params.complexId;

  const isOwner = role === "OWNER" || role === "ADMIN";

  const complexesQuery = useQuery({
    queryKey: ["owner", "complexes"],
    queryFn: listOwnerComplexesApi,
    enabled: isOwner,
  });

  const complex = useMemo(
    () => complexesQuery.data?.find((c) => c.id === complexId) ?? null,
    [complexesQuery.data, complexId],
  );

  // Modal tạo/sửa sân
  const [pitchModalVisible, setPitchModalVisible] = useState(false);
  const [editingPitch, setEditingPitch] = useState<OwnerPitch | null>(null);
  const [pitchName, setPitchName] = useState("");
  const [pitchType, setPitchType] = useState(5);
  const [surface, setSurface] = useState<PitchSurface>("ARTIFICIAL_TURF");

  // Modal bảng giá
  const [pricingPitch, setPricingPitch] = useState<OwnerPitch | null>(null);
  const [rulesDraft, setRulesDraft] = useState<PricingRuleInput[]>([]);

  // Modal liên kết sân ghép
  const [linkPitch, setLinkPitch] = useState<OwnerPitch | null>(null);
  const [selectedChildIds, setSelectedChildIds] = useState<string[]>([]);

  function invalidateAll() {
    void queryClient.invalidateQueries({ queryKey: ["owner", "complexes"] });
    void queryClient.invalidateQueries({ queryKey: ["complexes"] });
  }

  const toggleActiveMutation = useMutation({
    mutationFn: ({ pitchId, isActive }: { pitchId: string; isActive: boolean }) =>
      updateOwnerPitchApi(pitchId, { isActive }),
    onSuccess: invalidateAll,
    onError: (err) => {
      Alert.alert(
        "Không thể cập nhật trạng thái",
        getApiErrorMessage(err, "Vui lòng thử lại."),
      );
    },
  });

  const savePitchMutation = useMutation({
    mutationFn: () => {
      if (!complex) throw new Error("Thiếu cụm sân");
      const payload = {
        name: pitchName.trim(),
        pitchType,
        surface,
      };
      if (editingPitch) {
        return updateOwnerPitchApi(editingPitch.id, payload);
      }
      return createOwnerPitchApi(complex.id, { ...payload, isActive: true });
    },
    onSuccess: () => {
      setPitchModalVisible(false);
      invalidateAll();
      Alert.alert(
        "Đã lưu",
        editingPitch ? "Đã cập nhật thông tin sân." : "Đã thêm sân mới.",
      );
    },
    onError: (err) => {
      Alert.alert(
        "Không thể lưu sân",
        getApiErrorMessage(err, "Vui lòng kiểm tra tên sân hoặc liên kết."),
      );
    },
  });

  const savePricingMutation = useMutation({
    mutationFn: () => {
      if (!pricingPitch) throw new Error("Thiếu sân");
      return replacePricingRulesApi(pricingPitch.id, rulesDraft);
    },
    onSuccess: () => {
      setPricingPitch(null);
      invalidateAll();
      Alert.alert("Đã lưu", "Bảng giá sân đã được cập nhật.");
    },
    onError: (err) => {
      Alert.alert(
        "Bảng giá không hợp lệ",
        getApiErrorMessage(err, "Kiểm tra khung giờ không bị chồng lấn."),
      );
    },
  });

  const saveLinksMutation = useMutation({
    mutationFn: () => {
      if (!linkPitch) throw new Error("Thiếu sân");
      return replacePitchLinksApi(linkPitch.id, selectedChildIds);
    },
    onSuccess: () => {
      setLinkPitch(null);
      invalidateAll();
      Alert.alert("Đã lưu", "Liên kết sân ghép đã được cập nhật.");
    },
    onError: (err) => {
      Alert.alert(
        "Không thể cập nhật liên kết",
        getApiErrorMessage(err, "Vui lòng kiểm tra lại."),
      );
    },
  });

  const eligibleChildren = useMemo(() => {
    if (!complex || !linkPitch) return [];
    return complex.pitches.filter(
      (p) => p.id !== linkPitch.id && p.pitchType < linkPitch.pitchType,
    );
  }, [complex, linkPitch]);

  if (role && !isOwner) {
    return <Redirect href="/" />;
  }

  function openCreatePitch() {
    setEditingPitch(null);
    setPitchName("");
    setPitchType(5);
    setSurface("ARTIFICIAL_TURF");
    setPitchModalVisible(true);
  }

  function openEditPitch(pitch: OwnerPitch) {
    setEditingPitch(pitch);
    setPitchName(pitch.name);
    setPitchType(pitch.pitchType);
    setSurface(pitch.surface);
    setPitchModalVisible(true);
  }

  function openPricingModal(pitch: OwnerPitch) {
    setPricingPitch(pitch);
    if (pitch.pricingRules.length > 0) {
      setRulesDraft(
        pitch.pricingRules.map((r) => ({
          dayOfWeek: [...r.dayOfWeek],
          startTime: r.startTime,
          endTime: r.endTime,
          pricePerHour: r.pricePerHour,
          label: r.label ?? undefined,
        })),
      );
    } else {
      setRulesDraft([
        {
          dayOfWeek: [1, 2, 3, 4, 5],
          startTime: complex?.openTime ?? "06:00",
          endTime: "17:00",
          pricePerHour: 250000,
          label: "Giờ thấp điểm (T2-T6)",
        },
        {
          dayOfWeek: [1, 2, 3, 4, 5],
          startTime: "17:00",
          endTime: complex?.closeTime ?? "23:00",
          pricePerHour: 350000,
          label: "Giờ vàng (T2-T6)",
        },
        {
          dayOfWeek: [0, 6],
          startTime: complex?.openTime ?? "06:00",
          endTime: complex?.closeTime ?? "23:00",
          pricePerHour: 400000,
          label: "Cuối tuần (T7-CN)",
        },
      ]);
    }
  }

  function openLinksModal(pitch: OwnerPitch) {
    setLinkPitch(pitch);
    setSelectedChildIds(pitch.childPitches.map((c) => c.id));
  }

  function updateRule(idx: number, patch: Partial<PricingRuleInput>) {
    setRulesDraft((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)),
    );
  }

  function toggleRuleDay(idx: number, day: number) {
    setRulesDraft((prev) =>
      prev.map((item, i) => {
        if (i !== idx) return item;
        const has = item.dayOfWeek.includes(day);
        const nextDays = has
          ? item.dayOfWeek.filter((d) => d !== day)
          : [...item.dayOfWeek, day];
        return { ...item, dayOfWeek: nextDays };
      }),
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={["bottom"]}>
      <Stack.Screen
        options={{
          headerShown: true,
          title: complex ? `Sân · ${complex.name}` : "Quản lý sân & bảng giá",
          headerTintColor: "#0F8A43",
          headerTitleStyle: { color: "#14201A", fontWeight: "700" },
        }}
      />

      {complexesQuery.isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#0F8A43" />
        </View>
      ) : !complex ? (
        <View style={styles.center}>
          <Text style={styles.errorText}>Không tìm thấy cụm sân.</Text>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={
            <RefreshControl
              refreshing={complexesQuery.isRefetching}
              onRefresh={() => void complexesQuery.refetch()}
              tintColor="#0F8A43"
            />
          }
        >
          <View style={styles.infoBanner}>
            <Text style={styles.infoBannerTitle}>
              Giờ hoạt động: {complex.openTime} – {complex.closeTime}
            </Text>
            <Text style={styles.infoBannerSub}>
              Thiết lập sân con, bật/tắt hoạt động, bảng giá theo khung giờ và
              liên kết sân ghép.
            </Text>
          </View>

          <Pressable style={styles.addBtn} onPress={openCreatePitch}>
            <Text style={styles.addBtnText}>＋ Thêm sân mới</Text>
          </Pressable>

          {complex.pitches.length === 0 ? (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyTitle}>Chưa có sân con nào</Text>
              <Text style={styles.muted}>
                Hãy thêm sân đầu tiên (sân 5, sân 7 hoặc sân 11) cho cụm sân
                này.
              </Text>
            </View>
          ) : (
            complex.pitches.map((pitch) => (
              <View key={pitch.id} style={styles.card}>
                <View style={styles.cardTop}>
                  <View style={styles.flex}>
                    <View style={styles.titleRow}>
                      <Text style={styles.pitchName}>{pitch.name}</Text>
                      <View style={styles.typeBadge}>
                        <Text style={styles.typeText}>Sân {pitch.pitchType}</Text>
                      </View>
                    </View>
                    <Text style={styles.meta}>
                      Mặt sân: {SURFACE_LABEL[pitch.surface] ?? pitch.surface}
                    </Text>
                  </View>

                  <View style={styles.switchBox}>
                    <Text style={styles.switchLabel}>
                      {pitch.isActive ? "Đang mở" : "Tắt"}
                    </Text>
                    <Switch
                      value={pitch.isActive}
                      onValueChange={(next) =>
                        toggleActiveMutation.mutate({
                          pitchId: pitch.id,
                          isActive: next,
                        })
                      }
                      trackColor={{ false: "#CBD5E1", true: "#86EFAC" }}
                      thumbColor={pitch.isActive ? "#0F8A43" : "#64748B"}
                    />
                  </View>
                </View>

                {pitch.pricingRules.length > 0 ? (
                  <View style={styles.rulesPreview}>
                    {pitch.pricingRules.map((rule) => (
                      <View key={rule.id} style={styles.rulePreviewRow}>
                        <View style={styles.rulePreviewLeft}>
                          <Text style={styles.rulePreviewDays}>
                            {formatDaysLabel(rule.dayOfWeek)}
                          </Text>
                          <Text style={styles.rulePreviewTime}>
                            {rule.startTime} – {rule.endTime}
                          </Text>
                        </View>
                        <Text style={styles.rulePrice}>
                          {formatVnd(rule.pricePerHour)}/giờ
                        </Text>
                      </View>
                    ))}
                  </View>
                ) : (
                  <Text style={styles.warnText}>
                    ⚠ Chưa cấu hình bảng giá (khách chưa đặt được)
                  </Text>
                )}

                {pitch.childPitches.length > 0 ? (
                  <Text style={styles.linkText}>
                    Gộp từ: {pitch.childPitches.map((c) => c.name).join(", ")}
                  </Text>
                ) : null}
                {pitch.parentPitches.length > 0 ? (
                  <Text style={styles.linkText}>
                    Thuộc sân gộp:{" "}
                    {pitch.parentPitches.map((p) => p.name).join(", ")}
                  </Text>
                ) : null}

                <View style={styles.actionsRow}>
                  <Pressable
                    style={styles.outlineBtn}
                    onPress={() => openEditPitch(pitch)}
                  >
                    <Text style={styles.outlineText}>Sửa sân</Text>
                  </Pressable>
                  <Pressable
                    style={styles.outlineBtn}
                    onPress={() => openPricingModal(pitch)}
                  >
                    <Text style={styles.outlineText}>Bảng giá</Text>
                  </Pressable>
                  {pitch.pitchType > 5 ? (
                    <Pressable
                      style={styles.outlineBtn}
                      onPress={() => openLinksModal(pitch)}
                    >
                      <Text style={styles.outlineText}>Sân ghép</Text>
                    </Pressable>
                  ) : null}
                </View>
              </View>
            ))
          )}
        </ScrollView>
      )}

      {/* Modal tạo / sửa sân */}
      <Modal
        visible={pitchModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setPitchModalVisible(false)}
      >
        <KeyboardAvoidingView
          style={styles.backdrop}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          <View
            style={[
              styles.modalCard,
              { paddingBottom: Math.max(insets.bottom, 20) },
            ]}
          >
            <Text style={styles.modalTitle}>
              {editingPitch ? "Chỉnh sửa sân" : "Thêm sân mới"}
            </Text>

            <Text style={styles.label}>Tên sân *</Text>
            <TextInput
              style={styles.input}
              value={pitchName}
              onChangeText={setPitchName}
              placeholder="VD: Sân 5A, Sân 7B..."
              placeholderTextColor="#94A3B8"
            />

            <Text style={styles.label}>Loại sân</Text>
            <View style={styles.chipRow}>
              {PITCH_TYPES.map((t) => {
                const active = pitchType === t;
                return (
                  <Pressable
                    key={t}
                    style={[styles.chip, active && styles.chipActive]}
                    onPress={() => setPitchType(t)}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        active && styles.chipTextActive,
                      ]}
                    >
                      Sân {t}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.label}>Mặt sân</Text>
            <View style={styles.chipRow}>
              {SURFACES.map((s) => {
                const active = surface === s.value;
                return (
                  <Pressable
                    key={s.value}
                    style={[styles.chip, active && styles.chipActive]}
                    onPress={() => setSurface(s.value)}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        active && styles.chipTextActive,
                      ]}
                    >
                      {s.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.modalActions}>
              <Pressable
                style={styles.cancelBtn}
                disabled={savePitchMutation.isPending}
                onPress={() => setPitchModalVisible(false)}
              >
                <Text style={styles.cancelText}>Hủy</Text>
              </Pressable>
              <Pressable
                style={[
                  styles.saveBtn,
                  (!pitchName.trim() || savePitchMutation.isPending) &&
                    styles.disabledBtn,
                ]}
                disabled={!pitchName.trim() || savePitchMutation.isPending}
                onPress={() => savePitchMutation.mutate()}
              >
                {savePitchMutation.isPending ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.saveText}>Lưu sân</Text>
                )}
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Modal bảng giá */}
      <Modal
        visible={Boolean(pricingPitch)}
        transparent
        animationType="slide"
        onRequestClose={() => setPricingPitch(null)}
      >
        <KeyboardAvoidingView
          style={styles.backdrop}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            accessibilityLabel="Đóng"
            onPress={() => setPricingPitch(null)}
          />
          <View
            style={[
              styles.modalCard,
              styles.tallModal,
              { paddingBottom: Math.max(insets.bottom, 20) },
            ]}
          >
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTitle}>
                  Bảng giá · {pricingPitch?.name}
                </Text>
                <Text style={styles.modalSub}>
                  Giờ mở cửa: {complex?.openTime ?? "06:00"} –{" "}
                  {complex?.closeTime ?? "23:00"} · Tránh chồng lấn khung giờ
                </Text>
              </View>
              <Pressable
                style={styles.closeBtn}
                onPress={() => setPricingPitch(null)}
                hitSlop={8}
              >
                <Ionicons name="close" size={20} color="#475569" />
              </Pressable>
            </View>

            <View style={styles.presetSection}>
              <Text style={styles.presetSectionLabel}>Chọn mẫu nhanh:</Text>
              <View style={styles.chipRow}>
                <Pressable
                  style={styles.presetBtn}
                  onPress={() => {
                    const base =
                      pricingPitch?.pitchType === 7
                        ? 450000
                        : pricingPitch?.pitchType === 11
                          ? 800000
                          : 250000;
                    setRulesDraft([
                      {
                        dayOfWeek: [0, 1, 2, 3, 4, 5, 6],
                        startTime: complex?.openTime ?? "06:00",
                        endTime: complex?.closeTime ?? "23:00",
                        pricePerHour: base,
                        label: "Giá đồng nhất",
                      },
                    ]);
                  }}
                >
                  <Ionicons name="sparkles-outline" size={13} color="#166534" />
                  <Text style={styles.presetBtnText}>Đồng giá cả ngày</Text>
                </Pressable>
                <Pressable
                  style={styles.presetBtn}
                  onPress={() => {
                    const base =
                      pricingPitch?.pitchType === 7
                        ? 450000
                        : pricingPitch?.pitchType === 11
                          ? 800000
                          : 250000;
                    setRulesDraft([
                      {
                        dayOfWeek: [1, 2, 3, 4, 5],
                        startTime: complex?.openTime ?? "06:00",
                        endTime: "17:00",
                        pricePerHour: base,
                        label: "Giờ thấp điểm (T2-T6)",
                      },
                      {
                        dayOfWeek: [1, 2, 3, 4, 5],
                        startTime: "17:00",
                        endTime: complex?.closeTime ?? "23:00",
                        pricePerHour: base + 120000,
                        label: "Giờ vàng (T2-T6)",
                      },
                      {
                        dayOfWeek: [0, 6],
                        startTime: complex?.openTime ?? "06:00",
                        endTime: complex?.closeTime ?? "23:00",
                        pricePerHour: base + 150000,
                        label: "Cuối tuần (T7-CN)",
                      },
                    ]);
                  }}
                >
                  <Ionicons name="calendar-outline" size={13} color="#166534" />
                  <Text style={styles.presetBtnText}>
                    Ngày thường & Cuối tuần
                  </Text>
                </Pressable>
              </View>
            </View>

            <ScrollView
              contentContainerStyle={{ gap: 12, paddingBottom: 14 }}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {rulesDraft.map((rule, idx) => {
                const isWeekdays =
                  rule.dayOfWeek.length === 5 &&
                  [1, 2, 3, 4, 5].every((d) => rule.dayOfWeek.includes(d));
                const isWeekend =
                  rule.dayOfWeek.length === 2 &&
                  rule.dayOfWeek.includes(0) &&
                  rule.dayOfWeek.includes(6);
                const isAllWeek = rule.dayOfWeek.length === 7;
                const priceText =
                  rule.pricePerHour > 0
                    ? formatNumberDots(String(rule.pricePerHour))
                    : "";

                return (
                  <View key={idx} style={styles.ruleEditor}>
                    <View style={styles.ruleEditorTop}>
                      <View style={styles.ruleTitleGroup}>
                        <View style={styles.ruleIndexBadge}>
                          <Text style={styles.ruleIndexText}>
                            Khung {idx + 1}
                          </Text>
                        </View>
                        <Text style={styles.ruleSummaryLive} numberOfLines={1}>
                          {rule.dayOfWeek.length > 0
                            ? formatDaysLabel(rule.dayOfWeek)
                            : "Chưa chọn ngày"}{" "}
                          · {rule.startTime}–{rule.endTime}
                        </Text>
                      </View>
                      {rulesDraft.length > 1 ? (
                        <Pressable
                          style={styles.deleteIconBtn}
                          onPress={() =>
                            setRulesDraft((prev) =>
                              prev.filter((_, i) => i !== idx),
                            )
                          }
                          hitSlop={6}
                        >
                          <Ionicons
                            name="trash-outline"
                            size={16}
                            color="#DC2626"
                          />
                        </Pressable>
                      ) : null}
                    </View>

                    <View style={styles.sectionBlock}>
                      <View style={styles.sectionLabelRow}>
                        <Text style={styles.smallLabel}>Ngày áp dụng</Text>
                        <View style={styles.quickDayGroup}>
                          <Pressable
                            style={[
                              styles.quickDayBtn,
                              isWeekdays && styles.quickDayBtnActive,
                            ]}
                            onPress={() =>
                              updateRule(idx, { dayOfWeek: [1, 2, 3, 4, 5] })
                            }
                          >
                            <Text
                              style={[
                                styles.quickDayText,
                                isWeekdays && styles.quickDayTextActive,
                              ]}
                            >
                              T2–T6
                            </Text>
                          </Pressable>
                          <Pressable
                            style={[
                              styles.quickDayBtn,
                              isWeekend && styles.quickDayBtnActive,
                            ]}
                            onPress={() =>
                              updateRule(idx, { dayOfWeek: [0, 6] })
                            }
                          >
                            <Text
                              style={[
                                styles.quickDayText,
                                isWeekend && styles.quickDayTextActive,
                              ]}
                            >
                              T7–CN
                            </Text>
                          </Pressable>
                          <Pressable
                            style={[
                              styles.quickDayBtn,
                              isAllWeek && styles.quickDayBtnActive,
                            ]}
                            onPress={() =>
                              updateRule(idx, {
                                dayOfWeek: [0, 1, 2, 3, 4, 5, 6],
                              })
                            }
                          >
                            <Text
                              style={[
                                styles.quickDayText,
                                isAllWeek && styles.quickDayTextActive,
                              ]}
                            >
                              Cả tuần
                            </Text>
                          </Pressable>
                        </View>
                      </View>

                      <View style={styles.daysRow}>
                        {DAYS.map((d) => {
                          const active = rule.dayOfWeek.includes(d.v);
                          return (
                            <Pressable
                              key={d.v}
                              style={[
                                styles.dayChip,
                                active && styles.chipActive,
                              ]}
                              onPress={() => toggleRuleDay(idx, d.v)}
                            >
                              <Text
                                style={[
                                  styles.dayChipText,
                                  active && styles.chipTextActive,
                                ]}
                              >
                                {d.l}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>

                    <View style={styles.sectionBlock}>
                      <Text style={styles.smallLabel}>Khung giờ áp dụng</Text>
                      <View style={styles.timeRangeRow}>
                        <View style={styles.timeStepper}>
                          <Pressable
                            style={styles.timeStepBtn}
                            onPress={() =>
                              updateRule(idx, {
                                startTime: shiftHalfHour(rule.startTime, -30),
                              })
                            }
                          >
                            <Ionicons name="remove" size={14} color="#334155" />
                          </Pressable>
                          <TextInput
                            style={styles.timeInput}
                            value={rule.startTime}
                            onChangeText={(v) =>
                              updateRule(idx, { startTime: v })
                            }
                            placeholder="06:00"
                            textAlign="center"
                          />
                          <Pressable
                            style={styles.timeStepBtn}
                            onPress={() =>
                              updateRule(idx, {
                                startTime: shiftHalfHour(rule.startTime, 30),
                              })
                            }
                          >
                            <Ionicons name="add" size={14} color="#334155" />
                          </Pressable>
                        </View>

                        <Ionicons
                          name="arrow-forward"
                          size={16}
                          color="#94A3B8"
                        />

                        <View style={styles.timeStepper}>
                          <Pressable
                            style={styles.timeStepBtn}
                            onPress={() =>
                              updateRule(idx, {
                                endTime: shiftHalfHour(rule.endTime, -30),
                              })
                            }
                          >
                            <Ionicons name="remove" size={14} color="#334155" />
                          </Pressable>
                          <TextInput
                            style={styles.timeInput}
                            value={rule.endTime}
                            onChangeText={(v) => updateRule(idx, { endTime: v })}
                            placeholder="17:00"
                            textAlign="center"
                          />
                          <Pressable
                            style={styles.timeStepBtn}
                            onPress={() =>
                              updateRule(idx, {
                                endTime: shiftHalfHour(rule.endTime, 30),
                              })
                            }
                          >
                            <Ionicons name="add" size={14} color="#334155" />
                          </Pressable>
                        </View>
                      </View>
                    </View>

                    <View style={styles.sectionBlock}>
                      <View style={styles.sectionLabelRow}>
                        <Text style={styles.smallLabel}>Giá / giờ</Text>
                        <Text style={styles.perSlotHint}>
                          ≈ {formatPricePerSlot(rule.pricePerHour)} / ô 30 phút
                        </Text>
                      </View>
                      <View style={styles.priceInputWrap}>
                        <TextInput
                          style={styles.priceInput}
                          value={priceText}
                          onChangeText={(v) => {
                            const num = parseDigitsNumber(v);
                            updateRule(idx, {
                              pricePerHour: Number.isFinite(num) ? num : 0,
                            });
                          }}
                          keyboardType="number-pad"
                          placeholder="0"
                          placeholderTextColor="#94A3B8"
                        />
                        <View style={styles.priceUnitBadge}>
                          <Text style={styles.priceUnitText}>đ / giờ</Text>
                        </View>
                      </View>
                    </View>

                    <View style={styles.sectionBlock}>
                      <Text style={styles.smallLabel}>
                        Tên khung (tuỳ chọn)
                      </Text>
                      <TextInput
                        style={styles.input}
                        value={rule.label ?? ""}
                        onChangeText={(v) => updateRule(idx, { label: v })}
                        placeholder="VD: Giờ vàng buổi tối"
                        placeholderTextColor="#94A3B8"
                      />
                    </View>
                  </View>
                );
              })}

              <Pressable
                style={styles.addBtn}
                onPress={() =>
                  setRulesDraft((prev) => [
                    ...prev,
                    {
                      dayOfWeek: [1, 2, 3, 4, 5],
                      startTime: "17:00",
                      endTime: complex?.closeTime ?? "23:00",
                      pricePerHour: 300000,
                      label: "",
                    },
                  ])
                }
              >
                <Text style={styles.addBtnText}>＋ Thêm khung giá mới</Text>
              </Pressable>
            </ScrollView>

            <View style={styles.modalActions}>
              <Pressable
                style={styles.cancelBtn}
                disabled={savePricingMutation.isPending}
                onPress={() => setPricingPitch(null)}
              >
                <Text style={styles.cancelText}>Hủy</Text>
              </Pressable>
              <Pressable
                style={[
                  styles.saveBtn,
                  savePricingMutation.isPending && styles.disabledBtn,
                ]}
                disabled={savePricingMutation.isPending}
                onPress={() => {
                  const hasEmptyDays = rulesDraft.some(
                    (r) => r.dayOfWeek.length === 0,
                  );
                  if (hasEmptyDays) {
                    Alert.alert(
                      "Thiếu ngày áp dụng",
                      "Mỗi khung giá phải chọn ít nhất 1 thứ trong tuần.",
                    );
                    return;
                  }
                  savePricingMutation.mutate();
                }}
              >
                {savePricingMutation.isPending ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.saveText}>Lưu bảng giá</Text>
                )}
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Modal liên kết sân ghép */}
      <Modal
        visible={Boolean(linkPitch)}
        transparent
        animationType="slide"
        onRequestClose={() => setLinkPitch(null)}
      >
        <View style={styles.backdrop}>
          <View
            style={[
              styles.modalCard,
              { paddingBottom: Math.max(insets.bottom, 20) },
            ]}
          >
            <Text style={styles.modalTitle}>
              Liên kết sân ghép · {linkPitch?.name}
            </Text>
            <Text style={styles.muted}>
              Chọn các sân nhỏ hơn tạo thành {linkPitch?.name}. Khi đặt{" "}
              {linkPitch?.name}, các sân con sẽ tự động bị khóa kèm (và ngược
              lại).
            </Text>

            {eligibleChildren.length === 0 ? (
              <Text style={styles.warnText}>
                Chưa có sân nhỏ hơn (loại sân &lt; {linkPitch?.pitchType}) trong
                cụm sân này.
              </Text>
            ) : (
              <View style={styles.chipRow}>
                {eligibleChildren.map((child) => {
                  const selected = selectedChildIds.includes(child.id);
                  return (
                    <Pressable
                      key={child.id}
                      style={[styles.chip, selected && styles.chipActive]}
                      onPress={() =>
                        setSelectedChildIds((prev) =>
                          prev.includes(child.id)
                            ? prev.filter((id) => id !== child.id)
                            : [...prev, child.id],
                        )
                      }
                    >
                      <Text
                        style={[
                          styles.chipText,
                          selected && styles.chipTextActive,
                        ]}
                      >
                        {child.name} (Sân {child.pitchType})
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            )}

            <View style={styles.modalActions}>
              <Pressable
                style={styles.cancelBtn}
                disabled={saveLinksMutation.isPending}
                onPress={() => setLinkPitch(null)}
              >
                <Text style={styles.cancelText}>Hủy</Text>
              </Pressable>
              <Pressable
                style={[
                  styles.saveBtn,
                  saveLinksMutation.isPending && styles.disabledBtn,
                ]}
                disabled={saveLinksMutation.isPending}
                onPress={() => saveLinksMutation.mutate()}
              >
                {saveLinksMutation.isPending ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.saveText}>Lưu liên kết</Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#F5F7F6" },
  flex: { flex: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  errorText: { fontSize: 14, color: "#DC2626" },
  content: { padding: 16, gap: 12, paddingBottom: 32 },
  infoBanner: {
    backgroundColor: "#F0FDF4",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#BBF7D0",
    padding: 12,
    gap: 3,
  },
  infoBannerTitle: { fontSize: 14, fontWeight: "800", color: "#166534" },
  infoBannerSub: { fontSize: 12, color: "#15803D", lineHeight: 17 },
  addBtn: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "#0F8A43",
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
  },
  addBtnText: { fontSize: 14, fontWeight: "800", color: "#0F8A43" },
  emptyBox: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#DCE5DF",
    padding: 20,
    alignItems: "center",
    gap: 6,
  },
  emptyTitle: { fontSize: 15, fontWeight: "800", color: "#14201A" },
  muted: { fontSize: 13, color: "#64748B", lineHeight: 19 },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#DCE5DF",
    padding: 14,
    gap: 8,
  },
  cardTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
  },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" },
  pitchName: { fontSize: 16, fontWeight: "800", color: "#14201A" },
  typeBadge: {
    backgroundColor: "#E6F5EC",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  typeText: { fontSize: 11, fontWeight: "700", color: "#0A6631" },
  meta: { fontSize: 12, color: "#64748B", marginTop: 2 },
  switchBox: { flexDirection: "row", alignItems: "center", gap: 6 },
  switchLabel: { fontSize: 12, fontWeight: "700", color: "#475569" },
  rulesPreview: {
    backgroundColor: "#F8FAFC",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 10,
    gap: 6,
  },
  rulePreviewRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  rulePreviewLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flexShrink: 1,
  },
  rulePreviewDays: {
    fontSize: 11,
    fontWeight: "800",
    color: "#334155",
    backgroundColor: "#E2E8F0",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    overflow: "hidden",
  },
  rulePreviewTime: { fontSize: 12.5, color: "#475569", fontWeight: "600" },
  rulePrice: { fontSize: 13, fontWeight: "800", color: "#0F8A43" },
  warnText: { fontSize: 12, fontWeight: "700", color: "#B45309" },
  linkText: { fontSize: 12, color: "#5B21B6", fontWeight: "600" },
  actionsRow: { flexDirection: "row", gap: 8, marginTop: 2 },
  outlineBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 9,
    paddingVertical: 9,
    alignItems: "center",
  },
  outlineText: { fontSize: 13, fontWeight: "700", color: "#14201A" },
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.5)",
    justifyContent: "flex-end",
  },
  modalCard: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 18,
    gap: 10,
  },
  tallModal: { maxHeight: "88%" },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 10,
  },
  modalTitle: { fontSize: 17, fontWeight: "900", color: "#14201A" },
  modalSub: { fontSize: 12, color: "#64748B", marginTop: 2 },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#F1F5F9",
    alignItems: "center",
    justifyContent: "center",
  },
  presetSection: {
    backgroundColor: "#F0FDF4",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#BBF7D0",
    padding: 10,
    gap: 6,
  },
  presetSectionLabel: {
    fontSize: 11.5,
    fontWeight: "800",
    color: "#166534",
  },
  label: { fontSize: 13, fontWeight: "700", color: "#334155", marginTop: 4 },
  smallLabel: { fontSize: 11.5, fontWeight: "800", color: "#475569" },
  input: {
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 9,
    fontSize: 14,
    color: "#14201A",
    backgroundColor: "#FFFFFF",
  },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    borderWidth: 1,
    borderColor: "#CBD5E1",
    backgroundColor: "#F8FAFC",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  chipActive: { backgroundColor: "#0F8A43", borderColor: "#0F8A43" },
  chipText: { fontSize: 12, fontWeight: "700", color: "#475569" },
  chipTextActive: { color: "#FFFFFF" },
  ruleEditor: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#DCE5DF",
    borderRadius: 14,
    padding: 13,
    gap: 11,
    shadowColor: "#0F172A",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 3,
    elevation: 1,
  },
  ruleEditorTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingBottom: 9,
    borderBottomWidth: 1,
    borderBottomColor: "#EEF2F0",
    gap: 8,
  },
  ruleTitleGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flex: 1,
  },
  ruleIndexBadge: {
    backgroundColor: "#0F8A43",
    borderRadius: 7,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  ruleIndexText: { fontSize: 11, fontWeight: "900", color: "#FFFFFF" },
  ruleSummaryLive: {
    fontSize: 12.5,
    fontWeight: "700",
    color: "#334155",
    flexShrink: 1,
  },
  deleteIconBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: "#FEF2F2",
    alignItems: "center",
    justifyContent: "center",
  },
  sectionBlock: { gap: 6 },
  sectionLabelRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  presetBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderWidth: 1,
    borderColor: "#86EFAC",
    backgroundColor: "#FFFFFF",
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  presetBtnText: { fontSize: 11.5, fontWeight: "700", color: "#166534" },
  quickDayGroup: { flexDirection: "row", alignItems: "center", gap: 5 },
  quickDayBtn: {
    borderWidth: 1,
    borderColor: "#CBD5E1",
    backgroundColor: "#F8FAFC",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  quickDayBtnActive: {
    borderColor: "#0F8A43",
    backgroundColor: "#E6F5EC",
  },
  quickDayText: { fontSize: 10.5, fontWeight: "700", color: "#475569" },
  quickDayTextActive: { color: "#0A6631", fontWeight: "800" },
  daysRow: { flexDirection: "row", gap: 5 },
  dayChip: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#CBD5E1",
    backgroundColor: "#F8FAFC",
    borderRadius: 9,
    paddingVertical: 7,
    alignItems: "center",
  },
  dayChipText: { fontSize: 11.5, fontWeight: "700", color: "#334155" },
  timeRangeRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
  },
  timeStepper: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 10,
    backgroundColor: "#F8FAFC",
    overflow: "hidden",
  },
  timeStepBtn: {
    width: 30,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#EEF2F0",
  },
  timeInput: {
    flex: 1,
    height: 38,
    fontSize: 13.5,
    fontWeight: "800",
    color: "#14201A",
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 4,
  },
  perSlotHint: {
    fontSize: 11.5,
    fontWeight: "700",
    color: "#0F8A43",
  },
  priceInputWrap: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1.5,
    borderColor: "#86EFAC",
    borderRadius: 11,
    backgroundColor: "#FFFFFF",
    overflow: "hidden",
  },
  priceInput: {
    flex: 1,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 17,
    fontWeight: "900",
    color: "#0A6631",
    fontVariant: ["tabular-nums"],
  },
  priceUnitBadge: {
    backgroundColor: "#F0FDF4",
    borderLeftWidth: 1,
    borderLeftColor: "#BBF7D0",
    paddingHorizontal: 12,
    paddingVertical: 12,
    justifyContent: "center",
  },
  priceUnitText: { fontSize: 12.5, fontWeight: "800", color: "#166534" },
  modalActions: { flexDirection: "row", gap: 10, marginTop: 6 },
  cancelBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: "center",
  },
  cancelText: { fontSize: 14, fontWeight: "700", color: "#475569" },
  saveBtn: {
    flex: 2,
    backgroundColor: "#0F8A43",
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: "center",
  },
  saveText: { fontSize: 14, fontWeight: "800", color: "#FFFFFF" },
  disabledBtn: { opacity: 0.5 },
});
