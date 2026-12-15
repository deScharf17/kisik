import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

// GitHub Pages отдаёт сайт из подпапки — относительный base работает везде
export default defineConfig({
  base: './',
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/cat.svg'],
      manifest: {
        name: 'Кисик — дела для пары',
        short_name: 'Кисик',
        description:
          'Бытовые задачи для пары: попроси партнёра сделать дело до прихода домой',
        lang: 'ru',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#FAF5FF',
        theme_color: '#8B5CF6',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        // push-handlers.js: обработчики 'push' и 'notificationclick' (M4)
        importScripts: ['push-handlers.js'],
      },
    }),
  ],
})
