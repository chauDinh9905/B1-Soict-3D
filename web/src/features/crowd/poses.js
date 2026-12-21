import * as THREE from 'three';
import { characterClips } from '../../shared/waveClip.js';

/*
 * glb nhân vật chỉ có đứng, đi, chạy, vẫy. Các động tác ngồi học, cầm điện thoại, nói chuyện... dựng ở đây từ vài tư thế:
 * đặt hông, nghiêng lưng/cổ/đầu, rồi cho bàn tay, bàn chân tới đích (IK hai khúc xương).
 * Hệ của nhân vật: mặt nhìn +Z, tay trái ở +X, y = 0 là mặt sàn. Ghế, bàn theo auditorium.py: mặt ghế 0.47 m, mặt bàn 0.76 m.
 */
const BONES = ['Hips', 'Spine', 'Chest', 'Neck', 'Head', 'UpperArmL', 'ForearmL', 'HandL', 'UpperArmR', 'ForearmR', 'HandR',
  'ThighL', 'ShinL', 'FootL', 'ThighR', 'ShinR', 'FootR'];
const SEAT_HIP = 0.56, ANKLE = 0.115;
const DESK_HAND = 0.81;          // cổ tay khi tay đặt trên mặt bàn

const Y = new THREE.Vector3(0, 1, 0);
const v = (a) => new THREE.Vector3(...a);

class Rig {
  constructor(root, idle) {
    this.root = root;
    this.bone = {};
    this.rest = {};
    for (const name of BONES) {
      this.bone[name] = root.getObjectByName(name);
      this.rest[name] = new THREE.Quaternion().fromArray(idle.tracks.find((t) => t.name === `${name}.quaternion`).values);
    }
    this.hip = this.bone.Hips.position.clone();
    this.reset();
    this.shoulder = this.at('UpperArmR').y;
    this.foot = { L: this.world('FootL'), R: this.world('FootR') };
  }

  reset() {
    for (const name of BONES) this.bone[name].quaternion.copy(this.rest[name]);
    this.bone.Hips.position.copy(this.hip);
    this.root.updateMatrixWorld(true);
  }

  at(name) { return this.bone[name].getWorldPosition(new THREE.Vector3()); }

  world(name) { return this.bone[name].getWorldQuaternion(new THREE.Quaternion()); }

  setWorld(name, q) {
    const parent = this.bone[name].parent.getWorldQuaternion(new THREE.Quaternion());
    this.bone[name].quaternion.copy(parent.invert().multiply(q));
    this.bone[name].updateMatrixWorld(true);
  }

