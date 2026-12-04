import 'dotenv/config';
import { getDb, runMigrations } from './database';

async function main() {
  const db = await getDb();
  const applied = await runMigrations(db);
  console.log(
    applied.length > 0
      ? `[Ghrab Dashboard Migrate] Applied migrations: ${applied.join(', ')}`
      : '[Ghrab Dashboard Migrate] Shared database schema is already up to date.'
  );
  process.exit(0);
}

main().catch((err) => {
  console.error('[Ghrab Dashboard Migrate] Failed:', err);
  process.exit(1);
});
