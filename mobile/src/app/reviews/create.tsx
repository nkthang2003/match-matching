import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { listMyBookingsApi } from "@/features/bookings/bookings.api";
import { createReviewApi } from "@/features/reviews/reviews.api";
import { getApiErrorMessage } from "@/services/api";
import type { BookingListItem, ReviewTargetType } from "@/types/api";
import { formatVnDate, formatVnTime } from "@/utils/format";

export default function CreateReviewScreen() {
  const params = useLocalSearchParams<{ bookingId?: string; complexId?: string; playerId?: string; playerName?: string }>();
  const router = useRouter();
  const client = useQueryClient();
  const [bookingId, setBookingId] = useState(typeof params.bookingId === "string" ? params.bookingId : "");
  const [targetType, setTargetType] = useState<ReviewTargetType>(typeof params.playerId === "string" ? "PLAYER" : "COMPLEX");
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const bookingsQuery = useQuery({ queryKey: ["bookings", "review-eligible"], queryFn: async () => {
    const [checkedIn, completed] = await Promise.all([listMyBookingsApi({ status: "CHECKED_IN", limit: 50 }), listMyBookingsApi({ status: "COMPLETED", limit: 50 })]);
    return [...checkedIn.items, ...completed.items];
  }});
  const bookings = useMemo(() => {
    const items = bookingsQuery.data ?? [];
    return typeof params.complexId === "string"
      ? items.filter((item) => item.pitch.complex.id === params.complexId)
      : items;
  }, [bookingsQuery.data, params.complexId]);
  const selected = useMemo(() => bookings.find((item) => item.id === bookingId), [bookings, bookingId]);
  const playerId = typeof params.playerId === "string" ? params.playerId : undefined;
  const playerName = typeof params.playerName === "string" ? params.playerName : "Người chơi";

  const mutation = useMutation({ mutationFn: createReviewApi, onSuccess: () => {
    void client.invalidateQueries({ queryKey: ["reviews"] });
    void client.invalidateQueries({ queryKey: ["complexes", "detail"] });
    Alert.alert("Đã gửi đánh giá", "Cảm ơn bạn đã chia sẻ trải nghiệm.", [{ text: "Xong", onPress: () => router.back() }]);
  }, onError: (error) => Alert.alert("Không thể gửi đánh giá", getApiErrorMessage(error)) });

  function submit() {
    if (!selected) return Alert.alert("Chưa chọn đơn", "Vui lòng chọn một đơn đã check-in hoặc hoàn tất.");
    const targetId = targetType === "PLAYER" ? playerId : selected.pitch.complex.id;
    if (!targetId) return Alert.alert("Thiếu người chơi", "Màn trước chưa cung cấp người tham gia để đánh giá.");
    mutation.mutate({ bookingId: selected.id, targetType, targetId, rating, ...(comment.trim() ? { comment: comment.trim() } : {}) });
  }

  return <SafeAreaView style={styles.root} edges={["bottom"]}>
    <Stack.Screen options={{ headerShown: true, title: "Tạo đánh giá", headerTintColor: "#0F8A43" }} />
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.label}>Đơn đủ điều kiện</Text>
      {bookingsQuery.isLoading ? <ActivityIndicator color="#0F8A43" /> : bookingsQuery.error ? <View style={styles.state}><Text style={styles.error}>{getApiErrorMessage(bookingsQuery.error, "Không tải được đơn đủ điều kiện.")}</Text><Pressable style={styles.secondary} onPress={() => void bookingsQuery.refetch()}><Text style={styles.secondaryText}>Thử lại</Text></Pressable></View> : bookings.length === 0 ? <Text style={styles.empty}>Bạn chưa có đơn CHECKED_IN hoặc COMPLETED để đánh giá.</Text> : bookings.map((item: BookingListItem) => <Pressable key={item.id} style={[styles.booking, bookingId === item.id && styles.selected]} onPress={() => setBookingId(item.id)}><Text style={styles.bookingTitle}>{item.pitch.complex.name} · {item.pitch.name}</Text><Text style={styles.meta}>{item.bookingCode} · {formatVnDate(item.startAt)} {formatVnTime(item.startAt)}</Text></Pressable>)}

      <Text style={styles.label}>Đối tượng đánh giá</Text>
      <View style={styles.row}><Choice active={targetType === "COMPLEX"} label="Cụm sân" onPress={() => setTargetType("COMPLEX")} /><Choice active={targetType === "PLAYER"} disabled={!playerId} label={playerId ? playerName : "Người chơi (chưa có dữ liệu)"} onPress={() => setTargetType("PLAYER")} /></View>
      {!playerId ? <Text style={styles.hint}>Backend booking hiện không trả danh sách người tham gia. Tùy chọn người chơi chỉ bật khi màn kèo truyền participant vào route này.</Text> : null}

      <Text style={styles.label}>Số sao</Text><View style={styles.stars}>{[1,2,3,4,5].map((star) => <Pressable key={star} onPress={() => setRating(star)}><Text style={[styles.star, star <= rating && styles.starOn]}>★</Text></Pressable>)}</View>
      <Text style={styles.label}>Bình luận (không bắt buộc)</Text><TextInput value={comment} onChangeText={setComment} maxLength={1000} multiline placeholder="Chia sẻ trải nghiệm của bạn..." placeholderTextColor="#94A3B8" style={styles.input} />
      <Pressable style={[styles.submit, (!selected || mutation.isPending) && styles.disabled]} disabled={!selected || mutation.isPending} onPress={submit}>{mutation.isPending ? <ActivityIndicator color="white" /> : <Text style={styles.submitText}>Gửi đánh giá</Text>}</Pressable>
    </ScrollView>
  </SafeAreaView>;
}

