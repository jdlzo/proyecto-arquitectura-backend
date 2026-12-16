import { defineConfig } from 'vite'; // Cambiado a 'vite'
import react from '@vitejs/plugin-react'; // Asegúrate de tener este plugin
import tsconfigPaths from 'vite-tsconfig-paths';

export default defineConfig({
  plugins: [react(), tsconfigPaths()],
  server: {
    proxy: {
      // Intercepta todas las peticiones que empiecen con /api
      '/api': {
        target: 'http://localhost:4000', // La URL de tu backend local (NestJS)
        changeOrigin: true,
        // IMPORTANTE: Lee la nota de abajo sobre el rewrite
        rewrite: (path) => path.replace(/^\/api/, ''), 
      },
    },
  },
  test: {
    globals: true,
    root: './',
    include: ['**/*.spec.ts'],
  },
});
