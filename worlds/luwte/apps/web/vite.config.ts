import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { APPLE_TOUCH_ICON, PWA_ICONS } from './src/pwa-icons';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      // icon.svg is still the favicon (index.html <link rel="icon">).
      // icon-maskable.svg is the source the two maskable PNGs and
      // apple-touch-icon.png are rasterised from — see
      // apps/web/scripts/generate-icons.mjs. Both stay in includeAssets so
      // Workbox precaches them alongside the sizes actually used in
      // `manifest.icons` below, which globPatterns' extension list (js, css,
      // html, svg, woff2) would otherwise miss for the .png files.
      includeAssets: [
        'icon.svg',
        'icon-maskable.svg',
        ...PWA_ICONS.map((icon) => icon.file),
        APPLE_TOUCH_ICON.file,
      ],
      manifest: {
        name: 'luwte',
        short_name: 'luwte',
        description: 'Uit de wind.',
        lang: 'nl-BE',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#131A19',
        theme_color: '#131A19',
        // PNG only, deliberately no SVG entry. Chromium tracker issue
        // 40925759 ("Installing a PWA fails if an SVG asset has the sizes
        // attribute set to any") is the exact shape this manifest used to
        // have; reports say it's fixed in current Chrome, but this pilot
        // runs on family devices of unknown version, and web.dev's own
        // manifest guide names 192px + 512px PNGs as what the install
        // prompt needs. "any" is the artwork as drawn (rounded corners,
        // transparent margin); "maskable" is the full-bleed variant in
        // icon-maskable.svg, safe-zone-checked in pwa-icons.test.ts.
        //
        // Built from PWA_ICONS (apps/web/src/pwa-icons.ts) rather than
        // listed again here, so this array and the test that checks the
        // files on disk read the same source and cannot drift apart.
        icons: PWA_ICONS.map((icon) => ({
          src: `/${icon.file}`,
          sizes: `${icon.size}x${icon.size}`,
          type: icon.type,
          purpose: icon.purpose,
        })),
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,woff2}'],
        // PRD 6.8 — the crisis screen must work with no network. Any route
        // falls back to the shell, so /crisis loads offline like every other.
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
      },
    }),
  ],
});
