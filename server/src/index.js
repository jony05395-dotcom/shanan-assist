import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import pg from 'pg';
import { newDb } from 'pg-mem';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  assertKnownEntity, canAccessRecord, canCreatePayload, canReadEntity, canWriteEntity,
  isAdmin, normalizeOwnedPayload, relationsAreAccessible, validatePayload,
} from './access-control.js';

const { Pool } = pg;
const port = Number(process.env.PORT || 3001);
const isMemory = process.env.DATABASE_URL === 'memory';
const jwtSecret = process.env.JWT_SECRET || (isMemory ? 'memory-test-secret-at-least-32-characters' : '');
if (!jwtSecret || jwtSecret.length < 32 || jwtSecret === 'development-only-change-me') {
  throw new Error('JWT_SECRET must be configured with at least 32 non-default characters');
}

const uploadDir = path.resolve(process.env.UPLOAD_DIR || './uploads');
await mkdir(uploadDir, { recursive: true });

let pool;
if (isMemory) {
  const memoryDb = newDb();
  const schema = await readFile(new URL('../db/init.sql', import.meta.url), 'utf8');
  memoryDb.public.none(schema);
  const memoryPg = memoryDb.adapters.createPg();
  pool = new memoryPg.Pool();
} else {
  pool = new Pool({ connectionString: process.env.DATABASE_URL });
}

const allowedUploadTypes = new Set([
  'text/csv', 'application/csv', 'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
]);
const upload = multer({
  dest: uploadDir,
  limits: { fileSize: 20 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => callback(null, allowedUploadTypes.has(file.mimetype)),
});

export const app = express();
app.disable('x-powered-by');
app.use(helmet({ crossOriginResourcePolicy: false }));
const configuredOrigins = process.env.APP_ORIGIN?.split(',').map(value => value.trim()).filter(Boolean);
app.use(cors({ origin: configuredOrigins?.length ? configuredOrigins : false }));
app.use(express.json({ limit: '2mb' }));

function publicUser(row) {
  return { id: row.id, email: row.email, role: row.role, app_role: row.app_role };
}

function sign(user) {
  return jwt.sign({ sub: user.id, role: user.role, app_role: user.app_role }, jwtSecret, { expiresIn: '8h' });
}

function requireAuth(req, res, next) {
  const value = req.headers.authorization || '';
  if (!value.match(/^Bearer\s+\S+$/i)) return res.status(401).json({ error: 'Authentication required' });
  try {
    req.auth = jwt.verify(value.replace(/^Bearer\s+/i, ''), jwtSecret, { algorithms: ['HS256'] });
    next();
  } catch {
    res.status(401).json({ error: 'Authentication required' });
  }
}

function rateLimit({ windowMs, max }) {
  const attempts = new Map();
  return (req, res, next) => {
    const key = `${req.ip}:${req.path}`;
    const now = Date.now();
    const current = attempts.get(key);
    if (!current || current.resetAt <= now) attempts.set(key, { count: 1, resetAt: now + windowMs });
    else if (++current.count > max) return res.status(429).json({ error: 'Too many requests; try again later' });
    next();
  };
}

const authLimiter = rateLimit({ windowMs: 15 * 60_000, max: 20 });
const aiLimiter = rateLimit({ windowMs: 60_000, max: 20 });

function rowToRecord(row) {
  return {
    id: row.id,
    entity: row.entity,
    data: row.data || {},
    created_by: row.created_by,
    created_date: row.created_at,
    updated_date: row.updated_at,
  };
}

function publicRecord(record) {
  return {
    id: record.id,
    ...record.data,
    created_by: record.created_by,
    created_date: record.created_date,
    updated_date: record.updated_date,
  };
}

async function accessContext(client = pool) {
  const result = await client.query('SELECT id, entity, data, created_by, created_at, updated_at FROM records');
  const records = result.rows.map(rowToRecord);
  const map = new Map(records.map(record => [`${record.entity}:${record.id}`, record]));
  return { records, lookup: (entity, id) => map.get(`${entity}:${id}`) };
}

function matches(record, filter = {}) {
  return Object.entries(filter).every(([key, expected]) => {
    const actual = record[key];
    if (expected && typeof expected === 'object' && !Array.isArray(expected)) {
      if ('$in' in expected && Array.isArray(expected.$in)) return expected.$in.includes(actual);
      if ('$ne' in expected) return actual !== expected.$ne;
      return false;
    }
    return actual === expected;
  });
}

function parseFilter(raw) {
  if (!raw) return {};
  try { return validatePayload(JSON.parse(raw)); }
  catch (error) { error.status ||= 400; throw error; }
}

function sortRows(rows, sort) {
  if (!sort) return rows;
  const descending = sort.startsWith('-');
  const key = descending ? sort.slice(1) : sort;
  if (!/^[A-Za-z0-9_]+$/.test(key)) return rows;
  return rows.sort((a, b) => {
    const result = a[key] > b[key] ? 1 : a[key] < b[key] ? -1 : 0;
    return descending ? -result : result;
  });
}

function authorizeEntity(req, res, next) {
  try {
    assertKnownEntity(req.params.entity);
    if (!canReadEntity(req.auth, req.params.entity)) return res.status(403).json({ error: 'Forbidden' });
    next();
  } catch (error) { next(error); }
}

app.get('/api/health', async (_req, res) => {
  await pool.query('SELECT 1');
  res.json({ ok: true });
});

app.post('/api/auth/register', authLimiter, async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 8 || password.length > 128) {
    return res.status(400).json({ error: 'Invalid registration details' });
  }
  try {
    const id = randomUUID();
    const hash = await bcrypt.hash(password, 12);
    const result = await pool.query(
      'INSERT INTO users(id,email,password_hash) VALUES($1,$2,$3) RETURNING *',
      [id, email, hash],
    );
    const user = publicUser(result.rows[0]);
    res.status(201).json({ ...user, access_token: sign(user) });
  } catch (error) {
    if (error.code === '23505') return res.status(409).json({ error: 'Email already registered' });
    throw error;
  }
});

