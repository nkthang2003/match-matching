import type { ComplexSummary, PaginatedResponse } from "../types/api";
import { api } from "./api";

export interface ListComplexesParams {
  district?: string;
  q?: string;
  page?: number;
  limit?: number;
}

export async function listComplexes(
  params: ListComplexesParams = {},
): Promise<PaginatedResponse<ComplexSummary>> {
  const { data } = await api.get<PaginatedResponse<ComplexSummary>>(
    "/complexes",
    { params },
  );
  return data;
}
