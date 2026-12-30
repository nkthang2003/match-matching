import { Ionicons } from "@expo/vector-icons";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { createPickupApi } from "@/features/pickup/pickup.api";
import { getApiErrorMessage } from "@/services/api";
import type { PlayerPosition } from "@/types/api";
import { formatNumberDots, parseDigitsNumber } from "@/utils/format";

const MIN_SLOTS = 1;
const MAX_SLOTS = 30;

export default function CreatePickup() {
  const { matchId } = useLocalSearchParams<{ matchId: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const [needed, setNeeded] = useState("1");
  const [fee, setFee] = useState("0");
  const [note, setNote] = useState("");
  const [auto, setAuto] = useState(false);
  const [positions, setPositions] = useState<PlayerPosition[]>([]);

  const feeAmount = parseDigitsNumber(fee);

  const mutation = useMutation({
    mutationFn: () =>
      createPickupApi({
        matchId,
        totalNeeded: Number(needed),
        feePerPlayer: feeAmount,
        neededPositions: positions,
        autoApprove: auto,
        note: note.trim() || undefined,
      }),
    onSuccess: (p) => {
      void qc.invalidateQueries({ queryKey: ["pickup"] });
      void qc.invalidateQueries({ queryKey: ["matches"] });
      router.replace({ pathname: "/pickup/[id]", params: { id: p.id } });
    },
  });

  const parsedNeeded = Number.parseInt(needed, 10);
  const count = Number.isFinite(parsedNeeded) ? parsedNeeded : MIN_SLOTS;
  const canDec = count > MIN_SLOTS;
  const canInc = count < MAX_SLOTS;
  const valid =
    !!matchId &&
    Number.isInteger(Number(needed)) &&
    Number(needed) >= MIN_SLOTS &&
    Number(needed) <= MAX_SLOTS &&
    Number.isFinite(feeAmount) &&
    feeAmount >= 0;

  return (
    <SafeAreaView style={s.root} edges={["bottom"]}>
      <Stack.Screen options={{ headerShown: true, title: "Mở tuyển vãng lai" }} />
      <ScrollView contentContainerStyle={s.content}>
        <Text style={s.label}>Tổng số người cần *</Text>
        <View style={s.stepper}>
          <Pressable
            style={[s.stepperBtn, !canDec && s.stepperBtnDisabled]}
            disabled={!canDec}
            onPress={() => setNeeded(String(Math.max(MIN_SLOTS, count - 1)))}
            accessibilityLabel="Giảm số người cần"
          >
            <Ionicons name="remove" size={20} color={canDec ? "#0A6631" : "#94A3B8"} />
          </Pressable>
          <TextInput
            style={s.stepperInput}
            keyboardType="number-pad"
            value={needed}
            onChangeText={(text) => setNeeded(text.replace(/[^0-9]/g, ""))}
            textAlign="center"
            maxLength={2}
          />
          <Pressable
            style={[s.stepperBtn, !canInc && s.stepperBtnDisabled]}
            disabled={!canInc}
            onPress={() => setNeeded(String(Math.min(MAX_SLOTS, count + 1)))}
            accessibilityLabel="Tăng số người cần"
          >
            <Ionicons name="add" size={20} color={canInc ? "#0A6631" : "#94A3B8"} />
          </Pressable>
        </View>

        <Text style={s.label}>Phí mỗi người (đ)</Text>
        <TextInput
          style={s.input}
          keyboardType="number-pad"
          value={fee}
          onChangeText={(text) => setFee(formatNumberDots(text))}
          placeholder="0"
          placeholderTextColor="#94A3B8"
        />

        <Text style={s.label}>Vị trí cần</Text>
        <View style={s.row}>
          {(["GK", "DF", "MF", "FW"] as PlayerPosition[]).map((p) => (
            <Pressable
              key={p}
              style={[s.choice, positions.includes(p) && s.on]}
              onPress={() =>
                setPositions((x) => (x.includes(p) ? x.filter((i) => i !== p) : [...x, p]))
              }
            >
              <Text style={positions.includes(p) && s.onText}>{p}</Text>
            </Pressable>
          ))}
        </View>

        <View style={s.switch}>
          <Text>Tự động duyệt khi còn chỗ</Text>
          <Switch value={auto} onValueChange={setAuto} />
        </View>

        <Text style={s.label}>Ghi chú</Text>
        <TextInput style={[s.input, s.multiline]} multiline value={note} onChangeText={setNote} />

        {mutation.error && (
          <Text style={s.error}>{getApiErrorMessage(mutation.error, "Không mở được bài tuyển.")}</Text>
        )}

        <Pressable
          style={[s.submit, (!valid || mutation.isPending) && s.disabled]}
          disabled={!valid || mutation.isPending}
          onPress={() => mutation.mutate()}
        >
          <Text style={s.submitText}>{mutation.isPending ? "Đang tạo..." : "Mở tuyển"}</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F5F7F6" },
  content: { padding: 16, gap: 9 },
  label: { fontWeight: "800", color: "#334155" },
  input: {
    backgroundColor: "white",
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 9,
    padding: 11,
  },
  stepper: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "white",
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 12,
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
  multiline: { minHeight: 90, textAlignVertical: "top" },
  row: { flexDirection: "row", gap: 8 },
  choice: {
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 9,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  on: { backgroundColor: "#0F8A43" },
  onText: { color: "white", fontWeight: "800" },
  switch: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 8,
  },
  submit: {
    backgroundColor: "#0F8A43",
    padding: 14,
    borderRadius: 10,
    alignItems: "center",
  },
  submitText: { color: "white", fontWeight: "900" },
  disabled: { opacity: 0.5 },
  error: { color: "#DC2626" },
});
