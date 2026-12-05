/**
 * Âm thanh nền cho Cùng học, tạo bằng Web Audio từ tiếng ồn trắng (không cần file âm thanh, không lo bản quyền).
 * Tên khớp `defaultSound` của góc học trong backend: fan, library, rain.
 */
export const SOUNDS = { off: 'Tắt', fan: 'Quạt', library: 'Thư viện', rain: 'Mưa' };

/** Bộ lọc cho từng loại: [kiểu lọc, tần số, Q, âm lượng]. */
const RECIPES = {
  fan: [['lowpass', 380, 0.7]], // ù đều, trầm
  library: [['lowpass', 900, 0.5], ['highpass', 120, 0.5]], // xì xào rất nhỏ
  rain: [['highpass', 900, 0.4], ['lowpass', 7000, 0.4]], // rào rào
};
const VOLUME = { fan: 0.32, library: 0.06, rain: 0.16 };

export class Ambient {
  constructor() {
    this.kind = 'off';
    this.ctx = null;
    this.source = null;
  }

  /** Phải gọi trong sự kiện bấm chuột (trình duyệt chặn âm thanh tự phát). */
  play(kind) {
    this.stop();
    this.kind = kind in RECIPES ? kind : 'off';
    if (this.kind === 'off') return;
    const AC = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!AC) return;
    this.ctx ??= new AC();
    this.ctx.resume?.();
    const ctx = this.ctx;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    let node = src;
    for (const [type, frequency, Q] of RECIPES[this.kind]) {
      const f = ctx.createBiquadFilter();
      Object.assign(f, { type });
      f.frequency.value = frequency;
      f.Q.value = Q;
      node.connect(f);
      node = f;
    }
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(VOLUME[this.kind], ctx.currentTime + 1.5); // vào nhỏ dần, không giật
    node.connect(gain).connect(ctx.destination);
    src.start();
    this.source = src;
  }

  stop() {
    this.source?.stop();
    this.source = null;
  }

  /** Tiếng "ting" ngắn khi hết giờ. */
  chime() {
    const AC = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!AC) return;
    this.ctx ??= new AC();
    const ctx = this.ctx;
    [880, 1320].forEach((hz, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      const t = ctx.currentTime + i * 0.18;
      o.frequency.value = hz;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + 1);
    });
  }

  dispose() {
    this.stop();
    this.ctx?.close?.();
  }
}
