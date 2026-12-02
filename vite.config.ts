import ui from '@nuxt/ui/vite'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig(({ mode }) => ({
  devtools: mode === 'test' ? false : { apply: 'serve' },
  plugins: [
    vue(),
    ui({
      dts: false,
      colorMode: false,
      ui: { colors: { primary: 'emerald', neutral: 'slate' } },
      icon: { clientBundle: { scan: true } },
    }),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeManifestIcons: false,
      manifest: {
        name: 'Personal Workout Tracker',
        short_name: 'Workout Tracker',
        description: 'ตารางและบันทึกการออกกำลังกายส่วนตัว',
        lang: 'th',
        display: 'standalone',
        theme_color: '#22533f',
        background_color: '#f6f8f5',
        icons: [
          { src: 'icons/workout-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/workout-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/workout-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        clientsClaim: true,
        skipWaiting: false,
        globPatterns: ['**/*.{html,js,css,png,svg,woff2,webp}'],
      },
      integration: {
        configureOptions({ base }, { manifest, workbox }) {
          if (base === './') return
          const path = new URL(base, 'https://app.invalid/').pathname
          if (manifest) manifest.id = path
          if (workbox) {
            const escaped = path.replace(/[|\\{}()[\]^$+*?.]/g, '\\$&')
            workbox.navigateFallbackAllowlist = [new RegExp('^' + escaped + '(?:index\\.html)?(?:\\?.*)?$')]
          }
        },
      },
    }),
  ],
}))
