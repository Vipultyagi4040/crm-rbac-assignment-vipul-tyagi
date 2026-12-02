import fs from 'node:fs';
import path from 'node:path';
import { Pool } from 'pg';
import { PERMISSIONS } from '../permissions/catalog';

const MIGRATIONS_DIR = path.join(__dirname, 'migrations');

/**
 * Tiny forward-only migration runner: applies every *.sql file in /migrations
 * that hasn't been recorded in schema_migrations yet, each in its own transaction.
 */
export async function runMigrations(pool: Pool, log = console.log): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name       text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )`);

  const applied = new Set(
    (await pool.query<{ name: string }>('SELECT name FROM schema_migrations')).rows.map((r) => r.name),
  );
  const files = fs.readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort();

  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
      await client.query('COMMIT');
      log(`  applied ${file}`);
    } catch (err) {
      await client.query('ROLLBACK');
      throw new Error(`Migration ${file} failed: ${(err as Error).message}`);
    } finally {
      client.release();
    }
  }

  await syncPermissionCatalog(pool);
}

/** Upserts the code-defined permission catalogue into the permissions table. */
export async function syncPermissionCatalog(pool: Pool): Promise<void> {
  for (const [index, p] of PERMISSIONS.entries()) {
    await pool.query(
      `INSERT INTO permissions (key, label, description, category, sort_order)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (key) DO UPDATE
         SET label = EXCLUDED.label, description = EXCLUDED.description,
             category = EXCLUDED.category, sort_order = EXCLUDED.sort_order`,
      [p.key, p.label, p.description, p.category, index],
    );
  }
}

/** Drops everything in the public schema. Used by `npm run db:reset` and the tests. */
export async function dropAll(pool: Pool): Promise<void> {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
}
