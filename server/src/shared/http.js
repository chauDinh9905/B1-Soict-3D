// Hằng số HTTP dùng chung giữa các module.

// Nội dung công khai (campus, buildings, areas): cache ngắn ở trình duyệt và CDN của Vercel (Vercel tôn trọng
// Cache-Control của backend). Express tự thêm ETag → trình duyệt hỏi lại chỉ nhận 304.
// CHỈ an toàn vì app.js không chạy session cho GET nội dung → không bao giờ có Set-Cookie (isPublicRead).
// Đánh đổi: admin sửa POI thì người xem thấy sau tối đa ~90 giây. Trang quản trị cập nhật danh sách từ
// chính response của POST/PUT/DELETE, không phụ thuộc GET (có thể đang được CDN cache).
export const CONTENT_CACHE = 'public, max-age=30, stale-while-revalidate=60';

/**
 * Cache ngắn cho dữ liệu công khai thay đổi thường xuyên (số vía, tin đồ thất lạc, số người đang học).
 * Chỉ dùng cho GET nằm trong PUBLIC_READ của app.js (không chạy session → không Set-Cookie).
 */
export const publicCache = (seconds) => `public, max-age=${seconds}, stale-while-revalidate=${seconds * 2}`;