function Choice({ active, disabled, label, onPress }: { active: boolean; disabled?: boolean; label: string; onPress: () => void }) { return <Pressable disabled={disabled} onPress={onPress} style={[styles.choice, active && styles.choiceOn, disabled && styles.disabled]}><Text style={[styles.choiceText, active && styles.choiceTextOn]}>{label}</Text></Pressable>; }
const styles = StyleSheet.create({ root:{flex:1,backgroundColor:"#F5F7F6"},content:{padding:16,gap:12,paddingBottom:32},label:{fontSize:14,fontWeight:"800",color:"#14201A",marginTop:4},booking:{backgroundColor:"white",borderWidth:1,borderColor:"#DCE5DF",borderRadius:12,padding:12,gap:3},selected:{borderColor:"#0F8A43",backgroundColor:"#F0FDF4"},bookingTitle:{fontSize:14,fontWeight:"700",color:"#14201A"},meta:{fontSize:12,color:"#64748B"},row:{flexDirection:"row",gap:8},choice:{flex:1,borderWidth:1,borderColor:"#CBD5E1",borderRadius:10,padding:11,alignItems:"center"},choiceOn:{backgroundColor:"#0F8A43",borderColor:"#0F8A43"},choiceText:{fontSize:12,fontWeight:"700",color:"#475569",textAlign:"center"},choiceTextOn:{color:"white"},hint:{fontSize:12,lineHeight:18,color:"#64748B"},stars:{flexDirection:"row",justifyContent:"space-around",backgroundColor:"white",borderRadius:12,padding:10},star:{fontSize:34,color:"#CBD5E1"},starOn:{color:"#F59E0B"},input:{minHeight:110,textAlignVertical:"top",backgroundColor:"white",borderWidth:1,borderColor:"#CBD5E1",borderRadius:12,padding:12,color:"#14201A"},submit:{backgroundColor:"#0F8A43",borderRadius:11,padding:14,alignItems:"center",marginTop:6},submitText:{color:"white",fontSize:15,fontWeight:"800"},disabled:{opacity:.55},state:{alignItems:"center",gap:8},error:{color:"#DC2626",textAlign:"center"},empty:{backgroundColor:"white",padding:16,borderRadius:12,color:"#64748B",textAlign:"center"},secondary:{borderWidth:1,borderColor:"#0F8A43",borderRadius:8,paddingHorizontal:14,paddingVertical:8},secondaryText:{color:"#0F8A43",fontWeight:"700"} });
