-- Bỏ chữ nháp "TODO (nhóm nội dung)" đã seed vào CSDL trước đây (seed không ghi đè nội dung có sẵn).
-- Chỉ sửa khi vẫn còn đúng chữ nháp, không đụng nội dung quản trị viên đã viết lại. Khớp với web/public/data/*.json.
UPDATE study_spots SET description = 'Góc sảnh tầng 1, nhìn ra cửa chính.'
  WHERE id = 'b1-sanh' AND description = 'Góc sảnh tầng 1, nhìn ra cửa chính. TODO (nhóm nội dung): kiểm tra lại mô tả.';
UPDATE buildings SET description = 'Nhà B1, Đại học Bách khoa Hà Nội: nơi đặt Văn phòng Trường Công nghệ Thông tin và Truyền thông (phòng 505) và bộ phận phụ trách thực tập doanh nghiệp thuộc Trung tâm Innovation (phòng 407B).'
  WHERE id = 'b1' AND description LIKE 'TODO (nhóm nội dung)%';
