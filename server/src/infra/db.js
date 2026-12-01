import pg from 'pg';
import { config } from '../config.js';
import { logger } from './logger.js';

// Một pool cho cả tiến trình. Tổng kết nối tới Postgres = số bản sao × PG_POOL_MAX → giữ nhỏ.
// Có timeout ở mọi chỗ: CSDL chậm / đang "ngủ" (gói miễn phí) thì request lỗi rõ ràng, không treo mãi.
export const pool = new pg.Pool({
  connectionString: config.DATABASE_URL,
  max: config.PG_POOL_MAX,
  connectionTimeoutMillis: 5_000,         // không lấy được kết nối trong 5 giây → lỗi
  idleTimeoutMillis: 30_000,
  query_timeout: 15_000,                  // phía client: bỏ chờ sau 15 giây
  ...(config.PG_STATEMENT_TIMEOUT_MS > 0 && { statement_timeout: config.PG_STATEMENT_TIMEOUT_MS }), // phía Postgres: hủy câu lệnh
  application_name: 'b1-api',
});

pool.on('error', (err) => logger.error({ err }, '[db] lỗi kết nối nhàn rỗi'));

export const query = (text, params) => pool.query(text, params);

/** Chạy fn(client) trong một transaction; lỗi thì ROLLBACK và ném lại lỗi. */
export async function tx(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
