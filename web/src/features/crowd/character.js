import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { crowdClips } from './poses.js';

// Model nhân vật có 54 mảnh. Gộp còn 1 mảnh thân + 1 mảnh chi tiết nhỏ để mỗi bot tốn 1–2 draw call thay vì 54.
const DETAIL = /^(eye|ear|mouth|nose|finger|thumb)|button|lace|piping|placket/i;
const SHIRT = /polo/i;
const TROUSERS = /trouser/i;

/** Màu áo, quần của từng kiểu bot; null = giữ màu gốc (áo đỏ HUST, có chữ và huy hiệu). */
export const OUTFITS = [
  { shirt: null, trousers: null },
  { shirt: 0xe9ecef, trousers: 0x24304a },
  { shirt: 0x27496d, trousers: 0x3b3b3f },
  { shirt: null, trousers: 0x3b3b3f },
  { shirt: 0x4f7a5b, trousers: 0x8a7a5c },
  { shirt: 0xd9a441, trousers: 0x24304a },
];

const bodyMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });

/** Chép về cùng một bộ thuộc tính (mảnh có/không có uv, kiểu số khác nhau thì không gộp được). */
function plainGeometry(mesh, color) {
  const src = mesh.geometry;
  const n = src.attributes.position.count;
  const geometry = new THREE.BufferGeometry();
  const copy = (name, size, ArrayType) => {
    const from = src.attributes[name];
    const array = new ArrayType(n * size);
    for (let i = 0; i < n; i++) for (let k = 0; k < size; k++) array[i * size + k] = from.getComponent(i, k);
    geometry.setAttribute(name, new THREE.BufferAttribute(array, size));
  };
  copy('position', 3, Float32Array);
  copy('normal', 3, Float32Array);
  copy('skinIndex', 4, Uint16Array);
  copy('skinWeight', 4, Float32Array);
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) color.toArray(colors, i * 3);
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setIndex(src.index ? [...src.index.array] : [...Array(n).keys()]);
  return geometry;
}

const bareRoot = (gltf) => {
  const root = cloneSkinned(gltf.scene);
  root.position.set(0, 0, 0);
  root.rotation.set(0, 0, 0);
  return root;
};

// Đồ dùng: vài khối hộp nhỏ, dùng chung cho mọi bot. Đồ trên bàn theo toạ độ nhân vật; điện thoại, sách gắn vào tay phải.
const box = (w, h, d, x, y, z, tilt = 0) => new THREE.BoxGeometry(w, h, d).rotateX(tilt).translate(x, y, z);
const paint = (hex, options) => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.6, ...options });
const DARK = paint(0x2b2f36), PAPER = paint(0xf4f1e6), COVER = paint(0x8c2f39);
const SCREEN = paint(0x9fc4e8, { emissive: 0x6fa3d6, emissiveIntensity: 0.5 });
const DESK_TOP = 0.76;
const DESK_PROPS = {
  notebook: [[box(0.2, 0.012, 0.27, -0.02, DESK_TOP + 0.006, 0.5), PAPER]],
  laptop: [
    [mergeGeometries([box(0.32, 0.018, 0.2, 0, DESK_TOP + 0.009, 0.46), box(0.32, 0.21, 0.012, 0, DESK_TOP + 0.115, 0.585, 0.2)]), DARK],
    [box(0.29, 0.18, 0.004, 0, DESK_TOP + 0.115, 0.576, 0.2), SCREEN],
  ],
};
const HAND_PROPS = {
  phone: [box(0.075, 0.15, 0.012, 0, 0.09, 0.03), DARK],
  book: [box(0.17, 0.02, 0.24, 0, 0.1, 0.03), COVER],
};
const HELD = { Phone: 'phone', SitPhone: 'phone', Call: 'phone', Read: 'book' };   // động tác nào cầm gì

