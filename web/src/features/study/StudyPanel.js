import { h } from '../../ui/dom.js';
import { icon } from '../../ui/icons.js';
import { SOUNDS } from './ambient.js';
import { clock } from './StudyFeature.js';

const LENGTHS = [25, 50, 90];             // phút; backend nhận 5–90
const num = (n) => n.toLocaleString('vi-VN');

function explain(res) {
  if (res.offline) return 'Không kết nối được máy chủ. Thử lại sau ít phút.';
  if (res.status === 429) return res.data?.error ?? 'Bạn thử quá nhiều lần, chờ một lúc rồi thử lại.';
  return res.data?.fields?.[0]?.message ?? res.data?.error ?? `Có lỗi xảy ra (mã ${res.status}).`;
}

/** "1 giờ 5 phút", "25 phút" */
function duration(min) {
  if (min < 60) return `${num(min)} phút`;
  const m = min % 60;
  return `${Math.floor(min / 60)} giờ${m ? ` ${m} phút` : ''}`;
}

/**
 * Bảng "Cùng học": danh sách góc học → chọn thời lượng, âm thanh → đồng hồ → xong / nghỉ. Chỉ lo giao diện.
 * host (StudyFeature): { user, spots, spotsRes, stats, session, sound, lastResult, count(id), loadSpots(), fly(spot), view(spot),
 *                        begin(spot, minutes), finish(early), takeBreak(), endBreak(), setSound(kind), requestLogin(), onClose() }
 */
export class StudyPanel {
  constructor(parent, host) {
    this.host = host;
    this.spot = null;                        // góc đang chọn (màn chọn thời lượng)
    this.minutes = LENGTHS[0];

    const close = h('button', { type: 'button', class: 'ui-round ui-panel__close', 'aria-label': 'Đóng', onClick: () => this.close() });
    close.innerHTML = icon('close');
    this.note = h('p', { class: 'study-note', role: 'status', hidden: true });
    this.content = h('div');
    this.body = h('div', { class: 'ui-panel__body' }, this.note, this.content);
    this.el = h('aside', { class: 'ui-panel study', hidden: true, role: 'dialog', 'aria-label': 'Cùng học' },
      h('header', { class: 'ui-panel__head' }, h('h2', null, 'Cùng học'), close), this.body);
    this.el.addEventListener('keydown', (e) => {           // gõ phím trong bảng không lọt xuống phím đi bộ
      if (e.key === 'Escape') this.close();
      e.stopPropagation();
    });
    this.onKey = (e) => { if (e.key === 'Escape' && this.isOpen) this.close(); };
    window.addEventListener('keydown', this.onKey);
    parent.appendChild(this.el);
  }

  get isOpen() { return !this.el.hidden; }

  open() {
    this.el.hidden = false;
    this.say('');
    this.render();
  }

  close() {
    this.el.hidden = true;
    this.host.onClose();
  }

  dispose() {
    window.removeEventListener('keydown', this.onKey);
    this.el.remove();
  }

  say(text, bad = true) {
    this.note.textContent = text;
    this.note.hidden = !text;
    this.note.classList.toggle('is-bad', bad);
  }

  refresh() { if (this.isOpen) this.render(); }

  /** Mỗi giây: chỉ đổi chữ đồng hồ và thanh tiến độ, không vẽ lại cả bảng. */
  tick(left) {
    if (!this.clock?.isConnected) return;
    const s = this.host.session;
    this.clock.textContent = clock(left);
    const total = (s.phase === 'break' ? 5 : s.minutes) * 60_000;
    this.bar.style.width = `${Math.min(100, (1 - left / total) * 100)}%`;
  }

  pill(text, onClick, kind = 'secondary') {
    return h('button', { type: 'button', class: `ui-pill ui-pill--${kind}`, onClick }, text);
  }

  /** Chọn một góc (từ danh sách hoặc bấm ghim): sang màn chọn thời lượng và bay tới. */
  choose(spot) {
    if (this.host.session) { this.render(); return; }      // đang có phiên: giữ màn đồng hồ
    this.spot = spot;
    this.say('');
    if (!this.host.fly(spot)) this.say('Góc này nằm trong phòng chưa tải xong, chờ vài giây rồi bấm lại.', false);
    this.render();
  }

