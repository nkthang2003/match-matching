import { api } from "@/services/api";
import type {
  BookingBase,
  BookingStatus,
  CollectOwnerPaymentPayload,
  CollectOwnerPaymentResponse,
  CreateManualBookingPayload,
  CreateOwnerComplexPayload,
  CreateOwnerPitchPayload,
  OwnerBookingItem,
  OwnerComplex,
  OwnerPitch,
  OwnerPricingRule,
  OwnerRevenuePeriod,
  OwnerRevenueReport,
  PaginatedResponse,
  PricingRuleInput,
  UpdateOwnerComplexPayload,
  UpdateOwnerPitchPayload,
} from "@/types/api";

export interface ListOwnerBookingsParams {
  complexId?: string;
  status?: BookingStatus;
  date?: string;
  page?: number;
  limit?: number;
}

export async function listOwnerComplexesApi(): Promise<OwnerComplex[]> {
  const { data } = await api.get<{ items: OwnerComplex[] }>("/owner/complexes");
  return data.items;
}

export async function createOwnerComplexApi(
  payload: CreateOwnerComplexPayload,
): Promise<OwnerComplex> {
  const { data } = await api.post<{ complex: OwnerComplex }>(
    "/owner/complexes",
    payload,
  );
  return data.complex;
}

export async function updateOwnerComplexApi(
  id: string,
  payload: UpdateOwnerComplexPayload,
): Promise<OwnerComplex> {
  const { data } = await api.patch<{ complex: OwnerComplex }>(
    `/owner/complexes/${id}`,
    payload,
  );
  return data.complex;
}

export async function createOwnerPitchApi(
  complexId: string,
  payload: CreateOwnerPitchPayload,
): Promise<OwnerPitch> {
  const { data } = await api.post<{ pitch: OwnerPitch }>(
    `/owner/complexes/${complexId}/pitches`,
    payload,
  );
  return data.pitch;
}

export async function updateOwnerPitchApi(
  pitchId: string,
  payload: UpdateOwnerPitchPayload,
): Promise<OwnerPitch> {
  const { data } = await api.patch<{ pitch: OwnerPitch }>(
    `/owner/pitches/${pitchId}`,
    payload,
  );
  return data.pitch;
}

export async function replacePricingRulesApi(
  pitchId: string,
  rules: PricingRuleInput[],
): Promise<OwnerPricingRule[]> {
  const { data } = await api.put<{ rules: OwnerPricingRule[] }>(
    `/owner/pitches/${pitchId}/pricing-rules`,
    { rules },
  );
  return data.rules;
}

export async function replacePitchLinksApi(
  pitchId: string,
  childPitchIds: string[],
): Promise<OwnerPitch> {
  const { data } = await api.put<{ pitch: OwnerPitch }>(
    `/owner/pitches/${pitchId}/links`,
    { childPitchIds },
  );
  return data.pitch;
}

export async function listOwnerBookingsApi(
  params: ListOwnerBookingsParams = {},
): Promise<PaginatedResponse<OwnerBookingItem>> {
  const { data } = await api.get<PaginatedResponse<OwnerBookingItem>>(
    "/owner/bookings",
    {
      params: {
        ...(params.complexId ? { complexId: params.complexId } : {}),
        ...(params.status ? { status: params.status } : {}),
        ...(params.date ? { date: params.date } : {}),
        page: params.page ?? 1,
        limit: params.limit ?? 50,
      },
    },
  );
  return data;
}

export async function createManualBookingApi(
  payload: CreateManualBookingPayload,
): Promise<OwnerBookingItem> {
  const { data } = await api.post<{ booking: OwnerBookingItem }>(
    "/owner/bookings/manual",
    payload,
  );
  return data.booking;
}

export async function cancelOwnerBookingApi(id: string): Promise<BookingBase> {
  const { data } = await api.post<{ booking: BookingBase }>(
    `/owner/bookings/${id}/cancel`,
  );
  return data.booking;
}

export async function collectOwnerPaymentApi(
  id: string,
  payload: CollectOwnerPaymentPayload,
): Promise<CollectOwnerPaymentResponse> {
  const { data } = await api.post<CollectOwnerPaymentResponse>(
    `/owner/bookings/${id}/collect-payment`,
    payload,
  );
  return data;
}

export async function getOwnerRevenueReportApi(params: {
  period: OwnerRevenuePeriod;
  complexId?: string;
}): Promise<OwnerRevenueReport> {
  const { data } = await api.get<OwnerRevenueReport>("/owner/revenue", {
    params: {
      period: params.period,
      ...(params.complexId ? { complexId: params.complexId } : {}),
    },
  });
  return data;
}
