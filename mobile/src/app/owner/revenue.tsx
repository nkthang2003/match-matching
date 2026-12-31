import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { Redirect, Stack } from "expo-router";
import { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  getOwnerRevenueReportApi,
  listOwnerComplexesApi,
} from "@/features/owner/owner.api";
import { getApiErrorMessage } from "@/services/api";
import { useAuthStore } from "@/store/auth.store";
import type { OwnerRevenuePeriod } from "@/types/api";
import { formatVnd } from "@/utils/format";

const PERIODS: { value: OwnerRevenuePeriod; label: string }[] = [
  { value: "day", label: "Hôm nay" },
  { value: "week", label: "7 ngày" },
  { value: "month", label: "Tháng này" },
];

const PROVIDER_META: Record<
  string,
  { label: string; color: string; bg: string }
> = {
  VIETQR: { label: "VietQR", color: "#1D4ED8", bg: "#DBEAFE" },
  MOMO: { label: "MoMo", color: "#A50064", bg: "#FDF2F8" },
  CASH: { label: "Tiền mặt", color: "#0F8A43", bg: "#E6F5EC" },
  OTHER: { label: "Khác", color: "#4F46E5", bg: "#EEF2FF" },
  VNPAY: { label: "VNPay", color: "#0284C7", bg: "#E0F2FE" },
  MOCK: { label: "MOCK", color: "#64748B", bg: "#F1F5F9" },
};

function formatCompactVnd(amount: number): string {
  if (amount >= 1_000_000) {
    return `${(amount / 1_000_000).toFixed(amount >= 10_000_000 ? 0 : 1)}tr`;
  }
  if (amount >= 1_000) {
    return `${Math.round(amount / 1_000)}k`;
  }
  return String(amount);
}

