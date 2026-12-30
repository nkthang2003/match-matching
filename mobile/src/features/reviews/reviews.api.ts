import { api } from "@/services/api";
import type {
  CreateReviewPayload,
  PaginatedResponse,
  PaginationMeta,
  RatingSummary,
  ReliabilityLogItem,
  ReviewItem,
} from "@/types/api";

interface PageParams { page?: number; limit?: number }

export interface ComplexReviewsResponse extends PaginatedResponse<ReviewItem> {
  complex: { id: string; name: string; district: string };
  summary: RatingSummary;
  pagination: PaginationMeta;
}

export interface PlayerReviewsResponse extends PaginatedResponse<ReviewItem> {
  player: { id: string; fullName: string };
  summary: RatingSummary;
  pagination: PaginationMeta;
}

export interface MyReviewsResponse extends PaginatedResponse<ReviewItem> {
  scope: "given" | "received";
  pagination: PaginationMeta;
}

export interface ReliabilityResponse extends PaginatedResponse<ReliabilityLogItem> {
  reliabilityScore: number;
  pagination: PaginationMeta;
}

export async function listComplexReviewsApi(complexId: string, params: PageParams = {}) {
  const { data } = await api.get<ComplexReviewsResponse>(`/reviews/complexes/${complexId}`, { params });
  return data;
}

export async function listPlayerReviewsApi(userId: string, params: PageParams = {}) {
  const { data } = await api.get<PlayerReviewsResponse>(`/reviews/players/${userId}`, { params });
  return data;
}

export async function listMyReviewsApi(scope: "given" | "received", params: PageParams = {}) {
  const { data } = await api.get<MyReviewsResponse>("/reviews/me", { params: { scope, ...params } });
  return data;
}

export async function listMyReliabilityLogsApi(params: PageParams = {}) {
  const { data } = await api.get<ReliabilityResponse>("/reviews/me/reliability-logs", { params });
  return data;
}

export async function createReviewApi(payload: CreateReviewPayload) {
  const { data } = await api.post<{ review: ReviewItem; summary: RatingSummary }>("/reviews", payload);
  return data;
}
