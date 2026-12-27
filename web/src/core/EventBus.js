/**
 * Bảng tin chung: feature A "emit", feature B "on" – hai bên không cần biết nhau.
 * Danh sách sự kiện đang dùng (cập nhật khi thêm):
 *   load:progress {loaded,total}   load:done
 *   world:ready  world            building:loaded  building
 *   interior:loaded {building,id,def}   (phòng dựng riêng, vd. sảnh – nạp ở nền sau building:loaded)
 *   area:need {buildingId,id}  area:loading|area:loaded|area:failed|area:unloaded {buildingId,id,...}
 *   area:groupReady {buildingId,ids}  (mọi khối cùng loadGroup đã có collider)
 *   poi:click   {...poi, buildingId, worldPosition}   (HotspotFeature phát, InfoPanelFeature nghe)
 *   camera:flyTo {position,target}
 *   nav:mode    'orbit'|'walk'     nav:modeChanged  'orbit'|'walk'  (đã đổi xong)
 *   nav:noclip  boolean            walk:state {active}
 *   walk:view   'first'|'third'     walk:viewChanged 'first'|'third'
 *   walk:runSpeed number            tốc độ chạy khi giữ Shift (m/s)
 *   walk:wave                      người chơi muốn vẫy tay (nút trong bảng xem model)   walk:waved  vừa bắt đầu vẫy
 *   walk:locate (reply)            hỏi chỗ người chơi đứng: NavigationFeature gọi reply(eyePosition, feetY, { facing, motion })
 *                                  motion: 'Idle'|'Walk'|'Run'|'Wave'
 *   people:list (reply)            hỏi người thật đang đi dạo: PeopleFeature gọi reply([{ id, name, x, z }]) (toạ độ thế giới, không có mình)
 *   crowd:near {x,y,z,range,reply}  hỏi bot đứng gần: CrowdFeature gọi reply([{x,z,gap}]) để người chơi không đi xuyên qua
 *   auth:changed user|null         (đăng nhập / đăng xuất)
 *   auth:open                      (feature khác xin mở form đăng nhập; AuthFeature nghe)
 *   rt:status 'connected'|'disconnected'  (trạng thái websocket)
 *   auth:open                     (mở bảng tài khoản; feature cần đăng nhập/xác thực phát sự kiện này)
 *   realtime:status {state}        ('idle'|'connecting'|'ready'|'polling')
 *   realtime:event {channel,events,source}  (source: 'ws'|'poll'; Study, Luck, LostItems, People dùng chung ctx.realtime)
 *   realtime:error {code}          (server từ chối đăng ký kênh)
 *   api:offline                    (backend không phản hồi, đang dùng dữ liệu tĩnh)
 *   home:openLost  home:openVia  home:openStudy   (trang chủ: vừa vào cảnh từ nút Thất lạc / Xin vía / Cùng học, feature tự mở bảng)
 *   theme:changed 'light'|'dark'  (App.setTheme vừa đổi màu trời/đèn; bản đồ nhỏ chụp lại ảnh nền)
 *   feedback:open {poiId,title}    (mở form góp ý về một điểm; InfoPanelFeature phát, FeedbackFeature nghe)
 *   ui:panel {id}                  (một feature vừa mở bảng `.ui-panel`; feature khác nghe và tự đóng bảng của mình)
 */
export class EventBus {
  constructor() { this.map = new Map(); }
  on(name, fn) {
    if (!this.map.has(name)) this.map.set(name, new Set());
    this.map.get(name).add(fn);
    return () => this.map.get(name).delete(fn); // gọi hàm trả về để hủy đăng ký
  }
  emit(name, payload) { this.map.get(name)?.forEach((fn) => fn(payload)); }
}
