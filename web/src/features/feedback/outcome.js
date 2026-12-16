// Hàm thuần: đổi kết quả ctx.api.sendFeedback() ({ ok, status, data, offline?, busy? }) thành câu báo cho người dùng.
// Tách riêng để test bằng node:test.

export const FEEDBACK_MAX = 1000;   // khớp backend: message tối đa 1000 ký tự
export const NAME_MAX = 100;

export function feedbackOutcome(result) {
  if (result?.ok) return { ok: true, text: 'Cảm ơn bạn! Góp ý đã được gửi tới nhóm quản trị.' };
  if (!result || result.offline) {
    return { ok: false, text: 'Máy chủ đang tạm nghỉ nên chưa gửi được. Nội dung vẫn còn đây, bạn thử lại sau ít phút nhé.' };
  }
  if (result.status === 429) {
    return { ok: false, text: 'Bạn đã gửi khá nhiều góp ý trong thời gian ngắn. Hãy thử lại sau khoảng 10 phút.' };
  }
  if (result.status === 503 || result.busy) return { ok: false, text: 'Máy chủ đang bận, bạn thử lại sau vài giây nhé.' };
  const msg = typeof result.data?.error === 'string' && result.data.error.trim();
  return { ok: false, text: msg || 'Chưa gửi được góp ý. Bạn thử lại nhé.' };
}
