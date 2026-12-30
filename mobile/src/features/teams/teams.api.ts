import { api } from "@/services/api";
import type { MyTeamItem, TeamBase, TeamDetail, TeamMember, TeamPayload } from "@/types/api";

export async function listMyTeamsApi(): Promise<MyTeamItem[]> {
  const { data } = await api.get<{ items: MyTeamItem[] }>("/teams/me");
  return data.items;
}

export async function getTeamApi(id: string): Promise<TeamDetail> {
  const { data } = await api.get<{ team: TeamDetail }>(`/teams/${id}`);
  return data.team;
}

export async function createTeamApi(payload: TeamPayload): Promise<TeamDetail> {
  const { data } = await api.post<{ team: TeamDetail }>("/teams", payload);
  return data.team;
}

export async function updateTeamApi(id: string, payload: Partial<TeamPayload>): Promise<TeamBase> {
  const { data } = await api.patch<{ team: TeamBase }>(`/teams/${id}`, payload);
  return data.team;
}

export async function addTeamMemberApi(id: string, email: string): Promise<TeamMember> {
  const { data } = await api.post<{ member: TeamMember }>(`/teams/${id}/members`, { email });
  return data.member;
}

export async function removeTeamMemberApi(id: string, userId: string): Promise<void> {
  await api.delete(`/teams/${id}/members/${userId}`);
}
