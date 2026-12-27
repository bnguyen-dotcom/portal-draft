// Creates the tables in db/schema.sql. Run with: npm run db:setup
import { readFileSync } from "node:fs";
import nextEnv from "@next/env";
import pg from "pg";

nextEnv.loadEnvConfig(process.cwd(), true);

if (!process.env.DB_PASSWORD) {
  console.error("DB_PASSWORD is empty. Add it to .env.local and save the file.");
  process.exit(1);
}

const client = new pg.Client({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT ?? 5432),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  ssl: { ca: readFileSync("global-bundle.pem", "utf8") },
  connectionTimeoutMillis: 10_000,
});

try {
  await client.connect();
  // Sent as one query, so if any statement fails nothing is created.
  await client.query(readFileSync("db/schema.sql", "utf8"));
  console.log("Tables are ready.");
} catch (error) {
  console.error(`Could not set up the tables: ${error.code ?? ""} ${error.message}`);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => {});
}
