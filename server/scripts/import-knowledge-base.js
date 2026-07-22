import pg from 'pg';
import { importKnowledgeBase } from '../src/knowledge-base-import.js';

const directory = process.argv[2];
if (!directory) throw new Error('Usage: npm run import:knowledge-base -- /imports');

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const client = await pool.connect();
try {
  const summary = await importKnowledgeBase(client, directory);
  for (const [entity, counts] of Object.entries(summary)) {
    process.stdout.write(`${entity}: ${counts.inserted} inserted, ${counts.updated} updated, ${counts.total} total.\n`);
  }
} finally {
  client.release();
  await pool.end();
}
