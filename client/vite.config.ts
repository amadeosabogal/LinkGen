import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// En producción, /c/{slug} lo entrega el servicio a partir de cv.html. En desarrollo lo hace Vite.
const curriculumRoute: Plugin = {
  name: 'curriculum-route',
  configureServer(server) {
    server.middlewares.use((req, _res, next) => {
      if (req.url?.startsWith('/c/')) req.url = '/cv.html';
      next();
    });
  }
};

export default defineConfig({
  plugins: [react(), tailwindcss(), curriculumRoute],
  server: { port: 5173, proxy: { '/api': { target: 'http://127.0.0.1:3101' } } },
  build: { rollupOptions: { input: ['index.html', 'cv.html'] } }
});
