import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { mkdtemp, rm } from 'node:fs/promises';
import request from 'supertest';

let app;
let pool;
let uploadDir;

async function register(email) {
  const response = await request(app).post('/api/auth/register').send({ email, password: 'correct-horse-battery' });
  assert.equal(response.status, 201);
  return response.body;
}

async function login(email) {
  const response = await request(app).post('/api/auth/login').send({ email, password: 'correct-horse-battery' });
  assert.equal(response.status, 200);
  return response.body.access_token;
}

const auth = token => ({ Authorization: `Bearer ${token}` });

before(async () => {
  uploadDir = await mkdtemp(path.join(os.tmpdir(), 'shanan-uploads-'));
  process.env.DATABASE_URL = 'memory';
  process.env.JWT_SECRET = 'test-secret-with-at-least-32-characters';
  process.env.UPLOAD_DIR = uploadDir;
  ({ app, pool } = await import('../src/index.js'));
});

after(async () => {
  await pool.end();
  await rm(uploadDir, { recursive: true, force: true });
});

test('users are isolated from assessments and their child records', async () => {
  const alice = await register('alice@example.com');
  const bob = await register('bob@example.com');

  const assessment = await request(app)
    .post('/api/entities/Assessment')
    .set(auth(alice.access_token))
    .send({ workspace_mode: 'Learning', learning_owner_user_id: bob.id, subject_code: 'ANON-1' });
  assert.equal(assessment.status, 201);
  assert.equal(assessment.body.learning_owner_user_id, alice.id, 'server must prevent owner spoofing');

  const response = await request(app)
    .post('/api/entities/Response')
    .set(auth(alice.access_token))
    .send({ assessment_id: assessment.body.id, item_number: 1, response_text: 'anonymous response' });
  assert.equal(response.status, 201);

  const bobAssessments = await request(app).get('/api/entities/Assessment').set(auth(bob.access_token));
  assert.equal(bobAssessments.status, 200);
  assert.deepEqual(bobAssessments.body, []);

  const bobResponses = await request(app)
    .get(`/api/entities/Response?filter=${encodeURIComponent(JSON.stringify({ assessment_id: assessment.body.id }))}`)
    .set(auth(bob.access_token));
  assert.equal(bobResponses.status, 200);
  assert.deepEqual(bobResponses.body, []);

  assert.equal((await request(app).put(`/api/entities/Assessment/${assessment.body.id}`).set(auth(bob.access_token)).send({ status: 'Completed' })).status, 404);
  assert.equal((await request(app).delete(`/api/entities/Assessment/${assessment.body.id}`).set(auth(bob.access_token))).status, 404);
  assert.equal((await request(app).post('/api/entities/Response').set(auth(bob.access_token)).send({ assessment_id: assessment.body.id, item_number: 2 })).status, 404);
});

test('entity allowlist and role restrictions protect shared reference data', async () => {
  const learner = await register('learner@example.com');
  assert.equal((await request(app).get('/api/entities/DefinitelyNotAnEntity').set(auth(learner.access_token))).status, 404);
  assert.equal((await request(app).post('/api/entities/TestItem').set(auth(learner.access_token)).send({ item_number: 1 })).status, 403);
  assert.equal((await request(app).post('/api/entities/Assessment').set(auth(learner.access_token)).send({ workspace_mode: 'Professional' })).status, 403);
  assert.equal((await request(app).post('/api/entities/AIScoring').set(auth(learner.access_token)).send({ assessment_id: 'missing' })).status, 403);
  assert.equal((await request(app).post('/api/entities/Assessment').set(auth(learner.access_token)).send({ workspace_mode: 'Learning' })).status, 201);
  assert.equal((await request(app).get('/api/entities/AIProviderSettings').set(auth(learner.access_token))).status, 403);

  await pool.query("UPDATE users SET app_role='professional' WHERE id=$1", [learner.id]);
  const professionalToken = await login('learner@example.com');
  assert.equal((await request(app).post('/api/entities/TestItem').set(auth(professionalToken)).send({ item_number: 1, test_version: 'v1' })).status, 201);
});

test('uploaded files are private to their owner and validated by type', async () => {
  const owner = await register('file-owner@example.com');
  const other = await register('file-other@example.com');

  const rejected = await request(app)
    .post('/api/upload').set(auth(owner.access_token))
    .attach('file', Buffer.from('not a spreadsheet'), { filename: 'payload.exe', contentType: 'application/octet-stream' });
  assert.equal(rejected.status, 400);

  const uploaded = await request(app)
    .post('/api/upload').set(auth(owner.access_token))
    .attach('file', Buffer.from('item,response\n1,hello'), { filename: 'protocol.csv', contentType: 'text/csv' });
  assert.equal(uploaded.status, 201);
  assert.match(uploaded.body.file_url, /^\/api\/files\//);

  assert.equal((await request(app).get(uploaded.body.file_url).set(auth(other.access_token))).status, 404);
  const downloaded = await request(app).get(uploaded.body.file_url).set(auth(owner.access_token));
  assert.equal(downloaded.status, 200);
  assert.match(downloaded.headers['content-disposition'], /protocol.csv/);
});

test('legacy ownership fields and explicit admins remain supported', async () => {
  const owner = await register('legacy-owner@example.com');
  const stranger = await register('legacy-stranger@example.com');
  const legacyId = '11111111-1111-4111-8111-111111111111';
  await pool.query(
    "INSERT INTO records(id,entity,data,created_by) VALUES($1,'Assessment',$2,NULL)",
    [legacyId, { evaluator_id: owner.id, subject_code: 'LEGACY-ANON' }],
  );

  const ownerRows = await request(app).get('/api/entities/Assessment').set(auth(owner.access_token));
  assert.equal(ownerRows.body.some(row => row.id === legacyId), true);
  const strangerRows = await request(app).get('/api/entities/Assessment').set(auth(stranger.access_token));
  assert.equal(strangerRows.body.some(row => row.id === legacyId), false);

  await pool.query("UPDATE users SET role='admin', app_role='admin' WHERE id=$1", [stranger.id]);
  const adminToken = await login('legacy-stranger@example.com');
  const adminRows = await request(app).get('/api/entities/Assessment').set(auth(adminToken));
  assert.equal(adminRows.body.some(row => row.id === legacyId), true);
});
