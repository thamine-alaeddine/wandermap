import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

const REPO_ROOT = '../..';
const DEFAULT_API_PORT = '3000';

export default defineConfig(({ mode }) => {
  const apiPort = loadEnv(mode, REPO_ROOT, 'PORT').PORT ?? DEFAULT_API_PORT;
  return {
    plugins: [react()],
    server: {
      port: 5173,
      strictPort: true,
      proxy: {
        '/api': {
          target: `http://127.0.0.1:${apiPort}`,
          rewrite: (path) => path.replace(/^\/api(?=\/)/, ''),
        },
      },
    },
  };
});
