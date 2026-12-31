import { Ionicons } from "@expo/vector-icons";
import { useState, type ComponentProps } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";

type IoniconName = ComponentProps<typeof Ionicons>["name"];

export interface AvatarPreset {
  id: string;
  label: string;
  icon: IoniconName;
  bg: string;
  color: string;
}

export const USER_AVATAR_PRESETS: AvatarPreset[] = [
  { id: "preset:user-football", label: "Bóng đá", icon: "football", bg: "#DCFCE7", color: "#0F8A43" },
  { id: "preset:user-flash", label: "Tốc độ", icon: "flash", bg: "#FEF3C7", color: "#B45309" },
  { id: "preset:user-flame", label: "Nhiệt huyết", icon: "flame", bg: "#FEE2E2", color: "#DC2626" },
  { id: "preset:user-trophy", label: "Vô địch", icon: "trophy", bg: "#FEF9C3", color: "#A16207" },
  { id: "preset:user-star", label: "Ngôi sao", icon: "star", bg: "#DBEAFE", color: "#1D4ED8" },
  { id: "preset:user-shield", label: "Chốt chặn", icon: "shield", bg: "#E0E7FF", color: "#4338CA" },
  { id: "preset:user-rocket", label: "Bứt tốc", icon: "rocket", bg: "#F3E8FF", color: "#7E22CE" },
  { id: "preset:user-medal", label: "Thủ lĩnh", icon: "medal", bg: "#CCFBF1", color: "#0F766E" },
];

export const TEAM_LOGO_PRESETS: AvatarPreset[] = [
  { id: "preset:team-shield-green", label: "Khiên Xanh", icon: "shield", bg: "#0F8A43", color: "#FFFFFF" },
  { id: "preset:team-shield-blue", label: "Khiên Lam", icon: "shield-half", bg: "#1D4ED8", color: "#FFFFFF" },
  { id: "preset:team-flame-red", label: "Lửa Đỏ", icon: "flame", bg: "#DC2626", color: "#FFFFFF" },
  { id: "preset:team-flash-amber", label: "Sấm Sét", icon: "flash", bg: "#D97706", color: "#FFFFFF" },
  { id: "preset:team-trophy-slate", label: "Cúp Vàng", icon: "trophy", bg: "#1E293B", color: "#FACC15" },
  { id: "preset:team-star-purple", label: "Sao Tím", icon: "star", bg: "#7E22CE", color: "#FFFFFF" },
  { id: "preset:team-football-teal", label: "Chiến Binh", icon: "football", bg: "#0F766E", color: "#FFFFFF" },
  { id: "preset:team-planet-indigo", label: "Thiên Hà", icon: "planet", bg: "#4338CA", color: "#FFFFFF" },
];

const ALL_PRESETS = [...USER_AVATAR_PRESETS, ...TEAM_LOGO_PRESETS];
const PRESET_MAP = new Map<string, AvatarPreset>(
  ALL_PRESETS.map((preset) => [preset.id, preset]),
);

export function findAvatarPreset(value?: string | null): AvatarPreset | null {
  if (!value) return null;
  return PRESET_MAP.get(value) ?? null;
}

export function PresetAvatar({
  value,
  fallbackText,
  size = 48,
  defaultBg = "#0F8A43",
  defaultTextColor = "#FFFFFF",
}: {
  value?: string | null;
  fallbackText: string;
  size?: number;
  defaultBg?: string;
  defaultTextColor?: string;
}) {
  const preset = findAvatarPreset(value);
  const radius = size / 2;
  const initial = (fallbackText.trim().charAt(0) || "?").toUpperCase();

  if (preset) {
    return (
      <View
        style={[
          styles.avatar,
          {
            width: size,
            height: size,
            borderRadius: radius,
            backgroundColor: preset.bg,
          },
        ]}
      >
        <Ionicons
          name={preset.icon}
          size={Math.round(size * 0.5)}
          color={preset.color}
        />
      </View>
    );
  }

  return (
    <View
      style={[
        styles.avatar,
        {
          width: size,
          height: size,
          borderRadius: radius,
          backgroundColor: defaultBg,
        },
      ]}
    >
      <Text
        style={[
          styles.initial,
          { fontSize: Math.round(size * 0.42), color: defaultTextColor },
        ]}
      >
        {initial}
      </Text>
    </View>
  );
}

