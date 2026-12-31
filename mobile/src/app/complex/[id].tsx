import { Ionicons } from "@expo/vector-icons";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  createHoldBookingApi,
  listMyBookingsApi,
} from "@/features/bookings/bookings.api";
import { listComplexReviewsApi } from "@/features/reviews/reviews.api";
import {
  getComplexAvailabilityApi,
  getComplexByIdApi,
} from "@/features/pitches/complexes.api";
import { getApiErrorMessage } from "@/services/api";
import { useAuthStore } from "@/store/auth.store";
import type {
  AvailabilityPitch,
  AvailabilitySlot,
  BookingListItem,
  BookingStatus,
} from "@/types/api";
import {
  addDaysToVnDate,
  formatVnd,
  getVnDateString,
  getVnDayChipLabel,
  pitchSurfaceLabel,
} from "@/utils/format";

interface SlotSelection {
  pitchId: string;
  startIndex: number;
  endIndex: number;
}

const GRID_COLS = 4;

function chunkSlots<T>(items: T[], size: number): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    rows.push(items.slice(i, i + size));
  }
  return rows;
}

function DashedCutEdge({
  side,
  color,
}: {
  side: "left" | "right";
  color: string;
}) {
  return (
    <View
      pointerEvents="none"
      style={[
        styles.dashedEdge,
        side === "left" ? styles.dashedEdgeLeft : styles.dashedEdgeRight,
      ]}
    >
      {[0, 1, 2, 3].map((i) => (
        <View
          key={i}
          style={[styles.dashSegment, { backgroundColor: color }]}
        />
      ))}
    </View>
  );
}

