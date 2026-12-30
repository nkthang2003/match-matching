import type { AuthResponse, User } from "../types/api";
import { api } from "./api";

export interface LoginPayload {
  email: string;
  password: string;
}

export interface RegisterPayload {
  email: string;
  password: string;
  fullName: string;
  phone: string;
}

export async function loginRequest(
  payload: LoginPayload,
): Promise<AuthResponse> {
  const { data } = await api.post<AuthResponse>("/auth/login", payload);
  return data;
}

export async function registerRequest(
  payload: RegisterPayload,
): Promise<AuthResponse> {
  const { data } = await api.post<AuthResponse>("/auth/register", payload);
  return data;
}

export async function fetchMeRequest(): Promise<User> {
  const { data } = await api.get<{ user?: User } & User>("/auth/me");
  return data.user ?? data;
}

export async function logoutRequest(
  refreshToken: string | null,
): Promise<void> {
  if (!refreshToken) return;
  await api.post("/auth/logout", { refreshToken });
}
