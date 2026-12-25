import { CONFIG } from './config.js';
import { Engine } from '../core/Engine.js';
import { EventBus } from '../core/EventBus.js';
import { AssetLoader } from '../core/AssetLoader.js';
import { ApiClient } from '../core/ApiClient.js';
import { RealtimeClient } from '../core/RealtimeClient.js';
import { World } from '../world/World.js';
import { LoadingFeature } from '../features/loading/LoadingFeature.js';
import { NavigationFeature } from '../features/navigation/NavigationFeature.js';
import { HotspotFeature } from '../features/hotspots/HotspotFeature.js';
import { InfoPanelFeature } from '../features/info-panel/InfoPanelFeature.js';
import { StudyFeature } from '../features/study/StudyFeature.js';
import { ViaFeature } from '../features/via/ViaFeature.js';
import { ViewerFeature } from '../features/viewer/ViewerFeature.js';
import { TourFeature } from '../features/tour/TourFeature.js';
import { MinimapFeature } from '../features/minimap/MinimapFeature.js';
import { FeedbackFeature } from '../features/feedback/FeedbackFeature.js';
import { LostItemsFeature } from '../features/lost-items/LostItemsFeature.js';
import { CrowdFeature } from '../features/crowd/CrowdFeature.js';
import { PeopleFeature } from '../features/people/PeopleFeature.js';
import { setupDebug } from '../shared/debug.js';

/**
 * App tạo phần lõi và đăng ký từng feature của cảnh 3D.
 * Muốn tắt một chức năng: comment dòng tương ứng trong FEATURES.
 */
const FEATURES = [
  LoadingFeature,
  NavigationFeature,
  ViewerFeature,
  HotspotFeature,
  InfoPanelFeature,
  StudyFeature,            // sau NavigationFeature: update() chiếu ghim 3D sau khi camera đã di chuyển
  ViaFeature,              // sau NavigationFeature: update() chiếu ghim 3D sau khi camera đã di chuyển
  CrowdFeature,            // sau NavigationFeature: nhãn bot chiếu lên màn hình sau khi camera đã di chuyển
  PeopleFeature,           // như CrowdFeature; trước MinimapFeature: bản đồ hỏi chỗ đứng vừa tính
  TourFeature,
  MinimapFeature,
  FeedbackFeature,
  LostItemsFeature,        // sau NavigationFeature: update() chiếu ghim 3D lên màn hình sau khi camera đã di chuyển
];

export class App {
  constructor({ viewport, uiRoot, api, auth, bus = new EventBus() }) {
    this.bus = bus;
    this.engine = new Engine(viewport, CONFIG.CAMERA);
    this.assets = new AssetLoader(this.bus);
    this.api = api ?? new ApiClient(CONFIG);
    this.auth = auth;
    this.realtime = new RealtimeClient({ api: this.api, url: CONFIG.WS_URL, bus: this.bus });
    this.bus.on('auth:changed', () => this.realtime.reconnect());
    this.world = new World(this.engine.scene, this.assets, this.api, this.bus, this.engine.renderer, this.engine.camera);
    // ctx là "túi đồ nghề" truyền cho mọi feature
    this.ctx = { config: CONFIG, bus: this.bus, engine: this.engine, assets: this.assets, api: this.api, auth: this.auth, realtime: this.realtime, world: this.world, uiRoot };
    this.features = FEATURES.map((F) => new F());
  }

  async start() {
    for (const f of this.features) f.init(this.ctx);
    this.engine.onUpdate((dt) => this.features.forEach((f) => f.update?.(dt)));
    this.engine.start();
    if (CONFIG.DEBUG) setupDebug(this.ctx);
    await this.world.load();
    this.api.trackVisit();
    this.bus.emit('world:ready', this.world);
  }

  setTheme(theme) {
    const dark = theme === 'dark';
    const sky = dark ? 0x122044 : 0xa9c4e8;
    this.engine.scene.background.setHex(sky);
    this.engine.scene.fog.color.setHex(sky);
    this.engine.scene.environmentIntensity = dark ? 0.35 : 0.5;
    this.world.lights.hemi.intensity = dark ? 0.7 : 1.2;
    this.world.lights.sun.intensity = dark ? 1.3 : 2.5;
    this.bus.emit('theme:changed', theme);
  }
}
