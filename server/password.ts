// Gives an account a new password, for when an admin forgot theirs. Usage: node server/password.ts <player name> [data folder]
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { accountStore } from './accounts.ts';
import { openDb } from './db.ts';

const [name, dir = 'data'] = process.argv.slice(2), at = join(import.meta.dirname, '..', dir);
if (!name || !existsSync(join(at, 'game.db'))) { console.error('Usage: node server/password.ts <player name> [data folder]'); process.exit(1); }
const db = openDb(at), people = accountStore(db), id = people.named(name); if (!id) { console.error(`There is no player called ${name}.`); process.exit(1); }
console.log(`New password for ${name}: ${(await people.renew(id)).password}\nSign in with it, then change it under Settings.`); db.close();
