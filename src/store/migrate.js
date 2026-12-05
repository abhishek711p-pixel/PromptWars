import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const MIGRATIONS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'db', 'migrations');

/**
 * Applies every .sql file in db/migrations that has not run yet, in name order.
 * Each file runs with its bookkeeping row as one multi-statement batch, which
 * Postgres executes as a single transaction: a failing file leaves no trace.
 * `db` needs query(text, params) and exec(text).
 */
export async function runMigrations(db, { dir = MIGRATIONS_DIR, logger = console } = {}) {
  await db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    name TEXT PRIMARY KEY,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  const { rows } = await db.query('SELECT name FROM schema_migrations');
  const applied = new Set(rows.map((r) => r.name));
  const files = (await readdir(dir)).filter((f) => /^\d{3}_[a-z0-9_]+\.sql$/.test(f)).sort();
  const ran = [];
  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = await readFile(path.join(dir, file), 'utf8');
    await db.exec(`BEGIN;\n${sql}\nINSERT INTO schema_migrations (name) VALUES ('${file}') ON CONFLICT (name) DO NOTHING;\nCOMMIT;`);
    ran.push(file);
    logger.info?.(`Applied migration ${file}`);
  }
  return ran;
}
