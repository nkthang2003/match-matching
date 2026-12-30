import { create } from "zustand";
import { fetchMeApi, logoutApi } from "@/features/auth/auth.api";
import { configureApiAuth } from "@/services/api";
import { disconnectSocket, syncSocketToken } from "@/services/socket";
import { unregisterCurrentPushToken } from "@/utils/notifications";
import {
  clearTokens,
  getAccessToken,
  getRefreshToken,
  saveTokens,
} from "@/storage/token-storage";
import type { AuthTokens, AuthUser } from "@/types/api";

interface AuthState {
  user: AuthUser | null;
  accessToken: string | null;
  refreshToken: string | null;
  isHydrating: boolean;
  hydrate: () => Promise<void>;
  setSession: (user: AuthUser, tokens: AuthTokens) => Promise<void>;
  updateUser: (user: AuthUser) => void;
  updateTokens: (tokens: AuthTokens) => Promise<void>;
  clearSession: () => Promise<void>;
  logout: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  accessToken: null,
  refreshToken: null,
  isHydrating: true,
  hydrate: async () => {
    try {
      const [accessToken, refreshToken] = await Promise.all([
        getAccessToken(),
        getRefreshToken(),
      ]);
      if (!accessToken || !refreshToken) {
        set({
          user: null,
          accessToken: null,
          refreshToken: null,
          isHydrating: false,
        });
        return;
      }

      set({ accessToken, refreshToken });
      const user = await fetchMeApi();
      set({ user, isHydrating: false });
      syncSocketToken(accessToken);
    } catch {
      await clearTokens();
      disconnectSocket();
      set({
        user: null,
        accessToken: null,
        refreshToken: null,
        isHydrating: false,
      });
    }
  },
  setSession: async (user, tokens) => {
    await saveTokens(tokens);
    set({
      user,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      isHydrating: false,
    });
    syncSocketToken(tokens.accessToken);
  },
  updateUser: (user) => {
    set({ user });
  },
  updateTokens: async (tokens) => {
    await saveTokens(tokens);
    set({
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
    });
    syncSocketToken(tokens.accessToken);
  },
  clearSession: async () => {
    await clearTokens();
    disconnectSocket();
    set({
      user: null,
      accessToken: null,
      refreshToken: null,
      isHydrating: false,
    });
  },
  logout: async () => {
    const currentRefreshToken = get().refreshToken;
    try {
      await unregisterCurrentPushToken();
      await logoutApi(currentRefreshToken);
    } catch {
      // Luôn xóa phiên cục bộ nếu mạng lỗi hoặc token đã bị thu hồi.
    } finally {
      await get().clearSession();
    }
  },
}));

configureApiAuth({
  onTokensRefreshed: (tokens) => {
    void useAuthStore.getState().updateTokens(tokens);
  },
  onAuthFailure: () => {
    void useAuthStore.getState().clearSession();
  },
});
