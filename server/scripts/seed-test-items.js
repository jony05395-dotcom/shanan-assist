import pg from 'pg';
import { extractTestItemsFromWorkbook, upsertTestItems } from '../src/test-item-seed.js';

const { Pool } = pg;
const sourcePath = process.argv[2];
if (!sourcePath) {
  throw new Error('Usage: npm run seed:test-items -- /imports/protocol.xlsx');
}

const items = extractTestItemsFromWorkbook(sourcePath);

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const client = await pool.connect();

try {
  const result = await upsertTestItems(client, items);
  process.stdout.write(`TestItem seed completed: ${result.inserted} inserted, ${result.updated} updated, ${result.total} total.\n`);
} finally {
  client.release();
  await pool.end();
}
