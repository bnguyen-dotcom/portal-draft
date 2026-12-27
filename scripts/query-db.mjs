// Shows data from the Amplify database. Read-only, so it can't change anything.
//
//   node scripts/query-db.mjs "SELECT * FROM students LIMIT 10"
//   node scripts/query-db.mjs "SELECT * FROM students LIMIT 10" preview
//
// Uses the live (production) database unless you add "preview".
// Sign in first with: aws login
import { createDatabaseConnector } from "@aws-amplifygen3/db-js";
import pg from "pg";

const APP_ARN = "arn:aws:amplifygen3:us-east-2:814069313308:app/portal-draft";
const databases = {
  production: {
    branch: "environment/production/branch/production",
    host: "portal-draft.db.amplify.app",
  },
  preview: {
    branch: "environment/preview/branch/source-upload",
    host: "source-upload-185670--portal-draft.db.amplify.app",
  },
};

const [sql, environment = "production"] = process.argv.slice(2);
if (!sql || !Object.hasOwn(databases, environment)) {
  console.error('Usage: node scripts/query-db.mjs "SELECT ..." [preview]');
  process.exit(1);
}

const { branch, host } = databases[environment];
process.env.AWS_REGION ??= "us-east-2";
process.env.AMPLIFY_BACKEND_BRANCH_ARN = `${APP_ARN}/${branch}`;
process.env.AMPLIFY_DATABASE_HOST = host;
process.env.AMPLIFY_DATABASE_PORT = "5432";
process.env.AMPLIFY_DATABASE_NAME = "amplify";

// Show dates as plain text, such as 2015-05-04.
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);

let client;
try {
  client = new pg.Client(await createDatabaseConnector().pgConfig());
  await client.connect();
  await client.query("BEGIN READ ONLY");
  // Extended mode allows only one statement, so the query can't end the
  // read-only transaction and then change data.
  const { rows } = await client.query({ text: sql, queryMode: "extended" });
  console.table(rows);
  console.log(`${rows.length} rows from ${environment}`);
} catch (error) {
  console.error(`Query failed: ${error.message}`);
  process.exitCode = 1;
} finally {
  await client?.end().catch(() => {});
}
