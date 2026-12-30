import { api } from "@/services/api";
import type {
  BookingDetail,
  BookingListItem,
  BookingStatus,
  HoldBookingResponse,
  InitiatePaymentResponse,
  MockConfirmPaymentResponse,
  PaginatedResponse,
  PaymentProvider,
  CheckInBooking,
} from "@/types/api";

export interface HoldBookingPayload {
  pitchId: string;
  startAt: string;
  endAt: string;
  note?: string;
}

export interface ListMyBookingsParams {
  status?: BookingStatus;
  page?: number;
  limit?: number;
}

export async function createHoldBookingApi(
  payload: HoldBookingPayload,
): Promise<HoldBookingResponse> {
  const { data } = await api.post<HoldBookingResponse>(
    "/bookings/hold",
    payload,
  );
  return data;
}

export async function listMyBookingsApi(
  params: ListMyBookingsParams = {},
): Promise<PaginatedResponse<BookingListItem>> {
  const { data } = await api.get<PaginatedResponse<BookingListItem>>(
    "/bookings/me",
    {
      params: {
        ...(params.status ? { status: params.status } : {}),
        page: params.page ?? 1,
        limit: params.limit ?? 30,
      },
    },
  );
  return data;
}

export async function getBookingByIdApi(id: string): Promise<BookingDetail> {
  const { data } = await api.get<{ booking: BookingDetail }>(`/bookings/${id}`);
  return data.booking;
}

export async function cancelHoldBookingApi(id: string): Promise<BookingDetail> {
  const { data } = await api.post<{ booking: BookingDetail }>(
    `/bookings/${id}/cancel`,
  );
  return data.booking;
}

export async function initiateBookingPaymentApi(
  bookingId: string,
  provider: PaymentProvider = "MOCK",
): Promise<InitiatePaymentResponse> {
  const { data } = await api.post<InitiatePaymentResponse>(
    `/bookings/${bookingId}/pay`,
    { provider },
  );
  return data;
}

export async function checkInBookingApi(payload: {
  bookingCode?: string;
  qrToken?: string;
}): Promise<CheckInBooking> {
  const { data } = await api.post<{ booking: CheckInBooking }>(
    "/bookings/check-in",
    payload,
  );
  return data.booking;
}

export async function mockConfirmPaymentApi(
  paymentId: string,
  outcome: "SUCCEEDED" | "FAILED",
  note?: string,
): Promise<MockConfirmPaymentResponse> {
  const { data } = await api.post<MockConfirmPaymentResponse>(
    `/bookings/payments/${paymentId}/mock-confirm`,
    {
      outcome,
      ...(note?.trim() ? { note: note.trim() } : {}),
    },
  );
  return data;
}
