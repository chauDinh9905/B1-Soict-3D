async (page) => {
  // CHỈ localhost + Mailpit. Tạo tài khoản riêng cho lần thử này và xóa qua API trong finally.
  const check = (value, message) => { if (!value) throw new Error(message); };
  const email = `mai-smoke-${Date.now()}@example.test`;
  const password = `LocalOnly-${crypto.randomUUID()}`;
  let created = false;
  try {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('http://localhost:5173/');
    await page.locator('.auth-toggle').click();
    await page.getByRole('button', { name: 'Chưa có tài khoản? Đăng ký' }).click();
    await page.getByLabel('Tên hiển thị').fill('Mai local smoke');
    await page.getByLabel('Email', { exact: true }).fill(email);
    await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Tạo tài khoản', exact: true }).click();
    await page.getByText('Email chưa xác thực', { exact: true }).waitFor();
    created = true;
    const cookie = (await page.context().cookies()).find((x) => x.name === 'sid');
    check(cookie?.httpOnly && cookie.sameSite === 'Lax', 'Cookie sid phải HttpOnly + SameSite=Lax');
    let messageId;
    for (let i = 0; i < 20 && !messageId; i++) {
      const response = await page.request.get(`http://localhost:8025/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`);
      const messages = (await response.json()).messages;
      messageId = messages?.[0]?.ID;
      if (!messageId) await page.waitForTimeout(1000);
    }
    check(messageId, 'Mailpit phải nhận được email xác thực');
    const mail = await (await page.request.get(`http://localhost:8025/api/v1/message/${messageId}`)).json();
    const link = mail.Text.match(/http:\/\/localhost:5173\/#verify=[A-Za-z0-9_-]+/)?.[0];
    check(link, 'Email phải có link xác thực đúng frontend local');
    await page.goto(link);
    await page.getByRole('status').filter({ hasText: 'Email đã được xác thực.' }).waitFor();
    check(!page.url().includes('#verify='), 'Không giữ token trên URL');
    await page.reload();
    await page.locator('.auth-toggle').filter({ hasText: 'Mai local smoke' }).waitFor();
    await page.locator('.auth-toggle').click();
    await page.getByText('Email đã xác thực', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
    await page.getByRole('status').filter({ hasText: 'Đã đăng xuất.' }).waitFor();
    await page.getByLabel('Email', { exact: true }).fill(email);
    await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
    await page.locator('.auth-form button[type=submit]').click();
    await page.getByRole('status').filter({ hasText: 'Đăng nhập thành công.' }).waitFor();
    await page.locator('.loading').waitFor({ state: 'detached', timeout: 60000 });
    await page.screenshot({ path: 'mai-auth-desktop.png' });
    const realtime = await page.evaluate(async () => {
      const { ApiClient } = await import('/src/core/ApiClient.js');
      const { RealtimeClient } = await import('/src/core/RealtimeClient.js');
      const api = new ApiClient({ API_URL: '/api', STATIC_DATA_URL: 'data' });
      const statuses = [];
      const result = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => { client.dispose(); reject(new Error('Không nhận được snapshot WebSocket')); }, 15000);
        const client = new RealtimeClient({ api, url: '/ws', bus: { emit: (name, data) => {
          if (name === 'realtime:status') statuses.push(data.state);
          if (name === 'realtime:event' && data.source === 'ws') {
            clearTimeout(timer);
            client.dispose();
            resolve({ channel: data.channel, type: data.events[0]?.type, statuses });
          }
        } } });
        client.subscribe('study:b1');
      });
      return result;
    });
    check(realtime.channel === 'study:b1' && realtime.type === 'counts' && realtime.statuses.includes('ready'), 'WebSocket phải auth và nhận counts thật qua proxy Vite');
    return { passed: ['register', 'HttpOnly cookie', 'Mailpit email', 'verify', 'reload session', 'logout/login', 'WebSocket ticket/auth/subscribe/counts'], realtime };
  } finally {
    if (created) {
      const result = await page.evaluate(async ({ email, password }) => {
        const { ApiClient } = await import('/src/core/ApiClient.js');
        const api = new ApiClient({ API_URL: '/api', STATIC_DATA_URL: 'data' });
        if (!(await api.me())) await api.login({ email, password });
        return (await api._send('DELETE', '/users/me', { password })).status;
      }, { email, password });
      check(result === 204, 'Phải xóa được chính tài khoản smoke vừa tạo');
    }
  }
}
