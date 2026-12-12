import { createPanel } from '../../ui/components/Panel.js';
import { icon } from '../../ui/icons.js';
import './auth.css';

/** Tài khoản dùng cookie HttpOnly; mọi request qua ctx.api, phối hợp qua EventBus. */
export class AuthFeature {
  init(ctx) {
    this.ctx = ctx;
    this.user = null;
    this.userVersion = 0;
    this.button = document.createElement('button');
    this.button.type = 'button';
    this.button.className = 'ui-pill ui-pill--secondary auth-toggle';
    this.button.setAttribute('aria-haspopup', 'dialog');
    this.button.setAttribute('aria-controls', 'auth-panel');
    this.button.setAttribute('aria-expanded', 'false');
    this.button.innerHTML = `${icon('user')}<span>Đăng nhập</span>`;
    this.button.onclick = () => this.open();
    const mount = ctx.authMount ?? ctx.uiRoot;
    this.button.classList.toggle('auth-toggle--inline', mount !== ctx.uiRoot);
    mount.appendChild(this.button);

    this.panel = createPanel(ctx.uiRoot, { title: 'Đăng nhập' });
    this.panel.el.id = 'auth-panel';
    this.panel.el.className = 'ui-panel auth-panel';
    this.panel.el.setAttribute('role', 'dialog');
    this.panel.el.tabIndex = -1;
    this.panel.el.setAttribute('aria-labelledby', 'auth-title');
    const head = this.panel.el.querySelector('header');
    head.className = 'ui-panel__head';
    head.querySelector('h2').id = 'auth-title';
    const close = head.querySelector('button');
    close.type = 'button';
    close.className = 'ui-round ui-panel__close';
    close.innerHTML = icon('close');
    close.onclick = () => this.close();
    this.panel.body.className = 'ui-panel__body';
    this.panel.el.onkeydown = (event) => {
      if (event.key === 'Escape') { event.stopPropagation(); this.close(); }
    };
    this.off = [
      ctx.bus.on('auth:changed', (user) => {
        if (user === this.user) return;
        this.userVersion++;
        this.user = user;
        this.button.querySelector('span').textContent = user?.displayName || user?.email || 'Đăng nhập';
        this.button.title = user ? 'Mở tài khoản' : 'Đăng nhập hoặc tạo tài khoản';
        this.render();
      }),
      ctx.bus.on('ui:panel', ({ id }) => { if (id !== 'auth') this.close(false); }),
      ctx.bus.on('auth:open', () => this.open()),
    ];
    this.onHash = () => this.verifyLink();
    window.addEventListener('hashchange', this.onHash);
    this.render();
    this.setBusy(true);
    this.refreshUser().finally(() => {
      if (this.disposed) return;
      this.render();
      this.setBusy(false);
      this.verifyLink();
    });
  }

  setUser(user) {
    if (this.disposed) return;
    this.ctx.bus.emit('auth:changed', user);
  }

  async refreshUser() {
    const version = this.userVersion;
    const user = await this.ctx.api.me();
    // Không để /me đang chờ ghi đè một lần đăng nhập/đăng xuất vừa hoàn tất.
    if (this.ctx.api.online && version === this.userVersion) this.setUser(user);
    return user;
  }

  open() {
    this.ctx.bus.emit('ui:panel', { id: 'auth' });
    this.panel.open();
    this.button.setAttribute('aria-expanded', 'true');
    this.panel.body.querySelector('input, button')?.focus();
  }

  close(restoreFocus = true) {
    const wasOpen = !this.panel.el.hidden;
    this.panel.close();
    this.button.setAttribute('aria-expanded', 'false');
    if (wasOpen && restoreFocus) this.button.focus();
  }

  render(mode = 'login') {
    this.mode = this.user ? 'account' : mode;
    this.panel.el.querySelector('h2').textContent = this.user ? 'Tài khoản' : mode === 'register' ? 'Tạo tài khoản' : 'Đăng nhập';
    if (this.user) this.renderAccount();
    else this.renderForm();
    this.message = document.createElement('p');
    this.message.className = 'auth-message';
    this.message.setAttribute('role', 'status');
    this.message.setAttribute('aria-live', 'polite');
    this.panel.body.appendChild(this.message);
    this.setBusy(!!this.busy);
    if (!this.panel.el.hidden) this.panel.el.focus();
  }

  renderForm() {
    const register = this.mode === 'register';
    this.panel.body.innerHTML = `
      <p class="ui-note">${register ? 'Tạo tài khoản để đăng tin và tham gia cùng mọi người.' : 'Đăng nhập để lưu hoạt động và tham gia cùng mọi người.'}</p>
      <form class="auth-form"><fieldset>
        ${register ? '<label>Tên hiển thị (không bắt buộc)<input name="displayName" autocomplete="nickname" maxlength="60"></label>' : ''}
        <label>Email<input name="email" type="email" autocomplete="email" maxlength="254" required></label>
        <label>Mật khẩu<input name="password" type="password" autocomplete="${register ? 'new-password' : 'current-password'}"
          minlength="${register ? 10 : 1}" maxlength="${register ? 64 : 128}" required ${register ? 'aria-describedby="auth-password-hint"' : ''}></label>
        ${register ? '<p id="auth-password-hint" class="ui-note">10–64 ký tự, không trùng địa chỉ email.</p>' : ''}
        <button class="ui-pill ui-pill--primary" type="submit">${register ? 'Tạo tài khoản' : 'Đăng nhập'}</button>
      </fieldset></form>
      <button type="button" class="auth-link">${register ? 'Đã có tài khoản? Đăng nhập' : 'Chưa có tài khoản? Đăng ký'}</button>`;
    this.panel.body.querySelector('.auth-link').onclick = () => {
      this.render(register ? 'login' : 'register');
      this.panel.body.querySelector('input')?.focus();
    };
    this.panel.body.querySelector('form').onsubmit = (event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      const body = { email: data.get('email'), password: data.get('password') };
      if (register && data.get('displayName')?.trim()) body.displayName = data.get('displayName').trim();
      this.run(() => register ? this.ctx.api.register(body) : this.ctx.api.login(body), (res) => {
        this.setUser(res.data.user);
        this.render();
        this.showMessage(register ? 'Đã tạo tài khoản. Hãy mở email để xác thực địa chỉ của bạn.' : 'Đăng nhập thành công.');
      });
    };
  }

