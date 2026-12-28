import { join } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { rev } from './server/rev.ts';
const net = { host: '127.0.0.1', port: 4320, strictPort: true };
/** While developing, accounts and maps work too, with a database of their own. */
const server: Plugin = { name: 'game-server', apply: 'serve', async configureServer(s) { const { gameApi } = await import('./server/api.ts'), api = gameApi(join(import.meta.dirname, 'data-dev'), { signUps: 1000 }); s.middlewares.use((q, r, next) => (q.url?.startsWith('/api/') ? void api(q, r) : next())); s.httpServer?.once('close', () => api.close()); } };
// While developing, the page and the server always run the same code.
export default defineConfig(({ command }) => ({ base: './', server: net, preview: net, plugins: [server], define: { __REV__: JSON.stringify(command === 'build' ? rev() : 'dev') } }));
