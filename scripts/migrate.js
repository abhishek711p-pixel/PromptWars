import pg from 'pg';
import { runMigrations } from '../src/store/migrate.js';

// Usage: npm run db:migrate (reads DATABASE_URL from .env or the environment).
if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is not set.');
  process.exit(1);
}
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
try {
  const ran = await runMigrations({ query: (t, p) => pool.query(t, p), exec: (t) => pool.query(t) });
  console.log(ran.length ? `Applied: ${ran.join(', ')}` : 'Database is up to date.');
} catch (err) {
  console.error(`Migration failed: ${err.message}`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