export function PresetAvatarPicker({
  presets,
  selected,
  onSelect,
  fallbackText,
  allowReset = true,
  buttonLabel,
  modalTitle = "Chọn biểu tượng",
}: {
  presets: AvatarPreset[];
  selected?: string | null;
  onSelect: (value: string | null) => void;
  fallbackText: string;
  allowReset?: boolean;
  buttonLabel?: string;
  modalTitle?: string;
}) {
  const [open, setOpen] = useState(false);
  const currentPreset = findAvatarPreset(selected);
  const label =
    buttonLabel ?? (currentPreset ? `Đổi (${currentPreset.label})` : "Chọn từ kho có sẵn");

  return (
    <View style={styles.pickerWrap}>
      <View style={styles.triggerRow}>
        <Pressable style={styles.triggerBtn} onPress={() => setOpen(true)}>
          <Ionicons name="grid-outline" size={16} color="#0F8A43" />
          <Text style={styles.triggerText}>{label}</Text>
          <Ionicons name="chevron-down" size={15} color="#0F8A43" />
        </Pressable>
        {allowReset && selected ? (
          <Pressable style={styles.resetBtnInline} onPress={() => onSelect(null)}>
            <Text style={styles.resetText}>Bỏ chọn</Text>
          </Pressable>
        ) : null}
      </View>

      <Modal
        visible={open}
        transparent
        animationType="fade"
        onRequestClose={() => setOpen(false)}
      >
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <Pressable style={styles.sheet} onPress={() => {}}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>{modalTitle}</Text>
              <Pressable
                style={styles.closeBtn}
                onPress={() => setOpen(false)}
                hitSlop={8}
              >
                <Ionicons name="close" size={22} color="#475569" />
              </Pressable>
            </View>

            <View style={styles.grid}>
              {presets.map((preset) => {
                const active = selected === preset.id;
                return (
                  <Pressable
                    key={preset.id}
                    style={[styles.item, active && styles.itemActive]}
                    onPress={() => {
                      onSelect(preset.id);
                      setOpen(false);
                    }}
                  >
                    <View style={[styles.circle, { backgroundColor: preset.bg }]}>
                      <Ionicons
                        name={preset.icon}
                        size={22}
                        color={preset.color}
                      />
                    </View>
                    <Text
                      style={[styles.itemLabel, active && styles.itemLabelActive]}
                      numberOfLines={1}
                    >
                      {preset.label}
                    </Text>
                    {active ? (
                      <View style={styles.checkBadge}>
                        <Ionicons name="checkmark" size={11} color="#FFFFFF" />
                      </View>
                    ) : null}
                  </Pressable>
                );
              })}
            </View>

            {allowReset && selected ? (
              <Pressable
                style={styles.resetBtn}
                onPress={() => {
                  onSelect(null);
                  setOpen(false);
                }}
              >
                <Text style={styles.resetText}>
                  Dùng chữ cái mặc định (
                  {(fallbackText.trim().charAt(0) || "?").toUpperCase()})
                </Text>
              </Pressable>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  avatar: {
    alignItems: "center",
    justifyContent: "center",
  },
  initial: {
    fontWeight: "900",
  },
  pickerWrap: {
    gap: 6,
  },
  triggerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  triggerBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    backgroundColor: "#ECFDF5",
    borderWidth: 1,
    borderColor: "#86EFAC",
    borderRadius: 999,
    paddingHorizontal: 13,
    paddingVertical: 8,
  },
  triggerText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#0A6631",
  },
  resetBtnInline: {
    paddingVertical: 6,
    paddingHorizontal: 6,
  },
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
  sheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  sheetTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: "#14201A",
  },
  closeBtn: {
    padding: 2,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  item: {
    width: "23%",
    minWidth: 70,
    flexGrow: 1,
    alignItems: "center",
    gap: 5,
    paddingVertical: 10,
    paddingHorizontal: 4,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: "#E2E8F0",
    backgroundColor: "#F8FAFC",
    position: "relative",
  },
  itemActive: {
    borderColor: "#0F8A43",
    backgroundColor: "#ECFDF5",
  },
  circle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  itemLabel: {
    fontSize: 10.5,
    fontWeight: "700",
    color: "#475569",
  },
  itemLabelActive: {
    color: "#0A6631",
    fontWeight: "800",
  },
  checkBadge: {
    position: "absolute",
    top: 5,
    right: 5,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: "#0F8A43",
    alignItems: "center",
    justifyContent: "center",
  },
  resetBtn: {
    alignSelf: "center",
    paddingVertical: 6,
  },
  resetText: {
    fontSize: 12.5,
    fontWeight: "700",
    color: "#64748B",
  },
});
