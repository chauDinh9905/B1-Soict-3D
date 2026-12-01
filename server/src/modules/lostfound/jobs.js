// Việc nền của module lostfound (worker outbox gọi). Đọc lại dữ liệu lúc gửi: tin đã đóng / đã xóa thì bỏ qua.
import * as repo from './repository.js';
import * as emails from './emails.js';

const findUser = async (c, id) => (await c.query('SELECT id, email, display_name FROM users WHERE id = $1', [id])).rows[0] ?? null;

export function lostfoundJobs({ sendMail }) {
  return {
    async 'lostfound.contact'({ userId, ownerId, itemId, message, shareEmail }, client) {
      const item = await repo.find(itemId, client);
      if (!item || item.status !== 'open' || item.user_id !== ownerId) return;
      const [owner, sender] = await Promise.all([findUser(client, ownerId), findUser(client, userId)]);
      if (!owner || !sender) return;
      await sendMail(emails.contactMessage({ owner, sender, item, message, shareEmail }));
    },
  };
}
