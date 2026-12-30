import {
  type InfiniteData,
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  listChatMessagesApi,
  sendChatMessageApi,
} from "@/features/chat/chat.api";
import { getApiErrorMessage } from "@/services/api";
import { connectSocket, getSocket } from "@/services/socket";
import { useAuthStore } from "@/store/auth.store";
import type { ChatMessage, ChatMessagesResponse } from "@/types/api";
import { formatVnTime } from "@/utils/format";

interface OptimisticMessage extends ChatMessage {
  optimistic: true;
}

type RoomMessage = ChatMessage | OptimisticMessage;
type ChatPages = InfiniteData<ChatMessagesResponse, string | undefined>;

function chatSendError(error: unknown): string {
  const apiMessage = getApiErrorMessage(error, "");
  if (apiMessage) return apiMessage;
  if (error instanceof Error) {
    if (error.message === "SOCKET_TIMEOUT") {
      return "Gửi tin nhắn quá thời gian chờ. Vui lòng thử lại.";
    }
    if (error.message && error.message !== "SEND_FAILED") return error.message;
  }
  return "Không gửi được tin nhắn. Vui lòng thử lại.";
}

function addServerMessage(
  current: ChatPages | undefined,
  message: ChatMessage,
): ChatPages | undefined {
  if (!current) return current;
  if (current.pages.some((page) => page.items.some((item) => item.id === message.id))) {
    return current;
  }
  const pages = [...current.pages];
  pages[0] = { ...pages[0], items: [...pages[0].items, message] };
  return { ...current, pages };
}

