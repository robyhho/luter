import { defineConfig } from 'vitest/config'

// Separate from vite.config.ts so tests don't start the Cloudflare Worker runtime.
export default defineConfig({
  resolve: {
    alias: { '@': decodeURIComponent(new URL('./src', import.meta.url).pathname) },
  },
  test: {
    include: ['src/**/*.test.ts', 'shared/**/*.test.ts', 'worker/**/*.test.ts'],
  },
})
