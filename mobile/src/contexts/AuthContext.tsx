import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { configureApiAuth } from "../services/api";
import {
  fetchMeRequest,
  loginRequest,
  logoutRequest,
  registerRequest,
  type LoginPayload,
  type RegisterPayload,
} from "../services/auth.service";
import { fetchUnreadCount } from "../services/notifications.service";
import {
  connectSocket,
  disconnectSocket,
  syncSocketToken,
} from "../services/socket";
import {
  clearTokens,
  getAccessToken,
  getRefreshToken,
  saveTokens,
} from "../storage/token-storage";
import type { NotificationItem, User } from "../types/api";

interface AuthContextValue {
  user: User | null;
  isBootstrapping: boolean;
  unreadCount: number;
  latestNotification: NotificationItem | null;
  clearLatestNotification: () => void;
  refreshUnreadCount: () => Promise<void>;
  login: (payload: LoginPayload) => Promise<void>;
  register: (payload: RegisterPayload) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isBootstrapping, setIsBootstrapping] = useState(true);
  const [unreadCount, setUnreadCount] = useState(0);
  const [latestNotification, setLatestNotification] =
    useState<NotificationItem | null>(null);

  const resetLocalSession = useCallback(() => {
    disconnectSocket();
    setUser(null);
    setUnreadCount(0);
    setLatestNotification(null);
  }, []);

  const refreshUnreadCount = useCallback(async () => {
    try {
      const count = await fetchUnreadCount();
      setUnreadCount(count);
    } catch {
      // Bỏ qua nếu offline tạm thời
    }
  }, []);

  const attachRealtimeSession = useCallback(
    async (accessToken: string) => {
      const socket = connectSocket(accessToken);
      socket.off("notification:new");
      socket.on("notification:new", (notification: NotificationItem) => {
        setUnreadCount((prev) => prev + 1);
        setLatestNotification(notification);
      });
      await refreshUnreadCount();
    },
    [refreshUnreadCount],
  );

  useEffect(() => {
    configureApiAuth({
      onTokensRefreshed: (tokens) => {
        syncSocketToken(tokens.accessToken);
      },
      onAuthFailure: () => {
        resetLocalSession();
      },
    });
  }, [resetLocalSession]);

  useEffect(() => {
    let active = true;

    async function bootstrap() {
      try {
        const [accessToken, refreshToken] = await Promise.all([
          getAccessToken(),
          getRefreshToken(),
        ]);

        if (!accessToken && !refreshToken) {
          return;
        }

        const me = await fetchMeRequest();
        const latestToken = await getAccessToken();

        if (!active) return;
        setUser(me);
        if (latestToken) {
          await attachRealtimeSession(latestToken);
        }
      } catch {
        await clearTokens();
        if (active) resetLocalSession();
      } finally {
        if (active) setIsBootstrapping(false);
      }
    }

    void bootstrap();
    return () => {
      active = false;
    };
  }, [attachRealtimeSession, resetLocalSession]);

  const login = useCallback(
    async (payload: LoginPayload) => {
      const res = await loginRequest(payload);
      await saveTokens(res.tokens);
      setUser(res.user);
      await attachRealtimeSession(res.tokens.accessToken);
    },
    [attachRealtimeSession],
  );

  const register = useCallback(
    async (payload: RegisterPayload) => {
      const res = await registerRequest(payload);
      await saveTokens(res.tokens);
      setUser(res.user);
      await attachRealtimeSession(res.tokens.accessToken);
    },
    [attachRealtimeSession],
  );

  const logout = useCallback(async () => {
    try {
      const refreshToken = await getRefreshToken();
      await logoutRequest(refreshToken);
    } catch {
      // Vẫn xóa phiên cục bộ kể cả khi backend không phản hồi
    } finally {
      await clearTokens();
      resetLocalSession();
    }
  }, [resetLocalSession]);

  const clearLatestNotification = useCallback(() => {
    setLatestNotification(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isBootstrapping,
      unreadCount,
      latestNotification,
      clearLatestNotification,
      refreshUnreadCount,
      login,
      register,
      logout,
    }),
    [
      user,
      isBootstrapping,
      unreadCount,
      latestNotification,
      clearLatestNotification,
      refreshUnreadCount,
      login,
      register,
      logout,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
