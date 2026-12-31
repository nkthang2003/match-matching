import { Ionicons } from "@expo/vector-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Stack, useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { listMyBookingsApi } from "@/features/bookings/bookings.api";
import { createMatchApi } from "@/features/matches/matches.api";
import { listMyTeamsApi } from "@/features/teams/teams.api";
import { getApiErrorMessage } from "@/services/api";
import { useAuthStore } from "@/store/auth.store";
import type { CostSplitType, MatchMode, PlayerPosition, SkillLevel } from "@/types/api";
import {
  formatNumberDots,
  formatVnDateTime,
  parseDigitsNumber,
} from "@/utils/format";

export default function CreateMatchScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const bookings = useQuery({
    queryKey: ["bookings", "me", "match-eligible"],
    queryFn: async () => {
      const [confirmed, checkedIn] = await Promise.all([
        listMyBookingsApi({ status: "CONFIRMED", limit: 50 }),
        listMyBookingsApi({ status: "CHECKED_IN", limit: 50 }),
      ]);
      return [...confirmed.items, ...checkedIn.items];
    },
  });
  const teams = useQuery({ queryKey: ["teams", "me"], queryFn: listMyTeamsApi });
  const [bookingId, setBookingId] = useState<string>();
  const [bookingDropdownOpen, setBookingDropdownOpen] = useState(false);
  const [nowMs] = useState(() => Date.now());
  const [hostTeamId, setHostTeamId] = useState<string>();
  const [teamDropdownOpen, setTeamDropdownOpen] = useState(false);
  const [mode, setMode] = useState<MatchMode>("VERSUS_TEAM");
  const [skillLevel, setSkillLevel] = useState<SkillLevel>("INTERMEDIATE");
  const [costSplitType, setCostSplitType] = useState<CostSplitType>("SPLIT_50_50");
  const [jerseyColor, setJerseyColor] = useState("");
  const [description, setDescription] = useState("");
  const [recruitPickup, setRecruitPickup] = useState(false);
  const [totalNeeded, setTotalNeeded] = useState("1");
  const [feePerPlayer, setFeePerPlayer] = useState("0");
  const [positions, setPositions] = useState<PlayerPosition[]>([]);
  const [autoApprove, setAutoApprove] = useState(false);
  const [pickupNote, setPickupNote] = useState("");
  const allBookings = (bookings.data ?? []).filter(
    (b) => new Date(b.endAt).getTime() > nowMs,
  );
  const selectedBooking =
    allBookings.find((b) => b.id === bookingId && !b.match) ?? null;
  const captainedTeams = (teams.data ?? []).filter((team) => team.captainId === user?.id);
  const selectedHostTeam = captainedTeams.find((team) => team.id === hostTeamId) ?? null;
  const feeAmount = parseDigitsNumber(feePerPlayer);
  const pickupValid =
    Number.isInteger(Number(totalNeeded)) &&
    Number(totalNeeded) >= 1 &&
    Number(totalNeeded) <= 30 &&
    Number.isFinite(feeAmount) &&
    feeAmount >= 0;
  const valid = Boolean(selectedBooking && hostTeamId && (!recruitPickup || pickupValid));
  const mutation = useMutation({
    mutationFn: () => createMatchApi({
      bookingId: bookingId!,
      hostTeamId: hostTeamId!,
      mode,
      skillLevel,
      costSplitType: mode === "INTERNAL" ? "PER_PLAYER" : costSplitType,
      jerseyColor: jerseyColor.trim() || undefined,
      description: description.trim() || undefined,
      pickup: recruitPickup ? {
        totalNeeded: Number(totalNeeded),
        feePerPlayer: feeAmount,
        neededPositions: positions,
        autoApprove,
        note: pickupNote.trim() || undefined,
      } : undefined,
    }),
    onSuccess: (match) => {
      void queryClient.invalidateQueries({ queryKey: ["matches"] });
      void queryClient.invalidateQueries({ queryKey: ["pickup"] });
      router.replace({ pathname: "/matches/[id]", params: { id: match.id } });
    },
  });

  return <SafeAreaView style={styles.root} edges={["bottom"]}>
    <Stack.Screen options={{ headerShown: true, title: "Tạo kèo" }} />
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Label text="Hình thức trận đấu *" />
      <ModeChoice active={mode === "VERSUS_TEAM"} title="Đá với đội khác" description="Tìm một đội đối thủ, nhận lời mời cáp kèo và chốt lịch thi đấu." onPress={() => setMode("VERSUS_TEAM")} />
      <ModeChoice active={mode === "INTERNAL"} title="Đá nội bộ" description="Thành viên tự tổ chức trong đội. Không chia đội A/B và không nhận lời mời đối thủ." onPress={() => setMode("INTERNAL")} />

      <Label text="Chọn sân đã đặt *" />
      {bookings.isLoading ? (
        <ActivityIndicator />
      ) : allBookings.length ? (
        <View style={styles.dropdownWrap}>
          <Pressable
            style={[
              styles.dropdownTrigger,
              bookingDropdownOpen && styles.dropdownTriggerOpen,
            ]}
            onPress={() => {
              setBookingDropdownOpen((open) => !open);
              setTeamDropdownOpen(false);
            }}
          >
            <View style={styles.dropdownCopy}>
              {selectedBooking ? (
                <>
                  <Text style={styles.dropdownSelectedTitle} numberOfLines={1}>
                    {selectedBooking.pitch.complex.name} ·{" "}
                    {selectedBooking.pitch.name}
                  </Text>
                  <Text style={styles.dropdownMeta} numberOfLines={1}>
                    {formatVnDateTime(selectedBooking.startAt)} ·{" "}
                    {selectedBooking.bookingCode}
                  </Text>
                </>
              ) : (
                <Text style={styles.dropdownPlaceholder}>
                  Chọn đơn đặt sân...
                </Text>
              )}
            </View>
            <Ionicons
              name={bookingDropdownOpen ? "chevron-up" : "chevron-down"}
              size={20}
              color="#475569"
            />
          </Pressable>

          {bookingDropdownOpen ? (
            <View style={styles.dropdownMenu}>
              {allBookings.map((booking, idx) => {
                const hasMatch = Boolean(booking.match);
                const active = !hasMatch && bookingId === booking.id;
                return (
                  <Pressable
                    key={booking.id}
                    disabled={hasMatch}
                    style={[
                      styles.dropdownItem,
                      idx > 0 && styles.dropdownItemDivider,
                      active && styles.dropdownItemActive,
                      hasMatch && styles.dropdownItemDisabled,
                    ]}
                    onPress={() => {
                      if (hasMatch) return;
                      setBookingId(booking.id);
                      setBookingDropdownOpen(false);
                    }}
                  >
                    <View style={styles.dropdownCopy}>
                      <Text
                        style={[
                          styles.dropdownItemTitle,
                          active && styles.dropdownItemTitleActive,
                          hasMatch && styles.dropdownItemTitleDisabled,
                        ]}
                        numberOfLines={1}
                      >
                        {booking.pitch.complex.name} · {booking.pitch.name}
                      </Text>
                      <Text style={styles.dropdownMeta} numberOfLines={1}>
                        {formatVnDateTime(booking.startAt)} ·{" "}
                        {booking.bookingCode}
                      </Text>
                    </View>
                    {hasMatch ? (
                      <Text style={styles.alreadyMatchedBadge}>Đã tạo kèo</Text>
                    ) : active ? (
                      <Ionicons
                        name="checkmark-circle"
                        size={20}
                        color="#0F8A43"
                      />
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          ) : null}
        </View>
      ) : (
        <Text style={styles.error}>
          Bạn cần một đơn đặt sân CONFIRMED hoặc CHECKED_IN chưa gắn với kèo
          khác.
        </Text>
      )}

      <Label text="Chọn đội của bạn (bạn là đội trưởng) *" />
      {captainedTeams.length ? (
        <View style={styles.dropdownWrap}>
          <Pressable
            style={[
              styles.dropdownTrigger,
              teamDropdownOpen && styles.dropdownTriggerOpen,
            ]}
            onPress={() => {
              setTeamDropdownOpen((open) => !open);
              setBookingDropdownOpen(false);
            }}
          >
            <View style={styles.dropdownCopy}>
              {selectedHostTeam ? (
                <>
                  <Text style={styles.dropdownSelectedTitle} numberOfLines={1}>
                    {selectedHostTeam.name}
                  </Text>
                  <Text style={styles.dropdownMeta}>
                    {selectedHostTeam._count.members} thành viên
                    {selectedHostTeam.area ? ` · ${selectedHostTeam.area}` : ""}
                  </Text>
                </>
              ) : (
                <Text style={styles.dropdownPlaceholder}>
                  Chọn đội bóng...
                </Text>
              )}
            </View>
            <Ionicons
              name={teamDropdownOpen ? "chevron-up" : "chevron-down"}
              size={20}
              color="#475569"
            />
          </Pressable>

          {teamDropdownOpen ? (
            <View style={styles.dropdownMenu}>
              {captainedTeams.map((team, idx) => {
                const active = hostTeamId === team.id;
                return (
                  <Pressable
                    key={team.id}
                    style={[
                      styles.dropdownItem,
                      idx > 0 && styles.dropdownItemDivider,
                      active && styles.dropdownItemActive,
                    ]}
                    onPress={() => {
                      setHostTeamId(team.id);
                      setTeamDropdownOpen(false);
                    }}
                  >
                    <View style={styles.dropdownCopy}>
                      <Text
                        style={[
                          styles.dropdownItemTitle,
                          active && styles.dropdownItemTitleActive,
                        ]}
                        numberOfLines={1}
                      >
                        {team.name}
                      </Text>
                      <Text style={styles.dropdownMeta}>
                        {team._count.members} thành viên
                        {team.area ? ` · ${team.area}` : ""}
                      </Text>
                    </View>
                    {active ? (
                      <Ionicons
                        name="checkmark-circle"
                        size={20}
                        color="#0F8A43"
                      />
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          ) : null}
        </View>
      ) : (
        <Text style={styles.error}>
          Bạn cần là đội trưởng của một đội trước khi tạo kèo.
        </Text>
      )}

      <View style={styles.pickupToggle}>
        <Text style={[styles.sectionTitle, styles.toggleCopy]}>
          Tuyển vãng lai
        </Text>
        <Switch value={recruitPickup} onValueChange={setRecruitPickup} />
      </View>
      {recruitPickup ? <View style={styles.section}>
        <View>
          <Label text="Tổng số người cần *" />
          <PlayerCountStepper value={totalNeeded} onChange={setTotalNeeded} min={1} max={30} />
        </View>
        <Field
          label="Phí mỗi người (đ)"
          value={feePerPlayer}
          onChange={(text) => setFeePerPlayer(formatNumberDots(text))}
          keyboardType="number-pad"
          placeholder="0"
        />
        <Label text="Vị trí cần" />
        <View style={styles.row}>{(["GK", "DF", "MF", "FW"] as PlayerPosition[]).map((position) => <Choice key={position} on={positions.includes(position)} label={position} onPress={() => setPositions((current) => current.includes(position) ? current.filter((item) => item !== position) : [...current, position])} />)}</View>
        <View style={styles.switchRow}><Text>Tự động duyệt khi còn chỗ</Text><Switch value={autoApprove} onValueChange={setAutoApprove} /></View>
        <Field label="Ghi chú tuyển người" value={pickupNote} onChange={setPickupNote} multiline />
      </View> : null}

      <Label text="Trình độ" /><Options value={skillLevel} set={(value) => setSkillLevel(value as SkillLevel)} items={[["BEGINNER", "Mới chơi"], ["INTERMEDIATE", "Trung bình"], ["ADVANCED", "Nâng cao"], ["SEMI_PRO", "Bán chuyên"]]} />
      {mode === "VERSUS_TEAM" ? (
        <>
          <Label text="Chia chi phí" />
          <Options
            value={costSplitType}
            set={(value) => setCostSplitType(value as CostSplitType)}
            items={[
              ["SPLIT_50_50", "50/50"],
              ["SPLIT_60_40", "60/40"],
              ["HOST_PAYS", "Chủ nhà trả"],
              ["LOSER_PAYS", "Đội thua trả"],
              ["PER_PLAYER", "Theo người"],
            ]}
          />
        </>
      ) : null}
      <Field label="Màu áo" value={jerseyColor} onChange={setJerseyColor} />
      <Field label="Mô tả" value={description} onChange={setDescription} multiline />
      {mutation.error ? <Text style={styles.error}>{getApiErrorMessage(mutation.error, "Không tạo được kèo.")}</Text> : null}
      <Pressable disabled={!valid || mutation.isPending} style={[styles.submit, (!valid || mutation.isPending) && styles.disabled]} onPress={() => mutation.mutate()}><Text style={styles.submitText}>{mutation.isPending ? "Đang tạo..." : "Tạo kèo"}</Text></Pressable>
    </ScrollView>
  </SafeAreaView>;
}

function ModeChoice({ active, title, description, onPress }: { active: boolean; title: string; description: string; onPress: () => void }) { return <Pressable style={[styles.modeCard, active && styles.modeCardOn]} onPress={onPress}><Text style={[styles.modeTitle, active && styles.modeTitleOn]}>{title}</Text><Text style={[styles.help, active && styles.modeHelpOn]}>{description}</Text></Pressable>; }
function Label({ text }: { text: string }) { return <Text style={styles.label}>{text}</Text>; }
function Field({ label, value, onChange, multiline, keyboardType, placeholder }: { label: string; value: string; onChange: (value: string) => void; multiline?: boolean; keyboardType?: "number-pad"; placeholder?: string }) { return <View><Label text={label} /><TextInput style={[styles.input, multiline && styles.multiline]} value={value} onChangeText={onChange} multiline={multiline} keyboardType={keyboardType} placeholder={placeholder} placeholderTextColor="#94A3B8" /></View>; }
function PlayerCountStepper({ value, onChange, min, max }: { value: string; onChange: (value: string) => void; min: number; max: number }) {
  const parsed = Number.parseInt(value, 10);
  const count = Number.isFinite(parsed) ? parsed : min;
  const canDec = count > min;
  const canInc = count < max;
  return (
    <View style={styles.stepper}>
      <Pressable
        style={[styles.stepperBtn, !canDec && styles.stepperBtnDisabled]}
        disabled={!canDec}
        onPress={() => onChange(String(Math.max(min, count - 1)))}
        accessibilityLabel="Giảm số người cần"
      >
        <Ionicons name="remove" size={20} color={canDec ? "#0A6631" : "#94A3B8"} />
      </Pressable>
      <TextInput
        style={styles.stepperInput}
        value={value}
        onChangeText={(text) => onChange(text.replace(/[^0-9]/g, ""))}
        keyboardType="number-pad"
        textAlign="center"
        maxLength={2}
      />
      <Pressable
        style={[styles.stepperBtn, !canInc && styles.stepperBtnDisabled]}
        disabled={!canInc}
        onPress={() => onChange(String(Math.min(max, count + 1)))}
        accessibilityLabel="Tăng số người cần"
      >
        <Ionicons name="add" size={20} color={canInc ? "#0A6631" : "#94A3B8"} />
      </Pressable>
    </View>
  );
}
function Options({ items, value, set }: { items: string[][]; value: string; set: (value: string) => void }) { return <View style={styles.row}>{items.map(([itemValue, label]) => <Choice key={itemValue} label={label} on={value === itemValue} onPress={() => set(itemValue)} />)}</View>; }
function Choice({ on, label, onPress }: { on: boolean; label: string; onPress: () => void }) { return <Pressable style={[styles.choice, on && styles.choiceOn]} onPress={onPress}><Text style={[styles.choiceText, on && styles.choiceTextOn]}>{label}</Text></Pressable>; }

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F5F7F6" }, content: { padding: 16, gap: 10, paddingBottom: 40 }, label: { fontWeight: "800", color: "#334155", marginTop: 4 },
  modeCard: { padding: 14, borderWidth: 2, borderColor: "#CBD5E1", borderRadius: 14, backgroundColor: "white", gap: 4 }, modeCardOn: { borderColor: "#0F8A43", backgroundColor: "#EEF7F1" }, modeTitle: { fontSize: 16, fontWeight: "900", color: "#334155" }, modeTitleOn: { color: "#0A6631" }, modeHelpOn: { color: "#285E3E" },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 7 }, options: { gap: 7 }, choice: { paddingHorizontal: 11, paddingVertical: 9, borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 9, backgroundColor: "white" }, choiceOn: { backgroundColor: "#0F8A43", borderColor: "#0F8A43" }, choiceText: { color: "#475569", fontSize: 13 }, choiceTextOn: { color: "white", fontWeight: "800" },
  input: { backgroundColor: "white", borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 10, padding: 11, marginTop: 5 }, multiline: { minHeight: 80, textAlignVertical: "top" }, section: { backgroundColor: "#EEF7F1", borderRadius: 14, padding: 12, gap: 9 }, sectionTitle: { fontSize: 16, fontWeight: "900", color: "#0A6631" }, pickupToggle: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, backgroundColor: "white", borderRadius: 14, padding: 14, borderWidth: 1, borderColor: "#DCE5DF" }, toggleCopy: { flex: 1, gap: 3 }, help: { color: "#64748B", fontSize: 13, lineHeight: 18 }, switchRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  submit: { backgroundColor: "#0F8A43", padding: 14, borderRadius: 11, alignItems: "center", marginTop: 8 }, submitText: { color: "white", fontWeight: "900" }, disabled: { opacity: 0.5 }, error: { color: "#DC2626" },
  dropdownWrap: { gap: 6 },
  dropdownTrigger: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  dropdownTriggerOpen: { borderColor: "#0F8A43" },
  dropdownCopy: { flex: 1, gap: 2 },
  dropdownPlaceholder: { color: "#94A3B8", fontSize: 14, fontWeight: "600" },
  dropdownSelectedTitle: { color: "#14201A", fontSize: 14, fontWeight: "800" },
  dropdownMeta: { color: "#64748B", fontSize: 12, fontWeight: "600" },
  dropdownMenu: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#DCE5DF",
    borderRadius: 12,
    overflow: "hidden",
  },
  dropdownItem: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  dropdownItemDivider: {
    borderTopWidth: 1,
    borderTopColor: "#EEF2F0",
  },
  dropdownItemActive: { backgroundColor: "#F0FDF4" },
  dropdownItemDisabled: { backgroundColor: "#F8FAFC", opacity: 0.65 },
  dropdownItemTitle: { color: "#14201A", fontSize: 14, fontWeight: "700" },
  dropdownItemTitleActive: { color: "#0A6631", fontWeight: "800" },
  dropdownItemTitleDisabled: { color: "#64748B" },
  alreadyMatchedBadge: {
    fontSize: 11,
    fontWeight: "800",
    color: "#64748B",
    backgroundColor: "#E2E8F0",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    overflow: "hidden",
  },
  stepper: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 12,
    marginTop: 5,
    overflow: "hidden",
    alignSelf: "flex-start",
  },
  stepperBtn: {
    width: 46,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F0FDF4",
  },
  stepperBtnDisabled: { backgroundColor: "#F1F5F9" },
  stepperInput: {
    width: 64,
    height: 44,
    fontSize: 16,
    fontWeight: "800",
    color: "#14201A",
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: "#E2E8F0",
  },
});
