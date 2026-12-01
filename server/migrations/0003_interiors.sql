-- Phòng dựng thành model riêng (sảnh, giảng đường…): [{ id, name, model, entry }].
-- Hình dạng giống trường "interiors" trong web/public/data/buildings/<id>.json.
ALTER TABLE buildings ADD COLUMN interiors jsonb NOT NULL DEFAULT '[]';
