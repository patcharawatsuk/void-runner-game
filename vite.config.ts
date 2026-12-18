import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const port = Number(env.PORT || 5188);
  const stablePort = Number.isInteger(port) && port > 0 && port <= 65535 ? port : 5188;

  return {
    server: { host: '127.0.0.1', port: stablePort, strictPort: true },
    preview: { host: '127.0.0.1', port: stablePort, strictPort: true },
  };
});
