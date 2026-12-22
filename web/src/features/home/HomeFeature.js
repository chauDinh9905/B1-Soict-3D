import { icon } from '../../ui/icons.js';
import './home.css';

/** Trang chào luôn xuất hiện trước khi khởi tạo cảnh 3D. */
export class HomeFeature {
  constructor({ api, auth, account, onEnter, onThemeChange, onShowHome }) {
    this.api = api;
    this.auth = auth;
    this.account = account;
    this.onEnter = onEnter;
    this.onThemeChange = onThemeChange;
    this.onShowHome = onShowHome;
    this.user = null;
    this.theme = localStorage.getItem('b1-theme') === 'light' ? 'light' : 'dark';
    document.documentElement.dataset.theme = this.theme;

    this.header = document.createElement('header');
    this.header.className = 'home-header';
    this.header.innerHTML = `
      <button class="home-brand" type="button" aria-label="Về trang chủ">
        <img src="/images/soict-logo.png" alt="SOICT – Đại học Bách khoa Hà Nội" />
      </button>
      <div class="home-header__actions" data-keep-clear>
        <button class="home-header__theme" type="button" aria-label="Chuyển chế độ sáng tối" title="Chuyển chế độ sáng tối"></button>
        <button class="home-header__login" type="button">${icon('user', { size: 17 })}<span>Đăng nhập</span></button>
      </div>`;

    this.el = document.createElement('main');
    this.el.className = 'home';
    this.el.innerHTML = `
      <div class="home__stars" aria-hidden="true"></div>
      <div class="home__building" aria-hidden="true"></div>
      <div class="home__shade" aria-hidden="true"></div>
      <section class="home__content" aria-labelledby="home-title">
        <p class="home__eyebrow">ĐẠI HỌC BÁCH KHOA HÀ NỘI · NHÀ B1</p>
        <h1 id="home-title">Bách Khoa <br><em>không khoảng cách</em></h1>
        <p class="home__intro">Dạo quanh B1, ngồi chạy deadline cùng hội bạn, “xin vía” qua môn hay đăng tin tìm đồ thất lạc — tất cả trong một không gian 3D thu nhỏ.</p>
        <div class="home__cta">
          <button class="home__primary" type="button" data-action="tour">Vào tham quan</button>
          <button class="home__secondary" type="button" data-action="overview">${icon('orbit', { size: 18 })} Xem toàn cảnh</button>
        </div>
      </section>
      <nav class="home__nav" aria-label="Khám phá B1">
        ${[
          ['home', 'Trang chủ', 'home'],
          ['walk', 'Đi dạo', 'walk'],
          ['auditorium', 'Giảng đường', 'auditorium'],
          ['study', 'Cùng học', 'study'],
          ['luck', 'Xin vía', 'luck'],
          ['lost', 'Thất lạc', 'lost'],
        ].map(([glyph, label, action]) => `<button type="button" data-section="${action}" ${action === 'home' ? 'aria-current="page"' : ''}><span class="home__nav-icon">${icon(glyph)}</span><span>${label}</span></button>`).join('')}
      </nav>`;

    this.choice = document.createElement('dialog');
    this.choice.className = 'home-dialog';
    this.choice.innerHTML = `
      <button class="home-dialog__close" type="button" aria-label="Đóng">${icon('close')}</button>
      <p class="home-dialog__eyebrow">BẮT ĐẦU KHÁM PHÁ</p>
      <h2>Chào mừng bạn đến B1</h2>
      <p>Bạn muốn đăng nhập hay tiếp tục tham quan với tư cách khách?</p>
      <div class="home-dialog__actions">
        <button type="button" data-choice="login" class="home-dialog__primary">Đăng nhập</button>
        <button type="button" data-choice="guest" class="home-dialog__secondary">Tiếp tục với tư cách khách</button>
      </div>`;

    this.loginDialog = document.createElement('dialog');
    this.loginDialog.className = 'home-dialog';
    this.loginDialog.innerHTML = `
      <button class="home-dialog__close" type="button" aria-label="Đóng">${icon('close')}</button>
      <p class="home-dialog__eyebrow">TÀI KHOẢN BÁCH KHOA 3D</p>
      <h2>Đăng nhập</h2>
      <form class="home-login">
        <label>Email<input name="email" type="email" autocomplete="username" required /></label>
        <label>Mật khẩu<input name="password" type="password" autocomplete="current-password" required /></label>
        <p class="home-login__error" role="alert" hidden></p>
        <button class="home-dialog__primary" type="submit">Đăng nhập và tham quan</button>
      </form>
      <p class="home-auth__switch home-auth__forgot"><button type="button" data-action="forgot">Quên mật khẩu?</button></p>
      <form class="home-register" hidden>
        <label>Tên hiển thị (không bắt buộc)<input name="displayName" type="text" autocomplete="nickname" maxlength="60" /></label>
        <label>Email<input name="email" type="email" autocomplete="username" maxlength="254" required /></label>
        <label>Mật khẩu<input name="password" type="password" autocomplete="new-password" minlength="10" maxlength="128" required /></label>
        <label>Nhập lại mật khẩu<input name="confirmPassword" type="password" autocomplete="new-password" required /></label>
        <button class="home-auth__toggle" type="button" data-action="toggle-password">Hiện mật khẩu</button>
        <p class="home-register__hint">Mật khẩu cần ít nhất 10 ký tự. Chúng tôi sẽ gửi link xác thực đến email của bạn.</p>
        <p class="home-register__error" role="alert" hidden></p>
        <button class="home-auth__toggle home-register__forgot" type="button" hidden>Quên mật khẩu?</button>
        <button class="home-dialog__primary" type="submit">Tạo tài khoản</button>
      </form>
      <p class="home-auth__switch home-auth__to-register">Chưa có tài khoản? <button type="button" data-action="show-register">Đăng ký</button></p>
      <p class="home-auth__switch home-auth__to-login" hidden>Đã có tài khoản? <button type="button" data-action="show-login">Đăng nhập</button></p>
      <button class="home-dialog__secondary home-login__guest" type="button">Tiếp tục với tư cách khách</button>
      <div class="home-login__account" hidden>
        <p>Bạn đã đăng nhập với tên <strong></strong>.</p>
        <p class="home-login__verification" hidden>Hãy mở link xác thực chúng tôi đã gửi tới email của bạn để dùng đầy đủ tính năng.</p>
        <button type="button" data-action="logout" class="home-dialog__secondary">Đăng xuất</button>
      </div>`;

    this.emailDialog = document.createElement('dialog');
    this.emailDialog.className = 'home-dialog';
    this.emailDialog.innerHTML = `
      <button class="home-dialog__close" type="button" aria-label="Đóng">${icon('close')}</button>
      <h2></h2>
      <p class="home-email__message" role="status"></p>
      <form class="home-email__form" hidden>
        <label class="home-email__email" hidden>Email<input name="email" type="email" autocomplete="username" required /></label>
        <label class="home-email__password" hidden>Mật khẩu mới<input name="password" type="password" autocomplete="new-password" minlength="10" maxlength="128" /></label>
        <label class="home-email__confirm" hidden>Nhập lại mật khẩu<input name="confirmPassword" type="password" autocomplete="new-password" /></label>
        <p class="home-email__error" role="alert" hidden></p>
        <button class="home-dialog__primary" type="submit"></button>
      </form>
      <button class="home-dialog__secondary home-email__action" type="button" hidden></button>`;

    document.body.append(this.el, this.header, this.choice, this.loginDialog, this.emailDialog);
    // Logo và tên tài khoản thay đổi kích thước theo viewport; các bảng phải nằm dưới header thật.
    this.headerObserver = new ResizeObserver(() => {
      document.documentElement.style.setProperty('--top-bar', `${Math.ceil(this.header.getBoundingClientRect().height)}px`);
    });
    this.headerObserver.observe(this.header);
    this.header.querySelector('.home-brand').addEventListener('click', () => this.showHome());
    this.header.querySelector('.home-header__theme').addEventListener('click', () => this.setTheme(this.theme === 'dark' ? 'light' : 'dark'));
    this.header.querySelector('.home-header__login').addEventListener('click', () => {
      if (this.auth.user) this.account.open();
      else this.openLogin(false);
    });
    this.el.querySelector('[data-action="tour"]').addEventListener('click', () => this.askToEnter('orbit'));
    this.el.querySelector('[data-action="overview"]').addEventListener('click', () => this.enter('orbit'));
    this.el.querySelectorAll('[data-section]').forEach((button) => button.addEventListener('click', () => {
      const section = button.dataset.section;
      if (section === 'home') this.showHome();
      else this.askToEnter(section);
    }));
    this.choice.querySelector('.home-dialog__close').addEventListener('click', () => this.choice.close());
    this.choice.querySelector('[data-choice="login"]').addEventListener('click', () => {
      this.choice.close();
      this.openLogin(true);
    });
    this.choice.querySelector('[data-choice="guest"]').addEventListener('click', () => {
      this.choice.close();
      this.enter(this.pendingSection);
    });
    this.loginDialog.querySelector('.home-dialog__close').addEventListener('click', () => this.loginDialog.close());
    this.loginDialog.querySelector('.home-login').addEventListener('submit', (e) => this.submitLogin(e));
    this.loginDialog.querySelector('.home-register').addEventListener('submit', (e) => this.submitRegister(e));
    this.loginDialog.querySelector('.home-register').addEventListener('input', (e) => {
      if (e.target instanceof HTMLInputElement) {
        e.target.setCustomValidity('');
        e.target.removeAttribute('aria-invalid');
      }
    });
    this.loginDialog.querySelector('[data-action="show-register"]').addEventListener('click', () => this.showAuthForm('register'));
    this.loginDialog.querySelector('[data-action="show-login"]').addEventListener('click', () => this.showAuthForm('login'));
    this.loginDialog.querySelector('[data-action="forgot"]').addEventListener('click', () => {
      this.loginDialog.close();
      this.openForgot();
    });
    this.loginDialog.querySelector('.home-register__forgot').addEventListener('click', () => {
      this.loginDialog.close();
      this.openForgot();
    });
    this.loginDialog.querySelector('[data-action="toggle-password"]').addEventListener('click', (event) => {
      const inputs = this.loginDialog.querySelectorAll('.home-register [name="password"], .home-register [name="confirmPassword"]');
      const show = inputs[0].type === 'password';
      inputs.forEach((input) => { input.type = show ? 'text' : 'password'; });
      event.currentTarget.textContent = show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu';
    });
    this.emailDialog.querySelector('.home-dialog__close').addEventListener('click', () => this.emailDialog.close());
    this.emailDialog.querySelector('form').addEventListener('submit', (e) => this.submitEmailAction(e));
    this.loginDialog.querySelector('.home-login__guest').addEventListener('click', () => {
      this.loginDialog.close();
      if (!this.el.hidden) this.enter(this.pendingSection || 'orbit');
    });
    this.loginDialog.querySelector('[data-action="logout"]').addEventListener('click', () => this.logout());
    this.setTheme(this.theme);
    this.auth.onChange((user) => this.setUser(user));
  }

