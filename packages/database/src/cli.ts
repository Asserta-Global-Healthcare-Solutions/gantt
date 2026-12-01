// CLI: `node packages/database/src/cli.ts <migrate|seed>` (pnpm db:migrate / pnpm db:seed).
import { createDb, createPool } from './client.ts';
import { runMigrations } from './migrate.ts';
import { seedSynthetic } from './seeds/synthetic.ts';

const command = process.argv[2];
const url = process.env['DATABASE_URL'];

if (!url) {
  console.error('DATABASE_URL no definida (cuenta asserta_migrator). Vea .env.example.');
  process.exit(1);
}

try {
  if (command === 'migrate') {
    await runMigrations(url);
    process.stdout.write('db:migrate OK\n');
  } else if (command === 'seed') {
    const pool = createPool(url, 1);
    try {
      const summary = await seedSynthetic(createDb(pool));
      process.stdout.write(`db:seed OK ${JSON.stringify(summary)}\n`);
    } finally {
      await pool.end();
    }
  } else {
    console.error(`Comando desconocido: ${String(command)} (use migrate o seed)`);
    process.exit(1);
  }
} catch (error) {
  // Drizzle envuelve el error de PostgreSQL en `cause`: es el mensaje util (sin la SQL ni parametros).
  const cause = error instanceof Error ? error.cause : undefined;
  console.error(
    cause instanceof Error ? cause.message : error instanceof Error ? error.message : error,
  );
  process.exit(1);
}
