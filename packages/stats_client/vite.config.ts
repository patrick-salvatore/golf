import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig, loadEnv } from 'vite';
import solid from 'vite-plugin-solid';
import tsconfigPaths from 'vite-tsconfig-paths';

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    define: {
      // Inject API_URL into client
      'import.meta.env.API_URL': JSON.stringify(env.API_URL) || JSON.stringify('http://127.0.0.1:8080'),
      'import.meta.env.NODE_ENV': JSON.stringify(env.NODE_ENV),
    },
    plugins: [
      solid(),
      tsconfigPaths(),
      VitePWA({
        // autoUpdate: new SW installs and activates without requiring user
        // interaction. Combined with skipWaiting below, the new bundle is
        // live on the next page navigation.
        registerType: 'autoUpdate',
        injectRegister: 'auto',

        manifest: {
          name: 'Golf Stats',
          short_name: 'Golf Stats',
          description: 'Golf Stats Tracking App',
          theme_color: '#047857',
          background_color: '#030611',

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
          globPatterns: ['**/*.{js,css,html,svg,png,ico}'],
          cleanupOutdatedCaches: true,
          // Take control of all clients as soon as the SW activates.
          clientsClaim: true,
          // Skip the waiting phase — new SW becomes active immediately.
          skipWaiting: true,
          // NetworkFirst for navigation so index.html is always fetched
          // fresh from the server when online. This is the key to ensuring
          // iOS home-screen launches always get the latest JS bundle hashes.
          // Falls back to cache when offline.
          runtimeCaching: [
            {
              urlPattern: ({ request }) => request.mode === 'navigate',
              handler: 'NetworkFirst',
              options: {
                cacheName: 'navigation',
                networkTimeoutSeconds: 5,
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
      },
    },
  };
});