  lean(name, [x = 0, y = 0, z = 0]) {
    this.bone[name].quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'YXZ')));
    this.bone[name].updateMatrixWorld(true);
  }

  /** Xoay xương (dài theo trục +Y của nó) chỉ về hướng dir; twist: xoay thêm quanh chính nó. */
  aim(name, dir, twist = 0) {
    const q = this.world(name);
    const from = Y.clone().applyQuaternion(q);
    const turned = new THREE.Quaternion().setFromUnitVectors(from, dir.clone().normalize()).multiply(q);
    this.setWorld(name, turned.multiply(new THREE.Quaternion().setFromAxisAngle(Y, twist)));
  }

  /** Đưa đầu khúc dưới tới target; pole: hướng khuỷu / gối chĩa ra. Xa quá tầm thì duỗi thẳng về phía đó. */
  reach(upper, lower, end, target, pole, twist = 0) {
    const start = this.at(upper);
    const a = this.bone[lower].position.length(), b = this.bone[end].position.length();
    const line = target.clone().sub(start);
    const dist = Math.min(line.length(), (a + b) * 0.999);
    line.normalize();
    const along = (a * a - b * b + dist * dist) / (2 * dist);
    const side = pole.clone().addScaledVector(line, -pole.dot(line)).normalize();
    const joint = start.clone().addScaledVector(line, along).addScaledVector(side, Math.sqrt(Math.max(0, a * a - along * along)));
    this.aim(upper, joint.clone().sub(start));
    this.aim(lower, start.addScaledVector(line, dist).sub(joint), twist);
  }

  pose({ sit = false, spine = [], chest = [], neck = [], head = [], L, R, poleL = [0.6, -0.6, -0.5], poleR = [-0.6, -0.6, -0.5], twistL = 0, twistR = 0 }) {
    this.reset();
    if (sit) this.bone.Hips.position.y += SEAT_HIP - this.at('Hips').y;
    this.root.updateMatrixWorld(true);
    this.lean('Spine', spine);
    this.lean('Chest', chest);
    this.lean('Neck', neck);
    this.lean('Head', head);
    if (sit) for (const [s, x] of [['L', 0.13], ['R', -0.13]]) {
      this.reach('Thigh' + s, 'Shin' + s, 'Foot' + s, v([x, ANKLE, 0.34]), v([0, 0.3, 1]));
      this.setWorld('Foot' + s, this.foot[s].clone());
    }
    // Đứng thì cao độ bàn tay tính từ vai (nữ thấp hơn nam); ngồi thì tính từ sàn, vì mặt bàn cố định
    const base = sit ? 0 : this.shoulder;
    if (L) this.reach('UpperArmL', 'ForearmL', 'HandL', v([L[0], L[1] + base, L[2]]), v(poleL), twistL);
    if (R) this.reach('UpperArmR', 'ForearmR', 'HandR', v([R[0], R[1] + base, R[2]]), v(poleR), twistR);
    return Object.fromEntries(BONES.map((name) => [name, this.bone[name].quaternion.clone()]));
  }

  /** keys: [giây, tư thế]; khung cuối phải giống khung đầu để lặp không giật. */
  clip(name, keys) {
    const times = keys.map(([time]) => time);
    let hipY = 0;
    const poses = keys.map(([, spec]) => { const p = this.pose(spec); hipY = this.bone.Hips.position.y; return p; });
    const tracks = BONES.map((bone) => {
      const values = [];
      let last = null;
      for (const p of poses) {
        const q = p[bone];
        if (last && q.dot(last) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
        last = q;
        q.toArray(values, values.length);
      }
      return new THREE.QuaternionKeyframeTrack(`${bone}.quaternion`, times, values);
    });
    tracks.push(new THREE.VectorKeyframeTrack('Hips.position', [0], [this.hip.x, hipY, this.hip.z]));
    return new THREE.AnimationClip(name, times[times.length - 1], tracks);
  }
}

const D = DESK_HAND;
const desk = { sit: true, L: [0.17, D, 0.4], R: [-0.17, D, 0.4] };
const write = { ...desk, spine: [0.2], chest: [0.12], neck: [0.25], head: [0.2], L: [0.17, D, 0.38] };
const type = { ...desk, spine: [0.12], neck: [0.15], head: [0.08] };
const phone = { neck: [0.25], head: [0.2], R: [-0.08, -0.2, 0.3], twistR: 1.4 };
const talk = { L: [0.2, -0.36, 0.24], R: [-0.2, -0.36, 0.24], twistL: -0.8, twistR: 0.8 };
const read = { neck: [0.25], head: [0.18], L: [0.13, -0.26, 0.3], R: [-0.13, -0.26, 0.3], twistL: -1.4, twistR: 1.4 };
const sleep = { sit: true, spine: [0.5], chest: [0.42], neck: [0.3], head: [0.15, 0.5], L: [-0.08, D, 0.42], R: [0.08, D + 0.03, 0.36] };
const call = { head: [0, 0.1, -0.08], R: [-0.17, 0.2, 0.09], poleR: [-0.8, -0.6, 0.3], twistR: 1 };

/** Bút chạy từ trái sang phải trang vở, lên xuống nhẹ, rồi về đầu dòng. */
const writing = () => {
  const keys = [];
  for (let i = 0; i <= 10; i++) keys.push([i * 0.28, { ...write, R: [0.04 - i * 0.012, D + (i % 2) * 0.008, 0.42 + (i % 2) * 0.012] }]);
  keys.push([3.6, { ...write, head: [0.12], R: [-0.08, D + 0.02, 0.4] }], [4.2, { ...write, R: [0.04, D, 0.42] }]);
  return keys;
};
const typing = () => Array.from({ length: 13 }, (_, i) => [i * 0.17, {
  ...type, L: [0.08, D + (i % 2) * 0.014, 0.4], R: [-0.08, D + ((i + 1) % 2) * 0.014, 0.4],
}]);

