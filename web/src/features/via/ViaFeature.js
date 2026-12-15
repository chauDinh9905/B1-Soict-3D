import * as THREE from 'three';
import { addFunc } from '../../ui/components/FuncBar.js';
import { Anchor3D, createPin } from '../../ui/components/Anchor3D.js';
import { ViaPanel } from './ViaPanel.js';
import './via.css';

const BOARD_ROOM = 'giangduong';            // phòng có bảng: ghim gắn lên bảng, chỉ hiện khi camera ở trong phòng
const BOARD_MATERIAL = 'B1_AudBoard';       // vật liệu bảng trong blender/buildings/b1/b1/auditorium.py
/**
 * GET /luck/* có Cache-Control + stale-while-revalidate (tối đa 60 + 120 giây): vừa ghi xong mà tải lại thì
 * trình duyệt trả bản CŨ. Vì vậy sau khi ghi, dùng số tự cập nhật từ response của lệnh ghi trong khoảng này.
 */
const LOCAL_MS = 180_000;

/**
 * Xin vía qua môn (docs/API.md – /luck): danh sách môn, xin vía, cho vía, lượt xin của tôi; ghim trên bảng giảng đường.
 * Nghe: 'auth:changed', 'interior:loaded', 'ui:panel' (đóng khi bảng khác mở), 'home:openVia' (nút Xin vía ở trang chủ).
 * Phát: 'ui:panel' {id:'via'}, 'auth:open' (xin mở form đăng nhập).
 * Lớp này giữ dữ liệu và gọi API; ViaPanel chỉ vẽ.
 */
export class ViaFeature {
  init(ctx) {
    this.ctx = ctx;
    this.user = null;
    this.presets = { wish: [], gift: [] };
    this.courses = [];
    this.mine = [];
    this.details = new Map();               // mã môn -> { course, wishes, gifts, localUntil }
    this.given = new Set();                 // lượt xin đã cho vía trong phiên này (mỗi lượt một lần; cho cả môn thì không giới hạn)
    this.searchSeq = 0;

    this.anchors = new Anchor3D(ctx.engine.camera, ctx.uiRoot);
    this.panel = new ViaPanel(ctx.uiRoot, this);
    this.btn = addFunc(ctx.uiRoot, { icon: 'luck', label: 'Xin vía', order: 20, onClick: () => this.toggle() });
    this.off = [
      ctx.bus.on('auth:changed', (u) => {
        this.user = u;
        this.given.clear();
        this.loadMine();
      }),
      ctx.bus.on('interior:loaded', ({ building, id }) => {
        if (id === BOARD_ROOM) this.addBoardPin(building);
      }),
      ctx.bus.on('area:unloaded', ({ id }) => {
        if (id === BOARD_ROOM) { this.pin?.remove(); this.pin = null; }
      }),
      ctx.bus.on('home:openVia', () => this.open()),
      ctx.bus.on('ui:panel', ({ id }) => {
        if (id !== 'via' && this.panel.isOpen) this.panel.close();
      }),
    ];
  }

  toggle() {
    if (this.panel.isOpen) this.panel.close();
    else this.open();
  }

  open() {
    const building = this.ctx.world.buildings.keys().next().value;
    if (building) this.ctx.bus.emit('area:need', { buildingId: building, id: BOARD_ROOM });
    this.ctx.bus.emit('ui:panel', { id: 'via' });
    this.btn.setActive(true);
    this.panel.open();
    this.load();
  }

  // ---- giao cho ViaPanel (host) ----
  get api() { return this.ctx.api; }
  onClose() { this.btn.setActive(false); }
  requestLogin() { this.ctx.bus.emit('auth:open'); }
  myWish(code) { return this.mine.find((w) => w.courseCode === code && !w.expired); }
  isMine(wish) { return this.mine.some((w) => w.id === wish.id); }

  /** Tải câu mẫu (một lần) và danh sách môn. Gọi khi mở bảng hoặc bấm Thử lại. */
  async load() {
    if (!this.presets.wish.length) {
      const p = await this.api.luckPresets();
      if (p.ok) this.presets = p.data;
    }
    await this.search(this.panel.query);
  }

  async search(q) {
    const seq = ++this.searchSeq;
    const res = await this.api.luckCourses({ q, limit: 30 });
    if (seq !== this.searchSeq) return;                    // người dùng đã gõ tiếp: bỏ kết quả cũ
    if (res.ok) this.courses = res.data.items.map((c) => this.local(c.code)?.course ?? c);
    this.panel.setList(res);
  }