app.post('/api/auth/login', authLimiter, async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const result = await pool.query('SELECT * FROM users WHERE email=$1', [email]);
  const row = result.rows[0];
  if (!row || !(await bcrypt.compare(String(req.body?.password || ''), row.password_hash))) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }
  const user = publicUser(row);
  res.json({ ...user, access_token: sign(user) });
});

app.get('/api/auth/me', requireAuth, async (req, res) => {
  const result = await pool.query('SELECT * FROM users WHERE id=$1', [req.auth.sub]);
  if (!result.rows[0]) return res.status(404).json({ error: 'User not found' });
  res.json(publicUser(result.rows[0]));
});

app.get('/api/entities/:entity', requireAuth, authorizeEntity, async (req, res) => {
  const { records, lookup } = await accessContext();
  const filter = parseFilter(req.query.filter);
  let rows = records
    .filter(record => record.entity === req.params.entity)
    .filter(record => canAccessRecord(req.auth, record, lookup, 'read'))
    .map(publicRecord)
    .filter(record => matches(record, filter));
  rows = sortRows(rows, req.query.sort);
  const skip = Math.max(0, Number(req.query.skip) || 0);
  const limit = Math.min(500, Math.max(0, Number(req.query.limit) || rows.length));
  res.json(rows.slice(skip, skip + limit));
});

app.post('/api/entities/:entity', requireAuth, authorizeEntity, async (req, res) => {
  const validated = validatePayload(req.body);
  if (!canCreatePayload(req.auth, req.params.entity, validated)) return res.status(403).json({ error: 'Forbidden' });
  const input = normalizeOwnedPayload(req.auth, req.params.entity, validated);
  const { lookup } = await accessContext();
  if (!relationsAreAccessible(req.auth, input, lookup)) return res.status(404).json({ error: 'Related record not found' });
  const id = randomUUID();
  const result = await pool.query(
    'INSERT INTO records(id,entity,data,created_by) VALUES($1,$2,$3,$4) RETURNING *',
    [id, req.params.entity, input, req.auth.sub],
  );
  res.status(201).json({ id, ...result.rows[0].data });
});

app.post('/api/entities/:entity/bulk', requireAuth, authorizeEntity, async (req, res) => {
  if (!Array.isArray(req.body) || req.body.length > 500) return res.status(400).json({ error: 'Invalid bulk request' });
  const created = [];
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { lookup } = await accessContext(client);
    for (const raw of req.body) {
      const validated = validatePayload(raw);
      if (!canCreatePayload(req.auth, req.params.entity, validated)) {
        const error = new Error('Forbidden'); error.status = 403; throw error;
      }
      const data = normalizeOwnedPayload(req.auth, req.params.entity, validated);
      if (!relationsAreAccessible(req.auth, data, lookup)) {
        const error = new Error('Related record not found'); error.status = 404; throw error;
      }
      const id = randomUUID();
      await client.query('INSERT INTO records(id,entity,data,created_by) VALUES($1,$2,$3,$4)', [id, req.params.entity, data, req.auth.sub]);
      created.push({ id, ...data });
    }
    await client.query('COMMIT');
    res.status(201).json(created);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
});

