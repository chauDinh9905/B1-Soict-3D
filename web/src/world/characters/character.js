import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { crowdClips } from './poses.js';
import { PoseBank } from './poseBank.js';

/*
 * Dùng chung cho bot (features/crowd) và người thật (features/people).
 * Vẽ cả đám đông bằng vài lệnh, không phụ thuộc số bot. Mỗi glb nhân vật (CrowdModel) gộp thành một lưới, vẽ instanced:
 * gần: đủ chi tiết; xa: lưới rút gọn; bóng đổ: lưới rút gọn; chữ và huy hiệu trên áo: mỗi ảnh một lệnh.
 * Tư thế của từng bot do CPU trộn từ PoseBank rồi ghi thành một hàng của texture `poses`: các xương, rồi 3 ô
 * [màu áo, đồ đang cầm] [màu quần] [x, y, z, hướng]. Cuối texture là ba danh sách (gần, xa, đổ bóng) ghi số hàng của
 * từng bản sao. Mọi thứ thay đổi theo khung hình đều nằm trong texture này: ghi lại instanceMatrix mỗi khung hình thì
 * CPU phải chờ GPU dùng xong bộ đệm cũ (đo được hơn 1 ms).
 */
const DETAIL = /^(eye|ear|mouth|nose|finger|thumb)|button|lace|piping|placket/i;   // ở xa không vẽ
const SHIRT = /polo/i;
const TROUSERS = /trouser/i;
const NEAR = 0, FAR = 1, CAST = 2;    // thứ tự ba danh sách trong texture
const FADE = 0.2;               // giây chuyển từ động tác này sang động tác khác
const NEAR_ERROR = 0.0015, FAR_ERROR = 0.01;   // sai số cho phép khi rút gọn lưới, tính theo chiều cao người

/** Màu áo, quần của từng kiểu bot; null = giữ màu gốc (áo đỏ HUST, có chữ và huy hiệu). */
export const OUTFITS = [
  { shirt: null, trousers: null },
  { shirt: 0xe9ecef, trousers: 0x24304a },
  { shirt: 0x27496d, trousers: 0x3b3b3f },
  { shirt: null, trousers: 0x3b3b3f },
  { shirt: 0x4f7a5b, trousers: 0x8a7a5c },
  { shirt: 0xd9a441, trousers: 0x24304a },
];

// aPart của đỉnh: 0 = màu riêng, 1 = áo, 2 = quần (hai màu này theo từng bot), từ 3 = đồ dùng, chỉ hiện khi bot cầm
const PART = { shirt: 1, trousers: 2, notebook: 3, laptop: 4, phone: 5, book: 6 };
const DESK_TOP = 0.76;
const DARK = 0x2b2f36;
// [bộ phận, gắn vào, rộng, cao, sâu, x, y, z, màu, nghiêng]. Đồ trên bàn theo toạ độ nhân vật; điện thoại, sách theo tay phải.
const PROPS = [
  ['notebook', null, 0.2, 0.012, 0.27, -0.02, DESK_TOP + 0.006, 0.5, 0xf4f1e6],
  ['laptop', null, 0.32, 0.018, 0.2, 0, DESK_TOP + 0.009, 0.46, DARK],
  ['laptop', null, 0.32, 0.21, 0.012, 0, DESK_TOP + 0.115, 0.585, DARK, 0.2],
  ['laptop', null, 0.29, 0.18, 0.004, 0, DESK_TOP + 0.115, 0.576, 0xbfdcf5, 0.2],
  ['phone', 'HandR', 0.075, 0.15, 0.012, 0, 0.09, 0.03, DARK],
  ['book', 'HandR', 0.17, 0.02, 0.24, 0, 0.1, 0.03, 0x8c2f39],
];
const HELD = { Phone: 'phone', SitPhone: 'phone', Call: 'phone', Read: 'book' };   // động tác nào cầm gì
const bit = (name) => 1 << (PART[name] - 3);

/** Bộ rút gọn lưới của meshoptimizer; trình duyệt không chạy được thì vẽ lưới gốc. */
export async function loadSimplifier() {
  try {
    const { MeshoptSimplifier } = await import('three/addons/libs/meshopt_simplifier.module.js');
    await MeshoptSimplifier.ready;
    return MeshoptSimplifier;
  } catch (error) {
    console.warn('Không rút gọn được lưới nhân vật:', error);
    return null;
  }
}

