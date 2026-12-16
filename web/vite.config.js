import { defineConfig, loadEnv } from 'vite';
import { resolve } from 'node:path';

// /admin là thư mục HTML riêng; chuyển hướng trước khi Vite fallback về trang tham quan.
function adminDirectoryRedirect(server) {
  server.middlewares.use((req, res, next) => {
    if (!/^\/admin(?:\?|$)/.test(req.url)) return next();
    res.writeHead(302, { Location: req.url.replace(/^\/admin/, '/admin/') });
    res.end();
  });
}

export default defineConfig(({ mode, command }) => {
  const { VITE_WS_URL } = loadEnv(mode, import.meta.dirname, 'VITE_');
  if (command === 'build' && mode === 'production' && VITE_WS_URL && !VITE_WS_URL.startsWith('wss://')) {
    throw new Error('VITE_WS_URL khi build phải bắt đầu bằng wss://');
  }
  return {
  plugins: [{
    name: 'admin-directory-redirect',
    configureServer: adminDirectoryRedirect,
    configurePreviewServer: adminDirectoryRedirect,
  }],
  base: './',                       // deploy vào thư mục con (GitHub Pages) vẫn chạy
  server: {
    open: true,
    // Khi dev: mọi request /api/... chuyển sang server Express ở cổng 3000
    proxy: {
      '/api': 'http://localhost:3000',
      '/ws': { target: 'ws://localhost:3000', ws: true },
    },
  },
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        admin: resolve(import.meta.dirname, 'admin/index.html'),
      },
    },
  },
  };
});