  setTheme(theme) {
    this.theme = theme;
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('b1-theme', theme);
    const button = this.header.querySelector('.home-header__theme');
    button.innerHTML = icon(theme === 'dark' ? 'sun' : 'moon', { size: 19 });
    button.setAttribute('aria-label', theme === 'dark' ? 'Bật chế độ sáng' : 'Bật chế độ tối');
    button.setAttribute('aria-pressed', String(theme === 'light'));
    this.onThemeChange(theme);
  }

  setUser(user) {
    this.user = user;
    this.header.querySelector('.home-header__login span').textContent = user?.displayName || user?.email || 'Đăng nhập';
    this.loginDialog.querySelector('.home-login').hidden = !!user || this.authMode === 'register';
    this.loginDialog.querySelector('.home-register').hidden = !!user || this.authMode !== 'register';
    this.loginDialog.querySelector('.home-auth__to-register').hidden = !!user || this.authMode === 'register';
    this.loginDialog.querySelector('.home-auth__to-login').hidden = !!user || this.authMode !== 'register';
    this.loginDialog.querySelector('.home-auth__forgot').hidden = !!user || this.authMode === 'register';
    this.loginDialog.querySelector('.home-login__guest').hidden = !!user;
    this.loginDialog.querySelector('.home-login__account').hidden = !user;
    if (user) {
      this.loginDialog.querySelector('.home-login__account strong').textContent = user.displayName || user.email;
      this.loginDialog.querySelector('.home-login__verification').hidden = !!user.emailVerified;
    }
  }

