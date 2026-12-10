import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    VitePWA({
      disable: mode === 'android',
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      manifest: {
        name: '上班鼓励器',
        short_name: '上班鼓励器',
        description: '看着工资一点点到账，把每个工作日变成值得期待的事。',
        theme_color: '#f4f7f5',
        background_color: '#f4f7f5',
        display: 'standalone',
        start_url: '/',
        icons: [
          {
            src: '/icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any',
          },
        ],
      },
    }),
    {
      name: 'retire-android-service-worker',
      apply: 'build',
      generateBundle() {
        if (mode === 'android') {
          // Older APKs registered a PWA worker on this WebView origin.
          this.emitFile({
            type: 'asset',
            fileName: 'sw.js',
            source: `self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.registration.unregister()));`,
          });
        }
      },
    },
  ],
}));
