import { Ionicons } from "@expo/vector-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Redirect, Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  createOwnerComplexApi,
  listOwnerComplexesApi,
  updateOwnerComplexApi,
} from "@/features/owner/owner.api";
import { getApiErrorMessage } from "@/services/api";
import { useAuthStore } from "@/store/auth.store";
import type { OwnerComplex } from "@/types/api";

const DISTRICTS = [
  "Gò Vấp",
  "Bình Thạnh",
  "Thủ Đức",
  "Quận 1",
  "Quận 3",
  "Quận 7",
  "Tân Bình",
  "Phú Nhuận",
];

const SUGGESTED_AMENITIES = [
  "Bãi giữ xe",
  "Đèn LED",
  "Căng tin",
  "Phòng thay đồ",
  "Wifi miễn phí",
  "Cho thuê giày",
  "Nước uống",
];

function isValidOpenTime(val: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(val);
}

function isValidCloseTime(val: string): boolean {
  return /^(([01]\d|2[0-3]):[0-5]\d|24:00)$/.test(val);
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

function previewCoordsFromMapsInput(
  raw: string,
): { lat: number; lng: number } | null {
  const text = raw.trim();
  if (!text) return null;
  const patterns = [
    /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/,
    /[?&](?:q|query|ll|center|destination)=(-?\d+(?:\.\d+)?)(?:%2C|,)\s*(-?\d+(?:\.\d+)?)/i,
    /@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/,
    /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/,
  ];
  for (const regex of patterns) {
    const match = text.match(regex);
    if (!match) continue;
    const lat = Number(match[1]);
    const lng = Number(match[2]);
    if (
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      lat >= -90 &&
      lat <= 90 &&
      lng >= -180 &&
      lng <= 180
    ) {
      return { lat, lng };
    }
  }
  return null;
}

function looksLikeShortMapsLink(raw: string): boolean {
  return /(maps\.app\.goo\.gl|goo\.gl\/maps|g\.co\/maps)/i.test(raw.trim());
}

export default function OwnerComplexFormScreen() {
  const role = useAuthStore((s) => s.user?.role);
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const complexId = Array.isArray(params.id) ? params.id[0] : params.id;
  const isEditing = Boolean(complexId);
  const isOwner = role === "OWNER" || role === "ADMIN";

  const complexesQuery = useQuery({
    queryKey: ["owner", "complexes"],
    queryFn: listOwnerComplexesApi,
    enabled: isOwner && isEditing,
  });

  if (role && !isOwner) {
    return <Redirect href="/" />;
  }

  const existing = isEditing
    ? (complexesQuery.data?.find((c) => c.id === complexId) ?? null)
    : null;

  return (
    <SafeAreaView style={styles.safe} edges={["bottom"]}>
      <Stack.Screen
        options={{
          headerShown: true,
          title: isEditing ? "Sửa cụm sân" : "Thêm cụm sân mới",
          headerTintColor: "#0F8A43",
          headerTitleStyle: { color: "#14201A", fontWeight: "700" },
        }}
      />

      {isEditing && complexesQuery.isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#0F8A43" />
        </View>
      ) : (
        <OwnerComplexFormBody
          key={existing?.id ?? "new"}
          complexId={complexId}
          initial={existing}
        />
      )}
    </SafeAreaView>
  );
}

