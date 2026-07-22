import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import pg from 'pg';
import { newDb } from 'pg-mem';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const { Pool } = pg;
const app = express();
const port = Number(process.env.PORT || 3001);
const jwtSecret = process.env.JWT_SECRET || 'development-only-change-me';
const uploadDir = path.resolve(process.env.UPLOAD_DIR || './uploads');
await mkdir(uploadDir, { recursive: true });

let pool;
if (process.env.DATABASE_URL === 'memory') {
  const memoryDb = newDb();
  const schema = await readFile(new URL('../db/init.sql', import.meta.url), 'utf8');
  memoryDb.public.none(schema);
  const memoryPg = memoryDb.adapters.createPg();
  pool = new memoryPg.Pool();
} else {
  pool = new Pool({ connectionString: process.env.DATABASE_URL });
}
const upload = multer({ dest: uploadDir, limits: { fileSize: 20 * 1024 * 1024 } });

app.use(helmet({ crossOriginResourcePolicy: false }));
app.use(cors({ origin: process.env.APP_ORIGIN?.split(',') || true }));
app.use(express.json({ limit: '2mb' }));
app.use('/uploads', express.static(uploadDir));

function publicUser(row) {
  return { id: row.id, email: row.email, role: row.role, app_role: row.app_role };
}

function sign(user) {
  return jwt.sign({ sub: user.id, role: user.role, app_role: user.app_role }, jwtSecret, { expiresIn: '7d' });
}

function requireAuth(req, res, next) {
  const value = req.headers.authorization || '';
  try {
    req.auth = jwt.verify(value.replace(/^Bearer\s+/i, ''), jwtSecret);
    next();
  } catch {
    res.status(401).json({ error: 'Authentication required' });
  }
}

function matches(record, filter = {}) {
  return Object.entries(filter).every(([key, expected]) => {
    const actual = record[key];
    if (expected && typeof expected === 'object' && !Array.isArray(expected)) {
      if ('$in' in expected) return expected.$in.includes(actual);
      if ('$ne' in expected) return actual !== expected.$ne;
    }
    return actual === expected;
  });
}

function sortRows(rows, sort) {
  if (!sort) return rows;
  const descending = sort.startsWith('-');
  const key = descending ? sort.slice(1) : sort;
  return rows.sort((a, b) => {
    const result = a[key] > b[key] ? 1 : a[key] < b[key] ? -1 : 0;
    return descending ? -result : result;
  });
}

app.get('/api/health', async (_req, res) => {
  await pool.query('SELECT 1');
  res.json({ ok: true });
});

app.post('/api/auth/register', async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password || password.length < 8) return res.status(400).json({ error: 'Invalid registration details' });
  try {
    const id = randomUUID();
    const hash = await bcrypt.hash(password, 12);
    const result = await pool.query(
      'INSERT INTO users(id,email,password_hash) VALUES($1,$2,$3) RETURNING *',
      [id, email.trim().toLowerCase(), hash]
    );
    const user = publicUser(result.rows[0]);
    res.status(201).json({ ...user, access_token: sign(user) });
  } catch (error) {
    if (error.code === '23505') return res.status(409).json({ error: 'Email already registered' });
    throw error;
  }
});

app.post('/api/auth/login', async (req, res) => {
  const result = await pool.query('SELECT * FROM users WHERE email=$1', [(req.body.email || '').trim().toLowerCase()]);
  const row = result.rows[0];
  if (!row || !(await bcrypt.compare(req.body.password || '', row.password_hash))) {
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

app.get('/api/entities/:entity', requireAuth, async (req, res) => {
  const result = await pool.query('SELECT id, data, created_by, created_at, updated_at FROM records WHERE entity=$1', [req.params.entity]);
  let rows = result.rows.map(row => ({ id: row.id, ...row.data, created_by: row.created_by, created_date: row.created_at, updated_date: row.updated_at }));
  const filter = req.query.filter ? JSON.parse(req.query.filter) : {};
  rows = sortRows(rows.filter(row => matches(row, filter)), req.query.sort);
  const skip = Number(req.query.skip || 0);
  const limit = Number(req.query.limit || rows.length);
  res.json(rows.slice(skip, skip + limit));
});

app.post('/api/entities/:entity', requireAuth, async (req, res) => {
  const id = randomUUID();
  const result = await pool.query(
    'INSERT INTO records(id,entity,data,created_by) VALUES($1,$2,$3,$4) RETURNING *',
    [id, req.params.entity, req.body || {}, req.auth.sub]
  );
  res.status(201).json({ id, ...result.rows[0].data });
});

app.post('/api/entities/:entity/bulk', requireAuth, async (req, res) => {
  const created = [];
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const data of req.body || []) {
      const id = randomUUID();
      await client.query('INSERT INTO records(id,entity,data,created_by) VALUES($1,$2,$3,$4)', [id, req.params.entity, data, req.auth.sub]);
      created.push({ id, ...data });
    }
    await client.query('COMMIT');
    res.status(201).json(created);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
});

app.put('/api/entities/:entity/:id', requireAuth, async (req, res) => {
  const result = await pool.query(
    "UPDATE records SET data=data || $1::jsonb, updated_at=now() WHERE entity=$2 AND id=$3 RETURNING *",
    [JSON.stringify(req.body || {}), req.params.entity, req.params.id]
  );
  if (!result.rows[0]) return res.status(404).json({ error: 'Record not found' });
  res.json({ id: result.rows[0].id, ...result.rows[0].data });
});

app.delete('/api/entities/:entity/:id', requireAuth, async (req, res) => {
  await pool.query('DELETE FROM records WHERE entity=$1 AND id=$2', [req.params.entity, req.params.id]);
  res.status(204).end();
});

app.post('/api/upload', requireAuth, upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'File is required' });
  const id = randomUUID();
  await pool.query(
    'INSERT INTO files(id,original_name,stored_name,mime_type,size_bytes,created_by) VALUES($1,$2,$3,$4,$5,$6)',
    [id, req.file.originalname, req.file.filename, req.file.mimetype, req.file.size, req.auth.sub]
  );
  res.status(201).json({ file_id: id, file_url: `/uploads/${req.file.filename}` });
});

app.post('/api/ai/invoke', requireAuth, async (req, res) => {
  if (!process.env.OPENAI_API_KEY) return res.status(503).json({ error: 'OPENAI_API_KEY is not configured' });
  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: process.env.OPENAI_MODEL || 'gpt-4o-mini', messages: [{ role: 'user', content: req.body.prompt || '' }], response_format: req.body.response_json_schema ? { type: 'json_object' } : undefined })
  });
  const data = await response.json();
  if (!response.ok) return res.status(response.status).json({ error: data.error?.message || 'OpenAI request failed' });
  const text = data.choices?.[0]?.message?.content || '';
  try { res.json(JSON.parse(text)); } catch { res.json({ text }); }
});

app.use((error, _req, res, _next) => {
  console.error(error);
  res.status(500).json({ error: 'Internal server error' });
});

app.listen(port, () => console.log(`Shanan Assist API listening on ${port}`));
