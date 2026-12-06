import { defineConfig } from 'vite';

export default defineConfig({
  // relative asset paths, so a built copy works from any folder (GitHub Pages)
  base: './',
  server: {
    host: '0.0.0.0',
    port: 4173,
    strictPort: true,
    allowedHosts: true,
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
    strictPort: true,
    allowedHosts: true,
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
