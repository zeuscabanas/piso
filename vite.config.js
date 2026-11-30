import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url)));
const APK_URL = 'https://github.com/zeuscabanas/piso/releases/latest/download/piso.apk';

// Publica version.json junto a la app: lo consulta la app Android para saber
// si hay un APK más nuevo que el instalado.
const versionFile = () => ({
  name: 'version-file',
  generateBundle() {
    this.emitFile({
      type: 'asset',
      fileName: 'version.json',
      source: JSON.stringify({ version: pkg.version, apk: { code: pkg.apk.code, url: APK_URL } }),
    });
  },
});

export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  plugins: [
    react(),
    versionFile(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      workbox: { globIgnores: ['version.json'], cleanupOutdatedCaches: true },
      manifest: {
        name: 'Piso',
        short_name: 'Piso',
        description: 'La compra y los gastos del piso, entre todos.',
        lang: 'es',
        start_url: '.',
        scope: '.',
        display: 'standalone',
        background_color: '#14130f',
        theme_color: '#14130f',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  test: { environment: 'node' },
});
