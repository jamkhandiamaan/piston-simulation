import { defineConfig } from 'vite';

export default defineConfig({
  base: '/piston-simulation/',
  build: {
    outDir: 'dist',
    sourcemap: false,
    chunkSizeWarningLimit: 900,
  },
});
