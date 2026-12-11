async (page) => {
  // playwright-cli run-code --filename=web/tests/home-auth.browser.js (Vite localhost:5173).
  const assert = (value, message) => { if (!value) throw Error(message); };
  const first = { id: 'home-a', email: 'mai-a@example.test', displayName: 'Mai A', role: 'user', emailVerified: false };
  const second = { id: 'home-b', email: 'mai-b@example.test', displayName: null, role: 'user', emailVerified: true };
  let user = { ...first };
  const calls = [];
  const failures = [];
  const results = [];
  const homeName = () => page.locator('.home-header__login span').textContent();
  const waitHomeName = (name) => page.waitForFunction((expected) =>
    document.querySelector('.home-header__login span')?.textContent === expected, name, { timeout: 4000 });
  const check = async (name, run) => {
    try { await run(); results.push(name); }
    catch (error) { failures.push(`${name}: ${error.message}`); }
  };
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.route('**/api/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    calls.push({ path, body: request.postDataJSON() });
    const send = (json, status = 200) => route.fulfill({ status, ...(status === 204 ? {} : { json }) });
    if (path === '/api/auth/me') return send(user ? { user } : { code: 'UNAUTHENTICATED' }, user ? 200 : 401);
    if (path === '/api/auth/verify-email') { if (user) user.emailVerified = true; return send(null, 204); }
    if (path === '/api/auth/logout') { user = null; return send(null, 204); }
    if (path === '/api/auth/login') { user = { ...second }; return send({ user }); }
    if (path === '/api/health') return send({ ok: true });
    if (path === '/api/stats/visit') return send(null, 204);
    if (path === '/api/users/me/study') return send({ todayMinutes: 0, totalMinutes: 0 });
    return send({ code: 'NOT_FOUND' }, 404);
  });
  try {
    await check('reload trang chủ khôi phục phiên mà chưa vào 3D', async () => {
      await page.goto('http://localhost:5173/');
      await waitHomeName('Mai A');
      await page.reload();
      await waitHomeName('Mai A');
      assert(await page.locator('#viewport').isHidden(), 'Không khởi tạo cảnh để khôi phục tài khoản');
      assert(await page.locator('canvas').count() === 0, 'Không tạo WebGL khi đang ở trang chủ');
    });
    await check('link email tự xác thực ngay trên trang chủ', async () => {
      await page.goto('http://localhost:5173/?keep=query#verify=home-test-token');
      await page.locator('#auth-panel [role=status]').filter({ hasText: 'Email đã được xác thực.' }).waitFor({ timeout: 4000 });
      assert(page.url() === 'http://localhost:5173/?keep=query', 'Xóa token khỏi URL và giữ query');
      assert(calls.filter((call) => call.path === '/api/auth/verify-email').length === 1, 'Chỉ gửi xác thực một lần');
      assert(calls.find((call) => call.path === '/api/auth/verify-email').body.token === 'home-test-token', 'Gửi token đúng trong POST body');
      assert(await page.locator('.home').isVisible() && await page.locator('#viewport').isHidden(), 'Xác thực không cần mở 3D');
      const panelOnTop = await page.locator('#auth-panel').evaluate((el) => {
        const rect = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + 35));
      });
      assert(panelOnTop, 'Thông báo xác thực phải nổi trên trang chủ, không bị che');
      user = null;
      await page.goto('http://localhost:5173/#verify=guest-test-token');
      await page.locator('#auth-panel [role=status]').filter({ hasText: 'Địa chỉ trong link đã được xác thực.' }).waitFor({ timeout: 4000 });
      assert(!page.url().includes('#') && await page.locator('#viewport').isHidden(), 'Không cần phiên đăng nhập để xác thực email');
      user = { ...first, emailVerified: true };
    });
    await check('đăng xuất và đăng nhập tài khoản khác đồng bộ Home ↔ 3D', async () => {
      await page.goto('http://localhost:5173/');
      // Giữ nguyên main/App và các feature; chỉ bỏ tải model/vòng render nặng trong test tài khoản.
      await page.evaluate(async () => {
        const { World } = await import('/src/world/World.js');
        const { Engine } = await import('/src/core/Engine.js');
        World.prototype.load = async function () {};
        Engine.prototype.start = function () {};
      });
      await page.locator('[data-action=overview]').click();
      await page.locator('.auth-toggle').filter({ hasText: 'Mai A' }).waitFor();
      await page.locator('.home-brand').click();
      await page.locator('.home-header__login').click();
      await page.locator('.home-login__account [data-action=logout]').click();
      await waitHomeName('Đăng nhập');
      assert(user === null, 'Phiên đã được đăng xuất trên API');
      await page.locator('[data-action=overview]').click();
      await page.waitForFunction(() => document.querySelector('.auth-toggle span')?.textContent === 'Đăng nhập', null, { timeout: 4000 });
      await page.locator('.auth-toggle').click();
      assert(await page.locator('#auth-panel .auth-email').count() === 0, 'Không giữ email cũ trong panel');
      await page.locator('#auth-panel').press('Escape');
      await page.locator('.home-brand').click();
      await page.locator('.home-header__login').click();
      await page.locator('.home-login [name=email]').fill(second.email);
      await page.locator('.home-login [name=password]').fill('test-password-long');
      await page.locator('.home-login [type=submit]').click();
      await page.locator('.auth-toggle').filter({ hasText: second.email }).waitFor();
      await page.locator('.auth-toggle').click();
      await page.locator('#auth-panel .auth-email').filter({ hasText: second.email }).waitFor();
      assert(!(await page.locator('#auth-panel').textContent()).includes(first.email), 'Không còn email của tài khoản trước');
      await page.setViewportSize({ width: 390, height: 844 });
      const box = await page.locator('#auth-panel').boundingBox();
      assert(box.x >= 0 && box.y >= 0 && box.x + box.width <= 390 && box.y + box.height <= 844, 'Bảng tài khoản mobile nằm trong viewport');
      assert(await page.locator('.ui-funcs').isHidden() && await page.locator('.viewer').isHidden(), 'Ẩn nút cảnh phía sau bảng trên mobile');
      await page.locator('.home-brand').click();
      assert(await homeName() === second.email, 'Tài khoản không có tên hiển thị phải hiện email');
      assert(await page.locator('.auth-toggle').count() === 1 && await page.locator('#auth-panel').count() === 1, 'Chỉ có một bộ xác thực sau nhiều lần vào cảnh');
    });
    if (failures.length) throw Error(failures.join('\n'));
    return `PASS ${results.length} hồi quy tài khoản: ${results.join('; ')}`;
  } finally {
    await page.unroute('**/api/**');
  }
}
