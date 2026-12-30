import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { Tabs, useRouter } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getUnreadCountApi } from "@/features/notifications/notifications.api";
import { useAuthStore } from "@/store/auth.store";

const ACTIVE_COLOR = "#0F8A43";
const INACTIVE_COLOR = "#64748B";

function iconColor(focused: boolean): string {
  return focused ? ACTIVE_COLOR : INACTIVE_COLOR;
}

function TabIconWrap({
  focused,
  children,
}: {
  focused: boolean;
  children: React.ReactNode;
}) {
  return (
    <View style={[styles.iconPill, focused && styles.iconPillActive]}>
      {children}
    </View>
  );
}

function NotificationBellButton({ unreadCount }: { unreadCount: number }) {
  const router = useRouter();
  return (
    <Pressable
      onPress={() => router.push("/notifications" as never)}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={
        unreadCount > 0
          ? `Thông báo, ${unreadCount} chưa đọc`
          : "Thông báo"
      }
      style={({ pressed }) => [
        styles.bellBtn,
        pressed && styles.bellBtnPressed,
      ]}
    >
      <Ionicons name="notifications-outline" size={22} color="#14201A" />
      {unreadCount > 0 ? (
        <View style={styles.bellBadge}>
          <Text style={styles.bellBadgeText}>
            {unreadCount > 99 ? "99+" : unreadCount}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

function BackButton() {
  const router = useRouter();
  return (
    <Pressable
      onPress={() =>
        router.canGoBack() ? router.back() : router.replace("/")
      }
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel="Quay lại"
      style={({ pressed }) => [
        styles.backBtn,
        pressed && styles.bellBtnPressed,
      ]}
    >
      <Ionicons name="chevron-back" size={24} color="#14201A" />
    </Pressable>
  );
}

export default function TabsLayout() {
  const user = useAuthStore((s) => s.user);
  const insets = useSafeAreaInsets();
  const isOwner = user?.role === "OWNER" || user?.role === "ADMIN";
  const { data: unreadCount = 0 } = useQuery({
    queryKey: ["notifications", "unread-count"],
    queryFn: getUnreadCountApi,
    enabled: Boolean(user),
  });

  const bottomPad = Math.max(insets.bottom, 8);

  return (
    <Tabs
      screenOptions={{
        headerShown: true,
        headerStyle: { backgroundColor: "#FFFFFF" },
        headerTitleStyle: {
          fontWeight: "800",
          fontSize: 18,
          color: "#14201A",
        },
        headerShadowVisible: false,
        headerRight: () => <NotificationBellButton unreadCount={unreadCount} />,
        tabBarActiveTintColor: ACTIVE_COLOR,
        tabBarInactiveTintColor: INACTIVE_COLOR,
        tabBarStyle: {
          backgroundColor: "#FFFFFF",
          borderTopColor: "#E5EBE7",
          borderTopWidth: 1,
          height: 58 + bottomPad,
          paddingBottom: bottomPad,
          paddingTop: 6,
          elevation: 6,
          shadowColor: "#0F172A",
          shadowOffset: { width: 0, height: -2 },
          shadowOpacity: 0.04,
          shadowRadius: 8,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: "700",
          marginTop: 2,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: isOwner ? "Lịch sân" : "Đặt sân",
          tabBarIcon: ({ focused }) => (
            <TabIconWrap focused={focused}>
              {isOwner ? (
                <Ionicons
                  name={focused ? "calendar" : "calendar-outline"}
                  size={20}
                  color={iconColor(focused)}
                />
              ) : (
                <MaterialCommunityIcons
                  name="soccer-field"
                  size={22}
                  color={iconColor(focused)}
                />
              )}
            </TabIconWrap>
          ),
        }}
      />
      <Tabs.Screen
        name="owner-bookings"
        options={{
          title: "Đơn đặt",
          href: isOwner ? undefined : null,
          tabBarIcon: ({ focused }) => (
            <TabIconWrap focused={focused}>
              <Ionicons
                name={focused ? "receipt" : "receipt-outline"}
                size={20}
                color={iconColor(focused)}
              />
            </TabIconWrap>
          ),
        }}
      />
      <Tabs.Screen
        name="owner-complexes"
        options={{
          title: "Quản lý sân",
          href: isOwner ? undefined : null,
          tabBarIcon: ({ focused }) => (
            <TabIconWrap focused={focused}>
              <Ionicons
                name={focused ? "storefront" : "storefront-outline"}
                size={20}
                color={iconColor(focused)}
              />
            </TabIconWrap>
          ),
        }}
      />
      <Tabs.Screen
        name="matches"
        options={{
          title: "Kèo đấu",
          href: isOwner ? null : undefined,
          tabBarIcon: ({ focused }) => (
            <TabIconWrap focused={focused}>
              <Ionicons
                name={focused ? "football" : "football-outline"}
                size={21}
                color={iconColor(focused)}
              />
            </TabIconWrap>
          ),
        }}
      />
      <Tabs.Screen
        name="chat"
        options={{
          title: "Chat",
          href: isOwner ? null : undefined,
          tabBarIcon: ({ focused }) => (
            <TabIconWrap focused={focused}>
              <Ionicons
                name={focused ? "chatbubbles" : "chatbubbles-outline"}
                size={20}
                color={iconColor(focused)}
              />
            </TabIconWrap>
          ),
        }}
      />
      <Tabs.Screen
        name="notifications"
        options={{
          title: "Thông báo",
          href: null,
          headerLeft: () => <BackButton />,
          headerRight: () => null,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: "Tài khoản",
          tabBarIcon: ({ focused }) => (
            <TabIconWrap focused={focused}>
              <Ionicons
                name={focused ? "person-circle" : "person-circle-outline"}
                size={22}
                color={iconColor(focused)}
              />
            </TabIconWrap>
          ),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  iconPill: {
    width: 48,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  iconPillActive: {
    backgroundColor: "#E6F5EC",
  },
  bellBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    marginRight: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F1F5F9",
    position: "relative",
  },
  bellBtnPressed: {
    opacity: 0.7,
  },
  bellBadge: {
    position: "absolute",
    top: 2,
    right: 1,
    minWidth: 17,
    height: 17,
    borderRadius: 999,
    paddingHorizontal: 4,
    backgroundColor: "#DC2626",
    borderWidth: 1.5,
    borderColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  bellBadgeText: {
    color: "#FFFFFF",
    fontSize: 9,
    fontWeight: "800",
    lineHeight: 11,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    marginLeft: 8,
    alignItems: "center",
    justifyContent: "center",
  },
});
