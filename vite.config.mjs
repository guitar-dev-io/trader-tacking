// Renderer build. Two targets from the same index.html:
//   vite build --mode desktop  → dist-renderer/  (Electron, keeps the CSP)
//   vite build --mode web      → www/            (Android/Capacitor + installable web app/PWA)
// `npm run dev` serves the desktop target with Vite's dev server and starts Electron against it.
// The VCG WebTrader source is a build-level exclusion: __VCG__ is false in the desktop build (Mac + Windows), so every
// `if (HAS_VCG)` branch is dropped, and src/platform/bridge.ts (the WebTrader WebView driver + injected scripts) is
// swapped for an empty module. Android / web keep it unchanged.
import { defineConfig } from 'vite';
import path from 'node:path';
import { createRequire } from 'node:module';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';
import appPlugin from './vite/app-plugin.mjs';

const pkg = createRequire(import.meta.url)('./package.json');

export default defineConfig(({ mode }) => {
  const web = mode === 'web';
  return {
    root: '.',
    base: './',                       // file:// (Electron), https://localhost (Capacitor) and a sub-path on GitHub Pages
    publicDir: false,                 // static files are copied by vite/app-plugin.mjs (assets/, icon, lib licence)
    clearScreen: false,
    plugins: [tailwindcss(), svelte(), appPlugin({ root: process.cwd(), web, version: pkg.version })],
    define: { __APP_VERSION__: JSON.stringify(pkg.version), __WEB__: JSON.stringify(web), __VCG__: JSON.stringify(web), __REMOTE__: JSON.stringify(web) },
    resolve: web ? {} : { alias: [{ find: /^\.\/platform\/bridge$/, replacement: path.resolve('src/platform/bridge-desktop.ts') }] },
    server: { port: 5173, strictPort: true },
    build: {
      outDir: web ? 'www' : 'dist-renderer',
      emptyOutDir: true,
      assetsDir: '_v',                // keep Vite's hashed files apart from the app's own assets/ folder
      target: 'chrome120',
      modulePreload: false,
      chunkSizeWarningLimit: 1500,    // one local app bundle (chart library included) — not fetched over the network
      rollupOptions: { input: 'index.html' },
    },
  };
});
