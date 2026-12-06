import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const host = String(env.VITE_FRONTEND_HOST || '').trim();
  if (!host || host === '0.0.0.0' || host === 'localhost' || host.startsWith('127.')) {
    throw new Error('VITE_FRONTEND_HOST doit être une adresse IPv4 du réseau local.');
  }
  return {
    plugins: [react()],
    server: { host, port: 5173, strictPort: true },
    build: {
      outDir: '../backend/public',
      emptyOutDir: true
    }
  };
});
