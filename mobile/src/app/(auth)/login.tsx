import { zodResolver } from "@hookform/resolvers/zod";
import { Link } from "expo-router";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { API_URL } from "@/config/env";
import { loginApi } from "@/features/auth/auth.api";
import { loginSchema, type LoginFormValues } from "@/features/auth/auth.schema";
import { getApiErrorMessage } from "@/services/api";
import { useAuthStore } from "@/store/auth.store";

export default function LoginScreen() {
  const setSession = useAuthStore((s) => s.setSession);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  const onSubmit = async (values: LoginFormValues) => {
    setSubmitError(null);
    try {
      const res = await loginApi(values);
      await setSession(res.user, res.tokens);
    } catch (err) {
      setSubmitError(getApiErrorMessage(err));
    }
  };

  const fillDemo = (email: string) => {
    setValue("email", email, { shouldValidate: true });
    setValue("password", "Password123!", { shouldValidate: true });
    setSubmitError(null);
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <ScrollView
          contentContainerStyle={styles.container}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.brandBlock}>
            <Text style={styles.brandBadge}>KÈO PHỦI</Text>
            <Text style={styles.title}>Đăng nhập</Text>
            <Text style={styles.subtitle}>
              Đặt sân nhanh, cáp kèo và ghép cầu thủ vãng lai.
            </Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.label}>Email</Text>
            <Controller
              control={control}
              name="email"
              render={({ field: { onChange, onBlur, value } }) => (
                <TextInput
                  style={[styles.input, errors.email && styles.inputError]}
                  placeholder="captain1@pitchmatch.vn"
                  placeholderTextColor="#94A3B8"
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="email-address"
                  onBlur={onBlur}
                  onChangeText={onChange}
                  value={value}
                />
              )}
            />
            {errors.email && (
              <Text style={styles.errorText}>{errors.email.message}</Text>
            )}

            <Text style={[styles.label, styles.labelSpacing]}>Mật khẩu</Text>
            <Controller
              control={control}
              name="password"
              render={({ field: { onChange, onBlur, value } }) => (
                <TextInput
                  style={[styles.input, errors.password && styles.inputError]}
                  placeholder="Nhập mật khẩu"
                  placeholderTextColor="#94A3B8"
                  secureTextEntry
                  onBlur={onBlur}
                  onChangeText={onChange}
                  value={value}
                />
              )}
            />
            {errors.password && (
              <Text style={styles.errorText}>{errors.password.message}</Text>
            )}

            {submitError && (
              <View style={styles.errorBanner}>
                <Text style={styles.errorBannerText}>{submitError}</Text>
              </View>
            )}

            <Pressable
              style={[styles.primaryBtn, isSubmitting && styles.btnDisabled]}
              disabled={isSubmitting}
              onPress={() => void handleSubmit(onSubmit)()}
            >
              {isSubmitting ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.primaryBtnText}>Đăng nhập</Text>
              )}
            </Pressable>

            <View style={styles.footerRow}>
              <Text style={styles.footerText}>Chưa có tài khoản? </Text>
              <Link href="/register" asChild>
                <Pressable>
                  <Text style={styles.linkText}>Đăng ký ngay</Text>
                </Pressable>
              </Link>
            </View>
          </View>

          <View style={styles.demoBox}>
            <Text style={styles.demoTitle}>Tài khoản seed test nhanh</Text>
            <View style={styles.demoRow}>
              <Pressable
                style={styles.demoChip}
                onPress={() => fillDemo("captain1@pitchmatch.vn")}
              >
                <Text style={styles.demoChipText}>Captain 1</Text>
              </Pressable>
              <Pressable
                style={styles.demoChip}
                onPress={() => fillDemo("captain2@pitchmatch.vn")}
              >
                <Text style={styles.demoChipText}>Captain 2</Text>
              </Pressable>
              <Pressable
                style={styles.demoChip}
                onPress={() => fillDemo("owner@pitchmatch.vn")}
              >
                <Text style={styles.demoChipText}>Owner</Text>
              </Pressable>
            </View>
            <Text style={styles.envHint}>API: {API_URL}</Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#F1F5F9" },
  flex: { flex: 1 },
  container: { flexGrow: 1, justifyContent: "center", padding: 20, gap: 20 },
  brandBlock: { gap: 6 },
  brandBadge: {
    alignSelf: "flex-start",
    backgroundColor: "#CCFBF1",
    color: "#0F766E",
    fontWeight: "800",
    fontSize: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    letterSpacing: 1,
  },
  title: { fontSize: 30, fontWeight: "800", color: "#0F172A" },
  subtitle: { fontSize: 15, color: "#475569", lineHeight: 22 },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  label: { fontSize: 14, fontWeight: "600", color: "#1E293B", marginBottom: 6 },
  labelSpacing: { marginTop: 14 },
  input: {
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: "#0F172A",
    backgroundColor: "#F8FAFC",
  },
  inputError: { borderColor: "#DC2626" },
  errorText: { color: "#DC2626", fontSize: 12, marginTop: 4 },
  errorBanner: {
    marginTop: 14,
    padding: 12,
    borderRadius: 10,
    backgroundColor: "#FEF2F2",
    borderWidth: 1,
    borderColor: "#FECACA",
  },
  errorBannerText: { color: "#B91C1C", fontSize: 13, lineHeight: 19 },
  primaryBtn: {
    marginTop: 18,
    backgroundColor: "#0F766E",
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
  },
  btnDisabled: { opacity: 0.65 },
  primaryBtnText: { color: "#FFFFFF", fontSize: 16, fontWeight: "700" },
  footerRow: {
    flexDirection: "row",
    justifyContent: "center",
    marginTop: 16,
  },
  footerText: { fontSize: 14, color: "#64748B" },
  linkText: { fontSize: 14, color: "#0F766E", fontWeight: "700" },
  demoBox: {
    padding: 14,
    borderRadius: 14,
    backgroundColor: "#E2E8F0",
    gap: 10,
  },
  demoTitle: { fontSize: 13, fontWeight: "600", color: "#334155" },
  demoRow: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  demoChip: {
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#CBD5E1",
  },
  demoChipText: { fontSize: 13, fontWeight: "600", color: "#0F766E" },
  envHint: { fontSize: 11, color: "#64748B" },
});
