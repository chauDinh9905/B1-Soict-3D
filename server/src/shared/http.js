// Hằng số HTTP dùng chung giữa các module.

// Nội dung công khai (campus, buildings, areas): cache ngắn ở trình duyệt/CDN. Express tự thêm ETag
// → trình duyệt hỏi lại chỉ nhận 304. CHỈ an toàn vì app.js không chạy session cho GET nội dung,
// nên các response này không bao giờ có Set-Cookie (xem isPublicRead trong app.js).
export const CONTENT_CACHE = 'public, max-age=60, stale-while-revalidate=300';
