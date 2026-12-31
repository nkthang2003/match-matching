import { api } from "@/services/api";
import type {
  AttendanceResponse,
  CreateMatchPayload,
  MatchAttendanceData,
  MatchItem,
  MatchMode,
  MatchRequest,
  MatchStatus,
  PaginatedResponse,
  SkillLevel,
} from "@/types/api";

export interface MatchFilters {
  status?: MatchStatus;
  mode?: MatchMode;
  skillLevel?: SkillLevel;
  district?: string;
  date?: string;
  page?: number;
  limit?: number;
}

export async function listMatchesApi(params: MatchFilters): Promise<PaginatedResponse<MatchItem>> {
  const { data } = await api.get("/matches", { params });
  return data;
}
export async function listMyMatchesApi(): Promise<MatchItem[]> {
  const { data } = await api.get<{ items: MatchItem[] }>("/matches/me");
  return data.items;
}
export async function getMatchApi(id: string): Promise<MatchItem> {
  const { data } = await api.get<{ match: MatchItem }>(`/matches/${id}`);
  return data.match;
}
export async function createMatchApi(payload: CreateMatchPayload): Promise<MatchItem> {
  const { data } = await api.post<{ match: MatchItem }>("/matches", payload);
  return data.match;
}
export async function cancelMatchApi(id: string): Promise<MatchItem> {
  const { data } = await api.post<{ match: MatchItem }>(`/matches/${id}/cancel`);
  return data.match;
}
export async function listMatchRequestsApi(id: string): Promise<MatchRequest[]> {
  const { data } = await api.get<{ items: MatchRequest[] }>(`/matches/${id}/requests`);
  return data.items;
}
export async function sendMatchRequestApi(id: string, payload: { teamId: string; message?: string; jerseyColor?: string }): Promise<MatchRequest> {
  const { data } = await api.post<{ request: MatchRequest }>(`/matches/${id}/requests`, payload);
  return data.request;
}
export async function decideMatchRequestApi(id: string, requestId: string, action: "accept" | "reject"): Promise<void> {
  await api.post(`/matches/${id}/requests/${requestId}/${action}`);
}
export async function withdrawMatchRequestApi(id: string, requestId: string): Promise<void> {
  await api.post(`/matches/${id}/requests/${requestId}/withdraw`);
}
export async function getMatchAttendanceApi(id: string): Promise<MatchAttendanceData> {
  const { data } = await api.get<MatchAttendanceData>(`/matches/${id}/attendance`);
  return data;
}
export async function submitMatchAttendanceApi(
  id: string,
  payload: { teamId: string; response: AttendanceResponse },
): Promise<void> {
  await api.put(`/matches/${id}/attendance`, payload);
}
