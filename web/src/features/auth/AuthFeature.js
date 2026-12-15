/** Cầu nối từ AuthSession dùng chung sang EventBus của cảnh 3D. */
export class AuthFeature {
  init(ctx) {
    this.ctx = ctx;
    this.off = [ctx.auth.onChange((user) => ctx.bus.emit('auth:changed', user))];
  }
  dispose() { this.off.forEach((f) => f()); }
}
