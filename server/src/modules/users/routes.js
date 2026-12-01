// TẦNG HTTP: /api/users/me – hồ sơ, đổi mật khẩu, xóa tài khoản. Mọi đường dẫn cần đăng nhập.
import { Router } from 'express';
import { requireAuth } from '../../middleware/requireAuth.js';
import { establishSession, endSession, endAllSessions } from '../../middleware/session.js';
import { toPublicUser } from '../../shared/users.js';
import { updateMeBody, changePasswordBody, deleteMeBody } from './schemas.js';
import * as svc from './service.js';

export function userRoutes({ redis, limiters }) {
  const r = Router();
  r.use(requireAuth);

  r.patch('/me', async (req, res) => {
    const user = await svc.updateProfile(req.user, updateMeBody.parse(req.body ?? {}));
    res.json({ user: toPublicUser(user) });
  });

  r.post('/me/password', limiters.passwordChange, async (req, res) => {
    await svc.changePassword(req.user, changePasswordBody.parse(req.body ?? {}));
    await endAllSessions(redis, req.user.id, req.sessionID);   // thiết bị khác phải đăng nhập lại
    await establishSession(req, redis, req.user);               // thiết bị này: giữ đăng nhập nhưng đổi sang session id mới
    res.status(204).end();
  });

  r.delete('/me', limiters.deleteAccount, async (req, res) => {
    await svc.deleteAccount(req.user, deleteMeBody.parse(req.body ?? {}));
    await endAllSessions(redis, req.user.id);
    await endSession(req, res, redis);                          // hủy cả session trong request → không gửi lại cookie cũ
    res.status(204).end();
  });

  return r;
}
