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

export interface NotificationsResponse
  extends PaginatedResponse<NotificationItem> {
  unreadCount: number;
}
