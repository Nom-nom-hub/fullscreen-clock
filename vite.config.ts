import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Allow the cloud preview hostname (from the environment) plus localhost.
const extraHosts = ['o3wjzrobv2-3000.agent37.app', 'pv-76ea7165196e-agent37-223c1ce3-aaa9-4b44-81bf-c5cdc0c8e4ef.freebuff.site', ...(process.env.__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS ?? '').split(',')]
  .map((h) => h.trim())
  .filter(Boolean)
  .map((h) => h.trim())
  .filter(Boolean);

export default defineConfig({
  plugins: [react()],
  server: { host: '0.0.0.0', port: 3000, strictPort: true, allowedHosts: [...extraHosts, 'localhost', '127.0.0.1'] },
  preview: { host: '0.0.0.0', port: 3000, allowedHosts: [...extraHosts, 'localhost', '127.0.0.1'] },
  build: { target: 'es2021', outDir: 'dist', sourcemap: false },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
});
