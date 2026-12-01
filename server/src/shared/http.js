// Hằng số HTTP dùng chung giữa các module.

// Nội dung công khai (campus, buildings, areas): cache ngắn ở trình duyệt và CDN của Vercel (Vercel tôn trọng
// Cache-Control của backend). Express tự thêm ETag → trình duyệt hỏi lại chỉ nhận 304.
// CHỈ an toàn vì app.js không chạy session cho GET nội dung → không bao giờ có Set-Cookie (isPublicRead).
// Đánh đổi: admin sửa POI thì người xem thấy sau tối đa ~90 giây. Trang quản trị cập nhật danh sách từ
// chính response của POST/PUT/DELETE, không phụ thuộc GET (có thể đang được CDN cache).
export const CONTENT_CACHE = 'public, max-age=30, stale-while-revalidate=60';
