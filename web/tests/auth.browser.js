async (page) => {
  // Test riêng AuthFeature; luồng main/Home/App nằm ở home-auth.browser.js.
  // Chạy bằng playwright-cli run-code --filename=web/tests/auth.browser.js, khi Vite đang ở localhost:5173.
  const check = (value, message) => { if (!value) throw new Error(message); };
  const user = { id: 'test-user', email: 'mai@example.test', displayName: '<img src=x onerror=alert(1)>', role: 'user', emailVerified: false };
  let current = user;
  let loginStatus = 200;
  let verifyStatus = 204;
  let resendStatus = 202;
  let registerStatus = 201;
  const requests = [];
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  const fixture = 'http://localhost:5173/**';
  await page.route(fixture, (route) => {
    if (new URL(route.request().url()).pathname !== '/') return route.fallback();
    return route.fulfill({ contentType: 'text/html', body: `<!doctype html><html lang="vi"><head>
      <meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/src/styles/global.css">
      </head><body><div id="ui"></div><script type="module">
      import { AuthFeature } from '/src/features/auth/AuthFeature.js';
      import { EventBus } from '/src/core/EventBus.js';
      import { ApiClient } from '/src/core/ApiClient.js';
      import { CONFIG } from '/src/app/config.js';
      new AuthFeature().init({ uiRoot: document.getElementById('ui'), bus: new EventBus(), api: new ApiClient(CONFIG) });
      </script></body></html>` });
  });
  // Bộ UI dùng response giả; không phụ thuộc thời gian khởi động Docker/backend.
  await page.route('**/api/health', (route) => route.fulfill({ json: { ok: true } }));
  await page.route('**/api/stats/visit', (route) => route.fulfill({ status: 204 }));
  await page.route('**/api/campus', async (route) => {
    const response = await page.request.get('http://localhost:5173/data/campus.json');
    await route.fulfill({ response });
  });
  await page.route('**/api/buildings/*', async (route) => {
    const id = new URL(route.request().url()).pathname.split('/').at(-1);
    const response = await page.request.get(`http://localhost:5173/data/buildings/${id}.json`);
    await route.fulfill({ response });
  });
  await page.route('**/api/auth/**', async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    requests.push({ path, method: req.method(), body: req.postDataJSON() });
    if (path.endsWith('/me')) return route.fulfill({ status: current ? 200 : 401, json: current ? { user: current } : { code: 'UNAUTHENTICATED' } });
    if (path.endsWith('/resend')) return route.fulfill({ status: resendStatus, ...(resendStatus === 429 ? { json: { error: 'Chờ rồi gửi lại', code: 'RATE_LIMITED' } } : {}) });
    if (path.endsWith('/verify-email')) {
      if (verifyStatus === 204 && current) current = { ...current, emailVerified: true };
      return route.fulfill({ status: verifyStatus, ...(verifyStatus === 400 ? { json: { error: 'Link đã hết hạn hoặc đã dùng', code: 'TOKEN_INVALID' } } : {}) });
    }
    if (path.endsWith('/logout')) { current = null; return route.fulfill({ status: 204 }); }
    if (path.endsWith('/register')) {
      if (registerStatus === 201) current = { ...user };
      return route.fulfill({ status: registerStatus, json: registerStatus === 201 ? { user: current }
        : { error: 'Email đã được sử dụng', code: 'EMAIL_TAKEN' } });
    }
    if (path.endsWith('/login')) {
      if (loginStatus === 200) current = { ...user };
      return route.fulfill({ status: loginStatus, json: loginStatus === 200 ? { user: current }
        : { error: loginStatus === 429 ? 'Thử quá nhiều lần' : 'Email hoặc mật khẩu không đúng', code: loginStatus === 429 ? 'RATE_LIMITED' : 'INVALID_CREDENTIALS' } });
    }
    await route.continue();
  });
  const panel = page.getByRole('dialog', { name: 'Tài khoản' });
  await page.goto('http://localhost:5173/');
  await page.locator('.auth-toggle').filter({ hasText: user.displayName }).waitFor();
  await page.locator('.auth-toggle').click();
  await panel.getByText('Email chưa xác thực', { exact: true }).waitFor();
  check(await panel.locator('img').count() === 0, 'Tên người dùng phải là text, không được parse HTML');
  await panel.getByRole('button', { name: 'Gửi lại email xác thực' }).click();
  await page.getByText('Đã yêu cầu gửi lại email.', { exact: false }).waitFor();
  resendStatus = 429;
  await panel.getByRole('button', { name: 'Gửi lại email xác thực' }).click();
  await page.getByRole('alert').filter({ hasText: 'Chờ rồi gửi lại' }).waitFor();
  await page.goto('http://localhost:5173/?test=keep#verify=valid-test-token');
  await page.getByRole('status').filter({ hasText: 'Email đã được xác thực.' }).waitFor();
  check(page.url() === 'http://localhost:5173/?test=keep', 'Xóa token và giữ query');
  check(requests.some((r) => r.path.endsWith('/verify-email') && r.body.token === 'valid-test-token'), 'Token đi qua POST body');
  await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
  await page.getByRole('status').filter({ hasText: 'Đã đăng xuất.' }).waitFor();

  loginStatus = 401;
  await page.getByLabel('Email', { exact: true }).fill(user.email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill('invalid-password');
  await page.locator('.auth-form button[type=submit]').click();
  await page.getByRole('alert').filter({ hasText: 'Email hoặc mật khẩu không đúng' }).waitFor();
  loginStatus = 429;
  await page.locator('.auth-form button[type=submit]').click();
  await page.getByRole('alert').filter({ hasText: 'Thử quá nhiều lần' }).waitFor();
  loginStatus = 200;
  await page.locator('.auth-form button[type=submit]').click();
  await page.getByRole('status').filter({ hasText: 'Đăng nhập thành công.' }).waitFor();
  await page.reload();
  await page.locator('.auth-toggle').filter({ hasText: user.displayName }).waitFor();
  await page.locator('.auth-toggle').click();
  await panel.waitFor();
  await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
  await page.getByRole('button', { name: 'Chưa có tài khoản? Đăng ký' }).click();
  check(await page.getByLabel('Mật khẩu', { exact: true }).getAttribute('maxlength') === '64', 'Mật khẩu mới tối đa 64 ký tự');
  await page.getByLabel('Tên hiển thị').fill('Mai');
  await page.getByLabel('Email', { exact: true }).fill('mai@example.test');
  await page.getByLabel('Mật khẩu', { exact: true }).fill('long-enough-password');
  registerStatus = 409;
  await page.getByRole('button', { name: 'Tạo tài khoản', exact: true }).click();
  await page.getByRole('alert').filter({ hasText: 'Email đã được sử dụng' }).waitFor();
  registerStatus = 201;
  await page.getByRole('button', { name: 'Tạo tài khoản', exact: true }).click();
  await page.getByRole('status').filter({ hasText: 'Đã tạo tài khoản.' }).waitFor();
  check(requests.some((r) => r.path.endsWith('/register') && r.body.displayName === 'Mai'), 'Đăng ký gửi đúng body API');
  check(await page.evaluate(() => localStorage.length + sessionStorage.length) === 0, 'Auth không ghi storage');

  verifyStatus = 400;
  await page.goto('http://localhost:5173/#verify=used-test-token');
  await page.getByRole('alert').filter({ hasText: 'Link đã hết hạn hoặc đã dùng' }).waitFor();
  check(!page.url().includes('#verify='), 'Token sai cũng bị xóa khỏi URL');
  await page.locator('.loading').waitFor({ state: 'detached', timeout: 60000 });
  await page.locator('#auth-panel').press('Escape');
  check(await page.locator('#auth-panel').isHidden(), 'Escape đóng panel');
  check(await page.locator('.auth-toggle').evaluate((el) => el === document.activeElement), 'Đóng panel trả focus');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.auth-toggle').click();
  const box = await page.locator('#auth-panel').boundingBox();
  check(box.x >= 0 && box.y >= 0 && box.x + box.width <= 390 && box.y + box.height <= 844, 'Panel mobile nằm trong viewport');
  // Mất mạng khi xác thực: giữ khả năng thử lại trong bộ nhớ, không đưa token trở lại URL.
  verifyStatus = 204;
  let failOnce = true;
  await page.route('**/api/auth/verify-email', async (route) => {
    if (failOnce) { failOnce = false; return route.abort(); }
    return route.fallback();
  });
  await page.goto('http://localhost:5173/#verify=retry-test-token');
  await page.getByRole('alert').filter({ hasText: 'Không kết nối được máy chủ' }).waitFor();
  check(!page.url().includes('#verify='), 'Mất mạng cũng không để token trên URL');
  await page.clock.install();
  await page.clock.fastForward(31000);
  await page.getByRole('button', { name: 'Thử xác thực lại' }).click();
  await page.getByRole('status').filter({ hasText: 'Email đã được xác thực.' }).waitFor();
  await page.clock.resume();
  await page.unroute('**/api/auth/verify-email');
  await page.unroute('**/api/auth/**');
  for (const pattern of ['**/api/health', '**/api/stats/visit', '**/api/campus', '**/api/buildings/*']) await page.unroute(pattern);
  const lifecycle = await page.evaluate(async () => {
    const { AuthFeature } = await import('/src/features/auth/AuthFeature.js');
    const { EventBus } = await import('/src/core/EventBus.js');
    const root = document.createElement('div');
    const bus = new EventBus();
    const changed = [];
    bus.on('auth:changed', (value) => changed.push(value));
    let current = { id: 'lifecycle-user', email: 'test@example.test', emailVerified: false };
    const api = { online: true, me: async () => current,
      resendVerification: async () => ({ ok: true, status: 204 }) };
    const auth = new AuthFeature();
    const settle = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };
    auth.init({ uiRoot: root, api, bus });
    await settle();
    bus.emit('auth:open');
    if (auth.panel.el.hidden) throw new Error('auth:open phải mở panel');
    bus.emit('ui:panel', { id: 'study' });
    if (!auth.panel.el.hidden) throw new Error('Panel khác mở thì auth phải đóng');
    if (changed[0]?.id !== 'lifecycle-user') throw new Error('Phải phát auth:changed sau /me');
    current = { ...current, emailVerified: true };
    auth.panel.body.querySelector('[data-action=resend]').click();
    await settle();
    if (!auth.user.emailVerified || auth.panel.body.querySelector('[data-action=resend]')) throw new Error('Resend 204 phải cập nhật xác thực');
    current = { ...current, emailVerified: false };
    auth.setUser(current);
    auth.render();
    api.resendVerification = async () => ({ ok: false, status: 401, data: { error: 'Phiên đã hết hạn' } });
    auth.panel.body.querySelector('[data-action=resend]').click();
    await settle();
    if (auth.user !== null || !auth.message.textContent.includes('Phiên đã hết hạn')) throw new Error('401 phải xóa user khỏi UI');
    let finish;
    let submits = 0;
    const first = auth.run(() => { submits++; return new Promise((resolve) => { finish = resolve; }); }, () => {});
    await auth.run(() => { submits++; return { ok: true }; }, () => {});
    if (submits !== 1 || !auth.panel.body.querySelector('fieldset').disabled) throw new Error('Phải khóa submit khi đang gửi');
    finish({ ok: true });
    await first;
    auth.dispose();
    if (root.childElementCount || ['auth:open', 'ui:panel', 'auth:changed'].some((event) => bus.map.get(event)?.size > (event === 'auth:changed' ? 1 : 0))) throw new Error('dispose phải dọn UI và listener');
    // /me trả về chậm không được khôi phục danh tính cũ sau một lần đăng nhập mới.
    let finishMe;
    const raceBus = new EventBus();
    const race = new AuthFeature();
    const nextUser = { id: 'new-session', email: 'new@example.test', emailVerified: true };
    race.init({ uiRoot: root, bus: raceBus, api: { online: true, me: () => new Promise((resolve) => { finishMe = resolve; }) } });
    raceBus.emit('auth:changed', nextUser);
    finishMe({ id: 'old-session', email: 'old@example.test', emailVerified: true });
    await settle();
    if (race.user.id !== 'new-session' || root.querySelector('.auth-email').textContent !== nextUser.email) throw new Error('/me chậm ghi đè tài khoản mới');
    race.dispose();
    return true;
  });
  await page.unroute(fixture);
  return { passed: ['auth restore', 'XSS', 'resend/204/401/429', 'verify/hash/offline retry', 'logout', 'login/401/429', 'register/409', 'storage', 'Escape/focus', 'mobile', 'EventBus/busy/dispose', 'slow /me preserves latest account'], lifecycle };
}
