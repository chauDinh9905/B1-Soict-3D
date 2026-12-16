import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import * as THREE from 'three';

const publicDir = join(import.meta.dirname, '..', 'public');
const models = /^[a-z0-9/_-]+\.glb$/;

async function area(def, kind) {
  if (!models.test(def.model)) throw new Error(`Model path không hợp lệ: ${def.model}`);
  const bytes = await readFile(join(publicDir, def.model));
  if (bytes.toString('utf8', 0, 4) !== 'glTF') throw new Error(`GLB không hợp lệ: ${def.model}`);
  const size = bytes.readUInt32LE(12);
  const gltf = JSON.parse(bytes.toString('utf8', 20, 20 + size));
  const nodes = gltf.nodes || [];
  const bbox = new THREE.Box3();
  const cameras = [], colliders = [], spawns = [], portals = [];
  const walk = (index, parent) => {
    const node = nodes[index];
    const local = new THREE.Matrix4();
    if (node.matrix) local.fromArray(node.matrix);
    else local.compose(new THREE.Vector3().fromArray(node.translation || [0, 0, 0]),
      new THREE.Quaternion().fromArray(node.rotation || [0, 0, 0, 1]), new THREE.Vector3().fromArray(node.scale || [1, 1, 1]));
    const matrix = parent.clone().multiply(local);
    const name = node.name || '';
    if (name.startsWith('Cam_')) cameras.push(name);
    if (name.startsWith('COL_')) colliders.push(name);
    const position = new THREE.Vector3().setFromMatrixPosition(matrix).toArray();
    if (name.startsWith('Spawn_')) {
      const rotation = new THREE.Quaternion();
      matrix.decompose(new THREE.Vector3(), rotation, new THREE.Vector3());
      spawns.push({ name, position, quaternion: rotation.toArray() });
    }
    if (name.startsWith('Portal_')) portals.push({ name, position, target: node.extras?.target, radius: node.extras?.radius });
    if (node.mesh !== undefined) for (const primitive of gltf.meshes[node.mesh].primitives) {
      const accessor = gltf.accessors[primitive.attributes.POSITION];
      if (accessor?.min && accessor?.max) bbox.union(new THREE.Box3(new THREE.Vector3().fromArray(accessor.min),
        new THREE.Vector3().fromArray(accessor.max)).applyMatrix4(matrix));
    }
    for (const child of node.children || []) walk(child, matrix);
  };
  for (const index of gltf.scenes[gltf.scene || 0].nodes) walk(index, new THREE.Matrix4());
  if (kind === 'interior' && def.entry && !cameras.includes(def.entry)) throw new Error(`Thiếu camera ${def.entry} trong ${def.model}`);
  return { id: def.id, kind, model: def.model, bytes: bytes.length,
    hash: createHash('sha256').update(bytes).digest('hex').slice(0, 16),
    bbox: bbox.isEmpty() ? null : { min: bbox.min.toArray(), max: bbox.max.toArray() },
    entry: def.entry || null, cameras, spawns, portals, colliders, rooms: [] };
}

for (const file of await readdir(join(publicDir, 'data', 'buildings'))) {
  if (!file.endsWith('.json')) continue;
  const building = JSON.parse(await readFile(join(publicDir, 'data', 'buildings', file), 'utf8'));
  const areas = [await area({ id: 'shell', model: building.model }, 'shell'),
    ...await Promise.all((building.interiors || []).map((def) => area(def, 'interior')))];
  const interiorIds = areas.filter((entry) => entry.kind === 'interior').map((entry) => entry.id);
  // Các khối nối bằng lối đi thật phải cùng nhóm để không thiếu sàn/va chạm khi đi bộ.
  for (const entry of areas) entry.loadGroup = entry.kind === 'interior' ? interiorIds : [];
  const ids = new Set();
  for (const entry of areas) {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(entry.id) || ids.has(entry.id)) throw new Error(`ID khối sai hoặc trùng: ${entry.id}`);
    ids.add(entry.id);
    if (!entry.colliders.some((name) => /^COL_.*Floor/.test(name))) throw new Error(`Khối ${entry.id} thiếu COL_*Floor`);
    if (entry.bytes > 1_500_000) console.warn(`Khối ${entry.id} vượt ngân sách 1.5 MB`);
  }
  for (const entry of areas) for (const portal of entry.portals) {
    if (typeof portal.target !== 'string' || !Number.isFinite(portal.radius) || portal.radius < 0.3 || portal.radius > 3) {
      throw new Error(`Portal ${portal.name} thiếu target hoặc radius không hợp lệ`);
    }
    const targets = areas.filter((candidate) => candidate.id !== entry.id && candidate.spawns.some((spawn) => spawn.name === portal.target));
    if (targets.length !== 1) throw new Error(`Portal ${portal.name} cần đúng một điểm đích`);
    portal.targetArea = targets[0].id;
  }
  const study = JSON.parse(await readFile(join(publicDir, 'data', 'study', `${building.id}.json`), 'utf8').catch(() => '{"spots":[]}'));
  for (const spot of study.spots || []) if (spot.interiorId && !ids.has(spot.interiorId)) throw new Error(`Study spot ${spot.id} trỏ tới khối thiếu`);
  const output = JSON.stringify({ manifestVersion: 2, buildingId: building.id, areas }, null, 2) + '\n';
  const path = join(publicDir, 'data', 'manifests', `${building.id}.json`);
  const old = JSON.parse(await readFile(path, 'utf8').catch(() => '{"areas":[]}'));
  for (const previous of old.areas || []) if (!ids.has(previous.id)) throw new Error(`Không được xóa ID khối đã có: ${previous.id}`);
  if (process.argv.includes('--check')) {
    if (await readFile(path, 'utf8').catch(() => '') !== output) throw new Error(`Manifest cũ: ${path}`);
  } else { await mkdir(dirname(path), { recursive: true }); await writeFile(path, output); }
  console.log(`${building.id}: ${areas.length} areas OK`);
}
