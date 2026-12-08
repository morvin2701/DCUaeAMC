// Vite settings. In development every call to /api is forwarded to the Node backend,
// so the browser never has a CORS problem and VITE_API_URL can stay "/api".
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/api': { target: 'http://localhost:4100', changeOrigin: true } },
  },
});
