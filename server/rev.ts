// Tells versions of the match code apart. A browser shows a match by playing it again, so it needs exactly the code the server played it with.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export function rev(dir = join(import.meta.dirname, '../src/engine')): string {
  const sum = createHash('sha256'); for (const f of (readdirSync(dir, { recursive: true }) as string[]).filter((q) => /\.(ts|json)$/.test(q)).map((q) => q.replaceAll('\\', '/')).sort()) sum.update(f).update(readFileSync(join(dir, f)));
  return sum.digest('hex').slice(0, 12);
}
