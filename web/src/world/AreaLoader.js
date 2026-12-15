import * as THREE from 'three';

const position = new THREE.Vector3();
const box = new THREE.Box3();

export class AreaLoader {
  constructor({ world, building, manifest }) {
    this.world = world;
    this.building = building;
    this.manifest = manifest;
    this.pending = new Map();
    this.groupPending = new Map();
    this.readyGroups = new Set();
    this.failedUntil = new Map();
    this.mobile = matchMedia('(pointer: coarse)').matches;
    this.areas = new Map(manifest.areas.filter((area) => area.kind === 'interior').map((area) => [area.id, area]));
    this.shell = manifest.areas.find((area) => area.kind === 'shell');
    this.outsideSince = null;
    this.walkActive = false;
    world.bus.on('walk:state', ({ active }) => { this.walkActive = active; });
    this.timer = setInterval(() => this.checkNearby(), 250);
  }

  groupIds(id) {
    const area = this.areas.get(id);
    if (!area) throw new Error(`Không có khối ${id}`);
    return [...new Set([id, ...area.loadGroup])];
  }

  need(id) { return this.ensureGroup(id); }

  ensureGroup(id) {
    let ids;
    try { ids = this.groupIds(id); } catch (error) { return Promise.reject(error); }
    const key = [...ids].sort().join('|');
    if (ids.every((part) => this.building.interiors[part])) return Promise.resolve(this.building.interiors[id]);
    if (this.groupPending.has(key)) return this.groupPending.get(key).then(() => this.building.interiors[id]);
    // Gọi khối được yêu cầu trước, rồi tất cả khối cùng nhóm trong cùng một lượt JS.
    const requests = ids.map((part) => this.loadArea(part));
    const pending = Promise.all(requests).then(() => {
      if (!this.readyGroups.has(key)) {
        this.readyGroups.add(key);
        this.world.bus.emit('area:groupReady', { buildingId: this.building.id, ids });
      }
      return this.building.interiors[id];
    }).finally(() => this.groupPending.delete(key));
    this.groupPending.set(key, pending);
    return pending;
  }

  loadArea(id) {
    const area = this.areas.get(id);
    if (this.building.interiors[id]) return Promise.resolve(this.building.interiors[id]);
    if (this.pending.has(id)) return this.pending.get(id);
    this.world.bus.emit('area:loading', { buildingId: this.building.id, id });
    const def = this.building.data.interiors.find((item) => item.id === id);
    const promise = this.building.loadInterior(this.world.assets, { ...def, model: `${area.model}?v=${area.hash}` })
      .then((interior) => {
        this.world.bus.emit('area:loaded', { buildingId: this.building.id, id });
        this.world.bus.emit('interior:loaded', { building: this.building, id, def });
        return interior;
      }).catch((error) => {
        this.world.assets.cache.delete(`${area.model}?v=${area.hash}`);
        this.failedUntil.set(id, Date.now() + 10_000);
        this.world.bus.emit('area:failed', { buildingId: this.building.id, id, error });
        throw error;
      }).finally(() => this.pending.delete(id));
    this.pending.set(id, promise);
    return promise;
  }

  checkNearby() {
    const camera = this.world.camera;
    if (!camera) return;
    const point = camera.getWorldPosition(position);
    let avatar = null;
    if (this.walkActive) this.world.bus.emit('walk:locate', (eye) => { avatar = eye; });
    let nearInterior = false;
    for (const area of this.areas.values()) {
      if (!area.bbox) continue;
      box.min.fromArray(area.bbox.min);
      box.max.fromArray(area.bbox.max);
      box.expandByScalar(10).applyMatrix4(this.building.root.matrixWorld);
      if (box.containsPoint(point) || (avatar && box.containsPoint(avatar))) {
        nearInterior = true;
        const group = this.groupIds(area.id);
        if (group.some((part) => !this.building.interiors[part])
          && group.every((part) => Date.now() >= (this.failedUntil.get(part) || 0))) this.ensureGroup(area.id).catch(() => {});
      }
    }
    if (!this.mobile || !this.shell?.bbox) return;
    box.min.fromArray(this.shell.bbox.min);
    box.max.fromArray(this.shell.bbox.max);
    box.expandByScalar(2).applyMatrix4(this.building.root.matrixWorld);
    if (nearInterior || box.containsPoint(point) || (avatar && box.containsPoint(avatar))) { this.outsideSince = null; return; }
    this.outsideSince ??= Date.now();
    if (Date.now() - this.outsideSince > 300_000 && !this.groupPending.size) this.unloadGroup();
  }

  unloadGroup() {
    if (![...this.areas.keys()].some((id) => this.building.interiors[id])) return;
    for (const area of this.areas.values()) this.unload(area);
    this.readyGroups.clear();
  }

  unload(area) {
    const interior = this.building.interiors[area.id];
    if (!interior) return;
    const { root } = interior;
    const colliders = new Set();
    const geometries = new Set();
    const materials = new Set();
    const textures = new Set();
    root.traverse((object) => {
      if (object.name.startsWith('COL_')) colliders.add(object);
      if (object.name.startsWith('POI_')) delete this.building.poiAnchors[object.name];
      if (!object.isMesh) return;
      if (object.geometry) geometries.add(object.geometry);
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
        if (!material) continue;
        materials.add(material);
        for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
      }
    });
    root.removeFromParent();
    this.building.colliders = this.building.colliders.filter((object) => !colliders.has(object));
    for (const camera of area.cameras) delete this.building.cameras[camera];
    delete this.building.interiors[area.id];
    this.world.assets.cache.delete(`${area.model}?v=${area.hash}`);
    for (const resource of [...geometries, ...materials, ...textures]) resource.dispose();
    this.world.bus.emit('area:unloaded', { buildingId: this.building.id, id: area.id });
  }
}
