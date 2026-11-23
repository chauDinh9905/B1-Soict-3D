// Kiểm tra nhanh sau mỗi lần deploy. Chạy từ gốc repo (Node >= 22, không cần cài gì):
//   node deploy/smoke.mjs https://<frontend>.vercel.app            chỉ đọc – dùng được cho production
//   node deploy/smoke.mjs https://<staging>.vercel.app --full      thêm đăng ký/đăng nhập – CHỈ staging
//   node deploy/smoke.mjs http://localhost:5173 --full             dev (qua proxy Vite)
// Gọi qua tên miền FRONTEND (đi qua vercel.json) để kiểm tra đúng đường cookie thật đi.
const [base, ...flags] = process.argv.slice(2);
if (!base) {
  console.error('Cách dùng: node deploy/smoke.mjs <URL frontend> [--full]');
  process.exit(2);
}
const full = flags.includes('--full');
const origin = new URL(base).origin;
const https = origin.startsWith('https://');
let cookie = null;
let failed = 0;

async function call(method, path, body) {
  const headers = { Origin: origin };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;
  const res = await fetch(origin + path, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(60_000),
  });
  const setCookie = res.headers.getSetCookie();
  for (const c of setCookie) {
    const pair = c.split(';')[0];
    if (pair.startsWith('sid=')) cookie = pair === 'sid=' ? null : pair;
  }
  return { res, setCookie, data: await res.json().catch(() => null) };
}

function check(name, ok, detail = '') {
  console.log(`${ok ? '✔' : '✘'} ${name}${ok ? '' : `  ${detail}`}`);
  if (!ok) failed++;
}

try {
  const health = await call('GET', '/api/health');
  check('GET /api/health -> 200', health.res.status === 200, `nhận ${health.res.status}`);

  const campus = await call('GET', '/api/campus');
  check('GET /api/campus -> 200', campus.res.status === 200, `nhận ${campus.res.status}`);
  check('nội dung công khai không có Set-Cookie', campus.setCookie.length === 0, campus.setCookie.join(' | '));
  check('nội dung công khai có Cache-Control public', /public/.test(campus.res.headers.get('cache-control') ?? ''));

  if (full) {
    const email = `smoke+${Date.now()}@example.test`;
    const reg = await call('POST', '/api/auth/register', { email, password: `smoke-${Date.now()}-mat-khau` });
    check('đăng ký -> 201', reg.res.status === 201, `nhận ${reg.res.status} ${JSON.stringify(reg.data)}`);
    const sid = reg.setCookie.find((c) => c.startsWith('sid=')) ?? '';
    check('cookie sid có HttpOnly', /HttpOnly/i.test(sid), sid || '(không có cookie – kiểm tra TRUST_PROXY)');
    check('cookie sid có SameSite=Lax', /SameSite=Lax/i.test(sid), sid);
    if (https) check('cookie sid có Secure', /Secure/i.test(sid), sid);
    check('GET /api/auth/me sau đăng ký -> 200', (await call('GET', '/api/auth/me')).res.status === 200);
    check('đăng xuất -> 204', (await call('POST', '/api/auth/logout')).res.status === 204);
    check('GET /api/auth/me sau đăng xuất -> 401', (await call('GET', '/api/auth/me')).res.status === 401);
    console.log(`(đã tạo tài khoản thử ${email} – xóa trong CSDL staging khi cần)`);
  }
} catch (err) {
  check('kết nối', false, err.message);
}

console.log(failed ? `\n${failed} kiểm tra THẤT BẠI` : '\nTất cả kiểm tra đều đạt');
process.exitCode = failed ? 1 : 0;
