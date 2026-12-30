import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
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
import {
  listCalendarEventsApi,
  listCalendarRemindersApi,
  updateCalendarReminderApi,
  upsertCalendarReminderApi,
} from "@/features/calendar/calendar.api";
import { getApiErrorMessage } from "@/services/api";
import type {
  CalendarEvent,
  CalendarEventType,
  CalendarReminder,
  ReminderMinutesBefore,
} from "@/types/api";
import {
  cancelLocalReminder,
  registerPushTokenIfPermissionGranted,
  reminderStableKey,
  requestReminderPermission,
  scheduleLocalReminder,
} from "@/utils/notifications";
import { matchStatusLabel } from "@/utils/format";

const FILTERS: { label: string; value: CalendarEventType | "ALL" }[] = [
  { label: "Tất cả", value: "ALL" },
  { label: "Đặt sân", value: "BOOKING" },
  { label: "Trận đấu", value: "MATCH" },
  { label: "Vãng lai", value: "PICKUP" },
];
const REMINDER_OPTIONS: { label: string; value: ReminderMinutesBefore }[] = [
  { label: "24 giờ", value: 1440 },
  { label: "2 giờ", value: 120 },
  { label: "30 phút", value: 30 },
];
const WEEKDAYS = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
const EVENT_COLORS: Record<CalendarEventType, string> = {
  BOOKING: "#2563EB",
  MATCH: "#0F8A43",
  PICKUP: "#D97706",
};
const EMPTY_EVENTS: CalendarEvent[] = [];
const EMPTY_REMINDERS: CalendarReminder[] = [];

