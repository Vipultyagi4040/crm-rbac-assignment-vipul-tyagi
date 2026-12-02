import { createApp } from './app';
import { config } from './config';
import { pool } from './db/pool';

async function start() {
  try {
    await pool.query('SELECT 1 FROM schema_migrations LIMIT 1');
  } catch {
    console.error('\nDatabase is not reachable or not migrated yet. Run `npm run setup` from the project root first.\n');
    process.exit(1);
  }

  createApp().listen(config.port, () => {
    console.log(`API listening on http://localhost:${config.port}`);
  });
}

start();
