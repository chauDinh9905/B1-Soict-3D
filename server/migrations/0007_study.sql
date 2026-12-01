-- Tính năng 26 – Study with me. Góc học là NỘI DUNG (seed từ web/public/data/study/<tòa nhà>.json).
-- Số người đang học nằm trên Redis (study/live.js), KHÔNG ghi Postgres. Bảng study_sessions chỉ cho người đã đăng nhập.
CREATE TABLE study_spots (
  id            text PRIMARY KEY,                   -- 'sanh-ban-da', 'gd-hang-cuoi'…
  building_id   text NOT NULL REFERENCES buildings(id),
  interior_id   text,
  name          text NOT NULL,
  description   text,
  view          text,                               -- tên camera Cam_* trong glb, hoặc NULL
  position      jsonb,                              -- [x,y,z] khi không có camera
  target        jsonb,
  default_sound text,
  enabled       boolean NOT NULL DEFAULT true,
  sort_order    integer NOT NULL DEFAULT 0
);

CREATE TABLE study_sessions (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  spot_id         text NOT NULL REFERENCES study_spots(id),     -- góc học bị bỏ thì TẮT (enabled), không xóa
  planned_minutes smallint NOT NULL CHECK (planned_minutes BETWEEN 5 AND 90),
  started_at      timestamptz NOT NULL DEFAULT now(),
  ended_at        timestamptz,
  minutes         smallint CHECK (minutes BETWEEN 0 AND 95)   -- server tự tính, không tin số client gửi
);
CREATE INDEX study_sessions_user_idx ON study_sessions (user_id, started_at DESC);
CREATE INDEX study_sessions_open_idx ON study_sessions (started_at) WHERE ended_at IS NULL;
