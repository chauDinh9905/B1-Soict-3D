import { createLighting } from './Lighting.js';
import { createGround } from './Ground.js';
import { Building } from './Building.js';
import { AreaLoader } from './AreaLoader.js';

/** Thế giới = ánh sáng + mặt đất + danh sách tòa nhà lấy từ API (hoặc JSON tĩnh dự phòng). */
export class World {
  constructor(scene, assets, api, bus, renderer, camera) {
    this.scene = scene;
    this.assets = assets;
    this.api = api;
    this.bus = bus;
    this.camera = camera;
    this.areaLoaders = new Map();
    bus.on('area:need', ({ buildingId, id }) => this.areaLoaders.get(buildingId)?.need(id).catch(() => {}));
    this.buildings = new Map();
    this.lights = createLighting(scene, renderer);
    this.ground = createGround(scene);
  }

  async load() {
    const campus = await this.api.getCampus();
    // Giai đoạn 1 chỉ có b1. Khi nhiều nhà: chỉ nạp nhà gần camera (lazy load).
    await Promise.all(campus.buildings.map((id) => this.addBuilding(id)));
  }

  async addBuilding(id) {
    const data = await this.api.getBuilding(id);
    let manifest;
    try { manifest = await this.api.getManifest(id); }
    catch (error) { console.warn(`[${id}] manifest chưa có, tải phòng như cũ:`, error.message); }
    const shell = manifest?.areas.find((area) => area.id === 'shell');
    if (shell) data.model = `${shell.model}?v=${shell.hash}`;
    const b = await new Building(data).load(this.assets);
    this.scene.add(b.root);
    this.buildings.set(id, b);
    if (manifest) {
      this.areaLoaders.set(id, new AreaLoader({ world: this, building: b, manifest }));
      this.bus.emit('building:loaded', b);
      return b;
    }
    this.bus.emit('building:loaded', b);
    // Fallback nếu manifest chưa tải được.
    for (const def of data.interiors ?? []) {
      b.loadInterior(this.assets, def)
        .then(() => this.bus.emit('interior:loaded', { building: b, id: def.id, def }))
        .catch((err) => console.warn(`[${id}] không nạp được phòng ${def.id}:`, err.message));
    }
    return b;
  }

  /** Tất cả mesh va chạm của mọi tòa nhà – cho WalkMode. */
  get colliders() {
    return [...this.buildings.values()].flatMap((b) => b.colliders);
  }
}
