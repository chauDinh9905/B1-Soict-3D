-- Tính năng 8 – Đồ thất lạc B1. Tin tự hết hạn sau 14 ngày (gia hạn một lần), job dọn dữ liệu xóa tin cũ.
CREATE TABLE lost_items (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  building_id  text NOT NULL REFERENCES buildings(id),          -- KHÔNG cascade: seed không bao giờ được xóa tin
  interior_id  text,                                  -- 'sanh', 'giangduong'… hoặc NULL = vỏ ngoài / sân
  kind         text NOT NULL CHECK (kind IN ('lost', 'found')),
  category     text NOT NULL,                         -- danh sách ở lostfound/schemas.js
  title        text NOT NULL,
  description  text,
  x real NOT NULL, y real NOT NULL, z real NOT NULL,
  happened_on  date NOT NULL,
  status       text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved', 'hidden')),
  show_name    boolean NOT NULL DEFAULT true,
  extended     boolean NOT NULL DEFAULT false,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  resolved_at  timestamptz,
  expires_at   timestamptz NOT NULL DEFAULT now() + interval '14 days'
);
CREATE INDEX lost_items_public_idx ON lost_items (building_id, created_at DESC) WHERE status = 'open';
CREATE INDEX lost_items_user_idx ON lost_items (user_id, created_at DESC);
CREATE INDEX lost_items_expires_idx ON lost_items (expires_at);

CREATE TABLE lost_item_contacts (                     -- mỗi người liên hệ một tin một lần
  item_id    uuid NOT NULL REFERENCES lost_items(id) ON DELETE CASCADE,
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (item_id, user_id)
);
