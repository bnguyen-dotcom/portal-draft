import { readFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";

// Keep DATE columns as "YYYY-MM-DD" text. As Date objects, birthdays could
// shift by a day between time zones.
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);

let pool: pg.Pool | undefined;

/** Returns the shared database connection pool. Use in server code only. */
export function getPool() {
  if (!pool) {
    pool = new pg.Pool({
      host: process.env.DB_HOST,
      port: Number(process.env.DB_PORT ?? 5432),
      database: process.env.DB_NAME,
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      ssl: {
        ca: readFileSync(join(process.cwd(), "global-bundle.pem"), "utf8"),
      },
      max: 5,
      connectionTimeoutMillis: 10_000,
    });
    // Without this, a dropped idle connection would crash the server.
    pool.on("error", (error) => {
      console.error("Idle database connection failed:", error.message);
    });
  }
  return pool;
}
