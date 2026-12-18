import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

export default defineConfig({
  // Rutas relativas: el build funciona en la raíz o en un subdirectorio (GitHub Pages).
  base: './',
  plugins: [vue()],
  server: { port: 5173, host: '0.0.0.0' },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
  },
});