  showHome() {
    this.onShowHome();
    this.el.hidden = false;
  }

  askToEnter(section) {
    this.pendingSection = section;
    if (this.user) { this.enter(section); return; }
    this.choice.showModal();
  }

  openLogin(enterAfterLogin) {
    if (document.pointerLockElement) document.exitPointerLock();
    this.enterAfterLogin = enterAfterLogin;
    if (!enterAfterLogin) this.pendingSection = 'orbit';
    this.showAuthForm('login');
    this.loginDialog.showModal();
  }

  showAuthForm(mode) {
    this.authMode = mode;
    this.loginDialog.querySelector('h2').textContent = mode === 'register' ? 'Đăng ký' : 'Đăng nhập';
    this.loginDialog.querySelector('.home-login').hidden = mode !== 'login' || !!this.user;
    this.loginDialog.querySelector('.home-register').hidden = mode !== 'register' || !!this.user;
    this.loginDialog.querySelector('.home-auth__to-register').hidden = mode !== 'login' || !!this.user;
    this.loginDialog.querySelector('.home-auth__to-login').hidden = mode !== 'register' || !!this.user;
    this.loginDialog.querySelector('.home-auth__forgot').hidden = mode !== 'login' || !!this.user;
    this.loginDialog.querySelector('.home-login__error').hidden = true;
    this.loginDialog.querySelector('.home-register__error').hidden = true;
    this.loginDialog.querySelector('.home-register__forgot').hidden = true;
    this.loginDialog.querySelectorAll('.home-register [aria-invalid]').forEach((input) => {
      input.setCustomValidity(''); input.removeAttribute('aria-invalid');
    });
  }

