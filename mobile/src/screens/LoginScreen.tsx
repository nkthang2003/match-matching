import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import React, { useState } from "react";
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
import { useAuth } from "../contexts/AuthContext";
import type { AuthStackParamList } from "../navigation/AppNavigator";
import { getApiErrorMessage } from "../services/api";
import { colors, radius, spacing } from "../theme";

type Props = NativeStackScreenProps<AuthStackParamList, "Login">;

const DEV_ACCOUNTS = [
  { label: "Captain 1", email: "captain1@pitchmatch.vn" },
  { label: "Captain 2", email: "captain2@pitchmatch.vn" },
  { label: "Owner", email: "owner@pitchmatch.vn" },
];

export function LoginScreen({ navigation }: Props) {
  const { login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit() {
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !password) {
      setError("Vui lòng nhập đầy đủ email và mật khẩu.");
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      await login({ email: trimmedEmail, password });
    } catch (err) {
      setError(getApiErrorMessage(err, "Đăng nhập không thành công."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.container}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.header}>
            <Text style={styles.brand}>PitchMatch</Text>
            <Text style={styles.subtitle}>
              Đặt sân bóng, cáp kèo và ghép cầu thủ vãng lai
            </Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.title}>Đăng nhập</Text>

            {error ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}

            <Text style={styles.label}>Email</Text>
            <TextInput
              style={styles.input}
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              keyboardType="email-address"
              placeholder="captain1@pitchmatch.vn"
              placeholderTextColor={colors.textSecondary}
            />

            <Text style={styles.label}>Mật khẩu</Text>
            <TextInput
              style={styles.input}
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              placeholder="••••••••"
              placeholderTextColor={colors.textSecondary}
            />

            <Pressable
              style={[styles.button, submitting && styles.buttonDisabled]}
              onPress={() => void handleSubmit()}
              disabled={submitting}
            >
              {submitting ? (
                <ActivityIndicator color={colors.white} />
              ) : (
                <Text style={styles.buttonText}>Đăng nhập</Text>
              )}
            </Pressable>

            <Pressable
              style={styles.linkRow}
              onPress={() => navigation.navigate("Register")}
            >
              <Text style={styles.linkHint}>Chưa có tài khoản? </Text>
              <Text style={styles.linkText}>Đăng ký ngay</Text>
            </Pressable>
          </View>

          {__DEV__ ? (
            <View style={styles.devBox}>
              <Text style={styles.devTitle}>
                Điền nhanh tài khoản seed (dev)
              </Text>
              <View style={styles.devRow}>
                {DEV_ACCOUNTS.map((acc) => (
                  <Pressable
                    key={acc.email}
                    style={styles.devChip}
                    onPress={() => {
                      setEmail(acc.email);
                      setPassword("Password123!");
                      setError(null);
                    }}
                  >
                    <Text style={styles.devChipText}>{acc.label}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  container: {
    flexGrow: 1,
    justifyContent: "center",
    padding: spacing.lg,
    gap: spacing.lg,
  },
  header: { alignItems: "center", gap: spacing.xs },
  brand: { fontSize: 32, fontWeight: "800", color: colors.primary },
  subtitle: {
    fontSize: 14,
    color: colors.textSecondary,
    textAlign: "center",
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.xl,
    borderWidth: 1,
    borderColor: colors.border,
  },
  title: {
    fontSize: 20,
    fontWeight: "700",
    color: colors.text,
    marginBottom: spacing.md,
  },
  errorBox: {
    backgroundColor: colors.dangerSoft,
    padding: spacing.md,
    borderRadius: radius.sm,
    marginBottom: spacing.md,
  },
  errorText: { color: colors.danger, fontSize: 13 },
  label: {
    fontSize: 13,
    fontWeight: "600",
    color: colors.text,
    marginBottom: spacing.xs,
    marginTop: spacing.sm,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 11,
    fontSize: 15,
    color: colors.text,
    backgroundColor: colors.background,
  },
  button: {
    backgroundColor: colors.primary,
    borderRadius: radius.sm,
    paddingVertical: 13,
    alignItems: "center",
    marginTop: spacing.xl,
  },
  buttonDisabled: { opacity: 0.7 },
  buttonText: { color: colors.white, fontSize: 15, fontWeight: "700" },
  linkRow: {
    flexDirection: "row",
    justifyContent: "center",
    marginTop: spacing.lg,
  },
  linkHint: { color: colors.textSecondary, fontSize: 14 },
  linkText: { color: colors.primary, fontSize: 14, fontWeight: "700" },
  devBox: {
    alignItems: "center",
    gap: spacing.sm,
  },
  devTitle: { fontSize: 12, color: colors.textSecondary },
  devRow: { flexDirection: "row", gap: spacing.sm, flexWrap: "wrap" },
  devChip: {
    backgroundColor: colors.primarySoft,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: radius.pill,
  },
  devChipText: { color: colors.primaryDark, fontSize: 12, fontWeight: "600" },
});