/** Chép về cùng một bộ thuộc tính để gộp được (các mảnh trong glb có kiểu số và uv khác nhau). */
function plainGeometry(source, { color = null, part = 0, bone = null, uv = false }) {
  const n = source.attributes.position.count;
  const geometry = new THREE.BufferGeometry();
  const put = (name, array, size) => geometry.setAttribute(name, new THREE.BufferAttribute(array, size));
  const copy = (name, from, size, ArrayType) => {
    const array = new ArrayType(n * size);
    for (let i = 0; i < n; i++) for (let k = 0; k < size; k++) array[i * size + k] = source.attributes[from].getComponent(i, k);
    put(name, array, size);
  };
  copy('position', 'position', 3, Float32Array);
  copy('normal', 'normal', 3, Float32Array);
  if (bone === null) {
    copy('aBone', 'skinIndex', 4, Uint8Array);
    copy('aWeight', 'skinWeight', 4, Float32Array);
  } else {
    put('aBone', new Uint8Array(n * 4).fill(bone), 4);
    put('aWeight', Float32Array.from({ length: n * 4 }, (_, i) => (i % 4 ? 0 : 1)), 4);
  }
  if (color) {
    const rgb = color.toArray();
    put('color', Float32Array.from({ length: n * 3 }, (_, i) => rgb[i % 3]), 3);
    put('aPart', new Uint8Array(n * 4).fill(part), 4);
  }
  if (uv) copy('uv', 'uv', 2, Float32Array);
  geometry.setIndex(source.index ? [...source.index.array] : [...Array(n).keys()]);
  return geometry;
}

/** Bỏ bớt tam giác, giữ sai số dưới maxError. Không có bộ rút gọn (WebAssembly bị chặn) thì trả lưới gốc. */
function simplified(geometry, simplifier, maxError) {
  if (!simplifier) return geometry;
  // Model nữ tách đỉnh ở từng mặt phẳng nên không rút gọn được: bỏ pháp tuyến, hàn các đỉnh trùng chỗ rồi tính lại
  const welded = mergeVertices(geometry.clone().deleteAttribute('normal'), 1e-5);
  const [index] = simplifier.simplify(Uint32Array.from(welded.index.array), welded.attributes.position.array, 3, 0, maxError);
  welded.setIndex([...index]);
  welded.computeVertexNormals();
  return welded;
}

const POSE_SHADER = {
  '#include <common>': `#include <common>
    uniform highp sampler2D poses;
    uniform int crowdList;
    attribute vec4 aBone;
    attribute vec4 aWeight;
    #ifdef CROWD_PARTS
      attribute vec4 aPart;
    #endif
    int crowdRow;
    vec4 poseTexel( int x ) { return texelFetch( poses, ivec2( x, crowdRow ), 0 ); }
    vec3 turned( vec3 v, float heading ) {
      float c = cos( heading ), s = sin( heading );
      return vec3( c * v.x + s * v.z, v.y, c * v.z - s * v.x );
    }
    vec4 poseRow( int row ) {
      return poseTexel( int( aBone.x ) * 3 + row ) * aWeight.x + poseTexel( int( aBone.y ) * 3 + row ) * aWeight.y
        + poseTexel( int( aBone.z ) * 3 + row ) * aWeight.z + poseTexel( int( aBone.w ) * 3 + row ) * aWeight.w;
    }`,
  '#include <uv_vertex>': `#include <uv_vertex>
    crowdRow = int( texelFetch( poses, ivec2( gl_InstanceID % CROWD_WIDTH, crowdList + gl_InstanceID / CROWD_WIDTH ), 0 ).x );
    vec4 crowdPlace = poseTexel( CROWD_LOOK + 2 );
    vec4 poseX = poseRow( 0 ), poseY = poseRow( 1 ), poseZ = poseRow( 2 );`,
  '#include <beginnormal_vertex>': `#include <beginnormal_vertex>
    objectNormal = vec3( dot( poseX.xyz, objectNormal ), dot( poseY.xyz, objectNormal ), dot( poseZ.xyz, objectNormal ) );
    objectNormal = turned( objectNormal, crowdPlace.w );`,
  '#include <begin_vertex>': `#include <begin_vertex>
    vec4 restPosition = vec4( transformed, 1.0 );
    transformed = vec3( dot( poseX, restPosition ), dot( poseY, restPosition ), dot( poseZ, restPosition ) );
    transformed = turned( transformed, crowdPlace.w ) + crowdPlace.xyz;
    #ifdef CROWD_PARTS
      // Đồ không cầm: dồn mọi đỉnh về một điểm nên không vẽ ra gì
      if ( aPart.x > 2.5 && mod( floor( poseTexel( CROWD_LOOK ).w / exp2( aPart.x - 3.0 ) ), 2.0 ) < 0.5 ) transformed = vec3( 0.0 );
    #endif`,
  '#include <color_vertex>': `#include <color_vertex>
    #ifdef CROWD_PARTS
      if ( aPart.x > 0.5 && aPart.x < 1.5 ) vColor.rgb = poseTexel( CROWD_LOOK ).rgb;
      if ( aPart.x > 1.5 && aPart.x < 2.5 ) vColor.rgb = poseTexel( CROWD_LOOK + 1 ).rgb;
    #endif`,
};

