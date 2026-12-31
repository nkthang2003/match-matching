import axios, {
  AxiosError,
  AxiosHeaders,
  create,
  isAxiosError,
  type InternalAxiosRequestConfig,
} from "axios";
import { API_URL } from "../config/env";
import {
  clearTokens,
  getAccessToken,
  getRefreshToken,
  saveTokens,
} from "../storage/token-storage";
import type { AuthTokens } from "../types/api";

interface RetryableConfig extends InternalAxiosRequestConfig {
  _retry?: boolean;
}

type ApiAuthHooks = {
  onTokensRefreshed?: (tokens: AuthTokens) => void;
  onAuthFailure?: () => void;
};

let authHooks: ApiAuthHooks = {};
let refreshPromise: Promise<AuthTokens> | null = null;

export function configureApiAuth(hooks: ApiAuthHooks): void {
  authHooks = hooks;
}

export const api = create({
  baseURL: API_URL,
  timeout: 15000,
  headers: {
    "Content-Type": "application/json",
  },
});

const AUTH_BYPASS_PATHS = [
  "/auth/login",
  "/auth/register",
  "/auth/refresh",
  "/auth/logout",
];

function isAuthBypassUrl(url?: string): boolean {
  if (!url) return false;
  return AUTH_BYPASS_PATHS.some((path) => url.includes(path));
}

function setAuthHeader(config: InternalAxiosRequestConfig, token: string) {
  if (!config.headers) {
    config.headers = new AxiosHeaders();
  }
  config.headers.set("Authorization", `Bearer ${token}`);
}

async function requestNewTokens(): Promise<AuthTokens> {
  const refreshToken = await getRefreshToken();
  if (!refreshToken) {
    throw new Error("NO_REFRESH_TOKEN");
  }

  // Dùng axios gốc để tránh đi ngược vào interceptor của instance `api`
  const res = await axios.post(
    `${API_URL}/auth/refresh`,
    { refreshToken },
    {
      timeout: 15000,
      headers: { "Content-Type": "application/json" },
    },
  );

  const tokens: AuthTokens | undefined = res.data?.tokens ?? res.data;
  if (!tokens?.accessToken || !tokens?.refreshToken) {
    throw new Error("INVALID_REFRESH_RESPONSE");
  }

  await saveTokens(tokens);
  authHooks.onTokensRefreshed?.(tokens);
  return tokens;
}

api.interceptors.request.use(async (config) => {
  if (!isAuthBypassUrl(config.url)) {
    const token = await getAccessToken();
    if (token) {
      setAuthHeader(config, token);
    }
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const original = error.config as RetryableConfig | undefined;

    if (
      !original ||
      original._retry ||
      error.response?.status !== 401 ||
      isAuthBypassUrl(original.url)
    ) {
      return Promise.reject(error);
    }

    original._retry = true;

    try {
      if (!refreshPromise) {
        refreshPromise = requestNewTokens().finally(() => {
          refreshPromise = null;
        });
      }

      const newTokens = await refreshPromise;
      setAuthHeader(original, newTokens.accessToken);
      return api(original);
    } catch (refreshError) {
      await clearTokens();
      authHooks.onAuthFailure?.();
      return Promise.reject(refreshError);
    }
  },
);

export function getApiErrorMessage(
  err: unknown,
  fallback = "Đã có lỗi xảy ra, vui lòng thử lại.",
): string {
  if (isAxiosError(err)) {
    const data = err.response?.data as
      | {
          message?: string;
          details?: { path?: string; message?: string }[];
          error?: {
            message?: string;
            details?: { path?: string; message?: string }[];
          };
        }
      | undefined;
    const firstDetail =
      data?.error?.details?.find((d) => d?.message?.trim())?.message ??
      data?.details?.find((d) => d?.message?.trim())?.message;
    if (typeof firstDetail === "string" && firstDetail.trim()) {
      return firstDetail.trim();
    }
    if (typeof data?.message === "string" && data.message.trim()) {
      return data.message;
    }
    if (typeof data?.error?.message === "string" && data.error.message.trim()) {
      return data.error.message;
    }
    if (err.code === "ECONNABORTED") {
      return "Kết nối tới máy chủ quá thời gian chờ.";
    }
    if (!err.response) {
      return `Không kết nối được server (${API_URL}). Kiểm tra backend đang chạy và cùng Wi-Fi.`;
    }
  }
  return fallback;
}
