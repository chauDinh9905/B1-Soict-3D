import * as THREE from 'three';
import { Anchor3D, createPin } from '../../ui/components/Anchor3D.js';

const PIN_RANGE = 150;   // chỉ hiện ghim trong bán kính này (m) để màn hình không rối khi nhìn từ xa

/**
 * Điểm thông tin (POI) trên model: mỗi POI trong building.data.pois (docs/API.md – GET /buildings/:id) là một ghim 3D.
 * `position` là toạ độ cục bộ của tòa nhà, nên ghim gắn vào building.root (Anchor3D tự đổi sang toạ độ màn hình).
 * Nghe: 'building:loaded'.
 * Phát: 'poi:click' { ...poi, buildingId, worldPosition } khi bấm ghim (InfoPanelFeature nghe).
 */
export class HotspotFeature {
  init(ctx) {
    this.ctx = ctx;
    this.anchors = new Anchor3D(ctx.engine.camera, ctx.uiRoot);
    this.pins = new Map();   // buildingId -> [handle Anchor3D]
    this.off = [ctx.bus.on('building:loaded', (b) => this.addBuilding(b))];
  }

  addBuilding(building) {
    this.pins.get(building.id)?.forEach((p) => p.remove());   // nạp lại cùng tòa nhà: dựng lại ghim
    const handles = (building.data.pois ?? []).map((poi) => {
      const el = createPin({ label: poi.title, onClick: () => this.click(building, poi) });
      el.classList.add('pin--poi');
      el.setAttribute('aria-label', `Điểm thông tin: ${poi.title}`);
      return this.anchors.add({ el, position: poi.position, object: building.root, maxDistance: PIN_RANGE });
    });
    this.pins.set(building.id, handles);
  }

  click(building, poi) {
    const worldPosition = building.root.localToWorld(new THREE.Vector3(...poi.position));
    this.ctx.bus.emit('poi:click', { ...poi, buildingId: building.id, worldPosition });
  }

  update() { this.anchors.update(); }

  dispose() {
    this.off.forEach((f) => f());
    this.anchors.dispose();
    this.pins.clear();
  }
}
