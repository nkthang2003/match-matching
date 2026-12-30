const rawApiUrl =
  process.env.EXPO_PUBLIC_API_URL?.trim() || "http://192.168.1.27:4000/api/v1";

export const API_URL = rawApiUrl.replace(/\/+$/, "");

const derivedSocketUrl = API_URL.replace(/\/api\/v1$/, "");
export const SOCKET_URL = (
  process.env.EXPO_PUBLIC_SOCKET_URL?.trim() || derivedSocketUrl
).replace(/\/+$/, "");
