import {
  QueryClient,
  QueryClientProvider,
  useQueryClient,
} from "@tanstack/react-query";
import { Stack, useRouter, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { connectSocket, disconnectSocket } from "@/services/socket";
import { useAuthStore } from "@/store/auth.store";
import type { NotificationItem } from "@/types/api";

function AppCoordinator({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const segments = useSegments();
  const queryClient = useQueryClient();

  const user = useAuthStore((s) => s.user);
  const accessToken = useAuthStore((s) => s.accessToken);
  const isHydrating = useAuthStore((s) => s.isHydrating);
  const hydrate = useAuthStore((s) => s.hydrate);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  // Đồng bộ Socket.io & nhận sự kiện notification:new theo vòng đời đăng nhập
  useEffect(() => {
    if (!accessToken || !user) {
      disconnectSocket();
      return;
    }

    const socket = connectSocket(accessToken);

    const onNotificationNew = (_notification: NotificationItem) => {
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
      void queryClient.invalidateQueries({
        queryKey: ["notifications", "unread-count"],
      });
    };

    socket.on("notification:new", onNotificationNew);

    return () => {
      socket.off("notification:new", onNotificationNew);
    };
  }, [accessToken, user, queryClient]);

  // Điều hướng dựa trên trạng thái đăng nhập sau khi đọc xong token
  useEffect(() => {
    if (isHydrating) return;
    const inAuthGroup = String(segments[0]) === "(auth)";

    if (!user && !inAuthGroup) {
      router.replace("/login");
    } else if (user && inAuthGroup) {
      router.replace("/");
    }
  }, [isHydrating, user, segments, router]);

  if (isHydrating) {
    return (
      <View style={styles.splash}>
        <ActivityIndicator size="large" color="#0F766E" />
        <Text style={styles.splashText}>Đang tải Kèo Phủi...</Text>
      </View>
    );
  }

  return <>{children}</>;
}

export default function RootLayout() {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: 1,
            staleTime: 30_000,
          },
        },
      }),
  );

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <StatusBar style="dark" />
        <AppCoordinator>
          <Stack screenOptions={{ headerShown: false }}>
            <Stack.Screen name="(auth)" />
            <Stack.Screen name="(tabs)" />
            <Stack.Screen
              name="complex/[id]"
              options={{ headerShown: true, title: "Chi tiết cụm sân" }}
            />
            <Stack.Screen
              name="bookings/index"
              options={{ headerShown: true, title: "Đơn đặt sân của tôi" }}
            />
            <Stack.Screen
              name="booking/[id]"
              options={{ headerShown: true, title: "Chi tiết đơn đặt sân" }}
            />
          </Stack>
        </AppCoordinator>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  splash: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F8FAFC",
    gap: 12,
  },
  splashText: {
    fontSize: 15,
    color: "#475569",
    fontWeight: "500",
  },
});
