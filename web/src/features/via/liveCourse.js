/**
 * Áp một sự kiện kênh luck:<mã môn> (docs/API.md) vào { course, wishes, gifts } đang hiện – thuần toán để test bằng node.
 * Áp lại cùng một sự kiện không đổi gì thêm: thay đổi của chính mình tới hai lần (response và websocket).
 */
export function applyLuckEvent(d, event) {
  const had = (id) => d.wishes.some((w) => w.id === id);
  if (event.type === 'wish') {
    d.course.wishCount = event.wishCount ?? d.course.wishCount + (had(event.wish.id) ? 0 : 1);
    d.wishes = [event.wish, ...d.wishes.filter((w) => w.id !== event.wish.id)]
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  } else if (event.type === 'unwish') {
    d.course.wishCount = event.wishCount ?? Math.max(0, d.course.wishCount - (had(event.id) ? 1 : 0));
    d.wishes = d.wishes.filter((w) => w.id !== event.id);
    if (event.removed) d.gifts = d.gifts.filter((g) => g.wishId !== event.id);   // backend xóa theo lượt xin
  } else if (event.type === 'gift' || event.type === 'ungift') {
    d.course.luckCount = event.luckCount;
    const wishId = event.type === 'gift' ? event.gift.wishId : event.wishId;
    const wish = wishId && d.wishes.find((w) => w.id === wishId);
    if (wish && event.luckReceived != null) wish.luckReceived = event.luckReceived;
    const id = event.type === 'gift' ? event.gift.id : event.id;
    d.gifts = d.gifts.filter((g) => g.id !== id);
    if (event.type === 'gift') {
      d.gifts = [event.gift, ...d.gifts].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    }
  }
}
