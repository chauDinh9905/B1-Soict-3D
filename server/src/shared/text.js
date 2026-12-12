// Chuẩn hóa và kiểm tra văn bản do người dùng gõ (UGC): đồ thất lạc, lời chúc, lời nhắn…
// Luật chung (docs/decisions/007-kiem-duyet-noi-dung-nguoi-dung.md):
//  - Unicode NFC, bỏ ký tự điều khiển và ký tự vô hình, gộp khoảng trắng.
//  - KHÔNG cho chứa link / tên miền (chặn phần lớn spam, lừa đảo).
//  - KHÔNG cho chứa dãy số dài (số điện thoại, CCCD) – dữ liệu cá nhân (Nghị định 13/2023/NĐ-CP).
//  - Không chứa từ trong src/config/banned-words.json (so khớp nguyên từ).
// Hiển thị: frontend CHỈ dùng textContent – backend lưu văn bản thuần, không lọc HTML.
import { readFileSync } from 'node:fs';
import { z } from 'zod';

const BANNED = JSON.parse(readFileSync(new URL('../config/banned-words.json', import.meta.url), 'utf8'))
  .words.map((w) => w.normalize('NFC').toLowerCase());

// Ký tự vô hình hay dùng để lách bộ lọc: zero-width, điều hướng chữ (bidi), soft hyphen, BOM…
const INVISIBLE = /[\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\u3164\uFE00-\uFE0F\uFEFF\uFFA0]/gu;
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/gu;

/** Chuẩn hóa: NFC, bỏ ký tự vô hình / điều khiển, gộp khoảng trắng; allowNewline giữ tối đa 1 dòng trống. */
export function normalizeText(value, { allowNewline = false } = {}) {
  let s = String(value ?? '').normalize('NFC').replace(INVISIBLE, '').replace(/\r\n?/g, '\n').replace(CONTROL, '');
  if (allowNewline) {
    s = s.split('\n').map((line) => line.replace(/[^\S\n]+/g, ' ').trim()).join('\n').replace(/\n{3,}/g, '\n\n');
  } else {
    s = s.replace(/\s+/g, ' ');
  }
  return s.trim();
}

// Chữ cái đơn bị chèn ký tự ngăn cách ("đ.m", "h t t p", "v-c-l") → nối lại để so khớp.
const SPACED_LETTERS = /(?<![\p{L}\p{N}])\p{L}(?:[\s.\-_*+'"~]+\p{L}(?![\p{L}\p{N}]))+/gu;
const squeeze = (s) => s.replace(SPACED_LETTERS, (m) => m.replace(/[^\p{L}]/gu, ''));

const TLD = 'com|net|org|vn|edu|gov|io|me|co|xyz|info|biz|ly|gg|link|site|online|top|app|dev|shop|store|club|live|tk|ml|ga|cf|cc|tv|ru|cn';
const LINK_PATTERNS = [
  /h\s*t\s*t\s*p\s*s?\s*[:：]/iu,                                     // http: / https: kể cả có dấu cách
  /\bw\s*w\s*w\s*[.。]/iu,                                            // www.
  new RegExp(`[\\p{L}\\p{N}-]{2,}\\s*(?:[.。]|\\(\\s*\\.\\s*\\)|\\[\\s*\\.\\s*\\]|\\s(?:chấm|cham|dot)\\s)\\s*(?:${TLD})(?![\\p{L}\\p{N}])`, 'iu'),
  /(?<![\p{L}\p{N}])(?:t\.me|zalo\.me|bit\.ly|fb\.com|m\.me)\b/iu,
];
export const hasLink = (s) => LINK_PATTERNS.some((re) => re.test(s));

// Từ 9 chữ số trở lên, cho phép xen dấu cách / chấm / gạch (0912 345 678, 0912.345.678). MSSV 8 số không bị chặn.
export const hasLongNumber = (s) => /(?:\d[\s.\-]?){8,}\d/u.test(s);

/** Từ cấm đầu tiên tìm thấy (so khớp nguyên từ), hoặc null. */
export function findBanned(s) {
  const forms = new Set([s.toLowerCase(), squeeze(s.toLowerCase())]);
  for (const text of forms) {
    for (const w of BANNED) {
      const re = new RegExp(`(?<![\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+')}(?![\\p{L}\\p{N}])`, 'iu');
      if (re.test(text)) return w;
    }
  }
  return null;
}

/** Mã lỗi đặt vào issue của zod → errorHandler trả 422 thay vì 400 (xem middleware/errorHandler.js). */
export const CONTENT_REJECTED = 'CONTENT_REJECTED';

/**
 * Schema zod cho một trường văn bản UGC.
 *   ugcText({ min: 3, max: 80 })                    bắt buộc
 *   ugcText({ max: 500, optional: true })           bỏ trống → null
 * Độ dài tính theo ký tự Unicode (code point), SAU khi chuẩn hóa.
 * policyCode cho phép tên hiển thị trả 422 cả khi có link/số dài; mặc định giữ lỗi 400 của UGC hiện có.
 */
export function ugcText({ min = 1, max, allowNewline = false, optional = false, label = 'Nội dung', policyCode }) {
  const base = z.string({ message: `${label} phải là chữ` }).transform((v) => normalizeText(v, { allowNewline }));
  const checked = base.superRefine((s, ctx) => {
    const len = [...s].length;
    if (optional && len === 0) return;
    if (len < min) ctx.addIssue({ code: 'custom', message: `${label} cần ít nhất ${min} ký tự` });
    else if (len > max) ctx.addIssue({ code: 'custom', message: `${label} tối đa ${max} ký tự` });
    else if (hasLink(s)) ctx.addIssue({ code: 'custom', message: `${label} không được chứa link hay tên miền`, params: { code: policyCode } });
    else if (hasLongNumber(s)) ctx.addIssue({ code: 'custom', message: `${label} không được chứa số điện thoại, số CCCD hay dãy số dài`, params: { code: policyCode } });
    else if (findBanned(s)) ctx.addIssue({ code: 'custom', message: `${label} có từ ngữ không phù hợp`, params: { code: CONTENT_REJECTED } });
  });
  return optional
    ? checked.nullish().transform((v) => (v ? v : null))
    : checked;
}
