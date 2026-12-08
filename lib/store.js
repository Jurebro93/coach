import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const newId = () => crypto.randomUUID().slice(0, 8);
export const newToken = () => crypto.randomBytes(12).toString('base64url');

/**
 * Cijela baza živi u memoriji; save() je zapisuje u datoteku (lokalno)
 * ili u Postgres (kad je postavljen DATABASE_URL, npr. na Renderu).
 */
export async function createStore({ file, databaseUrl }, seedFn) {
  let db;
  let persist;

  if (databaseUrl) {
    const { default: pg } = await import('pg');
    const ssl = /sslmode=require/.test(databaseUrl) || process.env.PGSSL === '1' ? { rejectUnauthorized: false } : undefined;
    const pool = new pg.Pool({ connectionString: databaseUrl, ssl, max: 2 });
    await pool.query('CREATE TABLE IF NOT EXISTS coach_state (id int PRIMARY KEY, data jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now())');
    const { rows } = await pool.query('SELECT data FROM coach_state WHERE id = 1');
    db = rows[0]?.data;
    persist = (json) => pool.query(
      'INSERT INTO coach_state (id, data, updated_at) VALUES (1, $1, now()) ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()',
      [json],
    );
    console.log('Pohrana: Postgres');
  } else {
    if (fs.existsSync(file)) db = JSON.parse(fs.readFileSync(file, 'utf8'));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    persist = async (json) => {
      const tmp = `${file}.tmp`;
      fs.writeFileSync(tmp, json);
      fs.renameSync(tmp, file);
    };
    console.log(`Pohrana: ${file}`);
  }

  // zapisi se slijede jedan za drugim; ako dođe više izmjena dok zapis traje, spremi se samo zadnje stanje
  let dirty = false, running = null;
  async function flush() {
    while (dirty) {
      dirty = false;
      try { await persist(JSON.stringify(db, null, databaseUrl ? 0 : 2)); }
      catch (e) { console.error('Spremanje nije uspjelo:', e.message); dirty = true; await new Promise((r) => setTimeout(r, 2000)); }
    }
    running = null;
  }
  const store = {
    get db() { return db; },
    replace(next) { db = next; store.save(); },
    save() { dirty = true; running ||= flush(); return running; },
    flushed: () => running || Promise.resolve(),
  };
  if (!db) { db = seedFn(); await store.save(); }
  return store;
}
