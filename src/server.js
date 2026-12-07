// Entry point: opens the database, seeds sample data if it is empty, then starts listening.
import { config } from './config.js';
import { createApp } from './app.js';
import { openDatabase } from './db/database.js';
import { seedIfEmpty } from './db/seed.js';

async function main() {
  const db = await openDatabase();
  // Free hosting plans have no permanent disk, so the database may start empty after a restart.
  const seeded = await seedIfEmpty(db);
  if (seeded) console.log('Database was empty: sample data loaded.');

  const app = createApp({ db });
  app.listen(config.port, () => {
    console.log(`Library system running at http://localhost:${config.port}`);
    if (config.sessionSecret === 'dev-only-secret-change-me') {
      console.warn('Warning: SESSION_SECRET is not set. Set it in .env or on your hosting platform.');
    }
  });
}

main().catch((err) => {
  console.error('Server failed to start:', err);
  process.exit(1);
});
