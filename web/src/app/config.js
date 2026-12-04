// Hằng số dùng chung toàn app. Đổi ở đây, không rải số "ma" trong code.
export const CONFIG = {
  // Gốc tọa độ của CẢ khuôn viên. Tạm đặt = tâm B1 để khớp model Blender hiện tại.
  // Khi mở rộng: chọn 1 điểm giữa trường, chốt lại, không đổi nữa.
  CAMPUS_ORIGIN: { lat: 21.004556536, lon: 105.846622104 },
  // Backend (server/). Luôn gọi '/api' CÙNG tên miền với trang: khi dev, Vite chuyển /api sang localhost:3000
  // (vite.config.js); khi deploy, web/vercel.json chuyển /api sang host backend. KHÔNG đặt VITE_API_URL trỏ sang
  // tên miền backend: cookie phiên sẽ thành cookie bên thứ ba (trình duyệt chặn) và backend không bật CORS.
  API_URL: import.meta.env.VITE_API_URL ?? '/api',
  // Vercel không proxy WebSocket: production đặt wss://<backend>/ws. Dev đi qua Vite.
  WS_URL: import.meta.env.VITE_WS_URL || (import.meta.env.DEV ? '/ws' : ''),
  // Dữ liệu tĩnh dự phòng khi backend chưa chạy / chưa deploy
  STATIC_DATA_URL: 'data',
  // Vị trí đầu lấy gần Cam_Ref trong Blender (x=-36, y_bắc=62 -> z=-62)
  CAMERA: { fov: 55, near: 0.1, far: 3000, start: [-36, 20, -62], target: [0, 10, 0] },
  WALK: { eyeHeight: 1.65, speed: 1.7, runSpeed: 3.2 },
  DEBUG: new URLSearchParams(location.search).has('debug'), // thêm ?debug vào URL
};
