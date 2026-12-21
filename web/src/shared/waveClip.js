import * as THREE from 'three';

/*
 * Động tác Wave trong hai glb nhân vật bị đặt sai trục: tay phải vòng ra sau lưng, ngang ngực. Ở đây giữ nguyên các
 * xương khác và dựng lại ba xương tay phải: giơ tay lên cạnh đầu, cẳng tay lắc sang hai bên.
 * Khi sửa động tác trong Blender và xuất lại glb thì xóa file này, dùng thẳng clip của glb.
 */
const CHAIN = ['Root', 'Hips', 'Spine', 'Chest', 'UpperArmR', 'ForearmR', 'HandR'];
const DURATION = 2;
// Hướng xương trong hệ của nhân vật: mặt nhìn +Z, tay phải ở −X.
const UPPER = [-0.86, 0.2, 0.38];
const OUT = [-0.42, 0.88, 0.22];      // cẳng tay nghiêng ra ngoài
const IN = [0.16, 0.95, 0.22];        // cẳng tay nghiêng về phía đầu
const KEYS = [[0, null], [0.35, OUT], [0.6, IN], [0.85, OUT], [1.1, IN], [1.35, OUT], [1.6, IN], [DURATION, null]];

const made = new WeakMap();

/** Danh sách động tác của glb nhân vật, với Wave đã sửa. Không đổi gltf.animations; gọi nhiều lần trả cùng một mảng. */
export function characterClips(gltf) {
  if (!made.has(gltf)) {
    const wave = gltf.animations.find((clip) => clip.name === 'Wave');
    made.set(gltf, gltf.animations.map((clip) => (clip === wave ? fixWave(wave) : clip)));
  }
  return made.get(gltf);
}

export function fixWave(clip) {
  // Tư thế đứng yên = khung hình đầu của Wave (giống Idle)
  const rest = {};
  for (const name of CHAIN) {
    const track = clip.tracks.find((t) => t.name === `${name}.quaternion`);
    if (!track) return clip;          // bộ xương khác: để nguyên
    rest[name] = new THREE.Quaternion().fromArray(track.values);
  }
  const chest = ['Root', 'Hips', 'Spine', 'Chest'].reduce((q, name) => q.multiply(rest[name]), new THREE.Quaternion());
  const restUpper = chest.clone().multiply(rest.UpperArmR);
  const restFore = restUpper.clone().multiply(rest.ForearmR);
  // Xương dài theo trục +Y của nó: quay ngắn nhất từ hướng lúc đứng yên sang hướng cần có
  const aim = (q, dir) => {
    const from = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
    return new THREE.Quaternion().setFromUnitVectors(from, new THREE.Vector3().fromArray(dir).normalize()).multiply(q);
  };
  // Buông tay thì lòng bàn tay hướng ra sau (−Z), ngón cái phía người; giơ lên thì xoay cẳng tay cho lòng bàn tay hướng ra trước (+Z)
  const palm = new THREE.Vector3(0, 0, -1).applyQuaternion(restFore.clone().invert()).setY(0).normalize();
  const palmForward = (q) => {
    const front = new THREE.Vector3(0, 0, 1).applyQuaternion(q.clone().invert()).setY(0).normalize();
    return q.multiply(new THREE.Quaternion().setFromUnitVectors(palm, front));
  };
  const upper = aim(restUpper, UPPER);
  const times = [], upperValues = [], foreValues = [], handValues = [];
  let last = rest.ForearmR;
  for (const [time, dir] of KEYS) {
    const fore = dir ? upper.clone().invert().multiply(palmForward(aim(restFore, dir))) : rest.ForearmR.clone();
    if (fore.dot(last) < 0) fore.set(-fore.x, -fore.y, -fore.z, -fore.w);
    last = fore;
    times.push(time);
    (dir ? chest.clone().invert().multiply(upper) : rest.UpperArmR).toArray(upperValues, upperValues.length);
    fore.toArray(foreValues, foreValues.length);
    rest.HandR.toArray(handValues, handValues.length);
  }
  const arm = { UpperArmR: upperValues, ForearmR: foreValues, HandR: handValues };
  const tracks = clip.tracks.filter((t) => !Object.keys(arm).some((name) => t.name === `${name}.quaternion`));
  for (const [name, values] of Object.entries(arm)) tracks.push(new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, times, values));
  return new THREE.AnimationClip(clip.name, DURATION, tracks);
}