/** Cho material đọc tư thế từ texture của model; list: danh sách bot mà lưới này vẽ. */
function posed(material, model, list, parts) {
  material.defines = { ...material.defines, CROWD_LOOK: model.look / 4, CROWD_WIDTH: model.width, ...(parts && { CROWD_PARTS: 1 }) };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.poses = { value: model.poses };
    shader.uniforms.crowdList = { value: model.listRow(list) };
    for (const [from, to] of Object.entries(POSE_SHADER)) shader.vertexShader = shader.vertexShader.replace(from, to);
  };
  material.customProgramCacheKey = () => 'crowd';
  return material;
}

/** Mọi bot dùng chung một glb nhân vật. capacity: số bot tối đa. Không sửa gltf.scene: nhân vật người chơi cũng dùng. */
export class CrowdModel {
  constructor(gltf, capacity, simplifier = null) {
    const root = cloneSkinned(gltf.scene);
    root.position.set(0, 0, 0);
    root.rotation.set(0, 0, 0);
    const skins = [];
    root.traverse((o) => { if (o.isSkinnedMesh) skins.push(o); });
    const { skeleton, bindMatrix } = skins[0];
    const offsets = skeleton.boneInverses.map((inverse) => inverse.clone().multiply(bindMatrix));
    skins.forEach((mesh) => mesh.removeFromParent());
    // Thêm một "xương" đứng yên ở gốc nhân vật cho đồ đặt trên bàn
    this.bank = new PoseBank(root, [...skeleton.bones, root], [...offsets, new THREE.Matrix4()], crowdClips(gltf, () => root.clone()));

    this.look = this.bank.size;                         // vị trí ô màu áo trong một hàng
    this.width = this.look / 4 + 3;
    this.capacity = capacity;
    const height = this.listRow(CAST + 1);
    this.poses = new THREE.DataTexture(new Float32Array(this.width * 4 * height), this.width, height, THREE.RGBAFormat, THREE.FloatType);
    this.figures = [];
    this.colors = {};

    const body = [], detail = [], logos = [];
    for (const { geometry, material, name } of skins) {
      if (material.map || material.transparent) { logos.push({ geometry, material, onShirt: !TROUSERS.test(name) }); continue; }
      const kind = SHIRT.test(material.name) ? 'shirt' : TROUSERS.test(material.name) ? 'trousers' : null;
      if (kind) this.colors[kind] ??= material.color.clone();
      (DETAIL.test(name) ? detail : body).push(plainGeometry(geometry, { color: material.color, part: PART[kind] ?? 0 }));
    }
    const props = PROPS.map(([part, holder, w, h, d, x, y, z, color, tilt = 0]) => {
      const box = new THREE.BoxGeometry(w, h, d).rotateX(tilt).translate(x, y, z);
      const bone = holder ? skeleton.bones.findIndex((b) => b.name === holder) : skeleton.bones.length;
      if (holder) box.applyMatrix4(offsets[bone].clone().invert());
      return plainGeometry(box, { color: new THREE.Color(color), part: PART[part], bone });
    });

    const paint = (list) => posed(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }), this, list, true);
    const mesh = (geometry, material, name) => {
      const made = new THREE.InstancedMesh(geometry, material, capacity);     // instanceMatrix giữ nguyên là ma trận đơn vị
      made.count = 0;
      made.name = name;
      made.frustumCulled = false;        // từng bot đã được lọc trong CrowdFeature
      return made;
    };
    const shape = mergeGeometries(body);
    const far = simplified(shape, simplifier, FAR_ERROR);
    this.near = mesh(mergeGeometries([simplified(mergeGeometries([shape, ...detail]), simplifier, NEAR_ERROR), ...props]), paint(NEAR), 'crowd-near');
    this.far = mesh(far, paint(FAR), 'crowd-far');
    this.logos = logos.map(({ geometry, material, onShirt }) => {
      const logo = mesh(plainGeometry(geometry, { uv: true }), posed(material.clone(), this, NEAR, false), 'crowd-print');
      logo.userData.onShirt = onShirt;
      return logo;
    });
    // Lưới chỉ để đổ bóng: ngoài lượt vẽ bóng thì số bản sao là 0 nên không tốn gì
    this.shadow = mesh(far, this.far.material, 'crowd-shadow');
    this.shadow.castShadow = true;
    this.shadow.customDepthMaterial = posed(new THREE.MeshDepthMaterial(), this, CAST, true);
    this.shadow.onBeforeShadow = () => { this.shadow.count = this.casting; };
    this.shadow.onAfterShadow = () => { this.shadow.count = 0; };
    this.casting = 0;
    this.meshes = [this.near, this.far, this.shadow, ...this.logos];
  }

  /** Hàng bắt đầu của một danh sách trong texture. */
  listRow(list) { return this.capacity + list * Math.ceil(this.capacity / this.width); }

  fill(list, figures) {
    const at = this.listRow(list) * this.width * 4;
    figures.forEach((figure, i) => { this.poses.image.data[at + i * 4] = figure.row; });
  }

  add(outfit, props) {
    const figure = new Figure(this, this.figures.length, outfit, props);
    this.figures.push(figure);
    return figure;
  }

  /** Gọi sau khi mọi bot đã đặt `drawn` ('near' | 'far' | null) và `casts` (đổ bóng) cho khung hình này. */
  update() {
    const near = this.figures.filter((f) => f.drawn === 'near').sort((a, b) => b.printed - a.printed);   // áo có chữ xếp trước
    const far = this.figures.filter((f) => f.drawn === 'far');
    const cast = this.figures.filter((f) => f.casts);
    this.fill(NEAR, near);
    this.fill(FAR, far);
    this.fill(CAST, cast);
    const printed = near.filter((f) => f.printed).length;
    this.near.count = near.length;
    this.far.count = far.length;
    this.casting = cast.length;
    for (const mesh of this.logos) mesh.count = mesh.userData.onShirt ? printed : near.length;
    for (const mesh of this.meshes) mesh.visible = mesh === this.shadow ? cast.length > 0 : mesh.count > 0;
    if (near.length || far.length || cast.length) this.poses.needsUpdate = true;
  }

  dispose() {
    for (const mesh of this.meshes) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.shadow.customDepthMaterial.dispose();
    this.poses.dispose();
  }
}

