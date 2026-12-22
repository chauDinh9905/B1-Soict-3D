import * as THREE from 'three';

const FPS = 48;               // bội của 24 khung/giây trong glb để không làm mòn các khung khoá
const _m = new THREE.Matrix4();

/**
 * Động tác tính sẵn của một khung xương. Mỗi khung hình là một dãy ma trận 3×4 (12 số) cho từng xương, nên lúc chạy
 * chỉ còn trộn số: không AnimationMixer, không cây Object3D cho từng bot. Động tác nào dùng tới mới tính.
 *   root: bản sao khung xương đặt ở gốc toạ độ; bones: xương theo thứ tự skinIndex; offsets: ma trận đưa đỉnh về hệ của xương
 */
export class PoseBank {
  constructor(root, bones, offsets, clips) {
    Object.assign(this, { root, bones, offsets });
    this.size = bones.length * 12;
    this.clips = new Map(clips.map((clip) => [clip.name, clip]));
    this.baked = new Map();
    this.mixer = new THREE.AnimationMixer(root);
  }

  /** { duration, frames, data } của một động tác; tên lạ thì trả về Idle. */
  get(name) {
    if (!this.clips.has(name)) name = 'Idle';
    if (!this.baked.has(name)) this.baked.set(name, this.bake(this.clips.get(name)));
    return this.baked.get(name);
  }

  bake(clip) {
    const last = Math.max(1, Math.round(clip.duration * FPS));
    const data = new Float32Array((last + 1) * this.size);
    const action = this.mixer.clipAction(clip).setLoop(THREE.LoopOnce);
    action.clampWhenFinished = true;           // khung cuối là tư thế cuối, không quay về đầu
    action.play();
    for (let frame = 0, at = 0; frame <= last; frame++) {
      this.mixer.setTime(clip.duration * frame / last);
      this.root.updateMatrixWorld(true);
      this.bones.forEach((bone, i) => {
        const e = _m.multiplyMatrices(bone.matrixWorld, this.offsets[i]).elements;
        for (let row = 0; row < 3; row++) for (let col = 0; col < 4; col++) data[at++] = e[col * 4 + row];
      });
    }
    this.mixer.stopAllAction();
    this.mixer.uncacheClip(clip);
    return { duration: clip.duration, frames: last, data };
  }

  /** Ghi tư thế ở thời điểm time vào out. weight < 1: trộn với tư thế đang có sẵn trong out (chuyển động tác). */
  sample(out, at, { duration, frames, data }, time, weight = 1) {
    const f = (time % duration) / duration * frames;
    const frame = Math.min(Math.floor(f), frames - 1);
    const t = f - frame, a = frame * this.size, b = a + this.size;
    for (let i = 0; i < this.size; i++) {
      const value = data[a + i] + (data[b + i] - data[a + i]) * t;
      out[at + i] = weight === 1 ? value : out[at + i] + (value - out[at + i]) * weight;
    }
  }
}
