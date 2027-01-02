import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createDatabaseConnector } from "@aws-amplifygen3/db-js";
import pg from "pg";

// Keep DATE columns as "YYYY-MM-DD" text. As Date objects, birthdays could
// shift by a day between time zones.
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);

async function getConfig(): Promise<pg.PoolConfig> {
  // Amplify sets these when the app has a backend. The connector signs in with
  // temporary AWS credentials, so there is no database password to store.
  if (
    process.env.AMPLIFY_BACKEND_BRANCH_ARN ||
    process.env.AMPLIFY_BACKEND_URL
  ) {
    return createDatabaseConnector().pgConfig();
  }

  // Otherwise use the RDS settings from .env.local.
  return {
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT ?? 5432),
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    ssl: { ca: readFileSync(join(process.cwd(), "global-bundle.pem"), "utf8") },
    max: 5,
    connectionTimeoutMillis: 10_000,
  };
}

async function createPool() {
  const pool = new pg.Pool(await getConfig());
  // Without this, a dropped idle connection would crash the server.
  pool.on("error", (error) => {
    console.error("Idle database connection failed:", error.message);
  });
  return pool;
}

let poolPromise: Promise<pg.Pool> | undefined;

function getPool() {
  poolPromise ??= createPool().catch((error) => {
    poolPromise = undefined; // Let the next query try again.
    throw error;
  });
  return poolPromise;
}

/** Runs a query on the shared connection pool. Use in server code only. */
export async function query<Row extends pg.QueryResultRow>(
  text: string,
  params?: unknown[],
) {
  const pool = await getPool();
  return pool.query<Row>(text, params);
}

export type Connection = Pick<pg.PoolClient, "query">;

/**
 * Takes one connection for several queries in a transaction. Call `release`
 * when done, with true to close the connection if something went wrong.
 */
export async function connect() {
  const pool = await getPool();
  return pool.connect();
}