  render() {
    const s = this.host.session;
    const view = s ? { focus: () => this.focusView(), break: () => this.breakView(), done: () => this.doneView() }[s.phase]
      : this.spot ? () => this.setupView() : () => this.spotsView();
    this.content.replaceChildren(view());
  }

  // ---------- danh sách góc ----------
  spotsView() {
    const { spotsRes, spots } = this.host;
    let list;
    if (!spotsRes) list = h('p', { class: 'ui-note' }, 'Đang tải…');
    else if (!spotsRes.ok) {
      list = h('div', { class: 'study-box' }, h('p', null, explain(spotsRes)), this.pill('Thử lại', () => this.host.loadSpots()));
    } else {
      list = h('ul', { class: 'study-list' }, spots.map((spot) => {
        const n = this.host.count(spot.id);
        return h('li', null, h('button', { type: 'button', class: 'study-spot', onClick: () => this.choose(spot) },
          h('span', { class: 'study-spot__text' }, h('strong', null, spot.name), h('span', { class: 'ui-note' }, spot.description)),
          h('span', { class: 'study-spot__count' }, h('span', { class: 'ui-count' }, num(n)), h('span', { class: 'ui-note' }, 'đang học'))));
      }));
    }
    const last = this.host.lastResult;
    return h('div', { class: 'study-stack' },
      last?.minutes != null ? h('p', { class: 'study-note' }, `Đã ghi ${duration(last.minutes)}. Hôm nay bạn học ${duration(last.todayMinutes)}.`) : null,
      h('p', null, 'Chọn một góc trong B1, bật đồng hồ và học cùng mọi người đang ở đó.'),
      list, this.statsBox());
  }

  statsBox() {
    const { user, stats } = this.host;
    if (!user) {
      return h('div', { class: 'study-box' }, h('p', { class: 'ui-note' }, 'Khách vẫn học được. Đăng nhập để lưu số phút đã học.'),
        this.pill('Đăng nhập', () => this.host.requestLogin()));
    }
    if (!stats) return null;
    const full = stats.todayMinutes >= stats.dailyLimit;
    return h('div', { class: 'study-box' },
      h('p', { class: 'study-sums' },
        h('span', null, h('span', { class: 'ui-count' }, duration(stats.todayMinutes)), ' hôm nay'),
        h('span', null, h('span', { class: 'ui-count' }, duration(stats.weekMinutes)), ' tuần này')),
      full ? h('p', { class: 'ui-note' }, `Hôm nay đã đủ ${duration(stats.dailyLimit)}, phút học thêm sẽ không được ghi. Nghỉ ngơi nhé!`) : null);
  }

  // ---------- chọn thời lượng ----------
  setupView() {
    const spot = this.spot;
    const back = h('button', { type: 'button', class: 'study-link', onClick: () => { this.spot = null; this.say(''); this.render(); } }, '‹ Các góc học');
    const lengths = h('div', { class: 'study-chips', role: 'group', 'aria-label': 'Thời lượng' }, LENGTHS.map((m) => this.chip(`${m} phút`, this.minutes === m, () => {
      this.minutes = m;
      this.render();
    })));
    const start = this.pill(`Bắt đầu ${this.minutes} phút`, async () => {
      start.disabled = true;
      this.say('');
      const res = await this.host.begin(spot, this.minutes);
      if (!res.ok) {
        start.disabled = false;
        this.say(explain(res));
        return;
      }
      this.spot = null;
      this.render();
    }, 'primary');
    start.insertAdjacentHTML('afterbegin', icon('timer'));
    const n = this.host.count(spot.id);
    return h('div', { class: 'study-stack' }, back,
      h('div', null, h('h3', { class: 'study-title' }, spot.name), h('p', { class: 'ui-note' }, spot.description)),
      h('p', null, n ? `${num(n)} người đang học ở đây.` : 'Chưa có ai ở đây, bạn là người đầu tiên.'),
      h('div', null, h('p', { class: 'study-label' }, 'Thời lượng'), lengths),
      this.soundPicker(spot.defaultSound),
      start);
  }