  showEmailDialog({ title, message, mode = null, action = null }) {
    const dialog = this.emailDialog;
    dialog.querySelector('h2').textContent = title;
    dialog.querySelector('.home-email__message').textContent = message;
    dialog.querySelector('.home-email__form').hidden = !mode;
    dialog.querySelector('.home-email__email').hidden = mode !== 'forgot';
    dialog.querySelector('.home-email__password').hidden = mode !== 'reset';
    dialog.querySelector('.home-email__confirm').hidden = mode !== 'reset';
    dialog.querySelector('.home-email__error').hidden = true;
    const submit = dialog.querySelector('[type="submit"]');
    submit.textContent = mode === 'forgot' ? 'Gửi hướng dẫn' : 'Đặt mật khẩu mới';
    dialog.querySelector('[name="email"]').required = mode === 'forgot';
    dialog.querySelectorAll('[name="password"], [name="confirmPassword"]').forEach((input) => { input.required = mode === 'reset'; });
    const actionButton = dialog.querySelector('.home-email__action');
    actionButton.hidden = !action;
    if (action) {
      actionButton.textContent = action.label;
      actionButton.onclick = action.run;
    }
    this.emailMode = mode;
    if (!dialog.open) dialog.showModal();
  }

  openForgot() {
    this.showEmailDialog({ title: 'Quên mật khẩu', message: 'Nhập email để nhận link đặt lại mật khẩu.', mode: 'forgot' });
  }

