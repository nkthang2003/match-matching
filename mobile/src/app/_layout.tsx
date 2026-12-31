import {
  QueryClient,
  QueryClientProvider,
  useQueryClient,
} from "@tanstack/react-query";
import { Stack, useRouter, useSegments } from "expo-router";
import * as Notifications from "expo-notifications";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Platform,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { connectSocket, disconnectSocket } from "@/services/socket";
import { useAuthStore } from "@/store/auth.store";
import {
  notificationResponseUrl,
  registerPushTokenIfPermissionGranted,
} from "@/utils/notifications";
import type { NotificationItem } from "@/types/api";

const APP_LOGO = require("../../assets/images/matchmax-logo.png");

function AppCoordinator({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const segments = useSegments();
  const queryClient = useQueryClient();

  const user = useAuthStore((s) => s.user);
  const accessToken = useAuthStore((s) => s.accessToken);
  const isHydrating = useAuthStore((s) => s.isHydrating);
  const hydrate = useAuthStore((s) => s.hydrate);
  const previousUserId = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  // Dữ liệu React Query thuộc về từng tài khoản. Xóa toàn bộ cache khi
  // đăng xuất hoặc chuyển tài khoản để không hiển thị dữ liệu của phiên trước.
  useEffect(() => {
    const currentUserId = user?.id ?? null;
    if (
      previousUserId.current !== undefined &&
      previousUserId.current !== currentUserId
    ) {
      queryClient.clear();
    }
    previousUserId.current = currentUserId;
  }, [user?.id, queryClient]);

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
      void queryClient.invalidateQueries({ queryKey: ["matches"] });
      void queryClient.invalidateQueries({ queryKey: ["pickup"] });
      void queryClient.invalidateQueries({ queryKey: ["teams"] });
      void queryClient.invalidateQueries({ queryKey: ["owner", "bookings"] });
    };

    socket.on("notification:new", onNotificationNew);

    return () => {
      socket.off("notification:new", onNotificationNew);
    };
  }, [accessToken, user, queryClient]);

  // Không xin quyền lúc khởi động. Chỉ đồng bộ token nếu người dùng đã cấp quyền trước đó.
  useEffect(() => {
    if (!accessToken || !user) return;
    void registerPushTokenIfPermissionGranted();
  }, [accessToken, user]);

  // Một listener xử lý notification tap khi app đang chạy và cold start.
  useEffect(() => {
    if (!accessToken || !user || Platform.OS === "web") return;
    const navigateFromResponse = (response: Notifications.NotificationResponse) => {
      const url = notificationResponseUrl(response);
      if (url) router.push(url as never);
    };
    const subscription = Notifications.addNotificationResponseReceivedListener(
      navigateFromResponse,
    );
    const coldStartResponse = Notifications.getLastNotificationResponse();
    if (coldStartResponse) {
      navigateFromResponse(coldStartResponse);
      Notifications.clearLastNotificationResponse();
    }
    return () => subscription.remove();
  }, [accessToken, user, router]);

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
        <Image source={APP_LOGO} style={styles.splashLogo} />
        <Text style={styles.splashTitle}>MatchMax</Text>
        <ActivityIndicator size="small" color="#0F8A43" />
        <Text style={styles.splashText}>Đang tải MatchMax...</Text>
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
            <Stack.Screen
              name="calendar/index"
              options={{ headerShown: true, title: "Lịch của tôi" }}
            />
            <Stack.Screen name="reviews/create" options={{ headerShown: true, title: "Tạo đánh giá" }} />
            <Stack.Screen name="profile/edit" options={{ headerShown: true, title: "Thông tin hồ sơ" }} />
            <Stack.Screen name="profile/reliability" options={{ headerShown: true, title: "Lịch sử điểm uy tín" }} />
            <Stack.Screen name="teams/index" options={{ headerShown: true, title: "Đội bóng của tôi" }} />
            <Stack.Screen name="teams/invitations" options={{ headerShown: true, title: "Lời mời vào đội" }} />
            <Stack.Screen name="teams/create" options={{ headerShown: true, title: "Tạo đội bóng" }} />
            <Stack.Screen name="teams/[id]" options={{ headerShown: true, title: "Chi tiết đội" }} />
            <Stack.Screen name="chat/[roomId]" options={{ headerShown: true, title: "Phòng chat" }} />
            <Stack.Screen name="owner/check-in" options={{ headerShown: true, title: "Check-in đơn đặt sân" }} />
            <Stack.Screen name="owner/revenue" options={{ headerShown: true, title: "Báo cáo doanh thu" }} />
            <Stack.Screen name="owner/complex-form" options={{ headerShown: true, title: "Thông tin cụm sân" }} />
            <Stack.Screen name="owner/pitch-manage" options={{ headerShown: true, title: "Quản lý sân & bảng giá" }} />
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
    gap: 10,
  },
  splashLogo: {
    width: 72,
    height: 72,
    borderRadius: 18,
    marginBottom: 2,
  },
  splashTitle: {
    fontSize: 22,
    fontWeight: "900",
    color: "#14201A",
    letterSpacing: 0.3,
  },
  splashText: {
    fontSize: 14,
    color: "#64748B",
    fontWeight: "500",
  },
});
