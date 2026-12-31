export type UserRole = "USER" | "OWNER" | "ADMIN";

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface User {
  id: string;
  email: string;
  fullName: string;
  phone?: string | null;
  avatarUrl?: string | null;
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
export type CalendarEventType = "BOOKING" | "MATCH" | "PICKUP";
export type ReminderMinutesBefore = 1440 | 120 | 30;
export interface CalendarRoute {
  pathname: string;
  params: Record<string, string>;
}
export interface CalendarEvent {
  eventType: CalendarEventType;
  eventId: string;
  sourceIds: {
    bookingId: string;
    matchId: string | null;
    pickupPostId: string | null;
    pickupApplicationId: string | null;
  };
  title: string;
  startAt: string;
  endAt: string;
  venue: string;
  address: string;
  district: string;
  status: string;
  route: CalendarRoute;
}
export interface CalendarReminder {
  id: string;
  userId: string;
  eventType: CalendarEventType;
  eventId: string;
  minutesBefore: ReminderMinutesBefore;
  scheduledFor: string;
  remindAt: string;
  isEnabled: boolean;
  sentAt: string | null;
  claimedAt: string | null;
  claimToken: string | null;
  createdAt: string;
  updatedAt: string;
}
export interface DeviceTokenItem {
  id: string;
  userId: string;
  expoPushToken: string;
  platform: "ios" | "android";
  updatedAt: string;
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

export type PaymentProvider =
  | "VIETQR"
  | "VNPAY"
  | "MOMO"
  | "CASH"
  | "OTHER"
  | "MOCK";

export type CollectPaymentMethod = "CASH" | "OTHER";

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
  bookingGroupKey?: string | null;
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

export type RefundStatus = "NONE" | "PENDING" | "COMPLETED" | "REJECTED";

export interface RefundPolicyPreview {
  hoursBefore: number;
  refundPercent: 0 | 50 | 100;
  refundAmount: number;
  refundStatus: RefundStatus;
  tier: "FULL" | "PARTIAL" | "NONE";
  label: string;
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
  cancelledAt?: string | null;
  cancelReason?: string | null;
  refundStatus?: RefundStatus;
  refundAmount?: number;
  refundPercent?: number;
  refundedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BookingListItem extends BookingBase {
  pitch: BookingPitchSummary;
  slots: BookingSlotSummary[];
  match?: { id: string; status: string } | null;
}

export interface CheckInQrInfo {
  qrPayload: string;
  expiresAt: string;
  refreshIntervalSeconds: number;
}

export interface BookingDetail extends BookingBase {
  pitch: BookingPitchSummary;
  slots?: BookingSlotSummary[];
  payments?: PaymentItem[];
  pendingPaymentInstructions?: PaymentInstructions | null;
  checkInQr?: CheckInQrInfo | null;
  refundPolicy?: RefundPolicyPreview | null;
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
  bankBin?: string;
  bankName?: string;
  accountNo?: string;
  accountName?: string;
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

export type ReviewTargetType = "COMPLEX" | "PLAYER";

export interface PublicPlayer {
  id: string;
  fullName: string;
  avatarUrl?: string | null;
  playerProfile?: {
    skillLevel?: string | null;
    preferredPositions?: string[];
    preferredFoot?: string | null;
    reliabilityScore?: number;
  } | null;
}

export interface ReviewItem {
  id: string;
  bookingId: string;
  reviewerId: string;
  targetType: ReviewTargetType;
  targetId: string;
  rating: number;
  comment: string | null;
  createdAt: string;
  reviewer: PublicPlayer;
  booking?: {
    id: string;
    bookingCode: string;
    startAt: string;
    pitch: {
      name: string;
      complex: { id: string; name: string };
    };
  };
}

export interface RatingSummary {
  averageRating: number;
  totalReviews: number;
  breakdown: Record<number, number>;
}

export interface CreateReviewPayload {
  bookingId: string;
  targetType: ReviewTargetType;
  targetId: string;
  rating: number;
  comment?: string;
}

export interface ReliabilityLogItem {
  id: string;
  userId: string;
  bookingId: string | null;
  matchId: string | null;
  delta: number;
  reason: string;
  createdAt: string;
}

export type SkillLevel =
  | "BEGINNER"
  | "INTERMEDIATE"
  | "ADVANCED"
  | "SEMI_PRO";
export type TeamRole = "CAPTAIN" | "MEMBER";

export interface TeamBase {
  id: string;
  name: string;
  logoUrl: string | null;
  jerseyColor: string | null;
  skillLevel: SkillLevel;
  area: string | null;
  captainId: string;
  createdAt: string;
  updatedAt: string;
  captain: PublicPlayer;
  _count: { members: number };
}

export interface MyTeamItem extends TeamBase {
  myRole: TeamRole | null;
  joinedAt: string | null;
}

export interface TeamMember {
  teamId: string;
  userId: string;
  role: TeamRole;
  joinedAt: string;
  user: PublicPlayer;
}

export interface TeamDetail extends TeamBase {
  members: TeamMember[];
}

export interface TeamPayload {
  name: string;
  logoUrl?: string | null;
  jerseyColor?: string;
  skillLevel: SkillLevel;
  area?: string;
}

export type TeamInvitationStatus =
  | "PENDING"
  | "ACCEPTED"
  | "REJECTED"
  | "CANCELLED";

export interface TeamInvitation {
  id: string;
  teamId: string;
  invitedUserId: string;
  invitedById: string;
  status: TeamInvitationStatus;
  respondedAt: string | null;
  createdAt: string;
  updatedAt: string;
  team?: {
    id: string;
    name: string;
    logoUrl?: string | null;
    jerseyColor?: string | null;
    skillLevel: SkillLevel;
    area?: string | null;
    captainId?: string;
    _count: { members: number };
  };
  invitedBy?: { id: string; fullName: string };
  invitedUser?: PublicPlayer & { email?: string };
}

export type MatchMode = "VERSUS_TEAM" | "INTERNAL";
export type MatchStatus =
  | "LOOKING_FOR_OPPONENT"
  | "SCHEDULED"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "CANCELLED";
export type MatchRequestStatus = "PENDING" | "ACCEPTED" | "REJECTED" | "WITHDRAWN";
export type CostSplitType = "SPLIT_50_50" | "SPLIT_60_40" | "HOST_PAYS" | "LOSER_PAYS" | "PER_PLAYER";
export type PlayerPosition = "GK" | "DF" | "MF" | "FW";
export type PickupPostStatus = "OPEN" | "FULL" | "CLOSED";
export type PickupApplicationStatus = "PENDING" | "APPROVED" | "WAITLISTED" | "REJECTED" | "CANCELLED" | "NO_SHOW";
export interface MatchTeam { id: string; name: string; logoUrl?: string | null; jerseyColor?: string | null; skillLevel?: SkillLevel; area?: string | null; captainId?: string; _count?: { members: number }; }
export interface MatchBooking { id: string; bookingCode: string; startAt: string; endAt: string; totalAmount?: number; depositAmount?: number; status: BookingStatus; pitch: { id: string; name: string; pitchType: number; surface?: string | null; complex: { id: string; name: string; address: string; district: string; lat?: number; lng?: number } } }
export interface ChatRoomRef { id: string; }
export interface MatchItem {
  id: string; bookingId: string; creatorId: string; hostTeamId: string; opponentTeamId: string | null;
  mode: MatchMode; skillLevel: SkillLevel; jerseyColor: string | null; costSplitType: CostSplitType; status: MatchStatus;
  description: string | null; createdAt: string; updatedAt: string; creator: PublicPlayer; hostTeam: MatchTeam;
  opponentTeam: MatchTeam | null; booking: MatchBooking; pickupPost: PickupPostBase | null; chatRoom: ChatRoomRef | null; _count: { requests: number };
  myTeamRequestStatus?: MatchRequestStatus | null;
}
export interface PickupPostBase { id: string; matchId: string; totalNeeded: number; approvedCount: number; feePerPlayer: number; neededPositions: PlayerPosition[]; autoApprove: boolean; note: string | null; status: PickupPostStatus; createdAt: string; updatedAt: string; remainingSlots?: number; }
export interface PickupPost extends PickupPostBase { match: MatchItem; remainingSlots: number; _count?: { applications: number }; }
export interface MatchRequest { id: string; matchId: string; teamId: string; message: string | null; jerseyColor: string | null; status: MatchRequestStatus; createdAt: string; updatedAt: string; team: MatchTeam & { captain?: { id: string; fullName: string; phone?: string | null } }; overlapMemberCount?: number; overlapMembers?: { id: string; fullName: string }[]; }
export type AttendanceResponse = "GOING" | "ABSENT" | "MAYBE";
export interface MatchAttendanceTeam {
  teamId: string;
  teamName: string;
  side: "HOST" | "OPPONENT" | "INTERNAL";
  summary: { total: number; going: number; absent: number; maybe: number; noResponse: number };
  roster: { user: PublicPlayer; teamRole: TeamRole; response: AttendanceResponse | null; updatedAt: string | null }[];
}
export interface MatchAttendanceData { matchId: string; teams: MatchAttendanceTeam[]; }
export interface PickupApplication { id: string; pickupPostId: string; userId: string; position: PlayerPosition | null; positions?: PlayerPosition[]; note: string | null; status: PickupApplicationStatus; confirmedAt: string | null; createdAt: string; updatedAt: string; user?: PublicPlayer & { phone?: string | null }; pickupPost?: PickupPostBase & { match: MatchItem }; }
export interface CreateMatchPayload { bookingId: string; hostTeamId: string; mode: MatchMode; skillLevel: SkillLevel; jerseyColor?: string; costSplitType: CostSplitType; description?: string; pickup?: { totalNeeded: number; feePerPlayer: number; neededPositions: PlayerPosition[]; autoApprove: boolean; note?: string }; }

export interface ChatSender {
  id: string;
  fullName: string;
}

export interface ChatMessage {
  id: string;
  roomId: string;
  senderId: string;
  content: string;
  createdAt: string;
  sender: ChatSender;
}

export interface ChatRoom {
  id: string;
  matchId: string;
  createdAt: string;
  match: {
    id: string;
    mode: MatchMode;
    status: MatchStatus;
    hostTeam: { id: string; name: string; logoUrl: string | null } | null;
    opponentTeam: { id: string; name: string; logoUrl: string | null } | null;
    booking: {
      id: string;
      startAt: string;
      endAt: string;
      pitch: {
        name: string;
        complex: { id: string; name: string; district: string };
      };
    } | null;
    pickupPost?: { id: string } | null;
  };
  lastMessage: ChatMessage | null;
  _count: { messages: number };
}

export interface CursorPagination {
  limit: number;
  hasMore: boolean;
  nextCursor: string | null;
}

export interface ChatMessagesResponse {
  items: ChatMessage[];
  pagination: CursorPagination;
}

export interface CheckInBooking extends BookingBase {
  user: { id: string; fullName: string; phone: string | null };
  pitch: {
    id: string;
    name: string;
    pitchType: number;
    surface: string | null;
    complex: { id: string; name: string; ownerId: string };
  };
  slots: {
    id: string;
    bookingId: string;
    pitchId: string;
    startAt: string;
    endAt: string;
    status: BookingSlotStatus;
    isLinkedBlock: boolean;
    pitch: { id: string; name: string; pitchType: number };
  }[];
  payments?: PaymentItem[];
}

export type ApprovalStatus = "PENDING" | "APPROVED" | "REJECTED";
export type PitchSurface = "ARTIFICIAL_TURF" | "FUTSAL" | "NATURAL_GRASS";
export type BookingSource = "ONLINE" | "WALK_IN" | "OWNER_BLOCK";

export interface OwnerPricingRule {
  id: string;
  pitchId?: string;
  dayOfWeek: number[];
  startTime: string;
  endTime: string;
  pricePerHour: number;
  label: string | null;
}

export interface OwnerPitch {
  id: string;
  name: string;
  pitchType: number;
  surface: PitchSurface;
  isActive: boolean;
  pricingRules: OwnerPricingRule[];
  childPitches: LinkedPitchRef[];
  parentPitches: LinkedPitchRef[];
}

export interface OwnerComplex {
  id: string;
  ownerId: string;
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
  approvalStatus: ApprovalStatus;
  createdAt: string;
  updatedAt: string;
  pitches: OwnerPitch[];
}

export interface OwnerBookingItem extends BookingBase {
  user: { id: string; fullName: string; phone: string | null };
  pitch: {
    id: string;
    name: string;
    pitchType: number;
    complex: { id: string; name: string };
  };
  slots: {
    pitchId: string;
    status: BookingSlotStatus;
    isLinkedBlock: boolean;
    pitch: { name: string };
  }[];
  payments?: PaymentItem[];
}

export interface CollectOwnerPaymentPayload {
  amount: number;
  method: CollectPaymentMethod;
  note?: string;
}

export interface CollectOwnerPaymentResponse {
  booking: OwnerBookingItem;
  payment: PaymentItem;
  paidAmount: number;
  remainingAmount: number;
}

export type OwnerRevenuePeriod = "day" | "week" | "month";

export interface OwnerRevenueReport {
  period: OwnerRevenuePeriod;
  range: { startDate: string; endDate: string };
  summary: {
    collectedRevenue: number;
    grossBookingValue: number;
    outstandingAmount: number;
    totalBookings: number;
    cancelledBookings: number;
    refundPendingAmount: number;
  };
  occupancy: {
    peakRate: number;
    peakBookedSlots: number;
    peakCapacitySlots: number;
    normalRate: number;
    normalBookedSlots: number;
    normalCapacitySlots: number;
    overallRate: number;
  };
  paymentBreakdown: {
    provider: PaymentProvider;
    amount: number;
    percent: number;
  }[];
  series: {
    key: string;
    label: string;
    subLabel: string;
    collectedRevenue: number;
    grossRevenue: number;
    bookingCount: number;
  }[];
  topPitches: {
    pitchId: string;
    pitchName: string;
    complexName: string;
    pitchType: number;
    bookingCount: number;
    bookedHours: number;
    revenue: number;
    sharePercent: number;
  }[];
}

export interface CreateOwnerComplexPayload {
  name: string;
  description?: string;
  address: string;
  district: string;
  city?: string;
  lat?: number;
  lng?: number;
  googleMapsUrl?: string;
  openTime: string;
  closeTime: string;
  amenities?: string[];
  imageUrls?: string[];
}

export type UpdateOwnerComplexPayload = Partial<CreateOwnerComplexPayload>;

export interface CreateOwnerPitchPayload {
  name: string;
  pitchType: number;
  surface?: PitchSurface;
  isActive?: boolean;
}

export type UpdateOwnerPitchPayload = Partial<CreateOwnerPitchPayload>;

export interface PricingRuleInput {
  dayOfWeek: number[];
  startTime: string;
  endTime: string;
  pricePerHour: number;
  label?: string;
}

export interface CreateManualBookingPayload {
  pitchId: string;
  source: "WALK_IN" | "OWNER_BLOCK";
  startAt: string;
  endAt: string;
  guestName?: string;
  guestPhone?: string;
  note?: string;
}
