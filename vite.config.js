import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import tailwindcss from '@tailwindcss/vite';

const opencvDevPath = fileURLToPath(
  new URL('./node_modules/@techstark/opencv-js/dist/opencv.js', import.meta.url)
);

function serveLocalOpenCvPlugin() {
  return {
    name: 'serve-local-opencv',
    configureServer(server) {
      server.middlewares.use('/vendor/opencv.js', (_req, res, next) => {
        if (!fs.existsSync(opencvDevPath)) return next();
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        fs.createReadStream(path.resolve(opencvDevPath)).pipe(res);
      });
    },
  };
}

export default defineConfig({
  plugins: [vue(), tailwindcss(), serveLocalOpenCvPlugin()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
    },
  },
});