export default function ChatRoomScreen() {
  const { roomId } = useLocalSearchParams<{ roomId: string }>();
  const user = useAuthStore((state) => state.user);
  const accessToken = useAuthStore((state) => state.accessToken);
  const queryClient = useQueryClient();
  const queryKey = useMemo(() => ["chat", "messages", roomId] as const, [roomId]);
  const listRef = useRef<FlatList<RoomMessage>>(null);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const initialScrollDone = useRef(false);
  const newestId = useRef<string | null>(null);
  const [content, setContent] = useState("");
  const [optimistic, setOptimistic] = useState<OptimisticMessage[]>([]);
  const [typingName, setTypingName] = useState<string | null>(null);
  const [socketError, setSocketError] = useState<string | null>(null);

  const messagesQuery = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam }) => listChatMessagesApi(roomId, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.pagination.nextCursor ?? undefined,
    enabled: Boolean(roomId),
  });

  const serverMessages = useMemo(() => {
    const pages = messagesQuery.data?.pages ?? [];
    const seen = new Set<string>();
    return [...pages]
      .reverse()
      .flatMap((page) => page.items)
      .filter((message) => {
        if (seen.has(message.id)) return false;
        seen.add(message.id);
        return true;
      });
  }, [messagesQuery.data]);
  const messages = useMemo<RoomMessage[]>(
    () => [...serverMessages, ...optimistic],
    [serverMessages, optimistic],
  );

  useEffect(() => {
    const latest = messages[messages.length - 1];
    if (!latest || latest.id.startsWith("pending:")) return;
    if (newestId.current && newestId.current !== latest.id) {
      requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: true }));
    }
    newestId.current = latest.id;
  }, [messages]);

  useEffect(() => {
    if (!accessToken || !roomId) return;
    const socket = connectSocket(accessToken);

    const join = () => {
      socket.emit(
        "chat:join",
        { roomId },
        (ack: { ok?: boolean; message?: string }) => {
          setSocketError(ack.ok ? null : ack.message ?? "Không thể tham gia phòng chat.");
        },
      );
    };
    const onMessage = (message: ChatMessage) => {
      if (message.roomId !== roomId) return;
      queryClient.setQueryData<ChatPages>(queryKey, (current) =>
        addServerMessage(current, message),
      );
      void queryClient.invalidateQueries({ queryKey: ["chat", "rooms"] });
    };
    const onTyping = (event: {
      roomId: string;
      userId: string;
      fullName: string;
      isTyping: boolean;
    }) => {
      if (event.roomId === roomId && event.userId !== user?.id) {
        setTypingName(event.isTyping ? event.fullName : null);
      }
    };

    socket.on("connect", join);
    socket.on("chat:message", onMessage);
    socket.on("chat:typing", onTyping);
    if (socket.connected) join();

    return () => {
      if (typingTimer.current) clearTimeout(typingTimer.current);
      if (socket.connected) {
        socket.emit("chat:typing", { roomId, isTyping: false });
        socket.emit("chat:leave", { roomId });
      }
      socket.off("connect", join);
      socket.off("chat:message", onMessage);
      socket.off("chat:typing", onTyping);
    };
  }, [accessToken, queryClient, queryKey, roomId, user?.id]);

  const sendMutation = useMutation({
    mutationFn: async ({ text }: { text: string; tempId: string }) => {
      const socket = getSocket();
      if (!socket?.connected) return sendChatMessageApi(roomId, text);
      return new Promise<ChatMessage>((resolve, reject) => {
        const timeout = setTimeout(
          () => reject(new Error("SOCKET_TIMEOUT")),
          12_000,
        );
        socket.emit(
          "chat:send",
          { roomId, content: text },
          (ack: { ok?: boolean; message?: ChatMessage | string }) => {
            clearTimeout(timeout);
            if (ack.ok && typeof ack.message === "object") resolve(ack.message);
            else reject(new Error(typeof ack.message === "string" ? ack.message : "SEND_FAILED"));
          },
        );
      });
    },
    onSuccess: (message) => {
      queryClient.setQueryData<ChatPages>(queryKey, (current) =>
        addServerMessage(current, message),
      );
      void queryClient.invalidateQueries({ queryKey: ["chat", "rooms"] });
    },
    onSettled: (_data, _error, variables) => {
      setOptimistic((items) =>
        items.filter((item) => item.id !== variables.tempId),
      );
    },
  });

  function updateContent(text: string) {
    setContent(text);
    const socket = getSocket();
    if (!socket?.connected) return;
    socket.emit("chat:typing", { roomId, isTyping: text.trim().length > 0 });
    if (typingTimer.current) clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => {
      socket.emit("chat:typing", { roomId, isTyping: false });
    }, 1200);
  }

  function send() {
    const text = content.trim();
    if (!text || sendMutation.isPending || !user) return;
    const tempId = `pending:${Date.now()}`;
    setContent("");
    getSocket()?.emit("chat:typing", { roomId, isTyping: false });
    setOptimistic((items) => [
      ...items,
      {
        id: tempId,
        roomId,
        senderId: user.id,
        content: text,
        createdAt: new Date().toISOString(),
        sender: { id: user.id, fullName: user.fullName },
        optimistic: true,
      },
    ]);
    sendMutation.mutate({ text, tempId });
    requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: true }));
  }

  return (
    <SafeAreaView style={styles.safe} edges={["bottom"]}>
      <Stack.Screen options={{ headerShown: true, title: "Phòng chat" }} />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={0}
      >
        {messagesQuery.isLoading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color="#0F8A43" />
          </View>
        ) : messagesQuery.error ? (
          <View style={styles.center}>
            <Text style={styles.error}>
              {getApiErrorMessage(messagesQuery.error, "Không tải được tin nhắn.")}
            </Text>
            <Pressable style={styles.retry} onPress={() => void messagesQuery.refetch()}>
              <Text style={styles.sendText}>Thử lại</Text>
            </Pressable>
          </View>
        ) : (
          <FlatList
            ref={listRef}
            data={messages}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.list}
            keyboardShouldPersistTaps="handled"
            maintainVisibleContentPosition={{ minIndexForVisible: 1 }}
            onContentSizeChange={() => {
              if (!initialScrollDone.current && messages.length > 0) {
                initialScrollDone.current = true;
                listRef.current?.scrollToEnd({ animated: false });
              }
            }}
            ListHeaderComponent={
              messagesQuery.hasNextPage ? (
                <Pressable
                  style={styles.older}
                  disabled={messagesQuery.isFetchingNextPage}
                  onPress={() => void messagesQuery.fetchNextPage()}
                >
                  {messagesQuery.isFetchingNextPage ? (
                    <ActivityIndicator color="#0F8A43" />
                  ) : (
                    <Text style={styles.olderText}>Tải tin nhắn cũ hơn</Text>
                  )}
                </Pressable>
              ) : messages.length ? (
                <Text style={styles.startText}>Đầu cuộc trò chuyện</Text>
              ) : undefined
            }
            ListEmptyComponent={
              <View style={styles.empty}>
                <Text style={styles.emptyTitle}>Hãy bắt đầu trò chuyện</Text>
                <Text style={styles.muted}>Tin nhắn mới sẽ xuất hiện theo thời gian thực.</Text>
              </View>
            }
            renderItem={({ item }) => {
              const mine = item.senderId === user?.id;
              const pending = item.id.startsWith("pending:");
              return (
                <View style={[styles.messageRow, mine && styles.mineRow]}>
                  <View style={[styles.bubble, mine ? styles.mineBubble : styles.otherBubble, pending && styles.pending]}>
                    {!mine ? <Text style={styles.sender}>{item.sender.fullName}</Text> : null}
                    <Text style={mine ? styles.mineText : styles.otherText}>{item.content}</Text>
                    <Text style={[styles.messageTime, mine && styles.mineTime]}>
                      {formatVnTime(item.createdAt)}{pending ? " · Đang gửi" : ""}
                    </Text>
                  </View>
                </View>
              );
            }}
          />
        )}
        <View style={styles.feedback}>
          {typingName ? <Text style={styles.typing}>{typingName} đang nhập...</Text> : null}
          {socketError ? <Text style={styles.errorSmall}>{socketError}</Text> : null}
          {sendMutation.error ? (
            <Text style={styles.errorSmall}>
              {chatSendError(sendMutation.error)}
            </Text>
          ) : null}
        </View>
        <View style={styles.composer}>
          <TextInput
            value={content}
            onChangeText={updateContent}
            style={styles.input}
            placeholder="Nhập tin nhắn..."
            placeholderTextColor="#94A3B8"
            multiline
            maxLength={2000}
            editable={!sendMutation.isPending}
            onSubmitEditing={send}
          />
          <Pressable
            style={[styles.send, (!content.trim() || sendMutation.isPending) && styles.disabled]}
            disabled={!content.trim() || sendMutation.isPending}
            onPress={send}
          >
            {sendMutation.isPending ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <Text style={styles.sendText}>Gửi</Text>
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#F5F7F6" },
  flex: { flex: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 12 },
  list: { flexGrow: 1, justifyContent: "flex-end", padding: 14, gap: 8 },
  older: { alignSelf: "center", paddingHorizontal: 14, paddingVertical: 9, marginBottom: 8 },
  olderText: { color: "#0F8A43", fontWeight: "700", fontSize: 13 },
  startText: { textAlign: "center", color: "#94A3B8", fontSize: 11, marginBottom: 8 },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", gap: 6 },
  emptyTitle: { fontSize: 17, fontWeight: "800", color: "#14201A" },
  muted: { color: "#64748B", textAlign: "center" },
  messageRow: { flexDirection: "row", justifyContent: "flex-start" },
  mineRow: { justifyContent: "flex-end" },
  bubble: { maxWidth: "82%", borderRadius: 16, paddingHorizontal: 12, paddingVertical: 8 },
  mineBubble: { backgroundColor: "#0F8A43", borderBottomRightRadius: 4 },
  otherBubble: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#DCE5DF", borderBottomLeftRadius: 4 },
  pending: { opacity: 0.65 },
  sender: { color: "#0A6631", fontSize: 11, fontWeight: "800", marginBottom: 3 },
  mineText: { color: "#FFFFFF", fontSize: 15 },
  otherText: { color: "#14201A", fontSize: 15 },
  messageTime: { color: "#64748B", fontSize: 9, textAlign: "right", marginTop: 4 },
  mineTime: { color: "#D1FAE5" },
  feedback: { minHeight: 20, paddingHorizontal: 14, justifyContent: "center" },
  typing: { color: "#64748B", fontSize: 11, fontStyle: "italic" },
  errorSmall: { color: "#DC2626", fontSize: 11 },
  composer: { flexDirection: "row", alignItems: "flex-end", gap: 8, backgroundColor: "#FFFFFF", borderTopWidth: 1, borderTopColor: "#DCE5DF", padding: 10 },
  input: { flex: 1, maxHeight: 110, minHeight: 42, borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 21, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 10, color: "#14201A" },
  send: { minWidth: 58, height: 42, borderRadius: 21, backgroundColor: "#0F8A43", alignItems: "center", justifyContent: "center", paddingHorizontal: 12 },
  disabled: { opacity: 0.5 },
  sendText: { color: "#FFFFFF", fontWeight: "800" },
  error: { color: "#DC2626", textAlign: "center" },
  retry: { backgroundColor: "#0F8A43", borderRadius: 9, paddingHorizontal: 18, paddingVertical: 10 },
});
