import { ApiClient } from './core/ApiClient.js';
import { CONFIG } from './app/config.js';
import { HomeFeature } from './features/home/HomeFeature.js';
import { AccountDialog } from './features/account/AccountDialog.js';
import { AuthSession } from './core/AuthSession.js';
import { EventBus } from './core/EventBus.js';
import { AuthFeature } from './features/auth/AuthFeature.js';
import { parseEmailLink } from './shared/emailLink.js';

const emailLink = parseEmailLink(location.hash);
if (emailLink?.kind === 'reset') history.replaceState(null, '', location.pathname + location.search);

const viewport = document.getElementById('viewport');
const uiRoot = document.getElementById('ui');
const api = new ApiClient(CONFIG);
api.warmUp();
const auth = new AuthSession(api);
api.auth = auth;
const bus = new EventBus();
auth.onChange((user) => bus.emit('auth:changed', user));
bus.on('auth:changed', (user) => auth.setUser(user));
auth.refresh();
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) auth.refresh();
});
let app;
let ready;
let activeSection = 'home';
const account = new AccountDialog({ api, auth, onDeleted: () => home.showHome() });

viewport.hidden = true;
uiRoot.hidden = true;

const home = new HomeFeature({
  api, auth, account,
  onThemeChange: (theme) => app?.setTheme(theme),
  onShowHome: () => { activeSection = 'home'; app?.bus.emit('nav:mode', 'orbit'); app?.bus.emit('ui:panel', { id: 'home' }); },
  onEnter: async (section, hideHome) => {
    activeSection = section;
    if (!app) {
      const { App } = await import('./app/App.js');
      viewport.hidden = false;
      uiRoot.hidden = false;
      app = new App({ viewport, uiRoot, api, auth, bus });
      app.setTheme(home.theme);
      ready = app.start();
      bus.emit('auth:changed', auth.user);
    }
    hideHome();
    await ready;
    const viewer = app.features.find((feature) => typeof feature.goTo === 'function');
    const building = app.world.buildings.values().next().value;
    if (section === 'walk') {
      app.bus.emit('nav:mode', 'walk');
      if (building?.cameras.Cam_Lobby) viewer.goTo(building, 'Cam_Lobby');
    } else {
      app.bus.emit('nav:mode', 'orbit');
      if (section === 'auditorium') {
        const loader = building && app.world.areaLoaders.get(building.id);
        if (loader) {
          try { await loader.ensureGroup('giangduong'); viewer.goTo(building, 'Cam_AudRear'); }
          catch { viewer.hint.textContent = 'Không tải được giảng đường. Hãy chọn “Vào giảng đường” để thử lại.'; }
        } else if (building?.cameras.Cam_AudRear) viewer.goTo(building, 'Cam_AudRear');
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
const authFeature = new AuthFeature();
authFeature.init({ api, bus, uiRoot: document.body, authMount: home.header.querySelector('.home-header__actions') });
if (emailLink?.kind === 'reset') home.openEmailLink(emailLink);
