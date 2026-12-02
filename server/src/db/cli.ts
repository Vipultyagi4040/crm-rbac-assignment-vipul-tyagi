import { pool } from './pool';
import { dropAll, runMigrations } from './migrate';
import { DEMO_PASSWORD, ORGS, seedDatabase } from './seed';

async function main() {
  const command = process.argv[2];

  if (command === 'reset') {
    console.log('Dropping all tables...');
    await dropAll(pool);
  }
  if (command === 'migrate' || command === 'reset') {
    console.log('Running migrations...');
    await runMigrations(pool);
  }
  if (command === 'seed' || command === 'reset') {
    console.log('Seeding demo organisations...');
    await seedDatabase(pool);
    console.log(`\nDone. Every demo account uses the password: ${DEMO_PASSWORD}\n`);
    for (const org of ORGS) {
      console.log(`  Workspace "${org.slug}" (${org.name})`);
      for (const u of org.users) {
        console.log(`    ${u.email.padEnd(22)} ${u.owner ? 'Owner' : (u.template ?? 'No template')}`);
      }
    }
  }
  if (!['migrate', 'seed', 'reset'].includes(command)) {
    console.error('Usage: tsx src/db/cli.ts <migrate|seed|reset>');
    process.exitCode = 1;
  }
}

main()
  .catch((err) => {
    console.error(`\n${err.message}`);
    if (String(err.message).includes('ECONNREFUSED')) {
      console.error('Could not reach Postgres. Is it running? Check DATABASE_URL in server/.env');
    }
    process.exitCode = 1;
  })
  .finally(() => pool.end());