function OwnerComplexFormBody({
  complexId,
  initial,
}: {
  complexId?: string;
  initial: OwnerComplex | null;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const isEditing = Boolean(complexId);

  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [address, setAddress] = useState(initial?.address ?? "");
  const [district, setDistrict] = useState(initial?.district ?? "Gò Vấp");
  const [city, setCity] = useState(initial?.city ?? "TP. Hồ Chí Minh");
  const [openTime, setOpenTime] = useState(initial?.openTime ?? "06:00");
  const [closeTime, setCloseTime] = useState(initial?.closeTime ?? "23:00");
  const [googleMapsUrl, setGoogleMapsUrl] = useState(
    initial && Number.isFinite(initial.lat) && Number.isFinite(initial.lng)
      ? `https://www.google.com/maps/search/?api=1&query=${initial.lat},${initial.lng}`
      : "",
  );
  const [amenities, setAmenities] = useState<string[]>(
    Array.isArray(initial?.amenities) ? initial.amenities : [],
  );

  const previewCoords = previewCoordsFromMapsInput(googleMapsUrl);
  const isShortLink =
    !previewCoords && looksLikeShortMapsLink(googleMapsUrl);

  const mutation = useMutation({
    mutationFn: () => {
      const trimmedMaps = googleMapsUrl.trim();
      const payload = {
        name: name.trim(),
        ...(description.trim() ? { description: description.trim() } : {}),
        address: address.trim(),
        district: district.trim(),
        city: city.trim() || "TP. Hồ Chí Minh",
        ...(trimmedMaps ? { googleMapsUrl: trimmedMaps } : {}),
        openTime: openTime.trim(),
        closeTime: closeTime.trim(),
        amenities,
      };
      if (isEditing && complexId) {
        return updateOwnerComplexApi(complexId, payload);
      }
      return createOwnerComplexApi(payload);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["owner", "complexes"] });
      void queryClient.invalidateQueries({ queryKey: ["complexes"] });
      Alert.alert(
        "Đã lưu",
        isEditing
          ? "Thông tin cụm sân đã được cập nhật."
          : "Cụm sân mới đã được tạo và đang chờ quản trị viên duyệt.",
        [{ text: "OK", onPress: () => router.back() }],
      );
    },
    onError: (err) => {
      Alert.alert(
        "Không thể lưu",
        getApiErrorMessage(err, "Vui lòng kiểm tra lại thông tin đã nhập."),
      );
    },
  });

  function toggleAmenity(item: string) {
    setAmenities((prev) =>
      prev.includes(item) ? prev.filter((a) => a !== item) : [...prev, item],
    );
  }

  function handleSubmit() {
    if (name.trim().length < 2) {
      Alert.alert("Thiếu thông tin", "Tên cụm sân cần ít nhất 2 ký tự.");
      return;
    }
    if (address.trim().length < 5) {
      Alert.alert("Thiếu thông tin", "Địa chỉ cần ít nhất 5 ký tự.");
      return;
    }
    if (!district.trim()) {
      Alert.alert("Thiếu thông tin", "Vui lòng nhập quận/huyện.");
      return;
    }
    if (!isValidOpenTime(openTime.trim())) {
      Alert.alert(
        "Giờ mở cửa chưa hợp lệ",
        "Vui lòng nhập theo định dạng HH:mm (VD: 06:00).",
      );
      return;
    }
    if (!isValidCloseTime(closeTime.trim())) {
      Alert.alert(
        "Giờ đóng cửa chưa hợp lệ",
        "Vui lòng nhập theo định dạng HH:mm hoặc 24:00.",
      );
      return;
    }
    if (toMinutes(closeTime.trim()) <= toMinutes(openTime.trim())) {
      Alert.alert(
        "Khung giờ không hợp lệ",
        "Giờ đóng cửa phải lớn hơn giờ mở cửa.",
      );
      return;
    }
    mutation.mutate();
  }

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Thông tin cơ bản</Text>

          <Text style={styles.label}>Tên cụm sân *</Text>
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={setName}
            placeholder="VD: Cụm sân bóng MatchMax Gò Vấp"
            placeholderTextColor="#94A3B8"
          />

          <Text style={styles.label}>Mô tả</Text>
          <TextInput
            style={[styles.input, styles.textArea]}
            value={description}
            onChangeText={setDescription}
            placeholder="Giới thiệu mặt sân, đèn chiếu sáng, bãi xe..."
            placeholderTextColor="#94A3B8"
            multiline
          />

          <Text style={styles.label}>Địa chỉ *</Text>
          <TextInput
            style={styles.input}
            value={address}
            onChangeText={setAddress}
            placeholder="Số nhà, tên đường, phường..."
            placeholderTextColor="#94A3B8"
          />

          <Text style={styles.label}>Quận / Huyện *</Text>
          <TextInput
            style={styles.input}
            value={district}
            onChangeText={setDistrict}
            placeholder="VD: Gò Vấp"
            placeholderTextColor="#94A3B8"
          />
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipRow}
          >
            {DISTRICTS.map((d) => {
              const active = district === d;
              return (
                <Pressable
                  key={d}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => setDistrict(d)}
                >
                  <Text
                    style={[
                      styles.chipText,
                      active && styles.chipTextActive,
                    ]}
                  >
                    {d}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <Text style={styles.label}>Tỉnh / Thành phố</Text>
          <TextInput
            style={styles.input}
            value={city}
            onChangeText={setCity}
            placeholder="TP. Hồ Chí Minh"
            placeholderTextColor="#94A3B8"
          />
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Giờ hoạt động (HH:mm)</Text>
          <View style={styles.row}>
            <View style={styles.flex}>
              <Text style={styles.label}>Giờ mở cửa *</Text>
              <TextInput
                style={styles.input}
                value={openTime}
                onChangeText={setOpenTime}
                placeholder="06:00"
                placeholderTextColor="#94A3B8"
                autoCapitalize="none"
              />
            </View>
            <View style={styles.flex}>
              <Text style={styles.label}>Giờ đóng cửa *</Text>
              <TextInput
                style={styles.input}
                value={closeTime}
                onChangeText={setCloseTime}
                placeholder="23:00 hoặc 24:00"
                placeholderTextColor="#94A3B8"
                autoCapitalize="none"
              />
            </View>
          </View>
          <Text style={styles.hint}>
            Khung giờ lịch sân sẽ tự động hiển thị theo giờ mở và đóng cửa này.
          </Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Tiện ích</Text>
          <View style={styles.amenityGrid}>
            {SUGGESTED_AMENITIES.map((item) => {
              const active = amenities.includes(item);
              return (
                <Pressable
                  key={item}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => toggleAmenity(item)}
                >
                  <Text
                    style={[
                      styles.chipText,
                      active && styles.chipTextActive,
                    ]}
                  >
                    {item}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={styles.card}>
          <View style={styles.mapHeaderRow}>
            <Text style={styles.sectionTitle}>Vị trí Google Maps</Text>
            {googleMapsUrl.trim() ? (
              <Pressable
                style={styles.mapPreviewBtn}
                onPress={() => {
                  const target = googleMapsUrl.trim();
                  const url = /^https?:\/\//i.test(target)
                    ? target
                    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(target)}`;
                  void Linking.openURL(url).catch(() =>
                    Alert.alert(
                      "Không mở được link",
                      "Vui lòng kiểm tra lại link Google Maps đã dán.",
                    ),
                  );
                }}
              >
                <Ionicons name="open-outline" size={14} color="#1D4ED8" />
                <Text style={styles.mapPreviewBtnText}>Mở thử</Text>
              </Pressable>
            ) : null}
          </View>

          <Text style={styles.label}>Dán link chia sẻ từ Google Maps</Text>
          <TextInput
            style={styles.input}
            value={googleMapsUrl}
            onChangeText={setGoogleMapsUrl}
            placeholder="https://maps.app.goo.gl/... hoặc link Google Maps"
            placeholderTextColor="#94A3B8"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
          />
          {previewCoords ? (
            <Text style={styles.coordsOk}>
              Đã nhận diện vị trí ({previewCoords.lat.toFixed(5)},{" "}
              {previewCoords.lng.toFixed(5)})
            </Text>
          ) : isShortLink ? (
            <Text style={styles.coordsInfo}>
              Link rút gọn hợp lệ — hệ thống sẽ tự lấy tọa độ khi nhấn Lưu.
            </Text>
          ) : (
            <Text style={styles.hint}>
              Mở Google Maps → chọn vị trí sân → bấm Chia sẻ → Sao chép đường
              liên kết rồi dán vào đây (hỗ trợ cả link rút gọn maps.app.goo.gl).
            </Text>
          )}
        </View>

        <Pressable
          style={[
            styles.submitBtn,
            mutation.isPending && styles.disabledBtn,
          ]}
          disabled={mutation.isPending}
          onPress={handleSubmit}
        >
          {mutation.isPending ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.submitText}>
              {isEditing ? "Lưu thay đổi" : "Tạo cụm sân"}
            </Text>
          )}
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#F5F7F6" },
  flex: { flex: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  content: { padding: 16, gap: 14, paddingBottom: 32 },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#DCE5DF",
    padding: 15,
    gap: 8,
  },
  sectionTitle: { fontSize: 15, fontWeight: "800", color: "#14201A" },
  label: { fontSize: 12, fontWeight: "700", color: "#475569", marginTop: 4 },
  input: {
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: "#14201A",
    backgroundColor: "#FFFFFF",
  },
  textArea: { minHeight: 74, textAlignVertical: "top" },
  row: { flexDirection: "row", gap: 10 },
  hint: { fontSize: 12, color: "#64748B", lineHeight: 17 },
  mapHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  mapPreviewBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#EFF6FF",
    borderWidth: 1,
    borderColor: "#BFDBFE",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  mapPreviewBtnText: { fontSize: 12, fontWeight: "700", color: "#1D4ED8" },
  coordsOk: { fontSize: 12, fontWeight: "700", color: "#15803D" },
  coordsInfo: { fontSize: 12, fontWeight: "600", color: "#1D4ED8" },
  chipRow: { gap: 8, paddingTop: 4 },
  amenityGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    borderWidth: 1,
    borderColor: "#CBD5E1",
    backgroundColor: "#F8FAFC",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  chipActive: { backgroundColor: "#0F8A43", borderColor: "#0F8A43" },
  chipText: { fontSize: 12, fontWeight: "600", color: "#475569" },
  chipTextActive: { color: "#FFFFFF", fontWeight: "700" },
  submitBtn: {
    backgroundColor: "#0F8A43",
    borderRadius: 12,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  submitText: { color: "#FFFFFF", fontSize: 15, fontWeight: "800" },
  disabledBtn: { opacity: 0.6 },
});
