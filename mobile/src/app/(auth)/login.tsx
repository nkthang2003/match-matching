import { Ionicons } from "@expo/vector-icons";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import {
  ActivityIndicator,
  Image,
  ImageBackground,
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

const AUTH_BG = require("../../../assets/images/auth-bg.jpg");
const APP_LOGO = require("../../../assets/images/matchmax-logo.png");

export default function LoginScreen() {
  const setSession = useAuthStore((s) => s.setSession);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);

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
    <ImageBackground source={AUTH_BG} style={styles.bg} resizeMode="cover">
      <StatusBar style="light" />
      <View style={[StyleSheet.absoluteFill, styles.overlay]} />
      <SafeAreaView style={styles.safe}>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          <ScrollView
            contentContainerStyle={styles.container}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.brandBlock}>
              <View style={styles.brandBadge}>
                <Image source={APP_LOGO} style={styles.brandLogo} />
                <Text style={styles.brandBadgeText}>MatchMax</Text>
              </View>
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
                  <View
                    style={[
                      styles.passwordWrap,
                      errors.password && styles.inputError,
                    ]}
                  >
                    <TextInput
                      style={styles.passwordInput}
                      placeholder="Nhập mật khẩu"
                      placeholderTextColor="#94A3B8"
                      secureTextEntry={!showPassword}
                      autoCapitalize="none"
                      autoCorrect={false}
                      onBlur={onBlur}
                      onChangeText={onChange}
                      value={value}
                    />
                    <Pressable
                      onPress={() => setShowPassword((prev) => !prev)}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel={
                        showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"
                      }
                      style={styles.eyeBtn}
                    >
                      <Ionicons
                        name={showPassword ? "eye-outline" : "eye-off-outline"}
                        size={20}
                        color="#64748B"
                      />
                    </Pressable>
                  </View>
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
                style={({ pressed }) => [
                  styles.primaryBtn,
                  pressed && styles.btnPressed,
                  isSubmitting && styles.btnDisabled,
                ]}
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
                  <Pressable hitSlop={6}>
                    <Text style={styles.linkText}>Đăng ký ngay</Text>
                  </Pressable>
                </Link>
              </View>
            </View>

            <View style={styles.demoBox}>
              <Text style={styles.demoTitle}>Tài khoản seed test nhanh</Text>
              <View style={styles.demoRow}>
                <Pressable
                  style={({ pressed }) => [
                    styles.demoChip,
                    pressed && styles.btnPressed,
                  ]}
                  onPress={() => fillDemo("captain1@pitchmatch.vn")}
                >
                  <Text style={styles.demoChipText}>Captain 1</Text>
                </Pressable>
                <Pressable
                  style={({ pressed }) => [
                    styles.demoChip,
                    pressed && styles.btnPressed,
                  ]}
                  onPress={() => fillDemo("captain2@pitchmatch.vn")}
                >
                  <Text style={styles.demoChipText}>Captain 2</Text>
                </Pressable>
                <Pressable
                  style={({ pressed }) => [
                    styles.demoChip,
                    pressed && styles.btnPressed,
                  ]}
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
    </ImageBackground>
  );
}

const styles = StyleSheet.create({
  bg: { flex: 1, backgroundColor: "#061410" },
  overlay: {
    backgroundColor: "rgba(6, 20, 16, 0.56)",
  },
  safe: { flex: 1 },
  flex: { flex: 1 },
  container: { flexGrow: 1, justifyContent: "center", padding: 20, gap: 20 },
  brandBlock: { gap: 8 },
  brandBadge: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "rgba(15, 138, 67, 0.42)",
    borderWidth: 1,
    borderColor: "rgba(134, 239, 172, 0.55)",
    paddingLeft: 5,
    paddingRight: 13,
    paddingVertical: 5,
    borderRadius: 999,
  },
  brandLogo: {
    width: 24,
    height: 24,
    borderRadius: 7,
  },
  brandBadgeText: {
    color: "#FFFFFF",
    fontWeight: "900",
    fontSize: 13,
    letterSpacing: 0.4,
  },
  title: {
    fontSize: 34,
    fontWeight: "900",
    color: "#FFFFFF",
    textShadowColor: "rgba(0, 0, 0, 0.35)",
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 6,
  },
  subtitle: {
    fontSize: 15,
    color: "#E2E8F0",
    lineHeight: 22,
    fontWeight: "500",
    textShadowColor: "rgba(0, 0, 0, 0.3)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  card: {
    backgroundColor: "rgba(255, 255, 255, 0.92)",
    borderRadius: 22,
    padding: 20,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.7)",
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.24,
    shadowRadius: 20,
    elevation: 8,
  },
  label: { fontSize: 13, fontWeight: "700", color: "#14201A", marginBottom: 6 },
  labelSpacing: { marginTop: 14 },
  input: {
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: "#0F172A",
    backgroundColor: "#FFFFFF",
  },
  inputError: { borderColor: "#DC2626" },
  passwordWrap: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 14,
    backgroundColor: "#FFFFFF",
    paddingLeft: 14,
    paddingRight: 6,
  },
  passwordInput: {
    flex: 1,
    paddingVertical: 12,
    fontSize: 15,
    color: "#0F172A",
  },
  eyeBtn: {
    padding: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  errorText: { color: "#DC2626", fontSize: 12, marginTop: 4 },
  errorBanner: {
    marginTop: 14,
    padding: 12,
    borderRadius: 12,
    backgroundColor: "#FEF2F2",
    borderWidth: 1,
    borderColor: "#FECACA",
  },
  errorBannerText: { color: "#B91C1C", fontSize: 13, lineHeight: 19 },
  primaryBtn: {
    marginTop: 18,
    backgroundColor: "#0F8A43",
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
    shadowColor: "#0F8A43",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  btnPressed: { opacity: 0.85 },
  btnDisabled: { opacity: 0.65 },
  primaryBtnText: { color: "#FFFFFF", fontSize: 16, fontWeight: "800" },
  footerRow: {
    flexDirection: "row",
    justifyContent: "center",
    marginTop: 16,
  },
  footerText: { fontSize: 14, color: "#475569" },
  linkText: { fontSize: 14, color: "#0F8A43", fontWeight: "800" },
  demoBox: {
    padding: 14,
    borderRadius: 16,
    backgroundColor: "rgba(6, 20, 16, 0.62)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.18)",
    gap: 10,
  },
  demoTitle: { fontSize: 12, fontWeight: "700", color: "#E2E8F0" },
  demoRow: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  demoChip: {
    backgroundColor: "rgba(255, 255, 255, 0.92)",
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 999,
  },
  demoChipText: { fontSize: 13, fontWeight: "700", color: "#0A6631" },
  envHint: { fontSize: 11, color: "#CBD5E1" },
});