  chip(text, on, onClick) {
    return h('button', { type: 'button', class: `study-chip${on ? ' is-on' : ''}`, 'aria-pressed': String(on), onClick }, text);
  }

  /** Lần đầu chọn góc thì gợi ý âm thanh của góc đó. */
  soundPicker(suggest) {
    if (this.host.sound === 'off' && !this.soundTouched && suggest in SOUNDS) this.host.setSound(suggest);
    return h('div', null, h('p', { class: 'study-label' }, 'Âm thanh nền'),
      h('div', { class: 'study-chips', role: 'group', 'aria-label': 'Âm thanh nền' }, Object.entries(SOUNDS).map(([k, t]) => this.chip(t, this.host.sound === k, () => {
        this.soundTouched = true;
        this.host.setSound(k);
        this.render();
      }))));
  }

  // ---------- đồng hồ ----------
  clockFace(label) {
    this.clock = h('p', { class: 'study-clock', 'aria-live': 'off' }, '');
    this.bar = h('span', { class: 'study-bar__fill' });
    return h('div', { class: 'study-face' }, h('p', { class: 'study-label' }, label), this.clock, h('span', { class: 'study-bar' }, this.bar));
  }

  focusView() {
    const s = this.host.session;
    const others = Math.max(0, this.host.count(s.spot.id) - 1);
    const stop = this.pill('Dừng', async () => {
      if (!confirm('Dừng phiên học bây giờ?')) return;
      stop.disabled = true;
      const res = await this.host.finish(true);
      if (!res.ok) this.say(`Đã dừng đồng hồ, nhưng chưa báo được máy chủ: ${explain(res)}`);
      this.render();
    });
    const face = this.clockFace('Đang học');
    queueMicrotask(() => this.tick(Math.max(0, s.endsAt - Date.now())));
    return h('div', { class: 'study-stack' }, face,
      h('p', { class: 'study-center' }, h('strong', null, s.spot.name), h('br'),
        h('span', { class: 'ui-note' }, others ? `${num(others)} người khác đang học cùng bạn` : 'Bạn đang học một mình ở góc này')),
      this.soundPicker(),
      h('button', { type: 'button', class: 'study-link', onClick: () => this.host.fly(s.spot) }, 'Về chỗ ngồi'),
      stop,
      h('p', { class: 'ui-hint' }, 'Đóng bảng hay chuyển tab thì đồng hồ vẫn chạy. Đóng trang là phiên tự dừng.'));
  }

  breakView() {
    const face = this.clockFace('Nghỉ giải lao');
    queueMicrotask(() => this.tick(Math.max(0, this.host.session.endsAt - Date.now())));
    return h('div', { class: 'study-stack' }, face,
      h('p', { class: 'study-center' }, 'Đứng dậy, uống nước, nhìn ra xa một chút.'),
      this.pill('Học tiếp', () => this.again(), 'primary'),
      this.pill('Kết thúc', () => this.host.endBreak()));
  }

  doneView() {
    const s = this.host.session;
    const r = s.result;
    return h('div', { class: 'study-stack study-center' },
      h('h3', { class: 'study-title' }, `Xong ${s.minutes} phút!`),
      r?.minutes != null
        ? h('p', null, `Đã ghi ${duration(r.minutes)}. Hôm nay bạn học ${duration(r.todayMinutes)}.`)
        : h('p', { class: 'ui-note' }, this.host.user ? 'Chưa ghi được số phút (mất kết nối).' : 'Đăng nhập để lưu số phút đã học.'),
      this.pill(`Nghỉ ${5} phút`, () => this.host.takeBreak(), 'primary'),
      this.pill('Học tiếp', () => this.again()),
      h('button', { type: 'button', class: 'study-link', onClick: () => this.host.endBreak() }, 'Chọn góc khác'));
  }

  /** Bắt đầu phiên mới ở cùng góc, cùng thời lượng. */
  async again() {
    const { spot, minutes } = this.host.session;
    this.host.endBreak();
    const res = await this.host.begin(spot, minutes);
    if (!res.ok) {
      this.spot = spot;
      this.render();
      this.say(explain(res));
    }
  }
}
