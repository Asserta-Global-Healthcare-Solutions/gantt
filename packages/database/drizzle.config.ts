import { defineConfig } from 'drizzle-kit';

// `drizzle-kit generate` solo diff-ea el esquema (no necesita BD). Las migraciones con constraints
// avanzadas (triggers, roles, grants) son SQL escrito a mano: `drizzle-kit generate --custom`.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/schema/index.ts',
  out: './migrations',
  strict: true,
  verbose: true,
});
