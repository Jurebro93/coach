import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { seed } from '../lib/seed.js';

const file = process.env.DB_FILE || fileURLToPath(new URL('../data/db.json', import.meta.url));
const db = seed();
fs.writeFileSync(file, JSON.stringify(db, null, 2));
console.log(`Baza resetirana: ${file}\nTrener PIN: ${db.settings.trainerPin}`);
