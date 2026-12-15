// Đo tải luồng đăng nhập (BACKEND_PLAN mục 11.2). Người dùng thật: đăng nhập MỘT lần rồi dùng nhiều lần.
// Chuẩn bị (CHỈ trên máy hoặc staging, KHÔNG BAO GIỜ production):
//   cd server && npm run seed-load-users -- 200
//   chạy API với RATE_LIMIT_SCALE=1000 (mọi người dùng ảo chung một IP → không nới thì bị 429 hết)
// Chạy:
//   k6 run -e BASE=http://localhost:3000 deploy/k6/auth-load.js
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Trend, Counter } from 'k6/metrics';

const BASE = __ENV.BASE || 'http://localhost:3000';
const ORIGIN = __ENV.ORIGIN || 'http://localhost:5173';
const USERS = Number(__ENV.USERS || 200);
// Đo riêng hàng đợi: AUTH_BURST=40, mỗi VU đăng nhập một lần, không chạy vòng /me.
const BURST = Number(__ENV.AUTH_BURST || 0);
const acceptedDuration = new Trend('login_accepted_duration', true);
const busyCount = new Counter('login_busy');
if (BURST) http.setResponseCallback(http.expectedStatuses(200, 503));

export const options = {
  ...(BURST ? {scenarios:{burst:{executor:'per-vu-iterations',vus:BURST,iterations:1,maxDuration:'45s'}}} : {stages: [
    { duration: '30s', target: 50 },
    { duration: '1m', target: 200 },      // 200 người dùng ảo cùng lúc
    { duration: '30s', target: 0 },
  ]}),
  thresholds: {
    http_req_failed: ['rate<0.01'],
    ...(BURST ? {checks: ['rate==1']} : {}),
    'http_req_duration{name:me}': ['p(95)<200'],
    'http_req_duration{name:login}': [BURST ? 'p(95)<15000' : 'p(95)<800'],
  },
};

const headers = { 'Content-Type': 'application/json', Origin: ORIGIN };

export default function () {
  const email = `load+${((__VU - 1) % USERS) + 1}@example.test`;
  const res = http.post(`${BASE}/api/auth/login`, JSON.stringify({ email, password: 'mat-khau-test-tai-01' }),
    { headers, tags: { name: 'login' } });
  if (BURST) {
    let busy = false;
    if (res.status === 503) {
      try { busy = res.json('code') === 'BUSY'; } catch { /* Body lỗi cũng phải làm check thất bại. */ }
    }
    check(res, {'login 200 hoặc BUSY có Retry-After': r => r.status===200 || (busy && r.headers['Retry-After']==='5')});
    if (res.status===200) acceptedDuration.add(res.timings.duration);
    if (busy) busyCount.add(1);
    return;
  }
  check(res, { 'login 200': (r) => r.status === 200 });
  for (let i = 0; i < 10; i++) {
    check(http.get(`${BASE}/api/auth/me`, { tags: { name: 'me' } }), { 'me 200': (r) => r.status === 200 });
    sleep(1);
  }
}
