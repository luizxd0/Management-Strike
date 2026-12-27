import { defineConfig } from 'vite';
const net = { host: '127.0.0.1', port: 4320, strictPort: true };
export default defineConfig({ base: './', server: net, preview: net });