export default function ComplexDetailScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();
  const userId = useAuthStore((s) => s.user?.id);
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const complexId = Array.isArray(params.id)
    ? (params.id[0] ?? "")
    : (params.id ?? "");

  const dateOptions = useMemo(() => {
    const today = getVnDateString();
    return Array.from({ length: 7 }, (_, index) => {
      const value = addDaysToVnDate(today, index);
      return { value, ...getVnDayChipLabel(value, index) };
    });
  }, []);

  const [selectedDate, setSelectedDate] = useState(dateOptions[0].value);
  const [pitchTypeFilter, setPitchTypeFilter] = useState<number | undefined>(
    undefined,
  );
  const [selection, setSelection] = useState<SlotSelection | null>(null);
  const [confirmVisible, setConfirmVisible] = useState(false);
  const [note, setNote] = useState("");

  const complexQuery = useQuery({
    queryKey: ["complexes", "detail", complexId],
    queryFn: () => getComplexByIdApi(complexId),
    enabled: Boolean(complexId),
  });

  const availabilityQuery = useQuery({
    queryKey: [
      "complexes",
      "availability",
      complexId,
      selectedDate,
      pitchTypeFilter ?? "ALL",
    ],
    queryFn: () =>
      getComplexAvailabilityApi(complexId, {
        date: selectedDate,
        pitchType: pitchTypeFilter,
      }),
    enabled: Boolean(complexId),
  });

  const myBookingsQuery = useQuery({
    queryKey: ["bookings", "me", { scope: "complex-availability" }],
    queryFn: async () => {
      const [hold, pendingConfirm, confirmed, checkedIn] = await Promise.all([
        listMyBookingsApi({ status: "HOLD", limit: 50 }),
        listMyBookingsApi({ status: "PENDING_CONFIRM", limit: 50 }),
        listMyBookingsApi({ status: "CONFIRMED", limit: 50 }),
        listMyBookingsApi({ status: "CHECKED_IN", limit: 50 }),
      ]);
      return {
        items: [
          ...hold.items,
          ...pendingConfirm.items,
          ...confirmed.items,
          ...checkedIn.items,
        ],
      };
    },
    enabled: Boolean(complexId && userId),
  });

  const reviewsQuery = useInfiniteQuery({
    queryKey: ["reviews", "complex", complexId],
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      listComplexReviewsApi(complexId, { page: pageParam, limit: 10 }),
    getNextPageParam: (lastPage) =>
      lastPage.pagination.page < lastPage.pagination.totalPages
        ? lastPage.pagination.page + 1
        : undefined,
    enabled: Boolean(complexId),
  });

  const holdMutation = useMutation({
    mutationFn: createHoldBookingApi,
    onSuccess: (res) => {
      setConfirmVisible(false);
      setSelection(null);
      setNote("");
      void queryClient.invalidateQueries({
        queryKey: ["complexes", "availability", complexId],
      });
      void queryClient.invalidateQueries({ queryKey: ["bookings"] });
      router.push({
        pathname: "/booking/[id]",
        params: { id: res.booking.id },
      });
    },
    onError: (err) => {
      setConfirmVisible(false);
      Alert.alert(
        "Không thể giữ chỗ",
        getApiErrorMessage(err, "Khung giờ có thể vừa được người khác đặt."),
      );
      void availabilityQuery.refetch();
    },
  });

  const complex = complexQuery.data;
  const pitches = useMemo(
    () =>
      (availabilityQuery.data?.pitches ?? []).map((pitch) => ({
        ...pitch,
        slots: pitch.slots.filter((slot) => slot.status !== "PAST"),
      })),
    [availabilityQuery.data?.pitches],
  );
  const myActiveBookings = useMemo(() => {
    const activeStatuses: BookingStatus[] = [
      "HOLD",
      "PENDING_CONFIRM",
      "CONFIRMED",
      "CHECKED_IN",
    ];
    return (myBookingsQuery.data?.items ?? []).filter(
      (b) =>
        b.pitch.complex.id === complexId && activeStatuses.includes(b.status),
    );
  }, [myBookingsQuery.data?.items, complexId]);

  function findMyBookingForSlot(
    pitchId: string,
    slot: AvailabilitySlot,
  ): { booking: BookingListItem; isLinked: boolean } | null {
    if (slot.status !== "BOOKED" && slot.status !== "BLOCKED_LINKED") {
      return null;
    }
    const slotStart = new Date(slot.startAt).getTime();
    const slotEnd = new Date(slot.endAt).getTime();

    for (const b of myActiveBookings) {
      const bStart = new Date(b.startAt).getTime();
      const bEnd = new Date(b.endAt).getTime();
      if (bStart >= slotEnd || bEnd <= slotStart) continue;

      if (b.pitchId === pitchId) {
        return { booking: b, isLinked: false };
      }
      if (b.slots.some((s) => s.pitchId === pitchId && s.isLinkedBlock)) {
        return { booking: b, isLinked: true };
      }
    }
    return null;
  }
  const reviews = reviewsQuery.data?.pages.flatMap((page) => page.items) ?? [];
  const reviewSummary = reviewsQuery.data?.pages[0]?.summary;

  const pitchTypes = useMemo(() => {
    const list = complex?.pitches ?? [];
    return Array.from(new Set(list.map((p) => p.pitchType))).sort(
      (a, b) => a - b,
    );
  }, [complex?.pitches]);

  const selectedSummary = useMemo(() => {
    if (!selection) return null;
    const pitch = pitches.find((p) => p.id === selection.pitchId);
    if (!pitch) return null;
    const chosenSlots = pitch.slots.slice(
      selection.startIndex,
      selection.endIndex + 1,
    );
    if (chosenSlots.length === 0) return null;
    const first = chosenSlots[0];
    const last = chosenSlots[chosenSlots.length - 1];
    const hasMissingPrice = chosenSlots.some((s) => s.slotPrice === null);
    const totalPrice = hasMissingPrice
      ? null
      : chosenSlots.reduce((sum, s) => sum + (s.slotPrice ?? 0), 0);

    return {
      pitch,
      slots: chosenSlots,
      first,
      last,
      durationMinutes: chosenSlots.length * 30,
      totalPrice,
    };
  }, [pitches, selection]);

  function handleSlotPress(pitch: AvailabilityPitch, index: number) {
    const slot = pitch.slots[index];
    if (slot.status !== "AVAILABLE") return;

    if (!selection || selection.pitchId !== pitch.id) {
      setSelection({ pitchId: pitch.id, startIndex: index, endIndex: index });
      return;
    }

    const { startIndex, endIndex } = selection;

    if (startIndex === endIndex && index === startIndex) {
      setSelection(null);
      return;
    }

    if (index >= startIndex && index <= endIndex) {
      setSelection({ pitchId: pitch.id, startIndex: index, endIndex: index });
      return;
    }

    const nextStart = Math.min(startIndex, index);
    const nextEnd = Math.max(endIndex, index);
    const allAvailable = pitch.slots
      .slice(nextStart, nextEnd + 1)
      .every((s) => s.status === "AVAILABLE");

    if (!allAvailable) {
      setSelection({ pitchId: pitch.id, startIndex: index, endIndex: index });
      return;
    }

    setSelection({
      pitchId: pitch.id,
      startIndex: nextStart,
      endIndex: nextEnd,
    });
  }

  function handleConfirmHold() {
    if (!selectedSummary) return;
    holdMutation.mutate({
      pitchId: selectedSummary.pitch.id,
      startAt: selectedSummary.first.startAt,
      endAt: selectedSummary.last.endAt,
      ...(note.trim() ? { note: note.trim() } : {}),
    });
  }

  function isSlotSelected(pitchId: string, index: number): boolean {
    if (!selection || selection.pitchId !== pitchId) return false;
    return index >= selection.startIndex && index <= selection.endIndex;
  }

  function renderSlotStyle(
    slot: AvailabilitySlot,
    selected: boolean,
    isMine: boolean,
  ) {
    if (selected) {
      return { box: styles.slotSelected, text: styles.slotTextSelected };
    }
    if (isMine) {
      return { box: styles.slotMine, text: styles.slotTextMine };
    }
    switch (slot.status) {
      case "AVAILABLE":
        return { box: styles.slotAvailable, text: styles.slotTextAvailable };
      case "BOOKED":
        return { box: styles.slotBooked, text: styles.slotTextBooked };
      case "BLOCKED_LINKED":
        return { box: styles.slotLinked, text: styles.slotTextLinked };
      default:
        return { box: styles.slotPast, text: styles.slotTextPast };
    }
  }

  async function openGoogleMaps() {
    if (!complex) return;
    const hasCoords =
      Number.isFinite(complex.lat) &&
      Number.isFinite(complex.lng) &&
      (complex.lat !== 0 || complex.lng !== 0);
    const query = hasCoords
      ? `${complex.lat},${complex.lng}`
      : `${complex.name}, ${complex.address}, ${complex.district}, ${complex.city}`;
    const url = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert(
        "Không mở được Google Maps",
        "Vui lòng kiểm tra ứng dụng bản đồ hoặc trình duyệt trên thiết bị.",
      );
    }
  }

  return (
    <View style={styles.root}>
      <Stack.Screen
        options={{
          title: complex?.name ?? "Chi tiết cụm sân",
          headerBackTitle: "Quay lại",
          headerTintColor: "#0F8A43",
          headerTitleStyle: { color: "#14201A", fontWeight: "700" },
        }}
      />

      {complexQuery.isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#0F8A43" />
        </View>
      ) : complexQuery.error || !complex ? (
        <View style={styles.center}>
          <Text style={styles.errorText}>
            {getApiErrorMessage(
              complexQuery.error,
              "Không tải được thông tin cụm sân.",
            )}
          </Text>
          <Pressable
            style={styles.retryBtn}
            onPress={() => void complexQuery.refetch()}
          >
            <Text style={styles.retryText}>Thử lại</Text>
          </Pressable>
        </View>
      ) : (
        <ScrollView
          style={styles.flex}
          contentContainerStyle={{
            paddingBottom: selectedSummary
              ? 132 + insets.bottom
              : 32 + insets.bottom,
          }}
          refreshControl={
            <RefreshControl
              refreshing={
                availabilityQuery.isRefetching ||
                complexQuery.isRefetching ||
                reviewsQuery.isRefetching
              }
              onRefresh={() => {
                void complexQuery.refetch();
                void availabilityQuery.refetch();
                void myBookingsQuery.refetch();
                void reviewsQuery.refetch();
              }}
              tintColor="#0F8A43"
            />
          }
        >
          <View style={styles.infoCard}>
            <View style={styles.titleRow}>
              <Text style={styles.complexName}>{complex.name}</Text>
              <View style={styles.ratingBadge}>
                <Text style={styles.ratingText}>
                  {complex.averageRating !== null
                    ? `★ ${complex.averageRating} (${complex.reviewCount})`
                    : "Chưa có đánh giá"}
                </Text>
              </View>
            </View>

            <Text style={styles.address}>
              {complex.address}, {complex.district}
            </Text>
            <Text style={styles.hours}>
              Giờ mở cửa: {complex.openTime} – {complex.closeTime}
            </Text>

            <Pressable
              style={({ pressed }) => [
                styles.mapBtn,
                pressed && styles.mapBtnPressed,
              ]}
              onPress={() => void openGoogleMaps()}
            >
              <Ionicons name="location-outline" size={16} color="#1D4ED8" />
              <Text style={styles.mapBtnText}>Xem trên Google Maps</Text>
              <Ionicons name="open-outline" size={14} color="#1D4ED8" />
            </Pressable>

            {complex.description ? (
              <Text style={styles.description}>{complex.description}</Text>
            ) : null}

            {complex.amenities.length > 0 ? (
              <View style={styles.amenityRow}>
                {complex.amenities.map((amenity) => (
                  <View key={amenity} style={styles.amenityChip}>
                    <Text style={styles.amenityText}>{amenity}</Text>
                  </View>
                ))}
              </View>
            ) : null}
          </View>

          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Chọn ngày đặt sân</Text>
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.dateRow}
          >
            {dateOptions.map((item) => {
              const active = item.value === selectedDate;
              return (
                <Pressable
                  key={item.value}
                  style={[styles.dateChip, active && styles.dateChipActive]}
                  onPress={() => {
                    setSelectedDate(item.value);
                    setSelection(null);
                  }}
                >
                  <Text
                    style={[styles.dateTop, active && styles.dateTextActive]}
                  >
                    {item.top}
                  </Text>
                  <Text
                    style={[styles.dateBottom, active && styles.dateTextActive]}
                  >
                    {item.bottom}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {pitchTypes.length > 1 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filterRow}
            >
              <Pressable
                style={[
                  styles.filterChip,
                  pitchTypeFilter === undefined && styles.filterChipActive,
                ]}
                onPress={() => {
                  setPitchTypeFilter(undefined);
                  setSelection(null);
                }}
              >
                <Text
                  style={[
                    styles.filterText,
                    pitchTypeFilter === undefined && styles.filterTextActive,
                  ]}
                >
                  Tất cả sân
                </Text>
              </Pressable>
              {pitchTypes.map((type) => {
                const active = pitchTypeFilter === type;
                return (
                  <Pressable
                    key={type}
                    style={[
                      styles.filterChip,
                      active && styles.filterChipActive,
                    ]}
                    onPress={() => {
                      setPitchTypeFilter(type);
                      setSelection(null);
                    }}
                  >
                    <Text
                      style={[
                        styles.filterText,
                        active && styles.filterTextActive,
                      ]}
                    >
                      Sân {type}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : null}

          <View style={styles.legendRow}>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, styles.slotAvailable]} />
              <Text style={styles.legendLabel}>Trống</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, styles.slotSelected]} />
              <Text style={styles.legendLabel}>Đang chọn</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, styles.slotMine]} />
              <Text style={styles.legendLabel}>Của bạn</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, styles.slotBooked]} />
              <Text style={styles.legendLabel}>Đã đặt</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, styles.slotLinked]} />
              <Text style={styles.legendLabel}>Khóa sân gộp</Text>
            </View>
          </View>

          <Text style={styles.tipText}>
            Chạm slot đầu và slot cuối cùng trên một sân để chọn khung giờ liên
            tiếp (mỗi ô 30 phút).
          </Text>

          {availabilityQuery.isLoading ? (
            <View style={styles.loadingBlock}>
              <ActivityIndicator color="#0F8A43" />
              <Text style={styles.muted}>Đang tải lịch sân...</Text>
            </View>
          ) : availabilityQuery.error ? (
            <View style={styles.loadingBlock}>
              <Text style={styles.errorText}>
                {getApiErrorMessage(
                  availabilityQuery.error,
                  "Không tải được lịch trống.",
                )}
              </Text>
              <Pressable
                style={styles.retryBtn}
                onPress={() => void availabilityQuery.refetch()}
              >
                <Text style={styles.retryText}>Thử lại</Text>
              </Pressable>
            </View>
          ) : pitches.length === 0 ? (
            <View style={styles.loadingBlock}>
              <Text style={styles.muted}>Không có sân phù hợp bộ lọc này.</Text>
            </View>
          ) : (
            <View style={styles.pitchList}>
              {pitches.map((pitch) => (
                <View key={pitch.id} style={styles.pitchCard}>
                  <View style={styles.pitchHeader}>
                    <Text style={styles.pitchName}>{pitch.name}</Text>
                    <View style={styles.pitchBadge}>
                      <Text style={styles.pitchBadgeText}>
                        Sân {pitch.pitchType}
                      </Text>
                    </View>
                  </View>

                  {pitch.surface ? (
                    <Text style={styles.pitchMeta}>
                      Mặt sân: {pitchSurfaceLabel(pitch.surface)}
                    </Text>
                  ) : null}

                  {pitch.parentPitches.length > 0 ? (
                    <Text style={styles.linkHint}>
                      Thuộc sân gộp:{" "}
                      {pitch.parentPitches.map((p) => p.name).join(", ")}
                    </Text>
                  ) : null}

                  {pitch.childPitches.length > 0 ? (
                    <Text style={styles.linkHint}>
                      Gộp từ: {pitch.childPitches.map((p) => p.name).join(", ")}
                    </Text>
                  ) : null}

                  {pitch.slots.length === 0 ? (
                    <Text style={styles.muted}>
                      Đã hết khung giờ còn lại trong ngày này.
                    </Text>
                  ) : (
                    <View style={styles.ribbonGrid}>
                    {chunkSlots(pitch.slots, GRID_COLS).map((row, rowIndex) => {
                      const slotMeta = (idx: number) => {
                        if (idx < 0 || idx >= pitch.slots.length) return null;
                        const s = pitch.slots[idx];
                        const sel = isSlotSelected(pitch.id, idx);
                        const m = findMyBookingForSlot(pitch.id, s);
                        const groupKey = sel
                          ? `SEL:${pitch.id}`
                          : m
                            ? `ME:${m.booking.id}:${m.isLinked ? "L" : "P"}`
                            : (s.status === "BOOKED" ||
                                s.status === "BLOCKED_LINKED") &&
                                s.bookingGroupKey
                              ? `BK:${s.status}:${s.bookingGroupKey}`
                              : null;
                        return { slot: s, selected: sel, mine: m, groupKey };
                      };

                      return (
                        <View
                          key={`${pitch.id}-r-${rowIndex}`}
                          style={styles.gridRow}
                        >
                          {row.map((slot, col) => {
                            const index = rowIndex * GRID_COLS + col;
                            const curr = slotMeta(index)!;
                            const prev = slotMeta(index - 1);
                            const next = slotMeta(index + 1);

                            const isRowStart = col === 0;
                            const isRowEnd = col === GRID_COLS - 1;

                            const prevConnected = Boolean(
                              curr.groupKey &&
                                prev?.groupKey === curr.groupKey,
                            );
                            const nextConnected = Boolean(
                              curr.groupKey &&
                                next?.groupKey === curr.groupKey,
                            );
                            const wrappedFromPrev = prevConnected && isRowStart;
                            const wrapsToNext = nextConnected && isRowEnd;

                            const padLeft = isRowStart
                              ? 0
                              : prevConnected
                                ? 0
                                : 3;
                            const padRight = isRowEnd
                              ? 0
                              : nextConnected
                                ? 0
                                : 3;

                            const selected = curr.selected;
                            const mine = curr.mine;
                            const slotStyle = renderSlotStyle(
                              slot,
                              selected,
                              Boolean(mine),
                            );
                            const disabled =
                              slot.status !== "AVAILABLE" && !mine;

                            const baseLabel = mine
                              ? mine.isLinked
                                ? "Gộp bạn"
                                : mine.booking.status === "HOLD"
                                  ? "Giữ chỗ"
                                  : "Của bạn"
                              : selected
                                ? "Đang chọn"
                                : slot.status === "AVAILABLE"
                                  ? slot.slotPrice !== null
                                    ? `${Math.round(slot.slotPrice / 1000)}k`
                                    : "Trống"
                                  : slot.status === "BOOKED"
                                    ? "Đã đặt"
                                    : slot.status === "BLOCKED_LINKED"
                                      ? "Khóa gộp"
                                      : "Qua giờ";

                            const subLabel =
                              curr.groupKey && prevConnected
                                ? !nextConnected
                                  ? `-${slot.endTime}`
                                  : "..."
                                : baseLabel;

                            const accentColor = selected
                              ? "#0A6631"
                              : mine
                                ? "#2563EB"
                                : slot.status === "BOOKED"
                                  ? "#DC2626"
                                  : "#D97706";

                            const isGrouped = Boolean(curr.groupKey);

                            return (
                              <View
                                key={slot.startAt}
                                style={[
                                  styles.gridCol,
                                  {
                                    paddingLeft: padLeft,
                                    paddingRight: padRight,
                                  },
                                ]}
                              >
                                <Pressable
                                  style={[
                                    styles.slotCell,
                                    slotStyle.box,
                                    isGrouped && {
                                      borderTopLeftRadius: prevConnected
                                        ? 0
                                        : 8,
                                      borderBottomLeftRadius: prevConnected
                                        ? 0
                                        : 8,
                                      borderTopRightRadius: nextConnected
                                        ? 0
                                        : 8,
                                      borderBottomRightRadius: nextConnected
                                        ? 0
                                        : 8,
                                      borderLeftWidth: wrappedFromPrev
                                        ? 0
                                        : prevConnected
                                          ? 0
                                          : 2.5,
                                      borderLeftColor: !prevConnected
                                        ? accentColor
                                        : undefined,
                                      borderRightWidth: wrapsToNext
                                        ? 0
                                        : nextConnected
                                          ? 0
                                          : 1,
                                    },
                                  ]}
                                  disabled={disabled}
                                  onPress={() => {
                                    if (mine) {
                                      router.push({
                                        pathname: "/booking/[id]",
                                        params: { id: mine.booking.id },
                                      });
                                      return;
                                    }
                                    handleSlotPress(pitch, index);
                                  }}
                                >
                                  {wrappedFromPrev ? (
                                    <DashedCutEdge
                                      side="left"
                                      color={accentColor}
                                    />
                                  ) : null}
                                  {wrapsToNext ? (
                                    <DashedCutEdge
                                      side="right"
                                      color={accentColor}
                                    />
                                  ) : null}
                                  <Text
                                    style={[styles.slotTime, slotStyle.text]}
                                    numberOfLines={1}
                                    adjustsFontSizeToFit
                                    minimumFontScale={0.8}
                                  >
                                    {slot.startTime}
                                  </Text>
                                  <Text
                                    style={[styles.slotSub, slotStyle.text]}
                                    numberOfLines={1}
                                    adjustsFontSizeToFit
                                    minimumFontScale={0.75}
                                  >
                                    {subLabel}
                                  </Text>
                                </Pressable>
                              </View>
                            );
                          })}
                        </View>
                      );
                    })}
                    </View>
                  )}
                </View>
              ))}
            </View>
          )}

          <View style={styles.reviewsSection}>
            <View style={styles.reviewsHeader}>
              <View>
                <Text style={styles.sectionTitle}>Đánh giá cụm sân</Text>
                <Text style={styles.reviewSummary}>
                  {reviewSummary
                    ? `★ ${reviewSummary.averageRating} · ${reviewSummary.totalReviews} đánh giá`
                    : "Đang cập nhật điểm đánh giá"}
                </Text>
              </View>
              <Pressable onPress={() => router.push({ pathname: "/reviews/create", params: { complexId } })}>
                <Text style={styles.writeReview}>Viết đánh giá</Text>
              </Pressable>
            </View>
            {reviewsQuery.isLoading ? (
              <ActivityIndicator color="#0F8A43" />
            ) : reviewsQuery.error ? (
              <View style={styles.loadingBlock}>
                <Text style={styles.errorText}>
                  {getApiErrorMessage(reviewsQuery.error, "Không tải được đánh giá.")}
                </Text>
                <Pressable style={styles.retryBtn} onPress={() => void reviewsQuery.refetch()}>
                  <Text style={styles.retryText}>Thử lại</Text>
                </Pressable>
              </View>
            ) : reviews.length === 0 ? (
              <Text style={styles.muted}>Chưa có đánh giá nào cho cụm sân này.</Text>
            ) : (
              <>
                {reviews.map((review) => (
                  <View key={review.id} style={styles.reviewCard}>
                    <View style={styles.reviewTop}>
                      <Text style={styles.reviewerName}>{review.reviewer.fullName}</Text>
                      <Text style={styles.reviewStars}>{"★".repeat(review.rating)}{"☆".repeat(5 - review.rating)}</Text>
                    </View>
                    {review.comment ? <Text style={styles.reviewComment}>{review.comment}</Text> : null}
                    <Text style={styles.reviewDate}>{new Date(review.createdAt).toLocaleDateString("vi-VN")}</Text>
                  </View>
                ))}
                {reviewsQuery.hasNextPage ? (
                  <Pressable style={styles.moreButton} disabled={reviewsQuery.isFetchingNextPage} onPress={() => void reviewsQuery.fetchNextPage()}>
                    {reviewsQuery.isFetchingNextPage ? <ActivityIndicator color="#0F8A43" /> : <Text style={styles.moreText}>Xem thêm đánh giá</Text>}
                  </Pressable>
                ) : null}
              </>
            )}
          </View>
        </ScrollView>
      )}

      {selectedSummary ? (
        <View
          style={[
            styles.bottomBar,
            { paddingBottom: Math.max(insets.bottom, 12) },
          ]}
        >
          <View style={styles.bottomInfo}>
            <Text style={styles.bottomTitle} numberOfLines={1}>
              {selectedSummary.pitch.name} · {selectedSummary.first.startTime} –{" "}
              {selectedSummary.last.endTime}
            </Text>
            <Text style={styles.bottomSubtitle}>
              {selectedSummary.durationMinutes} phút ·{" "}
              {selectedSummary.totalPrice !== null
                ? formatVnd(selectedSummary.totalPrice)
                : "Đang tính giá"}
            </Text>
          </View>
          <Pressable
            style={styles.holdBtn}
            onPress={() => setConfirmVisible(true)}
          >
            <Text style={styles.holdBtnText}>Giữ chỗ</Text>
          </Pressable>
        </View>
      ) : null}

      <Modal
        visible={confirmVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setConfirmVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { paddingBottom: Math.max(insets.bottom, 20) },
            ]}
          >
            <Text style={styles.modalTitle}>Xác nhận giữ chỗ</Text>

            {selectedSummary ? (
              <View style={styles.summaryBox}>
                <Text style={styles.summaryLine}>
                  Sân:{" "}
                  <Text style={styles.bold}>{selectedSummary.pitch.name}</Text>{" "}
                  (Sân {selectedSummary.pitch.pitchType})
                </Text>
                <Text style={styles.summaryLine}>
                  Ngày: <Text style={styles.bold}>{selectedDate}</Text>
                </Text>
                <Text style={styles.summaryLine}>
                  Giờ:{" "}
                  <Text style={styles.bold}>
                    {selectedSummary.first.startTime} –{" "}
                    {selectedSummary.last.endTime}
                  </Text>{" "}
                  ({selectedSummary.durationMinutes} phút)
                </Text>
                <Text style={styles.summaryLine}>
                  Tạm tính:{" "}
                  <Text style={[styles.bold, styles.priceHighlight]}>
                    {selectedSummary.totalPrice !== null
                      ? formatVnd(selectedSummary.totalPrice)
                      : "Tính bởi hệ thống"}
                  </Text>
                </Text>
              </View>
            ) : null}

            <Text style={styles.inputLabel}>
              Ghi chú cho chủ sân (không bắt buộc)
            </Text>
            <TextInput
              style={styles.noteInput}
              value={note}
              onChangeText={setNote}
              placeholder="VD: Thuê thêm 2 trái bóng hoặc áo bib..."
              placeholderTextColor="#94A3B8"
              multiline
              maxLength={500}
            />

            <View style={styles.modalActions}>
              <Pressable
                style={styles.modalCancelBtn}
                disabled={holdMutation.isPending}
                onPress={() => setConfirmVisible(false)}
              >
                <Text style={styles.modalCancelText}>Quay lại</Text>
              </Pressable>
              <Pressable
                style={[
                  styles.modalConfirmBtn,
                  holdMutation.isPending && styles.disabledBtn,
                ]}
                disabled={holdMutation.isPending}
                onPress={handleConfirmHold}
              >
                {holdMutation.isPending ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.modalConfirmText}>Giữ chỗ ngay</Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F5F7F6" },
  flex: { flex: 1 },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 12,
  },
  infoCard: {
    backgroundColor: "#FFFFFF",
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: "#E2E8F0",
    gap: 6,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 8,
  },
  complexName: { flex: 1, fontSize: 19, fontWeight: "800", color: "#14201A" },
  ratingBadge: {
    backgroundColor: "#FEF3C7",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  ratingText: { fontSize: 12, fontWeight: "700", color: "#92400E" },
  address: { fontSize: 13, color: "#475569", lineHeight: 19 },
  hours: { fontSize: 13, color: "#0F8A43", fontWeight: "600" },
  mapBtn: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#EFF6FF",
    borderWidth: 1,
    borderColor: "#BFDBFE",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
    marginTop: 2,
  },
  mapBtnPressed: { opacity: 0.72 },
  mapBtnText: { fontSize: 13, fontWeight: "700", color: "#1D4ED8" },
  description: { fontSize: 13, color: "#334155", lineHeight: 19, marginTop: 2 },
  amenityRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6 },
  amenityChip: {
    backgroundColor: "#F1F5F9",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  amenityText: { fontSize: 12, color: "#334155", fontWeight: "500" },
  sectionHeader: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8 },
  sectionTitle: { fontSize: 15, fontWeight: "700", color: "#14201A" },
  dateRow: { paddingHorizontal: 16, gap: 8, paddingBottom: 8 },
  dateChip: {
    width: 68,
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#DCE5DF",
    paddingVertical: 10,
    alignItems: "center",
    gap: 2,
  },
  dateChipActive: { backgroundColor: "#0F8A43", borderColor: "#0F8A43" },
  dateTop: { fontSize: 12, fontWeight: "600", color: "#64748B" },
  dateBottom: { fontSize: 14, fontWeight: "800", color: "#14201A" },
  dateTextActive: { color: "#FFFFFF" },
  filterRow: { paddingHorizontal: 16, paddingVertical: 8, gap: 8 },
  filterChip: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#DCE5DF",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  filterChipActive: { backgroundColor: "#14201A", borderColor: "#14201A" },
  filterText: { fontSize: 12, fontWeight: "600", color: "#475569" },
  filterTextActive: { color: "#FFFFFF" },
  legendRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 14,
    paddingHorizontal: 16,
    paddingTop: 6,
  },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  legendDot: { width: 14, height: 14, borderRadius: 4, borderWidth: 1 },
  legendLabel: { fontSize: 12, color: "#475569" },
  tipText: {
    fontSize: 12,
    color: "#64748B",
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 12,
  },
  loadingBlock: { alignItems: "center", padding: 32, gap: 10 },
  muted: { fontSize: 13, color: "#64748B" },
  pitchList: { paddingHorizontal: 16, gap: 14 },
  pitchCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#DCE5DF",
    padding: 14,
    gap: 6,
  },
  pitchHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  pitchName: { fontSize: 16, fontWeight: "800", color: "#14201A" },
  pitchBadge: {
    backgroundColor: "#E6F5EC",
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
  },
  pitchBadgeText: { fontSize: 11, fontWeight: "700", color: "#0A6631" },
  pitchMeta: { fontSize: 12, color: "#64748B" },
  linkHint: { fontSize: 12, color: "#B45309", fontWeight: "500" },
  ribbonGrid: {
    gap: 6,
    marginTop: 6,
  },
  gridRow: {
    flexDirection: "row",
  },
  gridCol: {
    width: "25%",
  },
  slotCell: {
    height: 46,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 4,
    alignItems: "center",
    justifyContent: "center",
    gap: 1,
    position: "relative",
    overflow: "hidden",
  },
  dashedEdge: {
    position: "absolute",
    top: 3,
    bottom: 3,
    width: 2.5,
    justifyContent: "space-between",
  },
  dashedEdgeLeft: { left: 0 },
  dashedEdgeRight: { right: 0 },
  dashSegment: {
    width: 2.5,
    height: 6,
    borderRadius: 1,
    opacity: 0.78,
  },
  slotAvailable: { backgroundColor: "#F0FDF4", borderColor: "#86EFAC" },
  slotSelected: { backgroundColor: "#0F8A43", borderColor: "#0A6631" },
  slotMine: { backgroundColor: "#DBEAFE", borderColor: "#3B82F6" },
  slotBooked: { backgroundColor: "#FEE2E2", borderColor: "#FCA5A5" },
  slotLinked: { backgroundColor: "#FEF3C7", borderColor: "#FCD34D" },
  slotPast: { backgroundColor: "#F1F5F9", borderColor: "#E2E8F0" },
  slotTime: { fontSize: 12, fontWeight: "700" },
  slotSub: { fontSize: 10, fontWeight: "600" },
  slotTextAvailable: { color: "#166534" },
  slotTextSelected: { color: "#FFFFFF" },
  slotTextMine: { color: "#1E40AF" },
  slotTextBooked: { color: "#991B1B" },
  slotTextLinked: { color: "#92400E" },
  slotTextPast: { color: "#94A3B8" },
  bottomBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "#FFFFFF",
    borderTopWidth: 1,
    borderTopColor: "#CBD5E1",
    paddingHorizontal: 16,
    paddingTop: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  bottomInfo: { flex: 1, gap: 2 },
  bottomTitle: { fontSize: 14, fontWeight: "800", color: "#14201A" },
  bottomSubtitle: { fontSize: 13, fontWeight: "700", color: "#0F8A43" },
  holdBtn: {
    backgroundColor: "#0F8A43",
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: 10,
  },
  holdBtnText: { color: "#FFFFFF", fontSize: 15, fontWeight: "800" },
  errorText: { fontSize: 14, color: "#DC2626", textAlign: "center" },
  retryBtn: {
    backgroundColor: "#0F8A43",
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 8,
  },
  retryText: { color: "#FFFFFF", fontWeight: "700" },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.45)",
    justifyContent: "flex-end",
  },
  modalCard: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    gap: 12,
  },
  modalTitle: { fontSize: 18, fontWeight: "800", color: "#14201A" },
  summaryBox: {
    backgroundColor: "#F8FAFC",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 12,
    gap: 5,
  },
  summaryLine: { fontSize: 14, color: "#334155" },
  bold: { fontWeight: "700", color: "#14201A" },
  priceHighlight: { color: "#0F8A43" },
  inputLabel: { fontSize: 13, fontWeight: "600", color: "#475569" },
  noteInput: {
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 10,
    padding: 12,
    fontSize: 14,
    color: "#14201A",
    minHeight: 72,
    textAlignVertical: "top",
  },
  modalActions: { flexDirection: "row", gap: 10, marginTop: 4 },
  modalCancelBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: "center",
  },
  modalCancelText: { fontSize: 15, fontWeight: "700", color: "#475569" },
  modalConfirmBtn: {
    flex: 1.4,
    backgroundColor: "#0F8A43",
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: "center",
  },
  disabledBtn: { opacity: 0.65 },
  modalConfirmText: { fontSize: 15, fontWeight: "800", color: "#FFFFFF" },
  reviewsSection: { padding: 16, gap: 10 },
  reviewsHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
  },
  reviewSummary: { fontSize: 12, color: "#64748B", marginTop: 3 },
  writeReview: { fontSize: 13, fontWeight: "800", color: "#0F8A43" },
  reviewCard: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#DCE5DF",
    borderRadius: 12,
    padding: 12,
    gap: 5,
  },
  reviewTop: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  reviewerName: { flex: 1, fontSize: 14, fontWeight: "800", color: "#14201A" },
  reviewStars: { fontSize: 13, color: "#F59E0B" },
  reviewComment: { fontSize: 13, lineHeight: 19, color: "#334155" },
  reviewDate: { fontSize: 11, color: "#94A3B8" },
  moreButton: {
    borderWidth: 1,
    borderColor: "#0F8A43",
    borderRadius: 9,
    paddingVertical: 10,
    alignItems: "center",
  },
  moreText: { color: "#0F8A43", fontWeight: "800" },
});