function startOfMonth(value: Date) {
  return new Date(value.getFullYear(), value.getMonth(), 1);
}
function endOfMonth(value: Date) {
  return new Date(value.getFullYear(), value.getMonth() + 1, 1);
}
function dateKey(value: Date | string) {
  const date = typeof value === "string" ? new Date(value) : value;
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}
function sameMonth(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();
}
function initialSelectedDate(month: Date) {
  const now = new Date();
  return sameMonth(month, now) ? dateKey(now) : dateKey(startOfMonth(month));
}
function monthCells(month: Date) {
  const first = startOfMonth(month);
  const gridStart = new Date(first);
  gridStart.setDate(first.getDate() - first.getDay());
  return Array.from({ length: 42 }, (_, index) => {
    const value = new Date(gridStart);
    value.setDate(gridStart.getDate() + index);
    return value;
  });
}
function formatTime(iso: string) {
  return new Intl.DateTimeFormat("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}
function eventLabel(type: CalendarEventType) {
  return type === "BOOKING" ? "Đặt sân" : type === "MATCH" ? "Trận đấu" : "Vãng lai";
}

export default function CalendarScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [month, setMonth] = useState(() => startOfMonth(new Date()));
  const [selectedDate, setSelectedDate] = useState(() => dateKey(new Date()));
  const [filter, setFilter] = useState<CalendarEventType | "ALL">("ALL");
  const [pendingKeys, setPendingKeys] = useState<Set<string>>(() => new Set());
  const range = useMemo(
    () => ({ from: startOfMonth(month).toISOString(), to: endOfMonth(month).toISOString() }),
    [month],
  );
  const calendarQuery = useQuery({
    queryKey: ["calendar", range.from, range.to],
    queryFn: async () => {
      const [events, reminders] = await Promise.all([
        listCalendarEventsApi(range),
        listCalendarRemindersApi(),
      ]);
      return { events, reminders };
    },
  });
  const events = calendarQuery.data?.events ?? EMPTY_EVENTS;
  const reminders = calendarQuery.data?.reminders ?? EMPTY_REMINDERS;
  const visibleEvents = useMemo(
    () =>
      events.filter(
        (event) =>
          dateKey(event.startAt) === selectedDate &&
          (filter === "ALL" || event.eventType === filter),
      ),
    [events, filter, selectedDate],
  );
  const eventCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const event of events) {
      if (filter !== "ALL" && event.eventType !== filter) continue;
      const key = dateKey(event.startAt);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
  }, [events, filter]);

  function moveMonth(delta: number) {
    const next = new Date(month.getFullYear(), month.getMonth() + delta, 1);
    setMonth(next);
    setSelectedDate(initialSelectedDate(next));
  }

  function setPending(key: string, pending: boolean) {
    setPendingKeys((current) => {
      const next = new Set(current);
      if (pending) next.add(key);
      else next.delete(key);
      return next;
    });
  }

  async function toggleReminder(
    event: CalendarEvent,
    minutesBefore: ReminderMinutesBefore,
  ) {
    const key = reminderStableKey(event.eventType, event.eventId, minutesBefore);
    if (pendingKeys.has(key)) return;
    const existing = reminders.find(
      (item) =>
        item.eventType === event.eventType &&
        item.eventId === event.eventId &&
        item.minutesBefore === minutesBefore,
    );
    setPending(key, true);
    try {
      if (existing?.isEnabled) {
        await updateCalendarReminderApi(existing.id, false);
        await cancelLocalReminder({ reminderId: existing.id, stableKey: key });
      } else {
        const permission = await requestReminderPermission();
        if (permission !== "granted") {
          Alert.alert(
            "Chưa thể bật nhắc lịch",
            permission === "denied"
              ? "Bạn đã từ chối quyền thông báo. Hãy bật quyền trong Cài đặt thiết bị rồi thử lại."
              : "Thiết bị hoặc bản chạy này không hỗ trợ thông báo cục bộ.",
          );
          return;
        }
        const result = await upsertCalendarReminderApi({
          eventType: event.eventType,
          eventId: event.eventId,
          minutesBefore,
          isEnabled: true,
        });
        const pushRegistration = await registerPushTokenIfPermissionGranted();
        const localResult =
          pushRegistration === "registered"
            ? "scheduled"
            : await scheduleLocalReminder(result.reminder, result.event);
        if (localResult === "past") {
          Alert.alert(
            "Đã lưu nhắc lịch",
            "Mốc nhắc cục bộ đã qua, nhưng nhắc lịch vẫn được lưu trên máy chủ.",
          );
        } else if (localResult === "failed" || localResult === "unsupported") {
          Alert.alert(
            "Đã lưu nhắc lịch",
            "Không thể tạo bản nhắc cục bộ. Máy chủ vẫn là nguồn nhắc lịch chính.",
          );
        }
      }
      await queryClient.invalidateQueries({ queryKey: ["calendar"] });
    } catch (error) {
      Alert.alert("Không thể cập nhật nhắc lịch", getApiErrorMessage(error));
    } finally {
      setPending(key, false);
    }
  }

  const cells = monthCells(month);
  const selectedLabel = new Intl.DateTimeFormat("vi-VN", {
    weekday: "long",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(`${selectedDate}T12:00:00`));

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={calendarQuery.isRefetching && !calendarQuery.isLoading}
          onRefresh={() => void calendarQuery.refetch()}
          colors={["#0F8A43"]}
        />
      }
    >
      <View style={styles.monthHeader}>
        <Pressable style={styles.monthButton} onPress={() => moveMonth(-1)}>
          <Text style={styles.monthButtonText}>‹</Text>
        </Pressable>
        <Text style={styles.monthTitle}>
          Tháng {month.getMonth() + 1}/{month.getFullYear()}
        </Text>
        <Pressable style={styles.monthButton} onPress={() => moveMonth(1)}>
          <Text style={styles.monthButtonText}>›</Text>
        </Pressable>
      </View>

      <View style={styles.filters}>
        {FILTERS.map((item) => (
          <Pressable
            key={item.value}
            style={[styles.filterChip, filter === item.value && styles.filterChipActive]}
            onPress={() => setFilter(item.value)}
          >
            <Text style={[styles.filterText, filter === item.value && styles.filterTextActive]}>
              {item.label}
            </Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.calendarCard}>
        <View style={styles.weekRow}>
          {WEEKDAYS.map((day) => (
            <Text key={day} style={styles.weekday}>{day}</Text>
          ))}
        </View>
        <View style={styles.grid}>
          {cells.map((day) => {
            const key = dateKey(day);
            const selected = key === selectedDate;
            const inMonth = sameMonth(day, month);
            const count = eventCounts.get(key) ?? 0;
            return (
              <Pressable
                key={key}
                style={[styles.dayCell, selected && styles.dayCellSelected]}
                onPress={() => {
                  if (!inMonth) {
                    const next = startOfMonth(day);
                    setMonth(next);
                  }
                  setSelectedDate(key);
                }}
              >
                <Text
                  style={[
                    styles.dayText,
                    !inMonth && styles.dayTextMuted,
                    selected && styles.dayTextSelected,
                  ]}
                >
                  {day.getDate()}
                </Text>
                {count > 0 ? (
                  <View style={[styles.eventDot, selected && styles.eventDotSelected]}>
                    <Text style={[styles.eventCount, selected && styles.eventCountSelected]}>
                      {count}
                    </Text>
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      </View>

      <Text style={styles.selectedDate}>{selectedLabel}</Text>
      {calendarQuery.isLoading ? (
        <View style={styles.stateBox}>
          <ActivityIndicator size="large" color="#0F8A43" />
          <Text style={styles.stateText}>Đang tải lịch...</Text>
        </View>
      ) : calendarQuery.isError ? (
        <View style={styles.stateBox}>
          <Text style={styles.errorTitle}>Không tải được lịch</Text>
          <Text style={styles.stateText}>{getApiErrorMessage(calendarQuery.error)}</Text>
          <Pressable style={styles.retryButton} onPress={() => void calendarQuery.refetch()}>
            <Text style={styles.retryText}>Thử lại</Text>
          </Pressable>
        </View>
      ) : visibleEvents.length === 0 ? (
        <View style={styles.stateBox}>
          <Text style={styles.emptyIcon}>📅</Text>
          <Text style={styles.emptyTitle}>Không có sự kiện</Text>
          <Text style={styles.stateText}>Ngày này chưa có lịch phù hợp với bộ lọc.</Text>
        </View>
      ) : (
        <View style={styles.eventList}>
          {visibleEvents.map((event) => (
            <EventCard
              key={`${event.eventType}:${event.eventId}`}
              event={event}
              reminders={reminders}
              pendingKeys={pendingKeys}
              onToggleReminder={toggleReminder}
              onOpen={() => router.push(event.route as never)}
            />
          ))}
        </View>
      )}
    </ScrollView>
  );
}

function EventCard({
  event,
  reminders,
  pendingKeys,
  onToggleReminder,
  onOpen,
}: {
  event: CalendarEvent;
  reminders: CalendarReminder[];
  pendingKeys: Set<string>;
  onToggleReminder: (event: CalendarEvent, minutes: ReminderMinutesBefore) => void;
  onOpen: () => void;
}) {
  const color = EVENT_COLORS[event.eventType];
  return (
    <View style={[styles.eventCard, { borderLeftColor: color }]}>
      <Pressable onPress={onOpen} style={styles.eventMain}>
        <View style={styles.eventTopRow}>
          <View style={[styles.typeBadge, { backgroundColor: `${color}18` }]}>
            <Text style={[styles.typeText, { color }]}>{eventLabel(event.eventType)}</Text>
          </View>
          <Text style={styles.status}>{event.eventType === "MATCH" ? matchStatusLabel(event.status) : event.status}</Text>
        </View>
        <Text style={styles.eventTitle}>{event.title}</Text>
        <Text style={styles.eventTime}>
          {formatTime(event.startAt)} – {formatTime(event.endAt)}
        </Text>
        <Text style={styles.eventVenue}>{event.venue}</Text>
        <Text style={styles.eventAddress}>{event.address}, {event.district}</Text>
        <Text style={styles.openHint}>Chạm để xem chi tiết ›</Text>
      </Pressable>
      <View style={styles.reminderArea}>
        <Text style={styles.reminderTitle}>Nhắc tôi trước</Text>
        <View style={styles.reminderRow}>
          {REMINDER_OPTIONS.map((option) => {
            const reminder = reminders.find(
              (item) =>
                item.eventType === event.eventType &&
                item.eventId === event.eventId &&
                item.minutesBefore === option.value,
            );
            const enabled = reminder?.isEnabled === true;
            const key = reminderStableKey(event.eventType, event.eventId, option.value);
            const pending = pendingKeys.has(key);
            return (
              <Pressable
                key={option.value}
                disabled={pending}
                style={[
                  styles.reminderChip,
                  enabled && styles.reminderChipEnabled,
                  pending && styles.reminderChipPending,
                ]}
                onPress={() => onToggleReminder(event, option.value)}
              >
                {pending ? (
                  <ActivityIndicator size="small" color={enabled ? "#FFFFFF" : "#0F8A43"} />
                ) : (
                  <Text style={[styles.reminderText, enabled && styles.reminderTextEnabled]}>
                    {enabled ? "✓ " : ""}{option.label}
                  </Text>
                )}
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F5F7F6" },
  content: { padding: 16, paddingBottom: 40, gap: 14 },
  monthHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  monthButton: { width: 40, height: 40, borderRadius: 20, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "#DCE5DF" },
  monthButtonText: { fontSize: 28, lineHeight: 30, color: "#0F8A43" },
  monthTitle: { fontSize: 19, fontWeight: "800", color: "#14201A" },
  filters: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  filterChip: { paddingHorizontal: 13, paddingVertical: 8, borderRadius: 999, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#DCE5DF" },
  filterChipActive: { backgroundColor: "#0F8A43", borderColor: "#0F8A43" },
  filterText: { color: "#475569", fontSize: 13, fontWeight: "600" },
  filterTextActive: { color: "#FFFFFF" },
  calendarCard: { backgroundColor: "#FFFFFF", borderRadius: 16, padding: 10, borderWidth: 1, borderColor: "#DCE5DF" },
  weekRow: { flexDirection: "row", marginBottom: 4 },
  weekday: { width: "14.2857%", textAlign: "center", color: "#64748B", fontSize: 12, fontWeight: "700", paddingVertical: 7 },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  dayCell: { width: "14.2857%", height: 48, borderRadius: 10, alignItems: "center", justifyContent: "center", gap: 2 },
  dayCellSelected: { backgroundColor: "#0F8A43" },
  dayText: { color: "#1E293B", fontSize: 14, fontWeight: "600" },
  dayTextMuted: { color: "#CBD5E1" },
  dayTextSelected: { color: "#FFFFFF", fontWeight: "800" },
  eventDot: { minWidth: 16, height: 16, paddingHorizontal: 4, borderRadius: 8, backgroundColor: "#DCFCE7", alignItems: "center", justifyContent: "center" },
  eventDotSelected: { backgroundColor: "#FFFFFF" },
  eventCount: { fontSize: 9, fontWeight: "800", color: "#0F8A43" },
  eventCountSelected: { color: "#0F8A43" },
  selectedDate: { fontSize: 16, fontWeight: "800", color: "#14201A", textTransform: "capitalize" },
  stateBox: { minHeight: 180, backgroundColor: "#FFFFFF", borderRadius: 14, borderWidth: 1, borderColor: "#DCE5DF", alignItems: "center", justifyContent: "center", padding: 22, gap: 9 },
  stateText: { color: "#64748B", textAlign: "center", lineHeight: 20 },
  errorTitle: { fontSize: 16, fontWeight: "800", color: "#B91C1C" },
  retryButton: { marginTop: 5, backgroundColor: "#0F8A43", paddingHorizontal: 18, paddingVertical: 10, borderRadius: 10 },
  retryText: { color: "#FFFFFF", fontWeight: "700" },
  emptyIcon: { fontSize: 30 },
  emptyTitle: { fontSize: 16, fontWeight: "800", color: "#334155" },
  eventList: { gap: 12 },
  eventCard: { backgroundColor: "#FFFFFF", borderRadius: 14, borderWidth: 1, borderColor: "#DCE5DF", borderLeftWidth: 5, overflow: "hidden" },
  eventMain: { padding: 14, gap: 5 },
  eventTopRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  typeBadge: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999 },
  typeText: { fontSize: 11, fontWeight: "800" },
  status: { color: "#64748B", fontSize: 11, fontWeight: "700" },
  eventTitle: { marginTop: 3, color: "#14201A", fontSize: 16, fontWeight: "800" },
  eventTime: { color: "#0F8A43", fontSize: 14, fontWeight: "800" },
  eventVenue: { color: "#334155", fontSize: 14, fontWeight: "700" },
  eventAddress: { color: "#64748B", fontSize: 12, lineHeight: 17 },
  openHint: { marginTop: 3, color: "#0F8A43", fontSize: 12, fontWeight: "700" },
  reminderArea: { borderTopWidth: 1, borderTopColor: "#EEF2F0", backgroundColor: "#FAFCFB", padding: 12, gap: 8 },
  reminderTitle: { color: "#64748B", fontSize: 12, fontWeight: "700" },
  reminderRow: { flexDirection: "row", gap: 8 },
  reminderChip: { flex: 1, minHeight: 36, borderRadius: 9, borderWidth: 1, borderColor: "#B8C8BF", backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center", paddingHorizontal: 5 },
  reminderChipEnabled: { backgroundColor: "#0F8A43", borderColor: "#0F8A43" },
  reminderChipPending: { opacity: 0.65 },
  reminderText: { color: "#476055", fontSize: 11, fontWeight: "700" },
  reminderTextEnabled: { color: "#FFFFFF" },
});