  async loadMine() {
    const user = this.user;
    const res = user ? await this.api.myLuck() : null;
    if (user !== this.user) return;                        // đăng xuất / đổi tài khoản trong lúc chờ
    this.mine = res?.ok ? res.data.wishes : [];
    this.panel.refresh();
  }

  /** Bản vừa tự cập nhật của một môn (còn mới hơn cache trình duyệt), hoặc null. */
  local(code) {
    const d = this.details.get(code);
    return d && d.localUntil > Date.now() ? d : null;
  }

  async loadCourse(code) {
    if (this.local(code)) return { ok: true };
    const res = await this.api.luckCourse(code);
    if (res.ok && !this.local(code)) this.details.set(code, { ...res.data, localUntil: 0 });
    return res;
  }

  /** Ghi nhận thay đổi của chính mình vào bản đang hiện, và vào dòng của môn đó trong danh sách. */
  touch(code, change) {
    const d = this.details.get(code);
    if (!d) return;
    change(d);
    d.localUntil = Date.now() + LOCAL_MS;
    this.courses = this.courses.map((c) => (c.code === code ? d.course : c));
  }

  async wish(body) {
    const res = await this.api.createWish(body);
    if (!res.ok) return res;
    const { wish } = res.data;
    this.touch(body.courseCode, (d) => {
      d.course.wishCount += 1;
      d.wishes.unshift(wish);
    });
    this.mine.unshift({ ...wish, courseName: this.details.get(body.courseCode)?.course.name, hidden: false, expired: false });
    return res;
  }

  async unwish(wish) {
    const res = await this.api.deleteWish(wish.id);
    if (!res.ok && res.status !== 404) return res;         // 404: đã bị xóa từ trước, coi như xong
    if (res.ok) {
      this.touch(wish.courseCode, (d) => {
        d.course.wishCount = Math.max(0, d.course.wishCount - 1);
        d.wishes = d.wishes.filter((w) => w.id !== wish.id);
      });
    }
    this.mine = this.mine.filter((w) => w.id !== wish.id);
    return { ok: true };
  }

  /** Cho vía: số nhảy ngay (onChange), server từ chối thì trả lại như cũ. wish = null: cho cả môn. */
  async gift(body, wish, onChange) {
    const code = body.courseCode;
    if (wish && this.given.has(wish.id)) return { ok: false, status: 409, data: { error: 'Bạn đã cho vía rồi.' } };
    const update = (change) => this.touch(code, (d) => change(d, d.wishes.find((w) => w.id === wish?.id)));
    const add = (n) => update((d, w) => {
      d.course.luckCount += n;
      if (w) w.luckReceived += n;
    });
    if (wish) this.given.add(wish.id);
    add(1);
    onChange();
    const res = await this.api.createGift(body);
    if (res.ok) {
      const { gift, luckCount, luckReceived } = res.data;
      update((d, w) => {
        d.course.luckCount = luckCount;
        if (w) w.luckReceived = luckReceived;
        d.gifts.unshift(gift);
      });
    } else {
      add(-1);
      if (wish && res.data?.code !== 'ALREADY_GIVEN') this.given.delete(wish.id);   // đã cho từ phiên trước thì nút vẫn tắt
    }
    onChange();
    return res;
  }

  // ---- ghim trên bảng giảng đường ----
  addBoardPin(building) {
    const root = building.interiors[BOARD_ROOM]?.root;
    if (!root || this.pin) return;
    building.root.updateWorldMatrix(true, true);
    const board = new THREE.Box3();
    root.traverse((o) => { if (o.isMesh && o.material?.name === BOARD_MATERIAL) board.expandByObject(o); });
    if (board.isEmpty()) {
      console.warn(`[via] không thấy vật liệu ${BOARD_MATERIAL}, bỏ ghim trên bảng`);
      return;
    }
    const room = new THREE.Box3().setFromObject(root);
    const p = board.getCenter(new THREE.Vector3());
    p.y = board.max.y;
    const cam = this.ctx.engine.camera;
    this.pin = this.anchors.add({
      el: createPin({ label: 'Bảng xin vía', onClick: () => this.open() }),
      position: building.root.worldToLocal(p).toArray(),
      object: building.root,
      visible: () => room.containsPoint(cam.position),
    });
  }

  update() { this.anchors.update(); }

  dispose() {
    this.off.forEach((f) => f());
    this.panel.dispose();
    this.anchors.dispose();
    this.btn.remove();
  }
}
