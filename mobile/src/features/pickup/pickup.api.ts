import { api } from "@/services/api";
import type { PaginatedResponse, PickupApplication, PickupPost, PickupPostStatus, PlayerPosition, SkillLevel } from "@/types/api";

export interface PickupFilters { status?: PickupPostStatus; position?: PlayerPosition; skillLevel?: SkillLevel; district?: string; date?: string; page?: number; limit?: number }
export async function listPickupApi(params: PickupFilters): Promise<PaginatedResponse<PickupPost>> { const { data } = await api.get("/pickup", { params }); return data; }
export async function getPickupApi(id: string): Promise<PickupPost> { const { data } = await api.get<{pickupPost: PickupPost}>(`/pickup/${id}`); return data.pickupPost; }
export async function createPickupApi(payload: {matchId: string; totalNeeded: number; feePerPlayer: number; neededPositions: PlayerPosition[]; autoApprove: boolean; note?: string}): Promise<PickupPost> { const { data } = await api.post<{pickupPost: PickupPost}>("/pickup", payload); return data.pickupPost; }
export async function applyPickupApi(id: string, payload: {position?: PlayerPosition; positions?: PlayerPosition[]; note?: string}): Promise<void> { await api.post(`/pickup/${id}/apply`, payload); }
export async function listMyPickupApplicationsApi(): Promise<PickupApplication[]> { const { data } = await api.get<{items: PickupApplication[]}>("/pickup/me/applications"); return data.items; }
export async function listPickupApplicationsApi(id: string): Promise<PickupApplication[]> { const { data } = await api.get<{items: PickupApplication[]}>(`/pickup/${id}/applications`); return data.items; }
export async function reviewPickupApplicationApi(id: string, applicationId: string, action: "APPROVE"|"REJECT"|"NO_SHOW"): Promise<void> { await api.patch(`/pickup/${id}/applications/${applicationId}`, { action }); }
export async function cancelPickupApplicationApi(id: string, applicationId: string): Promise<void> { await api.post(`/pickup/${id}/applications/${applicationId}/cancel`); }
export async function updatePickupStatusApi(id: string, status: "OPEN" | "CLOSED"): Promise<PickupPost> { const { data } = await api.patch<{pickupPost: PickupPost}>(`/pickup/${id}`, { status }); return data.pickupPost; }
export async function closePickupApi(id: string): Promise<PickupPost> { return updatePickupStatusApi(id, "CLOSED"); }