const RECIPES = {
  SitListen: [[0, desk], [2, { ...desk, head: [0.05, 0.15] }], [3.2, { ...desk, head: [0.14, 0.12] }], [4.4, { ...desk, head: [0, -0.12] }], [6, desk]],
  SitWrite: writing(),
  SitType: typing(),
  SitPhone: [[0, { ...desk, neck: [0.35], head: [0.25], R: [-0.05, 0.93, 0.32], twistR: 1.4 }],
    [1.5, { ...desk, neck: [0.35], head: [0.28], R: [-0.05, 0.94, 0.32], twistR: 1.5 }],
    [3, { ...desk, neck: [0.35], head: [0.25], R: [-0.05, 0.93, 0.32], twistR: 1.4 }]],
  SitRaise: [[0, { ...desk, R: [-0.3, 1.52, 0.1], poleR: [-1, 0, 0.3] }], [1.5, { ...desk, head: [0, 0.05], R: [-0.27, 1.54, 0.12], poleR: [-1, 0, 0.3] }],
    [3, { ...desk, R: [-0.3, 1.52, 0.1], poleR: [-1, 0, 0.3] }]],
  SitChatL: [[0, { ...desk, chest: [0.05, 0.2], neck: [0, 0.35], head: [0, 0.3] }], [1.2, { ...desk, chest: [0.05, 0.2], neck: [0, 0.35], head: [0.12, 0.3], L: [0.2, 0.92, 0.36] }],
    [2.4, { ...desk, chest: [0.05, 0.2], neck: [0, 0.35], head: [0, 0.3] }]],
  SitChatR: [[0, { ...desk, chest: [0.05, -0.2], neck: [0, -0.35], head: [0, -0.3] }], [1.2, { ...desk, chest: [0.05, -0.2], neck: [0, -0.35], head: [0.12, -0.3], R: [-0.2, 0.92, 0.36] }],
    [2.4, { ...desk, chest: [0.05, -0.2], neck: [0, -0.35], head: [0, -0.3] }]],
  SitSleep: [[0, sleep], [2, { ...sleep, chest: [0.39] }], [4, sleep]],
  Talk: [[0, talk], [0.7, { ...talk, head: [0.06], R: [-0.3, -0.22, 0.28] }], [1.5, { ...talk, head: [0, 0.12], L: [0.28, -0.25, 0.27] }],
    [2.4, { ...talk, head: [0.05, -0.08], L: [0.3, -0.24, 0.26], R: [-0.3, -0.24, 0.26] }], [3.4, talk]],
  // Chỉ tay lên bảng phía sau, mặt vẫn hướng xuống lớp
  Teach: [[0, talk], [0.6, { ...talk, chest: [0, -0.35], head: [0, 0.2], R: [-0.62, 0.12, -0.02], poleR: [0, -1, 0] }],
    [2.2, { ...talk, chest: [0, -0.35], head: [0, 0.35], R: [-0.6, 0.02, 0.02], poleR: [0, -1, 0] }], [3, talk], [4, { ...talk, head: [0.08] }], [4.6, talk]],
  Phone: [[0, phone], [1.5, { ...phone, head: [0.24, 0.04] }], [3, phone]],
  Look: [[0, {}], [1.2, { head: [0, 0.5], neck: [0, 0.15] }], [2.6, { head: [-0.05, 0.4], neck: [0, 0.15] }], [4, { head: [0, -0.5], neck: [0, -0.15] }], [5.4, {}]],
  Call: [[0, call], [1.4, { ...call, head: [0.1, 0.1, -0.08] }], [2.8, { ...call, head: [0, -0.15, -0.08], spine: [0, -0.05] }], [4.2, call]],
  Read: [[0, read], [2.5, { ...read, head: [0.18, 0.08] }], [5, { ...read, head: [0.18, -0.06] }], [6, read]],
};

/** Đủ động tác của một glb nhân vật: có sẵn (Wave đã sửa) + dựng thêm. root: một bản sao khung xương, dùng xong bỏ. */
export function buildClips(clips, root) {
  const rig = new Rig(root, clips.find((c) => c.name === 'Idle'));
  const made = Object.entries(RECIPES).map(([name, keys]) => rig.clip(name, keys));
  // Ngồi vẫy tay: người ngồi yên, riêng tay phải lấy từ Wave
  const arm = clips.find((c) => c.name === 'Wave').tracks.filter((t) => /^(UpperArm|Forearm|Hand)R\.quaternion$/.test(t.name));
  const sit = rig.clip('SitWave', [[0, desk], [2, desk]]);
  sit.tracks = [...sit.tracks.filter((t) => !arm.some((a) => a.name === t.name)), ...arm];
  return [...clips, ...made, sit];
}

const cache = new WeakMap();

export function crowdClips(gltf, cloneRoot) {
  if (!cache.has(gltf)) cache.set(gltf, buildClips(characterClips(gltf), cloneRoot()));
  return cache.get(gltf);
}
