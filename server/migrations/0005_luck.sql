-- Tính năng 29 – Xin vía qua môn. Số đếm cập nhật trong CÙNG transaction với lượt ghi (không COUNT(*) khi đọc).
CREATE TABLE courses (
  code        text PRIMARY KEY,                       -- mã học phần, vd. 'IT3100'
  name        text NOT NULL,
  name_en     text,
  credits     smallint CHECK (credits BETWEEN 0 AND 10),
  unit        text,                                   -- đơn vị quản lý: 'SoICT', 'Viện Toán'…
  enabled     boolean NOT NULL DEFAULT true,
  sort_order  integer NOT NULL DEFAULT 0,
  wish_count  integer NOT NULL DEFAULT 0 CHECK (wish_count >= 0),   -- số lượt xin còn hạn
  luck_count  integer NOT NULL DEFAULT 0 CHECK (luck_count >= 0)    -- tổng vía đã cho (lịch sử, không trừ)
);
CREATE INDEX courses_popular_idx ON courses (wish_count DESC, code) WHERE enabled;

CREATE TABLE luck_wishes (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  course_code    text NOT NULL REFERENCES courses(code),
  exam_date      date,
  preset_id      smallint,                            -- câu mẫu (luck/presets.js), hoặc NULL nếu tự viết
  message        text,                                -- tự viết, tối đa 140 ký tự
  show_name      boolean NOT NULL DEFAULT true,
  status         text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'hidden')),
  luck_received  integer NOT NULL DEFAULT 0 CHECK (luck_received >= 0),
  created_at     timestamptz NOT NULL DEFAULT now(),
  expires_at     timestamptz NOT NULL,
  UNIQUE (user_id, course_code),                      -- mỗi người xin mỗi môn một lần
  CHECK ((preset_id IS NULL) <> (message IS NULL))    -- chọn câu mẫu HOẶC tự viết
);
CREATE INDEX luck_wishes_course_idx ON luck_wishes (course_code, created_at DESC);
CREATE INDEX luck_wishes_expires_idx ON luck_wishes (expires_at);

CREATE TABLE luck_gifts (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  giver_id    uuid REFERENCES users(id) ON DELETE SET NULL,      -- xóa tài khoản: giữ lượt vía, mất tên
  course_code text NOT NULL REFERENCES courses(code),
  wish_id     uuid REFERENCES luck_wishes(id) ON DELETE CASCADE, -- NULL = cho cả môn
  preset_id   smallint,
  message     text,
  show_name   boolean NOT NULL DEFAULT true,
  status      text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'hidden')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  CHECK ((preset_id IS NULL) <> (message IS NULL))
);
CREATE UNIQUE INDEX luck_gifts_once_idx ON luck_gifts (giver_id, wish_id) WHERE wish_id IS NOT NULL;
CREATE INDEX luck_gifts_course_idx ON luck_gifts (course_code, created_at DESC);
CREATE INDEX luck_gifts_giver_idx ON luck_gifts (giver_id, created_at);