  async openEmailLink({ kind, token }) {
    if (kind === 'reset') {
      this.resetToken = token;
      this.showEmailDialog({ title: 'Đặt mật khẩu mới', message: 'Nhập mật khẩu mới cho tài khoản của bạn.', mode: 'reset' });
      return;
    }
    this.showEmailDialog({ title: 'Xác thực email', message: 'Đang xác thực email…' });
    const result = await this.api.verifyEmail(token);
    if (!this.emailDialog.open) return;
    if (result.ok) {
      this.showEmailDialog({ title: 'Đã xác thực email', message: 'Email của bạn đã được xác thực.' });
      await this.auth.refresh({ force: true });
    } else {
      this.showEmailDialog({
        title: 'Không xác thực được email',
        message: result.offline ? 'Không kết nối được máy chủ. Hãy thử lại sau.' : result.data?.error || 'Link không hợp lệ hoặc đã hết hạn.',
        action: result.offline ? { label: 'Thử lại', run: () => this.openEmailLink({ kind, token }) }
          : { label: this.auth.user ? 'Gửi lại email xác thực' : 'Đăng nhập để gửi lại', run: () => this.resendVerification() },
      });
    }
  }

  async resendVerification() {
    if (!this.auth.user) { this.emailDialog.close(); this.openLogin(false); return; }
    const result = await this.api.resendVerification();
    this.showEmailDialog({ title: 'Xác thực email', message: result.ok
      ? (result.status === 204 ? 'Email đã được xác thực.' : 'Đã gửi lại email xác thực. Hãy kiểm tra cả mục Spam.')
      : result.offline ? 'Không kết nối được máy chủ. Hãy thử lại sau.' : result.data?.error || 'Không gửi được email.' });
    if (result.status === 204) await this.auth.refresh({ force: true });
  }

  async submitEmailAction(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const button = form.querySelector('[type="submit"]');
    const error = form.querySelector('.home-email__error');
    if (this.emailMode === 'reset' && fields.get('password') !== fields.get('confirmPassword')) {
      error.textContent = 'Mật khẩu nhập lại không khớp.';
      error.hidden = false;
      return;
    }
    button.disabled = true;
    const result = this.emailMode === 'forgot'
      ? await this.api.forgotPassword(fields.get('email'))
      : await this.api.resetPassword({ token: this.resetToken, password: fields.get('password') });
    form.querySelectorAll('[type="password"]').forEach((input) => { input.value = ''; });
    button.disabled = false;
    if (this.emailMode === 'forgot') {
      this.showEmailDialog({ title: 'Kiểm tra email', message: result.offline ? 'Không kết nối được máy chủ. Hãy thử lại sau.'
        : result.status === 429 ? result.data?.error || 'Bạn đã thử quá nhiều lần.'
          : 'Nếu email này có tài khoản, bạn sẽ nhận được thư hướng dẫn trong vài phút.' });
    } else if (result.ok) {
      this.resetToken = null;
      form.reset();
      this.auth.setUser(null);
      this.showEmailDialog({ title: 'Đã đổi mật khẩu', message: 'Mọi thiết bị đã được đăng xuất. Hãy đăng nhập bằng mật khẩu mới.',
        action: { label: 'Đăng nhập', run: () => { this.emailDialog.close(); this.openLogin(false); } } });
    } else {
      error.textContent = result.offline ? 'Không kết nối được máy chủ. Hãy thử lại sau.' : result.data?.error || 'Không đặt lại được mật khẩu.';
      error.hidden = false;
      if (result.data?.code === 'TOKEN_INVALID') {
        this.resetToken = null;
        this.showEmailDialog({ title: 'Link đã hết hạn', message: error.textContent,
          action: { label: 'Gửi lại link đặt mật khẩu', run: () => this.openForgot() } });
      }
    }
  }

