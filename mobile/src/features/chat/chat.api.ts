import { api } from "@/services/api";
import type {
  ChatMessage,
  ChatMessagesResponse,
  ChatRoom,
} from "@/types/api";

export async function listChatRoomsApi(): Promise<ChatRoom[]> {
  const { data } = await api.get<{ items: ChatRoom[] }>("/chat/rooms");
  return data.items;
}

export async function listChatMessagesApi(
  roomId: string,
  cursor?: string,
  limit = 30,
): Promise<ChatMessagesResponse> {
  const { data } = await api.get<ChatMessagesResponse>(
    `/chat/rooms/${roomId}/messages`,
    { params: { limit, ...(cursor ? { cursor } : {}) } },
  );
  return data;
}

export async function sendChatMessageApi(
  roomId: string,
  content: string,
): Promise<ChatMessage> {
  const { data } = await api.post<{ message: ChatMessage }>(
    `/chat/rooms/${roomId}/messages`,
    { content },
  );
  return data.message;
}