/** Từ glb nhân vật tạo khuôn cho một kiểu trang phục. Không sửa gltf.scene: nhân vật người chơi đang dùng chung. */
export function buildTemplate(gltf, outfit) {
  const root = cloneSkinned(gltf.scene);
  root.position.set(0, 0, 0);
  root.rotation.set(0, 0, 0);
  root.visible = true;
  const meshes = [];
  root.traverse((o) => { if (o.isSkinnedMesh) meshes.push(o); });
  const parts = { body: [], detail: [] };
  const logos = [];
  const tint = new THREE.Color();
  for (const mesh of meshes) {
    const { material } = mesh;
    if (material.map || material.transparent) {
      if (!outfit.shirt && !/trouser/i.test(mesh.name)) logos.push(mesh);
      else mesh.removeFromParent();
      continue;
    }
    tint.copy(material.color);
    if (outfit.shirt !== null && SHIRT.test(material.name)) tint.setHex(outfit.shirt);
    if (outfit.trousers !== null && TROUSERS.test(material.name)) tint.setHex(outfit.trousers);
    parts[DETAIL.test(mesh.name) ? 'detail' : 'body'].push(plainGeometry(mesh, tint));
  }
  const first = meshes[0];
  const add = (name, list) => {
    const mesh = new THREE.SkinnedMesh(mergeGeometries(list), bodyMaterial);
    mesh.name = name;
    mesh.castShadow = name === 'body';
    first.parent.add(mesh);
    mesh.bind(first.skeleton, first.bindMatrix);
  };
  add('body', parts.body);
  add('detail', parts.detail);
  for (const mesh of meshes) if (!logos.includes(mesh)) mesh.removeFromParent();
  for (const mesh of logos) mesh.userData.near = true;
  return { root, clips: crowdClips(gltf, () => bareRoot(gltf)) };
}

/** Một bot: bản sao của khuôn, dùng chung geometry và material. */
export class Character {
  constructor(template, props = []) {
    this.root = cloneSkinned(template.root);
    this.near = [];
    // Khung bao đặt tay, rộng hơn mọi động tác: khỏi tính lại theo xương và không bị ẩn nhầm ở mép màn hình
    const sphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.4);
    this.root.traverse((o) => {
      if (!o.isSkinnedMesh) return;
      o.boundingSphere = sphere.clone();
      if (o.name === 'detail' || o.userData.near) this.near.push(o);
      if (o.name === 'body') this.body = o;
    });
    this.mixer = new THREE.AnimationMixer(this.root);
    this.actions = Object.fromEntries(template.clips.map((clip) => [clip.name, this.mixer.clipAction(clip)]));
    this.action = null;
    this.pending = 0;
    for (const name of props) for (const [geometry, material] of DESK_PROPS[name]) this.addProp(this.root, geometry, material);
    this.held = {};
  }

  addProp(parent, geometry, material) {
    const mesh = new THREE.Mesh(geometry, material);
    parent.add(mesh);
    this.near.push(mesh);
    return mesh;
  }

  /** Chỉ hiện thứ mà động tác đang làm cần cầm. */
  hold(name) {
    if (name && !this.held[name]) this.held[name] = this.addProp(this.root.getObjectByName('HandR'), ...HAND_PROPS[name]);
    for (const [key, mesh] of Object.entries(this.held)) mesh.userData.hidden = key !== name;
  }

  play(name, timeScale = 1) {
    const next = this.actions[name] ?? this.actions.Idle;
    next.timeScale = timeScale;
    if (next === this.action) return;
    next.reset().fadeIn(0.2).play();
    // Mỗi bot bắt đầu ở một nhịp khác nhau, khỏi làm đều tăm tắp; vẫy tay thì phải từ đầu
    if (!/Wave/.test(next.getClip().name)) next.time = Math.random() * next.getClip().duration;
    this.hold(HELD[next.getClip().name]);
    this.action?.fadeOut(0.2);
    this.action = next;
  }

  /** Ở gần mới vẽ mắt, ngón tay, chữ trên áo và đổ bóng. */
  setDetail(near, shadow) {
    for (const mesh of this.near) mesh.visible = near && !mesh.userData.hidden;
    this.body.castShadow = shadow;
  }

  dispose() {
    this.mixer.stopAllAction();
    this.root.removeFromParent();
  }
}