app.put('/api/entities/:entity/:id', requireAuth, authorizeEntity, async (req, res) => {
  if (!canWriteEntity(req.auth, req.params.entity)) return res.status(403).json({ error: 'Forbidden' });
  const { lookup } = await accessContext();
  const record = lookup(req.params.entity, req.params.id);
  if (!canAccessRecord(req.auth, record, lookup, 'write')) return res.status(404).json({ error: 'Record not found' });
  const data = normalizeOwnedPayload(req.auth, req.params.entity, validatePayload(req.body));
  if (!relationsAreAccessible(req.auth, data, lookup)) return res.status(404).json({ error: 'Related record not found' });
  const result = await pool.query(
    "UPDATE records SET data=data || $1::jsonb, updated_at=now() WHERE entity=$2 AND id=$3 RETURNING *",
    [JSON.stringify(data), req.params.entity, req.params.id],
  );
  res.json({ id: result.rows[0].id, ...result.rows[0].data });
});

app.delete('/api/entities/:entity/:id', requireAuth, authorizeEntity, async (req, res) => {
  if (!canWriteEntity(req.auth, req.params.entity)) return res.status(403).json({ error: 'Forbidden' });
  const { lookup } = await accessContext();
  const record = lookup(req.params.entity, req.params.id);
  if (!canAccessRecord(req.auth, record, lookup, 'write')) return res.status(404).json({ error: 'Record not found' });
  await pool.query('DELETE FROM records WHERE entity=$1 AND id=$2', [req.params.entity, req.params.id]);
  res.status(204).end();
});

app.post('/api/upload', requireAuth, upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'A CSV or Excel file is required' });
  const id = randomUUID();
  await pool.query(
    'INSERT INTO files(id,original_name,stored_name,mime_type,size_bytes,created_by) VALUES($1,$2,$3,$4,$5,$6)',
    [id, req.file.originalname, req.file.filename, req.file.mimetype, req.file.size, req.auth.sub],
  );
  res.status(201).json({ file_id: id, file_url: `/api/files/${id}` });
});

app.get('/api/files/:id', requireAuth, async (req, res) => {
  const result = await pool.query('SELECT * FROM files WHERE id=$1', [req.params.id]);
  const file = result.rows[0];
  if (!file || (file.created_by !== req.auth.sub && !isAdmin(req.auth))) return res.status(404).json({ error: 'File not found' });
  res.type(file.mime_type || 'application/octet-stream');
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(file.original_name)}`);
  res.sendFile(path.join(uploadDir, file.stored_name));
});

app.delete('/api/files/:id', requireAuth, async (req, res) => {
  const result = await pool.query('SELECT * FROM files WHERE id=$1', [req.params.id]);
  const file = result.rows[0];
  if (!file || (file.created_by !== req.auth.sub && !isAdmin(req.auth))) return res.status(404).json({ error: 'File not found' });
  await pool.query('DELETE FROM files WHERE id=$1', [req.params.id]);
  await unlink(path.join(uploadDir, file.stored_name)).catch(() => {});
  res.status(204).end();
});

app.post('/api/ai/invoke', requireAuth, aiLimiter, async (req, res) => {
  if (!process.env.OPENAI_API_KEY) return res.status(503).json({ error: 'OPENAI_API_KEY is not configured' });
  const prompt = String(req.body?.prompt || '');
  if (!prompt || prompt.length > 50_000) return res.status(400).json({ error: 'Invalid AI request' });
  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
      messages: [{ role: 'user', content: prompt }],
      response_format: req.body.response_json_schema ? { type: 'json_object' } : undefined,
    }),
  });
  const data = await response.json();
  if (!response.ok) return res.status(response.status).json({ error: data.error?.message || 'OpenAI request failed' });
  const text = data.choices?.[0]?.message?.content || '';
  try { res.json(JSON.parse(text)); } catch { res.json({ text }); }
});

app.use((error, _req, res, _next) => {
  if (error instanceof multer.MulterError) return res.status(400).json({ error: error.message });
  if (!error.status || error.status >= 500) console.error(error);
  res.status(error.status || 500).json({ error: error.status ? error.message : 'Internal server error' });
});

const isEntryPoint = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntryPoint) app.listen(port, () => console.log(`Shanan Assist API listening on ${port}`));

export { pool };
