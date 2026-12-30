import { api } from "@/services/api";
import type { ComplexItem, PaginationMeta } from "@/types/api";

export type { ComplexItem } from "@/types/api";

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
