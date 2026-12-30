import { defineConfig } from 'vite';
import { swPlugin } from './tools/sw-plugin.js';
export default defineConfig({
  base: './', // works at the domain root and under /repo-name/ alike
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 5000,
    assetsInlineLimit: 0,
    rollupOptions: {
      output: {
        manualChunks: (id) =>
          id.includes('rapier') ? 'rapier' : id.includes('node_modules/three') ? 'three' : undefined,
      },
    },
  },
  define: {
    __BUILD__: JSON.stringify(
      process.env.BUILD_ID?.slice(0, 7) || new Date().toISOString().slice(0, 16).replace(/[-:T]/g, ''),
    ),
  },
  plugins: [swPlugin()],
  server: { host: '127.0.0.1' },
});
