import { useQuery } from "@tanstack/react-query";
import { Tabs } from "expo-router";
import { Text } from "react-native";
import { getUnreadCountApi } from "@/features/notifications/notifications.api";
import { useAuthStore } from "@/store/auth.store";

function TabIcon({ glyph, focused }: { glyph: string; focused: boolean }) {
  return (
    <Text style={{ fontSize: 18, opacity: focused ? 1 : 0.55 }}>{glyph}</Text>
  );
}

export default function TabsLayout() {
  const user = useAuthStore((s) => s.user);
  const { data: unreadCount = 0 } = useQuery({
    queryKey: ["notifications", "unread-count"],
    queryFn: getUnreadCountApi,
    enabled: Boolean(user),
  });

  return (
    <Tabs
      screenOptions={{
        headerShown: true,
        headerStyle: { backgroundColor: "#FFFFFF" },
        headerTitleStyle: { fontWeight: "700", color: "#14201A" },
        headerShadowVisible: false,
        tabBarActiveTintColor: "#0F8A43",
        tabBarInactiveTintColor: "#64748B",
        tabBarStyle: {
          backgroundColor: "#FFFFFF",
          borderTopColor: "#E2E8F0",
          height: 60,
          paddingBottom: 8,
          paddingTop: 6,
        },
        tabBarLabelStyle: {
          fontSize: 12,
          fontWeight: "600",
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Cụm sân",
          tabBarIcon: ({ focused }) => <TabIcon glyph="🏟️" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="matches"
        options={{
          title: "Kèo đấu",
          tabBarIcon: ({ focused }) => <TabIcon glyph="⚽" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="chat"
        options={{
          title: "Chat",
          tabBarIcon: ({ focused }) => <TabIcon glyph="💬" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="notifications"
        options={{
          title: "Thông báo",
          tabBarBadge:
            unreadCount > 0
              ? unreadCount > 99
                ? "99+"
                : unreadCount
              : undefined,
          tabBarBadgeStyle: {
            backgroundColor: "#DC2626",
            color: "#FFFFFF",
            fontSize: 11,
            fontWeight: "700",
          },
          tabBarIcon: ({ focused }) => <TabIcon glyph="🔔" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: "Tài khoản",
          tabBarIcon: ({ focused }) => <TabIcon glyph="👤" focused={focused} />,
        }}
      />
    </Tabs>
  );
}
