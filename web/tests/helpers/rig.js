import { readFileSync } from 'node:fs';
import * as THREE from 'three';

/** Đọc khung xương và các động tác thẳng từ glb (không cần trình duyệt để giải nén mesh). */
export function loadRig(file) {
  const bytes = readFileSync(new URL(`../../public/models/characters/${file}`, import.meta.url));
  const size = bytes.readUInt32LE(12);
  const gltf = JSON.parse(bytes.toString('utf8', 20, 20 + size));
  const values = (index) => {
    const a = gltf.accessors[index];
    const start = 28 + size + (gltf.bufferViews[a.bufferView].byteOffset ?? 0) + (a.byteOffset ?? 0);
    const count = a.count * { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type];
    return Float32Array.from({ length: count }, (_, i) => bytes.readFloatLE(start + i * 4));
  };
  const nodes = gltf.nodes.map((n) => {
    const o = new THREE.Object3D();
    o.name = THREE.PropertyBinding.sanitizeNodeName(n.name);
    if (n.translation) o.position.fromArray(n.translation);
    if (n.rotation) o.quaternion.fromArray(n.rotation);
    return o;
  });
  gltf.nodes.forEach((n, i) => n.children?.forEach((c) => nodes[i].add(nodes[c])));
  const root = new THREE.Group();
  gltf.scenes[0].nodes.forEach((i) => root.add(nodes[i]));
  const kinds = { rotation: ['quaternion', THREE.QuaternionKeyframeTrack], translation: ['position', THREE.VectorKeyframeTrack] };
  const clips = gltf.animations.map((a) => new THREE.AnimationClip(a.name, -1, a.channels.filter((c) => kinds[c.target.path]).map((c) => {
    const [property, Track] = kinds[c.target.path];
    const sampler = a.samplers[c.sampler];
    return new Track(`${nodes[c.target.node].name}.${property}`, values(sampler.input), values(sampler.output));
  })));
  return { root, clips };
}