  renderAccount() {
    this.panel.body.innerHTML = `
      <p class="auth-name"></p><p class="auth-email ui-note"></p>
      <p class="auth-verification"></p>
      <div class="auth-actions">
        ${this.user.emailVerified ? '' : '<p class="ui-note">Mở link trong email để đăng tin, xin hoặc cho vía và gửi báo cáo. Link có hiệu lực 24 giờ.</p><button type="button" class="ui-pill ui-pill--primary" data-action="resend">Gửi lại email xác thực</button>'}
        <button type="button" class="ui-pill ui-pill--secondary" data-action="refresh">Kiểm tra xác thực</button>
        <button type="button" class="ui-pill ui-pill--secondary" data-action="logout">Đăng xuất</button>
      </div>`;
    this.panel.body.querySelector('.auth-name').textContent = this.user.displayName || 'Tài khoản của bạn';
    this.panel.body.querySelector('.auth-email').textContent = this.user.email;
    this.panel.body.querySelector('.auth-verification').textContent = this.user.emailVerified ? 'Email đã xác thực' : 'Email chưa xác thực';
    this.panel.body.querySelector('[data-action="resend"]')?.addEventListener('click', () => {
      this.run(() => this.ctx.api.resendVerification(), async (res) => {
        if (res.status === 204) { await this.refreshUser(); this.render(); }
        this.showMessage(res.status === 204 ? 'Email đã được xác thực.' : 'Đã yêu cầu gửi lại email. Hãy kiểm tra cả thư rác; link cũ sẽ hết hiệu lực.');
      });
    });
    this.panel.body.querySelector('[data-action="refresh"]').onclick = () => {
      this.run(async () => {
        await this.refreshUser();
        return { ok: this.ctx.api.online, offline: !this.ctx.api.online };
      }, () => {
        this.render();
        this.showMessage(!this.user ? 'Phiên đã hết hạn. Vui lòng đăng nhập lại.'
          : this.user.emailVerified ? 'Email đã được xác thực.' : 'Chưa thấy xác thực. Hãy mở link trong email rồi kiểm tra lại.');
      });
    };
    this.panel.body.querySelector('[data-action="logout"]').onclick = () => {
      this.run(() => this.ctx.api.logout(), () => {
        this.setUser(null);
        this.render();
        this.showMessage('Đã đăng xuất.');
      });
    };
  }

  showMessage(text, error = false) {
    this.message.textContent = text;
    this.message.dataset.error = String(error);
    this.message.setAttribute('role', error ? 'alert' : 'status');
  }

  setBusy(busy) {
    this.busy = busy;
    this.panel.el.setAttribute('aria-busy', String(busy));
    this.panel.body.querySelectorAll('button, fieldset').forEach((el) => { el.disabled = busy; });
  }

  async run(action, success, failure) {
    if (this.busy || this.disposed) return;
    this.setBusy(true);
    this.showMessage('Đang xử lý…');
    try {
      const result = await action();
      if (this.disposed) return;
      if (result.ok) await success(result);
      else {
        if (result.status === 401 && this.user) { this.setUser(null); this.render(); }
        this.showMessage(result.offline ? 'Không kết nối được máy chủ. Vui lòng thử lại sau ít phút.'
          : result.data?.error || (result.status === 429 ? 'Thử quá nhiều lần. Vui lòng chờ rồi thử lại.' : 'Không thực hiện được. Vui lòng thử lại.'), true);
        failure?.(result);
      }
    } catch {
      this.showMessage('Không thực hiện được. Vui lòng thử lại.', true);
    } finally {
      this.setBusy(false);
      if (!this.disposed) this.verifyLink();
    }
  }

  verifyLink() {
    if (this.busy || this.disposed || !location.hash.startsWith('#verify=')) return;
    const token = new URLSearchParams(location.hash.slice(1)).get('verify');
    // Giữ query của trang; không giữ token trong URL, DOM hay storage trong lúc gọi API.
    history.replaceState(history.state, '', location.pathname + location.search);
    this.open();
    this.verifyToken(token);
  }

  verifyToken(token) {
    this.run(() => this.ctx.api.verifyEmail(token), async () => {
      await this.refreshUser();
      this.render();
      this.showMessage(this.user?.emailVerified ? 'Email đã được xác thực.'
        : 'Địa chỉ trong link đã được xác thực. Bạn có thể đăng nhập bằng tài khoản đó.');
    }, (result) => {
      if (!result.offline && result.status !== 429 && result.status < 500) return;
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.className = 'ui-pill ui-pill--secondary';
      retry.textContent = 'Thử xác thực lại';
      retry.onclick = () => { retry.remove(); this.verifyToken(token); };
      this.message.appendChild(retry);
    });
  }

  dispose() {
    this.disposed = true;
    window.removeEventListener('hashchange', this.onHash);
    this.off.forEach((off) => off());
    this.button.remove();
    this.panel.el.remove();
  }
}
