import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

// Only the demo branch contains the sample providers. Never initialize the real
// API and socket modules in a static Pages build.
function demoServices() {
  return ['apiService', 'socketService'].map((service) => {
    const mock = `mock${service[0].toUpperCase()}${service.slice(1)}.js`;
    const replacement = fileURLToPath(new URL(`./src/api/${mock}`, import.meta.url));
    if (!existsSync(replacement)) throw new Error(`Missing ${mock}. Build the demo from the demo branch.`);
    return { find: new RegExp(`^(?:\\.\\.?/)+api/${service}(?:\\.js)?$`), replacement };
  });
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), ['REACT_APP_', 'PUBLIC_URL']);
  const demo = env.REACT_APP_DEMO_MODE === 'true';
  return {
    plugins: [react()],
    base: env.PUBLIC_URL || '/',
    resolve: { alias: demo ? demoServices() : [] },
    // Keep the public Compose settings and the demo branch's existing flag.
    define: {
      'process.env.REACT_APP_DEMO_MODE': JSON.stringify(String(demo)),
      'import.meta.env.REACT_APP_API_URL': JSON.stringify(env.REACT_APP_API_URL || ''),
      'import.meta.env.REACT_APP_WEBSOCKET_URL': JSON.stringify(env.REACT_APP_WEBSOCKET_URL || ''),
    },
    server: {
      port: 3000,
      strictPort: true,
      proxy: {
        '/api': 'http://127.0.0.1:5001',
        '/socket.io': { target: 'http://127.0.0.1:5001', ws: true },
      },
    },
    test: { environment: 'jsdom', globals: true, restoreMocks: true },
  };
});
