/**
 * Runs a SQL file against `DATABASE_URL`. Used by `npm run db:push` to apply
 * the RLS helper functions, grants and triggers in `supabase/access/` that
 * `drizzle-kit push` does not manage.
 *
 * Usage: node scripts/apply-sql.mjs <file.sql>
 */

import "dotenv/config";
import postgres from "postgres";

const file = process.argv[2];
if (!file) {
  console.error("Usage: node scripts/apply-sql.mjs <file.sql>");
  process.exit(1);
}

const sql = postgres(process.env.DATABASE_URL, {
  prepare: false,
  max: 1,
  onnotice: () => {},
});
try {
  await sql.begin((tx) => tx.file(file));
  console.log(`Applied ${file}`);
} finally {
  await sql.end();
}
