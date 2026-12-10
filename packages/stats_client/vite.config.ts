import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import solid from 'vite-plugin-solid';
import tsconfigPaths from 'vite-tsconfig-paths';

const BUILD_ID = `${Date.now()}`;

function emitVersionJsonPlugin(buildId: string): Plugin {
  return {
    name: 'emit-version-json',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify({ buildId }),
      });
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    define: {
      // Inject API_URL and unique build ID into client
      'import.meta.env.API_URL': JSON.stringify(env.API_URL) || JSON.stringify('http://127.0.0.1:8080'),
      'import.meta.env.NODE_ENV': JSON.stringify(env.NODE_ENV),
      __APP_BUILD_ID__: JSON.stringify(BUILD_ID),
    },
    plugins: [
      solid(),
      tsconfigPaths(),
      emitVersionJsonPlugin(BUILD_ID),
      VitePWA({
        registerType: 'autoUpdate',
        injectRegister: 'auto',

        manifest: {
          name: 'Clubhouse — Golf Stats & Money Games',
          short_name: 'Clubhouse',
          description: 'Golf stats tracking, money games, side bets & GPS caddy',
          theme_color: '#08140E',
          background_color: '#08140E',

          start_url: '/',
          scope: '/',
          display: 'standalone',

          icons: [
            {
              src: '/pwa-64x64.png',
              sizes: '64x64',
              type: 'image/png',
            },
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
            },
            {
              src: '/maskable-icon-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },

        workbox: {
          // Do NOT precache index.html or version.json — let NetworkFirst handle
          // HTML navigations so iOS/Android PWAs always pull the latest bundle hashes
          // when online and still fall back to cached HTML when offline!
          globPatterns: ['**/*.{js,css,svg,png,ico}'],
          globIgnores: ['**/version.json'],
          navigateFallback: null,
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true,
          runtimeCaching: [
            {
              urlPattern: ({ url }) => url.pathname === '/version.json',
              handler: 'NetworkOnly',
            },
            {
              urlPattern: ({ request }) => request.mode === 'navigate',
              handler: 'NetworkFirst',
              options: {
                cacheName: 'navigation-v2',
                networkTimeoutSeconds: 4,
                cacheableResponse: { statuses: [0, 200] },
              },
            },
          ],
        },

        devOptions: {
          enabled: false,
          navigateFallback: 'index.html',
          suppressWarnings: true,
          type: 'module',
        },
      }),
    ],
    worker: {
      plugins: () => [tsconfigPaths()],
    },
    server: {
      port: 3000,
      host: true,
      proxy: {
        '/api': {
          target: env.API_URL || 'http://127.0.0.1:4000',
          changeOrigin: true,
          secure: false,
        },
        '/socket': {
          target: (env.API_URL || 'http://127.0.0.1:4000').replace(/^http/, 'ws'),
          ws: true,
          changeOrigin: true,
        },
      },
    },
  };
});
