import pg from 'pg';
import { createPostgresStore } from './postgresStore.js';
import { createMemoryStore } from './memoryStore.js';
import { runMigrations } from './migrate.js';

/**
 * Picks the storage backend:
 *  - DATABASE_URL set: Postgres (Neon). Migrations run at start-up unless
 *    DB_AUTO_MIGRATE=false.
 *  - otherwise: the in-memory development store, clearly reported as
 *    non-persistent through /api/session and /api/health.
 */
export function createStoreFromEnv(env = process.env, logger = console) {
  if (!env.DATABASE_URL) {
    if (env.NODE_ENV !== 'test') logger.warn?.('DATABASE_URL is not set. Using the in-memory store: progress is lost when the server restarts.');
    return createMemoryStore();
  }
  const pool = new pg.Pool({
    connectionString: env.DATABASE_URL,
    max: Number(env.DB_POOL_MAX) || 5,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    query_timeout: 8_000,
  });
  // An idle client error must never crash the process.
  pool.on('error', (err) => logger.error?.(`Postgres pool error: ${err.message}`));
  const db = { query: (text, params) => pool.query(text, params), exec: (text) => pool.query(text) };
  const store = createPostgresStore(db, { onClose: () => pool.end() });
  store.migrate = () => runMigrations(db, { logger });
  store.autoMigrate = env.DB_AUTO_MIGRATE !== 'false';
  return store;
}
