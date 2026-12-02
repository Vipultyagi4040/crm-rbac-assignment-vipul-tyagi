// Creates server/.env from server/.env.example on first run so `npm run setup`
// works out of the box. An existing .env is never overwritten.
import { copyFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const example = join(root, 'server', '.env.example');
const target = join(root, 'server', '.env');

if (existsSync(target)) {
  console.log('server/.env already exists - leaving it as is.');
} else {
  copyFileSync(example, target);
  console.log('Created server/.env from .env.example (edit DATABASE_URL if your Postgres differs).');
}
