// Đo tải người XEM (không đăng nhập): mở trang → campus, tòa nhà, đếm lượt xem.
// Đây là kiểu tải phổ biến nhất khi cả lớp cùng mở link. Model .glb do CDN của Vercel phục vụ, không đo ở đây.
//   k6 run -e BASE=http://localhost:3000 deploy/k6/content-load.js
// API cần RATE_LIMIT_SCALE=1000 (giới hạn /stats/visit theo IP). CHỈ chạy trên máy hoặc staging.
import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE = __ENV.BASE || 'http://localhost:3000';
const ORIGIN = __ENV.ORIGIN || 'http://localhost:5173';

export const options = {
  stages: [
    { duration: '30s', target: 100 },
    { duration: '1m', target: 300 },
    { duration: '30s', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.01'],
    'http_req_duration{name:building}': ['p(95)<150'],
  },
};

export default function () {
  check(http.get(`${BASE}/api/campus`, { tags: { name: 'campus' } }), { 'campus 200': (r) => r.status === 200 });
  check(http.get(`${BASE}/api/buildings/b1`, { tags: { name: 'building' } }), { 'building 200': (r) => r.status === 200 });
  const visit = http.post(`${BASE}/api/stats/visit`, '{}', {
    headers: { 'Content-Type': 'application/json', Origin: ORIGIN, 'User-Agent': `k6-vu-${__VU}` },
    tags: { name: 'visit' },
  });
  check(visit, { 'visit 204': (r) => r.status === 204 });
  sleep(5 + Math.random() * 10);           // người xem đi vòng quanh mô hình một lúc
}
