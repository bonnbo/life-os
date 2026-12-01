import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import path from 'node:path'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['favicon.svg', 'icons/apple-touch-icon.png'],
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        // only Latin + Thai font subsets are needed offline
        globIgnores: ['**/*-cyrillic*', '**/*-greek*', '**/*-vietnamese*', 'ocr/**'],
      },
      manifest: {
        name: 'Personal Life OS',
        short_name: 'Life OS',
        description: 'ระบบจัดการชีวิตส่วนตัว — งาน นิสัย เป้าหมาย สุขภาพ และความรู้ ในที่เดียว',
        lang: 'th',
        start_url: './',
        scope: './',
        display: 'standalone',
        background_color: '#0a0c10',
        theme_color: '#0a0c10',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [
          { name: 'เพิ่มงาน', url: './#/planner?new=task', icons: [{ src: 'icons/icon-192.png', sizes: '192x192' }] },
          { name: 'เช็กอินสุขภาพ', url: './#/health?checkin=1', icons: [{ src: 'icons/icon-192.png', sizes: '192x192' }] },
        ],
      },
      devOptions: { enabled: false },
    }),
  ],
  base: './',
  build: { chunkSizeWarningLimit: 600 },
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
  },
} as never)
