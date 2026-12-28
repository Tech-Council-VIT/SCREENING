import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      '/ue-remote': {
        target: 'http://127.0.0.1:30010',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/ue-remote/, ''),
      },
    },
  },
});
