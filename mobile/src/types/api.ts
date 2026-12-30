export type UserRole = "PLAYER" | "OWNER" | "ADMIN";

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface User {
  id: string;
  email: string;
  fullName: string;
  phone?: string | null;
  role: UserRole;
  playerProfile?: {
    skillLevel?: string | null;
    preferredPositions?: string[];
    reliabilityScore?: number;
  } | null;
}

export interface AuthResponse {
  user: User;
  tokens: AuthTokens;
}

export interface PitchSummary {
  id: string;
  name: string;
  pitchType?: string;
}

export interface ComplexSummary {
  id: string;
  name: string;
  address?: string | null;
  district?: string | null;
  description?: string | null;
  phone?: string | null;
  openTime?: string | null;
  closeTime?: string | null;
  pitches?: PitchSummary[];
  _count?: {
    pitches?: number;
  };
}

export interface NotificationItem {
  id: string;
  userId: string;
  type: string;
  title: string;
  body: string;
  data?: Record<string, unknown> | null;
  isRead: boolean;
  createdAt: string;
}

export interface PaginatedResponse<T> {
  items: T[];
  pagination?: PaginationMeta;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export type AuthUser = User;

export interface ComplexItem {
  id: string;
  name: string;
  description: string | null;
  address: string;
  district: string;
  city: string;
  lat: number;
  lng: number;
  openTime: string;
  closeTime: string;
  amenities: string[];
  imageUrls: string[];
  pitchCount: number;
  pitchTypes: number[];
  minPricePerHour: number | null;
  maxPricePerHour: number | null;
  distanceKm: number | null;
  averageRating: number | null;
  reviewCount: number;
}

export interface NotificationsResponse extends PaginatedResponse<NotificationItem> {
  unreadCount: number;
}
export type BookingStatus =
  | "HOLD"
  | "PENDING_CONFIRM"
  | "CONFIRMED"
  | "CHECKED_IN"
  | "COMPLETED"
  | "CANCELLED"
  | "EXPIRED";

export type BookingSlotStatus =
  | "HOLD"
  | "PENDING_CONFIRM"
  | "CONFIRMED"
  | "CHECKED_IN"
  | "BLOCKED"
  | "RELEASED";

export type PaymentProvider = "VIETQR" | "VNPAY" | "MOMO" | "MOCK";

export type PaymentStatus = "PENDING" | "SUCCEEDED" | "FAILED" | "REFUNDED";

export interface LinkedPitchRef {
  id: string;
  name: string;
  pitchType?: number;
}

export interface PitchPricingRule {
  id: string;
  startTime: string;
  endTime: string;
  pricePerHour: number;
}

export interface ComplexPitchDetail {
  id: string;
  name: string;
  pitchType: number;
  surface: string | null;
  pricingRules: PitchPricingRule[];
  childPitches: LinkedPitchRef[];
  parentPitches: LinkedPitchRef[];
}

export interface ComplexDetail {
  id: string;
  name: string;
  description: string | null;
  address: string;
  district: string;
  city: string;
  lat: number;
  lng: number;
  openTime: string;
  closeTime: string;
  amenities: string[];
  imageUrls: string[];
  owner?: { id: string; fullName: string };
  pitches: ComplexPitchDetail[];
  averageRating: number | null;
  reviewCount: number;
}

export type AvailabilitySlotStatus =
  | "AVAILABLE"
  | "BOOKED"
  | "BLOCKED_LINKED"
  | "PAST";

export interface AvailabilitySlot {
  startTime: string;
  endTime: string;
  startAt: string;
  endAt: string;
  status: AvailabilitySlotStatus;
  pricePerHour: number | null;
  slotPrice: number | null;
}

export interface AvailabilityPitch {
  id: string;
  name: string;
  pitchType: number;
  surface: string | null;
  childPitches: { id: string; name: string }[];
  parentPitches: { id: string; name: string }[];
  slots: AvailabilitySlot[];
}

export interface ComplexAvailabilityResponse {
  complex: {
    id: string;
    name: string;
    openTime: string;
    closeTime: string;
    date: string;
    timezone: string;
    slotStepMinutes: number;
  };
  pitches: AvailabilityPitch[];
}

export interface BookingComplexSummary {
  id: string;
  ownerId?: string;
  name: string;
  address: string;
  district: string;
  openTime?: string;
  closeTime?: string;
}

export interface BookingPitchSummary {
  id: string;
  name: string;
  pitchType: number;
  surface?: string | null;
  complex: BookingComplexSummary;
}

export interface BookingSlotSummary {
  id?: string;
  pitchId: string;
  startAt?: string;
  endAt?: string;
  status: BookingSlotStatus;
  isLinkedBlock: boolean;
  pitch?: { name: string };
}

export interface PaymentItem {
  id: string;
  bookingId: string;
  amount: number;
  provider: PaymentProvider;
  providerTxnId: string | null;
  status: PaymentStatus;
  rawPayload?: Record<string, unknown> | null;
  paidAt: string | null;
  createdAt: string;
}

export interface BookingBase {
  id: string;
  bookingCode: string;
  userId: string;
  pitchId: string;
  source: string;
  startAt: string;
  endAt: string;
  totalAmount: number;
  depositAmount: number;
  status: BookingStatus;
  holdExpiresAt: string | null;
  qrToken: string;
  guestName: string | null;
  guestPhone: string | null;
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BookingListItem extends BookingBase {
  pitch: BookingPitchSummary;
  slots: BookingSlotSummary[];
}

export interface BookingDetail extends BookingBase {
  pitch: BookingPitchSummary;
  slots?: BookingSlotSummary[];
  payments?: PaymentItem[];
}

export interface HoldBookingResponse {
  booking: BookingDetail;
  pricingBreakdown: unknown;
  holdMinutes: number;
}

export interface PaymentInstructions {
  provider: PaymentProvider;
  amount: number;
  transferContent: string;
  qrPayload?: string;
}

export interface InitiatePaymentResponse {
  payment: PaymentItem;
  booking: BookingBase;
  reused: boolean;
  paymentInstructions: PaymentInstructions;
}

export interface MockConfirmPaymentResponse {
  payment: PaymentItem;
  booking: BookingBase;
  alreadyProcessed: boolean;
}