  async submitRegister(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const error = form.querySelector('.home-register__error');
    const password = fields.get('password');
    if (password !== fields.get('confirmPassword')) {
      error.textContent = 'Mật khẩu nhập lại không khớp.';
      error.hidden = false;
      return;
    }
    const button = form.querySelector('[type="submit"]');
    button.disabled = true;
    button.textContent = 'Đang tạo tài khoản…';
    const result = await this.auth.register({
      email: fields.get('email'), password, displayName: fields.get('displayName')?.trim() || undefined,
    });
    form.querySelectorAll('[name="password"], [name="confirmPassword"]').forEach((input) => { input.value = ''; });
    button.disabled = false;
    button.textContent = 'Tạo tài khoản';
    if (!result.ok) {
      error.textContent = result.offline ? 'Không kết nối được máy chủ. Vui lòng thử lại sau.'
        : result.busy ? `Máy chủ đang bận. Thử lại sau ${result.retryAfter || 5} giây.`
          : result.data?.error || 'Không tạo được tài khoản. Vui lòng kiểm tra lại thông tin.';
      error.hidden = false;
      if (result.busy) { button.disabled = true; setTimeout(() => { button.disabled = false; }, (result.retryAfter || 5) * 1000); }
      form.querySelector('.home-register__forgot').hidden = result.status !== 409;
      for (const field of result.data?.fields || []) {
        const input = form.elements.namedItem(field.path);
        if (input instanceof HTMLInputElement) {
          input.setCustomValidity(field.message);
          input.setAttribute('aria-invalid', 'true');
        }
      }
      return;
    }
    this.loginDialog.close();
    form.reset();
    this.showEmailDialog({ title: 'Tài khoản đã được tạo', message: `Đã gửi email xác thực tới ${result.data.user.email}. Hãy mở link trong email (xem cả mục Spam).`,
      action: { label: 'Tiếp tục tham quan', run: () => {
        this.emailDialog.close();
        if (this.enterAfterLogin || !this.el.hidden) this.enter(this.pendingSection || 'orbit');
      } } });
  }

  async submitLogin(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('[type="submit"]');
    const error = form.querySelector('.home-login__error');
    button.disabled = true;
    button.textContent = 'Đang đăng nhập…';
    const fields = new FormData(form);
    const result = await this.auth.login({ email: fields.get('email'), password: fields.get('password') });
    form.elements.namedItem('password').value = '';
    button.disabled = false;
    button.textContent = 'Đăng nhập và tham quan';
    if (!result.ok) {
      error.textContent = result.offline ? 'Không kết nối được máy chủ. Bạn vẫn có thể tham quan với tư cách khách.'
        : result.busy ? `Máy chủ đang bận. Thử lại sau ${result.retryAfter || 5} giây.`
          : result.data?.error || 'Đăng nhập không thành công. Vui lòng kiểm tra lại thông tin.';
      error.hidden = false;
      if (result.busy) { button.disabled = true; setTimeout(() => { button.disabled = false; }, (result.retryAfter || 5) * 1000); }
      return;
    }
    this.loginDialog.close();
    form.reset();
    if (this.enterAfterLogin || !this.el.hidden) this.enter(this.pendingSection || 'orbit');
  }

  async logout() {
    const result = await this.auth.logout();
    if (!result.ok) return;
    this.loginDialog.close();
  }

  async enter(section) {
    if (this.entering) return;
    this.entering = true;
    try { await this.onEnter(section, () => { this.el.hidden = true; }); }
    catch (error) {
      this.showHome();
      console.error('Không mở được cảnh tham quan:', error);
    }
    finally { this.entering = false; }
  }
}
