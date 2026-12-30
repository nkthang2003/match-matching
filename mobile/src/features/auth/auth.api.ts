import { api } from "@/services/api";
import type { AuthResponse, AuthUser } from "@/types/api";
import type { LoginFormValues, RegisterFormValues } from "./auth.schema";

export async function loginApi(
  payload: LoginFormValues,
): Promise<AuthResponse> {
  const { data } = await api.post<AuthResponse>("/auth/login", payload);
  return data;
}

export async function registerApi(
  payload: RegisterFormValues,
): Promise<AuthResponse> {
  const { data } = await api.post<AuthResponse>("/auth/register", payload);
  return data;
}

export async function logoutApi(refreshToken: string | null): Promise<void> {
  if (!refreshToken) return;
  await api.post("/auth/logout", { refreshToken });
}

export async function fetchMeApi(): Promise<AuthUser> {
  const { data } = await api.get<{ user?: AuthUser } & AuthUser>("/auth/me");
  return data.user ?? data;
}
