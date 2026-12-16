// Kịch bản tour tự động: lần lượt các camera Cam_* xuất từ Blender, kèm chú thích.
// `area` = khối bên trong cần nạp trước (id trong manifest / data.interiors). Camera không có thì bỏ qua điểm đó.
// Sửa chú thích ở đây; chữ chỉ tả những gì nhìn thấy trong cảnh, chưa nêu số liệu cần kiểm chứng.
export const TOUR_STOPS = [
  { cam: 'Cam_Aerial', title: 'Toàn cảnh nhà B1',
    text: 'Nhà B1 nhìn từ trên cao: các cánh nhà, sảnh cong ở mặt trước và tháp thang tròn.' },
  { cam: 'Cam_Ref', title: 'Mặt chính',
    text: 'Mặt trước của tòa nhà. Góc nhìn này được dựng theo ảnh chụp thực tế để đối chiếu mô hình.' },
  { cam: 'Cam_Porch', title: 'Mái đón xe',
    text: 'Lối vào chính có mái đón xe, che mưa nắng cho người ra vào sảnh.' },
  { cam: 'Cam_Lobby', title: 'Vành sảnh',
    text: 'Khối sảnh cong nối các cánh nhà. Đi thẳng vào trong là sảnh tầng 1.' },
  { cam: 'Cam_SanhEntry', area: 'sanh', title: 'Sảnh tầng 1',
    text: 'Cửa vào sảnh. Bên trong có quầy lễ tân và các cụm thang máy lên tầng trên.' },
  { cam: 'Cam_SanhLifts34', area: 'sanh', title: 'Thang máy và cầu thang',
    text: 'Cụm thang máy 3–4 và cầu thang bộ lên tầng 2.' },
  { cam: 'Cam_LopHoc2Corr', area: 'lophoc', title: 'Hành lang tầng 2',
    text: 'Hành lang tầng 2 dẫn tới các phòng học.' },
  { cam: 'Cam_AudRear', area: 'giangduong', title: 'Giảng đường',
    text: 'Giảng đường nhìn từ cuối phòng về phía sân khấu và bảng.' },
];

/** Vị trí điểm kế tiếp (theo `step` = +1 / −1) có camera dùng được, hoặc -1 nếu hết. */
export function nextStop(stops, from, step, usable) {
  for (let i = from + step; i >= 0 && i < stops.length; i += step) {
    if (usable(stops[i])) return i;
  }
  return -1;
}
