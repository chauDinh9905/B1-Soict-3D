-- Báo cáo vi phạm DÙNG CHUNG cho mọi nội dung do người dùng tạo (docs/decisions/007).
-- target_id KHÔNG có khóa ngoại vì trỏ tới nhiều bảng; module reports kiểm tra nội dung có tồn tại.
-- Thêm loại nội dung mới: thêm giá trị vào CHECK của target_type (migration mới) + đăng ký trong reports/targets.js.
CREATE TABLE reports (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  target_type text NOT NULL CHECK (target_type IN ('lost_item', 'luck_wish', 'luck_gift')),
  target_id   uuid NOT NULL,
  reporter_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason      text NOT NULL CHECK (reason IN ('spam', 'xuc_pham', 'thong_tin_ca_nhan', 'lua_dao', 'khac')),
  note        text,
  status      text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'dismissed', 'actioned')),
  resolved_by uuid REFERENCES users(id) ON DELETE SET NULL,
  resolved_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (target_type, target_id, reporter_id)       -- mỗi người báo cáo một nội dung một lần
);
CREATE INDEX reports_open_idx ON reports (status, created_at);
CREATE INDEX reports_target_idx ON reports (target_type, target_id);
