import { ApiClient } from './core/ApiClient.js';
import { CONFIG } from './app/config.js';
import { HomeFeature } from './features/home/HomeFeature.js';

const viewport = document.getElementById('viewport');
const uiRoot = document.getElementById('ui');
const api = new ApiClient(CONFIG);
let app;
let ready;
let activeSection = 'home';

viewport.hidden = true;
uiRoot.hidden = true;

const home = new HomeFeature({
  api,
  onThemeChange: (theme) => app?.setTheme(theme),
  onShowHome: () => { activeSection = 'home'; app?.bus.emit('nav:mode', 'orbit'); },
  onEnter: async (section, hideHome) => {
    activeSection = section;
    if (!app) {
      const { App } = await import('./app/App.js');
      viewport.hidden = false;
      uiRoot.hidden = false;
      app = new App({ viewport, uiRoot, api });
      app.setTheme(home.theme);
      app.bus.on('auth:open', () => home.openLogin(false));
      app.bus.on('auth:changed', (user) => home.setUser(user));
      ready = app.start();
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
home.onAuthenticated = (user) => app?.bus.emit('auth:changed', user);
