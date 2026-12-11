import { ApiClient } from './core/ApiClient.js';
import { CONFIG } from './app/config.js';
import { HomeFeature } from './features/home/HomeFeature.js';
import { AuthFeature } from './features/auth/AuthFeature.js';
import { EventBus } from './core/EventBus.js';

const viewport = document.getElementById('viewport');
const uiRoot = document.getElementById('ui');
const api = new ApiClient(CONFIG);
const bus = new EventBus();
const auth = new AuthFeature();
let app;
let ready;
let activeSection = 'home';

viewport.hidden = true;
uiRoot.hidden = true;

const home = new HomeFeature({
  api,
  onThemeChange: (theme) => app?.setTheme(theme),
  onShowHome: () => { activeSection = 'home'; app?.bus.emit('nav:mode', 'orbit'); app?.bus.emit('ui:panel', { id: 'home' }); },
  onEnter: async (section, hideHome) => {
    activeSection = section;
    if (!app) {
      const { App } = await import('./app/App.js');
      viewport.hidden = false;
      uiRoot.hidden = false;
      app = new App({ viewport, uiRoot, api, bus });
      app.setTheme(home.theme);
      ready = app.start();
      bus.emit('auth:changed', auth.user);
    }
    hideHome();
    await ready;
    const viewer = app.features.find((feature) => typeof feature.goTo === 'function');
    const building = app.world.buildings.get('b1');
    if (section === 'walk') {
      app.bus.emit('nav:mode', 'walk');
      if (building?.cameras.Cam_Lobby) viewer.goTo(building, 'Cam_Lobby');
    } else {
      app.bus.emit('nav:mode', 'orbit');
      if (section === 'auditorium') {
        if (building?.cameras.Cam_AudRear) viewer.goTo(building, 'Cam_AudRear');
        else {
          const off = app.bus.on('interior:loaded', ({ building: loaded }) => {
            if (activeSection !== 'auditorium') { off(); return; }
            if (loaded.cameras.Cam_AudRear) { viewer.goTo(loaded, 'Cam_AudRear'); off(); }
          });
        }
      }
      if (section === 'lost') app.bus.emit('home:openLost');
      if (section === 'luck') app.bus.emit('home:openVia');
      if (section === 'study') app.bus.emit('home:openStudy');
    }
  },
});
bus.on('auth:changed', (user) => home.setUser(user));
home.onAuthenticated = (user) => bus.emit('auth:changed', user);
// Phiên và link email phải hoạt động ngay trên trang chủ, trước khi tải cảnh 3D.
api.warmUp();
auth.init({ api, bus, uiRoot: document.body, authMount: home.header.querySelector('.home-header__actions') });
