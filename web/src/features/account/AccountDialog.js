import { h } from '../../ui/dom.js';

/** Giao diện tài khoản dùng chung cho trang chủ và cảnh 3D. */
export class AccountDialog {
  constructor({ api, auth, onDeleted }) {
    this.api = api;
    this.auth = auth;
    this.onDeleted = onDeleted;
    this.dialog = document.createElement('dialog');
    this.dialog.className = 'home-dialog account-dialog';
    this.dialog.innerHTML = `
      <button class="home-dialog__close" type="button" aria-label="Đóng">×</button>
      <h2>Tài khoản</h2>
      <p class="account-message" role="status"></p>
      <section><h3>Hồ sơ</h3><form data-form="name">
        <label>Tên hiển thị<input name="displayName" maxlength="60" autocomplete="nickname" /></label>
        <button class="home-dialog__primary" type="submit">Lưu tên</button>
      </form><button class="home-dialog__secondary account-verify" type="button" hidden>Gửi lại email xác thực</button></section>
      <section><h3>Đổi mật khẩu</h3><form data-form="password">
        <label>Mật khẩu hiện tại<input name="currentPassword" type="password" autocomplete="current-password" required /></label>
        <label>Mật khẩu mới<input name="newPassword" type="password" autocomplete="new-password" minlength="10" maxlength="128" required /></label>
        <button class="home-dialog__primary" type="submit">Đổi mật khẩu</button>
      </form></section>
      <section><h3>Thiết bị đăng nhập</h3><div class="account-sessions"></div>
        <button class="home-dialog__secondary account-end-others" type="button">Đăng xuất các thiết bị khác</button></section>
      <section><h3>Xóa tài khoản</h3><button class="home-dialog__secondary account-delete-open" type="button">Xóa tài khoản…</button>
        <form data-form="delete" hidden><p>Tin thất lạc, lượt xin vía và số phút học của bạn sẽ bị xóa.</p>
          <label>Nhập mật khẩu để xác nhận<input name="password" type="password" autocomplete="current-password" required /></label>
          <button class="home-dialog__primary" type="submit">Xóa tài khoản vĩnh viễn</button>
        </form></section>`;
    document.body.append(this.dialog);
    this.dialog.querySelector('.home-dialog__close').onclick = () => this.dialog.close();
    this.dialog.querySelector('[data-form="name"]').onsubmit = (event) => this.updateName(event);
    this.dialog.querySelector('[data-form="password"]').onsubmit = (event) => this.updatePassword(event);
    this.dialog.querySelector('[data-form="delete"]').onsubmit = (event) => this.deleteAccount(event);
    this.dialog.querySelector('.account-verify').onclick = () => this.resendVerification();
    this.dialog.querySelector('.account-end-others').onclick = () => this.endOtherSessions();
    this.dialog.querySelector('.account-delete-open').onclick = () => {
      this.dialog.querySelector('[data-form="delete"]').hidden = false;
    };
    auth.onChange((user) => {
      if (!user && this.dialog.open) this.dialog.close();
      if (user) this.dialog.querySelector('.account-verify').hidden = !!user.emailVerified;
    });
  }

  message(result, success) {
    this.dialog.querySelector('.account-message').textContent = result.ok ? success
      : result.offline ? 'Không kết nối được máy chủ. Hãy thử lại sau.'
        : result.busy ? `Máy chủ đang bận. Thử lại sau ${result.retryAfter || 5} giây.`
          : result.data?.error || 'Có lỗi xảy ra. Hãy thử lại.';
  }

  open() {
    if (!this.auth.user) return;
    this.dialog.querySelector('[name="displayName"]').value = this.auth.user.displayName || '';
    this.dialog.querySelector('.account-message').textContent = '';
    this.dialog.showModal();
    this.loadSessions();
  }

  async updateName(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('button');
    button.disabled = true;
    const result = await this.api.updateMe(form.elements.displayName.value.trim() || null);
    button.disabled = false;
    this.message(result, 'Đã cập nhật tên hiển thị.');
    if (result.ok) await this.auth.refresh({ force: true });
    else if (result.data?.fields?.some((field) => field.path === 'displayName')) form.elements.displayName.focus();
  }

  async updatePassword(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('button');
    button.disabled = true;
    const result = await this.api.changePassword({ currentPassword: form.elements.currentPassword.value,
      newPassword: form.elements.newPassword.value });
    form.reset();
    button.disabled = false;
    this.message(result, 'Đã đổi mật khẩu. Các thiết bị khác đã bị đăng xuất.');
    if (result.ok) this.loadSessions();
  }

  async loadSessions() {
    const list = this.dialog.querySelector('.account-sessions');
    list.replaceChildren(h('p', null, 'Đang tải thiết bị…'));
    const result = await this.api.sessions();
    if (!this.dialog.open) return;
    if (!result.ok) { list.replaceChildren(h('p', null, result.data?.error || 'Không tải được thiết bị.'));
      list.append(h('button', { type: 'button', onClick: () => this.loadSessions() }, 'Thử lại')); return; }
    const sessions = result.data?.sessions || [];
    if (!sessions.length) { list.replaceChildren(h('p', null, 'Không có phiên đăng nhập nào.')); return; }
    list.replaceChildren(...sessions.map((session) => h('div', { class: 'account-session' },
      h('span', null, `${String(session.userAgent || 'Thiết bị không rõ').slice(0, 100)} · ${new Date(session.createdAt).toLocaleString('vi-VN')}${session.current ? ' · Thiết bị này' : ''}`),
      h('button', { type: 'button', onClick: async () => {
        const ended = await this.api.endSession(session.id);
        this.message(ended, 'Đã đăng xuất thiết bị.');
        if (ended.ok) { if (session.current) await this.auth.refresh({ force: true }); else this.loadSessions(); }
      } }, 'Đăng xuất'))));
  }

  async endOtherSessions() {
    const button = this.dialog.querySelector('.account-end-others');
    button.disabled = true;
    const result = await this.api.endOtherSessions();
    button.disabled = false;
    this.message(result, 'Đã đăng xuất các thiết bị khác.');
    if (result.ok) this.loadSessions();
  }

  async resendVerification() {
    const button = this.dialog.querySelector('.account-verify');
    button.disabled = true;
    const result = await this.api.resendVerification();
    button.disabled = false;
    this.message(result, result.status === 204 ? 'Email đã được xác thực.' : 'Đã gửi lại email xác thực. Hãy kiểm tra cả mục Spam.');
    if (result.status === 204) await this.auth.refresh({ force: true });
  }

  async deleteAccount(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('button');
    button.disabled = true;
    const result = await this.api.deleteAccount(form.elements.password.value);
    form.reset();
    button.disabled = false;
    this.message(result, 'Đã xóa tài khoản.');
    if (result.ok) {
      this.auth.setUser(null);
      this.onDeleted();
    }
  }
}