/** Một bot: chỗ đứng, động tác đang làm, quần áo. Không có Object3D riêng. */
export class Figure {
  constructor(model, row, outfit, props = []) {
    Object.assign(this, { model, row, printed: outfit.shirt === null, drawn: null, casts: false });
    this.desk = props.reduce((mask, name) => mask | bit(name), 0);
    this.at = row * model.width * 4;
    const { data } = model.poses.image;
    const paint = (hex, own, at) => (hex === null ? own : new THREE.Color(hex)).toArray(data, at);
    paint(outfit.shirt, model.colors.shirt, this.at + model.look);
    paint(outfit.trousers, model.colors.trousers, this.at + model.look + 4);
    this.name = null;
    this.previous = null;
    this.time = this.previousTime = 0;
    this.speed = 1;
    this.fade = 1;
  }

  place(x, y, z, heading) {
    this.model.poses.image.data.set([x, y, z, heading], this.at + this.model.look + 8);
  }

  play(name, speed = 1) {
    this.speed = speed;
    if (name === this.name) return;
    this.previous = this.clip;
    this.previousTime = this.time;
    this.name = name;
    this.clip = this.model.bank.get(name);
    this.fade = this.previous ? 0 : 1;
    // Mỗi bot bắt đầu ở một nhịp khác nhau, khỏi làm đều tăm tắp; vẫy tay thì phải từ đầu
    this.time = /Wave/.test(name) ? 0 : Math.random() * this.clip.duration;
    this.model.poses.image.data[this.at + this.model.look + 3] = this.desk | (HELD[name] ? bit(HELD[name]) : 0);
  }

  advance(dt) {
    this.time += dt * this.speed;
    this.previousTime += dt;
    this.fade = Math.min(1, this.fade + dt / FADE);
  }

  /** Ghi tư thế hiện tại vào texture; chỉ gọi cho bot được vẽ. */
  pose() {
    const { bank, poses } = this.model;
    if (this.fade < 1) bank.sample(poses.image.data, this.at, this.previous, this.previousTime);
    bank.sample(poses.image.data, this.at, this.clip, this.time, this.fade);
  }
}
