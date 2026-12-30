import { api } from "@/services/api";
import type {
  ComplexAvailabilityResponse,
  ComplexDetail,
  ComplexItem,
  PaginationMeta,
} from "@/types/api";

export type {
  ComplexAvailabilityResponse,
  ComplexDetail,
  ComplexItem,
} from "@/types/api";

export interface ListComplexesParams {
  district?: string;
  search?: string;
  page?: number;
  limit?: number;
}

export interface ListComplexesResponse {
  items: ComplexItem[];
  pagination?: PaginationMeta;
}

export async function listComplexesApi(
  params: ListComplexesParams = {},
): Promise<ListComplexesResponse> {
  const { data } = await api.get<ListComplexesResponse>("/complexes", {
    params: {
      ...(params.district?.trim() ? { district: params.district.trim() } : {}),
      ...(params.search?.trim() ? { search: params.search.trim() } : {}),
      ...(params.page ? { page: params.page } : {}),
      ...(params.limit ? { limit: params.limit } : {}),
    },
  });
  return data;
}

export async function getComplexByIdApi(id: string): Promise<ComplexDetail> {
  const { data } = await api.get<{ complex: ComplexDetail }>(
    `/complexes/${id}`,
  );
  return data.complex;
}

export async function getComplexAvailabilityApi(
  id: string,
  params: { date: string; pitchType?: number },
): Promise<ComplexAvailabilityResponse> {
  const { data } = await api.get<ComplexAvailabilityResponse>(
    `/complexes/${id}/availability`,
    {
      params: {
        date: params.date,
        ...(params.pitchType ? { pitchType: params.pitchType } : {}),
      },
    },
  );
  return data;
}
