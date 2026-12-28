// Puts the built game into the folder that players use, with a copy of the server and match code it was built with. Usage: node publish.mjs [folder]. Stop the server first, and start it again afterwards.
import { cpSync, existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const here = import.meta.dirname, to = join(here, process.argv[2] ?? 'live');
if (!existsSync(join(here, 'dist', 'index.html'))) { console.error('Build the game first: npx vite build'); process.exit(1); }
// Older files in assets stay, for pages that are still open.
cpSync(join(here, 'dist'), to, { recursive: true });
for (const part of ['server', 'src/engine']) { rmSync(join(to, part), { recursive: true, force: true }); cpSync(join(here, part), join(to, part), { recursive: true }); }
console.log(`Published to ${to}`);