export default function OwnerRevenueScreen() {
  const role = useAuthStore((s) => s.user?.role);
  const isOwner = role === "OWNER" || role === "ADMIN";
  const [period, setPeriod] = useState<OwnerRevenuePeriod>("week");
  const [complexId, setComplexId] = useState<string | undefined>(undefined);

  const complexesQuery = useQuery({
    queryKey: ["owner", "complexes"],
    queryFn: listOwnerComplexesApi,
    enabled: isOwner,
  });

  const reportQuery = useQuery({
    queryKey: ["owner", "revenue", period, complexId ?? "ALL"],
    queryFn: () => getOwnerRevenueReportApi({ period, complexId }),
    enabled: isOwner,
  });

  if (role && !isOwner) {
    return <Redirect href="/" />;
  }

  const complexes = complexesQuery.data ?? [];
  const report = reportQuery.data;
  const maxSeriesValue = Math.max(
    1,
    ...(report?.series.map((s) => s.collectedRevenue) ?? [0]),
  );
  const maxPitchCount = Math.max(
    1,
    ...(report?.topPitches.map((p) => p.bookingCount) ?? [0]),
  );

  return (
    <SafeAreaView style={styles.safe} edges={["bottom"]}>
      <Stack.Screen
        options={{
          headerShown: true,
          title: "Báo cáo doanh thu",
          headerTintColor: "#0F8A43",
          headerTitleStyle: { color: "#14201A", fontWeight: "700" },
        }}
      />

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={reportQuery.isRefetching}
            onRefresh={() => void reportQuery.refetch()}
            tintColor="#0F8A43"
          />
        }
      >
        <View style={styles.segment}>
          {PERIODS.map((item) => {
            const active = item.value === period;
            return (
              <Pressable
                key={item.value}
                style={[styles.segmentItem, active && styles.segmentActive]}
                onPress={() => setPeriod(item.value)}
              >
                <Text
                  style={[
                    styles.segmentText,
                    active && styles.segmentTextActive,
                  ]}
                >
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {complexes.length > 1 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.complexRow}
          >
            <Pressable
              style={[
                styles.chip,
                complexId === undefined && styles.chipActive,
              ]}
              onPress={() => setComplexId(undefined)}
            >
              <Text
                style={[
                  styles.chipText,
                  complexId === undefined && styles.chipTextActive,
                ]}
              >
                Tất cả cụm sân
              </Text>
            </Pressable>
            {complexes.map((c) => {
              const active = c.id === complexId;
              return (
                <Pressable
                  key={c.id}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => setComplexId(c.id)}
                >
                  <Text
                    style={[styles.chipText, active && styles.chipTextActive]}
                  >
                    {c.name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}

        {reportQuery.isLoading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color="#0F8A43" />
            <Text style={styles.muted}>Đang tổng hợp báo cáo...</Text>
          </View>
        ) : reportQuery.error || !report ? (
          <View style={styles.center}>
            <Text style={styles.errorText}>
              {getApiErrorMessage(
                reportQuery.error,
                "Không tải được báo cáo doanh thu.",
              )}
            </Text>
            <Pressable
              style={styles.retryBtn}
              onPress={() => void reportQuery.refetch()}
            >
              <Text style={styles.retryText}>Thử lại</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <View style={styles.heroCard}>
              <View style={styles.heroTop}>
                <Text style={styles.heroLabel}>Doanh thu thực thu</Text>
                <Text style={styles.heroRange}>
                  {report.range.startDate.slice(5).replace("-", "/")} –{" "}
                  {report.range.endDate.slice(5).replace("-", "/")}
                </Text>
              </View>
              <Text style={styles.heroValue}>
                {formatVnd(report.summary.collectedRevenue)}
              </Text>
              <View style={styles.heroMetaRow}>
                <View style={styles.heroMetaItem}>
                  <Text style={styles.heroMetaLabel}>Giá trị đơn</Text>
                  <Text style={styles.heroMetaVal}>
                    {formatVnd(report.summary.grossBookingValue)}
                  </Text>
                </View>
                <View style={styles.heroMetaDivider} />
                <View style={styles.heroMetaItem}>
                  <Text style={styles.heroMetaLabel}>Còn chưa thu</Text>
                  <Text style={[styles.heroMetaVal, styles.heroWarnVal]}>
                    {formatVnd(report.summary.outstandingAmount)}
                  </Text>
                </View>
              </View>
            </View>

            <View style={styles.kpiRow}>
              <View style={styles.kpiCard}>
                <Ionicons name="receipt-outline" size={18} color="#0F8A43" />
                <Text style={styles.kpiVal}>
                  {report.summary.totalBookings}
                </Text>
                <Text style={styles.kpiLabel}>Đơn hợp lệ</Text>
              </View>
              <View style={styles.kpiCard}>
                <Ionicons
                  name="close-circle-outline"
                  size={18}
                  color="#DC2626"
                />
                <Text style={[styles.kpiVal, styles.kpiDanger]}>
                  {report.summary.cancelledBookings}
                </Text>
                <Text style={styles.kpiLabel}>Đơn đã hủy</Text>
              </View>
              <View style={styles.kpiCard}>
                <Ionicons name="hourglass-outline" size={18} color="#B45309" />
                <Text style={[styles.kpiVal, styles.kpiWarn]} numberOfLines={1} adjustsFontSizeToFit>
                  {formatCompactVnd(report.summary.refundPendingAmount)}
                </Text>
                <Text style={styles.kpiLabel}>Chờ hoàn cọc</Text>
              </View>
            </View>

            {/* Biểu đồ doanh thu */}
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <Text style={styles.cardTitle}>
                  {period === "month"
                    ? "Doanh thu theo tuần trong tháng"
                    : "Doanh thu 7 ngày gần nhất"}
                </Text>
                <Text style={styles.cardSub}>Thực thu</Text>
              </View>
              <View style={styles.chartRow}>
                {report.series.map((bar) => {
                  const pctHeight =
                    bar.collectedRevenue > 0
                      ? Math.max(8, (bar.collectedRevenue / maxSeriesValue) * 100)
                      : 3;
                  const isToday = bar.key === report.range.endDate;
                  return (
                    <View key={bar.key} style={styles.barCol}>
                      <Text style={styles.barAmount} numberOfLines={1}>
                        {bar.collectedRevenue > 0
                          ? formatCompactVnd(bar.collectedRevenue)
                          : ""}
                      </Text>
                      <View style={styles.barTrack}>
                        <View
                          style={[
                            styles.barFill,
                            {
                              height: `${pctHeight}%`,
                              backgroundColor:
                                bar.collectedRevenue === 0
                                  ? "#E2E8F0"
                                  : isToday
                                    ? "#0F8A43"
                                    : "#4ADE80",
                            },
                          ]}
                        />
                      </View>
                      <Text
                        style={[
                          styles.barLabel,
                          isToday && styles.barLabelActive,
                        ]}
                      >
                        {bar.label}
                      </Text>
                      <Text style={styles.barSubLabel}>{bar.subLabel}</Text>
                    </View>
                  );
                })}
              </View>
            </View>

            {/* Tỷ lệ lấp đầy giờ vàng vs giờ thường */}
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <Text style={styles.cardTitle}>Tỷ lệ lấp đầy sân</Text>
                <View style={styles.overallBadge}>
                  <Text style={styles.overallBadgeText}>
                    Chung {report.occupancy.overallRate}%
                  </Text>
                </View>
              </View>

              <OccupancyBar
                icon="flame-outline"
                label="Khung giờ vàng"
                hint="T2–T6 (17:00–22:00) & cả ngày T7–CN"
                rate={report.occupancy.peakRate}
                booked={report.occupancy.peakBookedSlots}
                capacity={report.occupancy.peakCapacitySlots}
                color="#D97706"
                trackBg="#FEF3C7"
              />
              <OccupancyBar
                icon="sunny-outline"
                label="Khung giờ thường"
                hint="Các khung giờ mở cửa còn lại"
                rate={report.occupancy.normalRate}
                booked={report.occupancy.normalBookedSlots}
                capacity={report.occupancy.normalCapacitySlots}
                color="#0F8A43"
                trackBg="#DCFCE7"
              />
            </View>

            {/* Cơ cấu phương thức thanh toán */}
            {report.paymentBreakdown.length > 0 ? (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Doanh thu theo hình thức</Text>
                {report.paymentBreakdown.map((item) => {
                  const meta = PROVIDER_META[item.provider] ?? {
                    label: item.provider,
                    color: "#475569",
                    bg: "#F1F5F9",
                  };
                  return (
                    <View key={item.provider} style={styles.payRow}>
                      <View
                        style={[styles.payBadge, { backgroundColor: meta.bg }]}
                      >
                        <Text
                          style={[styles.payBadgeText, { color: meta.color }]}
                        >
                          {meta.label}
                        </Text>
                      </View>
                      <View style={styles.payBarTrack}>
                        <View
                          style={[
                            styles.payBarFill,
                            {
                              width: `${Math.max(4, item.percent)}%`,
                              backgroundColor: meta.color,
                            },
                          ]}
                        />
                      </View>
                      <View style={styles.payRight}>
                        <Text style={styles.payAmount}>
                          {formatVnd(item.amount)}
                        </Text>
                        <Text style={styles.payPercent}>{item.percent}%</Text>
                      </View>
                    </View>
                  );
                })}
              </View>
            ) : null}

            {/* Top sân đặt nhiều nhất */}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Top sân đặt nhiều nhất</Text>
              {report.topPitches.length === 0 ? (
                <Text style={styles.muted}>
                  Chưa có đơn đặt sân hợp lệ trong khoảng thời gian này.
                </Text>
              ) : (
                report.topPitches.map((pitch, idx) => (
                  <View key={pitch.pitchId} style={styles.topPitchRow}>
                    <View
                      style={[
                        styles.rankBadge,
                        idx === 0 && styles.rankFirst,
                        idx === 1 && styles.rankSecond,
                      ]}
                    >
                      <Text
                        style={[
                          styles.rankText,
                          idx <= 1 && styles.rankTextDark,
                        ]}
                      >
                        {idx + 1}
                      </Text>
                    </View>
                    <View style={styles.topPitchBody}>
                      <View style={styles.topPitchHead}>
                        <Text style={styles.topPitchName} numberOfLines={1}>
                          {pitch.pitchName} · Sân {pitch.pitchType}
                        </Text>
                        <Text style={styles.topPitchRevenue}>
                          {formatVnd(pitch.revenue)}
                        </Text>
                      </View>
                      <Text style={styles.topPitchMeta} numberOfLines={1}>
                        {pitch.complexName} · {pitch.bookingCount} đơn ·{" "}
                        {pitch.bookedHours} giờ
                      </Text>
                      <View style={styles.pitchBarTrack}>
                        <View
                          style={[
                            styles.pitchBarFill,
                            {
                              width: `${Math.max(8, (pitch.bookingCount / maxPitchCount) * 100)}%`,
                            },
                          ]}
                        />
                      </View>
                    </View>
                  </View>
                ))
              )}
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function OccupancyBar({
  icon,
  label,
  hint,
  rate,
  booked,
  capacity,
  color,
  trackBg,
}: {
  icon: "flame-outline" | "sunny-outline";
  label: string;
  hint: string;
  rate: number;
  booked: number;
  capacity: number;
  color: string;
  trackBg: string;
}) {
  return (
    <View style={styles.occBlock}>
      <View style={styles.occTop}>
        <View style={styles.occLeft}>
          <Ionicons name={icon} size={16} color={color} />
          <View>
            <Text style={styles.occLabel}>{label}</Text>
            <Text style={styles.occHint}>{hint}</Text>
          </View>
        </View>
        <View style={styles.occRight}>
          <Text style={[styles.occRate, { color }]}>{rate}%</Text>
          <Text style={styles.occSlots}>
            {booked}/{capacity} ô
          </Text>
        </View>
      </View>
      <View style={[styles.occTrack, { backgroundColor: trackBg }]}>
        <View
          style={[
            styles.occFill,
            {
              width: `${Math.min(100, Math.max(rate > 0 ? 4 : 0, rate))}%`,
              backgroundColor: color,
            },
          ]}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#F5F7F6" },
  content: { padding: 16, gap: 12, paddingBottom: 36 },
  segment: {
    flexDirection: "row",
    backgroundColor: "#E2E8F0",
    borderRadius: 12,
    padding: 4,
    gap: 4,
  },
  segmentItem: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 9,
    borderRadius: 9,
  },
  segmentActive: { backgroundColor: "#FFFFFF" },
  segmentText: { fontSize: 13, fontWeight: "700", color: "#64748B" },
  segmentTextActive: { color: "#0F8A43", fontWeight: "800" },
  complexRow: { gap: 8, paddingVertical: 2 },
  chip: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#DCE5DF",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  chipActive: { backgroundColor: "#14201A", borderColor: "#14201A" },
  chipText: { fontSize: 12, fontWeight: "700", color: "#475569" },
  chipTextActive: { color: "#FFFFFF" },
  center: { alignItems: "center", paddingVertical: 48, gap: 10 },
  muted: { fontSize: 13, color: "#64748B" },
  errorText: { fontSize: 14, color: "#DC2626", textAlign: "center" },
  retryBtn: {
    backgroundColor: "#0F8A43",
    borderRadius: 9,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  retryText: { color: "#FFFFFF", fontWeight: "800" },
  heroCard: {
    backgroundColor: "#0B1F16",
    borderRadius: 18,
    padding: 18,
    gap: 8,
  },
  heroTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  heroLabel: { fontSize: 13, color: "#A7F3D0", fontWeight: "700" },
  heroRange: { fontSize: 11.5, color: "#94A3B8", fontWeight: "600" },
  heroValue: { fontSize: 30, fontWeight: "900", color: "#FFFFFF" },
  heroMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.12)",
    paddingTop: 12,
    marginTop: 4,
    gap: 12,
  },
  heroMetaItem: { flex: 1, gap: 2 },
  heroMetaDivider: {
    width: 1,
    height: 30,
    backgroundColor: "rgba(255,255,255,0.16)",
  },
  heroMetaLabel: { fontSize: 11.5, color: "#94A3B8", fontWeight: "600" },
  heroMetaVal: { fontSize: 14.5, color: "#E2E8F0", fontWeight: "800" },
  heroWarnVal: { color: "#FCA5A5" },
  kpiRow: { flexDirection: "row", gap: 8 },
  kpiCard: {
    flex: 1,
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#DCE5DF",
    padding: 12,
    alignItems: "center",
    gap: 4,
  },
  kpiVal: { fontSize: 20, fontWeight: "900", color: "#14201A" },
  kpiDanger: { color: "#DC2626" },
  kpiWarn: { color: "#B45309" },
  kpiLabel: { fontSize: 11.5, fontWeight: "600", color: "#64748B" },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#DCE5DF",
    padding: 14,
    gap: 12,
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  cardTitle: { fontSize: 15, fontWeight: "800", color: "#14201A" },
  cardSub: { fontSize: 11.5, color: "#64748B", fontWeight: "600" },
  chartRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    height: 156,
    gap: 6,
    paddingTop: 6,
  },
  barCol: {
    flex: 1,
    alignItems: "center",
    height: "100%",
    justifyContent: "flex-end",
    gap: 4,
  },
  barAmount: { fontSize: 9.5, fontWeight: "700", color: "#475569", height: 14 },
  barTrack: {
    flex: 1,
    width: "72%",
    maxWidth: 32,
    justifyContent: "flex-end",
    backgroundColor: "#F1F5F9",
    borderRadius: 6,
    overflow: "hidden",
  },
  barFill: { width: "100%", borderRadius: 6 },
  barLabel: { fontSize: 11, fontWeight: "700", color: "#475569" },
  barLabelActive: { color: "#0F8A43", fontWeight: "900" },
  barSubLabel: { fontSize: 9.5, color: "#94A3B8" },
  overallBadge: {
    backgroundColor: "#E6F5EC",
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
  },
  overallBadgeText: { fontSize: 11, fontWeight: "800", color: "#0A6631" },
  occBlock: { gap: 6 },
  occTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  occLeft: { flexDirection: "row", alignItems: "center", gap: 8, flex: 1 },
  occLabel: { fontSize: 13.5, fontWeight: "800", color: "#14201A" },
  occHint: { fontSize: 11, color: "#64748B" },
  occRight: { alignItems: "flex-end" },
  occRate: { fontSize: 16, fontWeight: "900" },
  occSlots: { fontSize: 10.5, color: "#64748B", fontWeight: "600" },
  occTrack: { height: 10, borderRadius: 999, overflow: "hidden" },
  occFill: { height: "100%", borderRadius: 999 },
  payRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  payBadge: {
    width: 72,
    paddingVertical: 4,
    borderRadius: 8,
    alignItems: "center",
  },
  payBadgeText: { fontSize: 11, fontWeight: "800" },
  payBarTrack: {
    flex: 1,
    height: 8,
    backgroundColor: "#F1F5F9",
    borderRadius: 999,
    overflow: "hidden",
  },
  payBarFill: { height: "100%", borderRadius: 999 },
  payRight: { width: 92, alignItems: "flex-end" },
  payAmount: { fontSize: 12.5, fontWeight: "800", color: "#14201A" },
  payPercent: { fontSize: 10.5, color: "#64748B", fontWeight: "600" },
  topPitchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  rankBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "#F1F5F9",
    alignItems: "center",
    justifyContent: "center",
  },
  rankFirst: { backgroundColor: "#FDE68A" },
  rankSecond: { backgroundColor: "#E2E8F0" },
  rankText: { fontSize: 12, fontWeight: "900", color: "#475569" },
  rankTextDark: { color: "#14201A" },
  topPitchBody: { flex: 1, gap: 3 },
  topPitchHead: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  topPitchName: { flex: 1, fontSize: 13.5, fontWeight: "800", color: "#14201A" },
  topPitchRevenue: { fontSize: 13, fontWeight: "800", color: "#0F8A43" },
  topPitchMeta: { fontSize: 11.5, color: "#64748B" },
  pitchBarTrack: {
    height: 6,
    backgroundColor: "#EEF2F0",
    borderRadius: 999,
    overflow: "hidden",
    marginTop: 2,
  },
  pitchBarFill: {
    height: "100%",
    backgroundColor: "#0F8A43",
    borderRadius: 999,
  },
});
