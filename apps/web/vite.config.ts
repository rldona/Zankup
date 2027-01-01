/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react';
import { msw } from 'msw/vite';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// Relative import: the config is bundled by Vite itself, which reads the workspace source directly.
import { allThemesCss, themeBootScript } from '../../packages/core/src/tokens';

/**
 * Themes (OS-214) in the HTML itself: every theme's CSS variables and the script that applies the
 * saved one, both inline in <head>, so the first paint already has the right colours.
 */
function themes(): Plugin {
  return {
    name: 'zankup-themes',
    transformIndexHtml: () => [
      { tag: 'style', attrs: { 'data-tokens': '' }, children: allThemesCss(), injectTo: 'head-prepend' },
      { tag: 'script', children: themeBootScript(), injectTo: 'head-prepend' },
    ],
  };
}

// In development, /api goes to the local backend (uv run uvicorn …); in production Vercel rewrites it to Railway (OS-006).
/**
 * Installable PWA and offline app (OS-210, OS-211): a service worker precaches the app, falls back to
 * it for every page offline, and keeps the map tiles and fonts it has shown. The manifest is
 * public/manifest.webmanifest. The API is never cached here: what was seen is kept in IndexedDB.
 */
const pwa = VitePWA({
  registerType: 'autoUpdate',
  manifest: false,
  injectRegister: 'script-defer',
  workbox: {
    // The fonts' Latin files: the languages the app speaks.
    globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}', '**/momo-*-latin-[w4]*.woff2'],
    globIgnores: ['push-sw.js'],
    // A new version takes over as soon as it is installed: without these it waited until every tab
    // of the site was closed, so a deploy did not reach a PWA left open (or installed).
    skipWaiting: true,
    clientsClaim: true,
    importScripts: ['/push-sw.js'], // push notifications (OS-401)
    maximumFileSizeToCacheInBytes: 4 * 1024 * 1024, // MapLibre and its worker
    navigateFallback: '/index.html',
    // The API, and connecting an AI assistant (OAuth): always from the network, never an older app
    // kept by this worker that does not know the page yet.
    navigateFallbackDenylist: [/^\/api\//, /^\/oauth\//],
    cleanupOutdatedCaches: true,
    runtimeCaching: [
      {
        urlPattern: ({ url }) => url.origin === 'https://tiles.openfreemap.org',
        handler: 'CacheFirst',
        options: {
          cacheName: 'map-tiles',
          expiration: { maxEntries: 4000, maxAgeSeconds: 30 * 24 * 60 * 60 },
          cacheableResponse: { statuses: [0, 200] },
        },
      },
      {
        urlPattern: ({ url }) =>
          url.origin === 'https://fonts.googleapis.com' || url.origin === 'https://fonts.gstatic.com',
        handler: 'StaleWhileRevalidate',
        options: { cacheName: 'fonts', expiration: { maxEntries: 20 } },
      },
    ],
  },
});

export default defineConfig({
  // No React Compiler here (unlike the app, #321): it made the main chunk 29 % larger (322 → 417 kB
  // gzip) for re-renders that the cursor store already avoids (OS-1013).
  // MSW's service worker, only for the mock API (`pnpm dev:mock`, VITE_API_MOCK=1): a production
  // build neither serves nor precaches it.
  plugins: [
    react(),
    themes(),
    pwa,
    ...(process.env.VITE_API_MOCK === '1' ? [msw({ mode: 'worker-only' })] : []),
  ],
  define: { __APP_VERSION__: JSON.stringify(process.env.VERCEL_GIT_COMMIT_SHA ?? 'dev') },
  // @zankup/core is workspace source, not a package to pre-bundle: edits there (catalogues, tokens,
  // queries) must reach the dev server at once.
  optimizeDeps: { exclude: ['@zankup/core'] },
  server: {
    port: 5173,
    // ZANKUP_API=https://api.zankup.com points the dev server at a live instance instead (real data,
    // signing in with e-mail; Google and passkeys need the instance's own domain).
    proxy: {
      '/api': { target: process.env.ZANKUP_API ?? 'http://127.0.0.1:8000', changeOrigin: true },
    },
  },
  test: {
    environment: 'jsdom',
    exclude: ['e2e/**', 'node_modules/**', 'dist/**'], // e2e/ is Playwright's (OS-213)
    setupFiles: ['./src/test/setup.ts'],
    // Room for the 10 s waits (src/test/setup.ts) on a busy machine, over Vitest's own 5 s.
    testTimeout: 30_000,
  },
});
