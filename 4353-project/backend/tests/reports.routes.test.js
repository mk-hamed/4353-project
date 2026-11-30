const request = require('supertest');
const jwt = require('jsonwebtoken');
const app = require('../app');
const db = require('../db/pool');
const repository = require('../repositories/reportRepository');
const queue = require('../services/queueService');
const { JWT_SECRET } = require('../config');

const endpoints = ['participation', 'services', 'stats'];
const adminToken = jwt.sign({ id: 1, role: 'admin' }, JWT_SECRET);
const userToken = jwt.sign({ id: 2, role: 'user' }, JWT_SECRET);
const get = (endpoint, query = {}) => request(app).get(`/api/reports/${endpoint}`)
  .set('Authorization', `Bearer ${adminToken}`).query(query);

// Three served visits (10, 20, 60 min), one cancellation (excluded from wait),
// two waiting visits, and an older served visit outside the primary date range.
async function insertEntry(serviceId, userId, status, joinedAt, endedAt = null) {
  const { rows } = await db.query(`INSERT INTO "QueueEntry"
    ("queueId", "userId", "priorityRank", status, "joinedAt", "endedAt")
    SELECT "queueId", $2, 2, $3, $4, $5 FROM "Queue" WHERE "serviceId" = $1
    RETURNING "entryId"`, [serviceId, userId, status, joinedAt, endedAt]);
  return rows[0].entryId;
}

beforeEach(async () => {
  await db.query('TRUNCATE "QueueEntry" RESTART IDENTITY');
  await insertEntry(1, 2, 'served', '2026-11-01T09:00:00Z', '2026-11-01T09:10:00Z');
  await insertEntry(1, 2, 'served', '2026-11-01T10:00:00Z', '2026-11-01T10:20:00Z');
  await insertEntry(2, 2, 'served', '2026-11-01T11:00:00Z', '2026-11-01T12:00:00Z');
  await insertEntry(1, 2, 'canceled', '2026-11-01T12:00:00Z', '2026-11-01T14:00:00Z');
  await insertEntry(1, 2, 'waiting', '2026-11-01T13:00:00Z');
  await insertEntry(2, 9001, 'waiting', '2026-11-01T14:00:00Z');
  await insertEntry(2, 1, 'served', '2026-10-31T23:30:00Z', '2026-11-01T00:00:00Z');
});

const day = { from: '2026-11-01', to: '2026-11-01' };

describe.each(endpoints)('GET /api/reports/%s authorization and validation', (endpoint) => {
  test('requires authentication, even when query input is invalid', async () => {
    const response = await request(app).get(`/api/reports/${endpoint}?serviceId=bad`);
    expect(response.status).toBe(401);
    expect(response.body).toEqual({ error: 'Authentication required' });
  });

  test.each(['invalid', jwt.sign({ id: 1, role: 'admin' }, JWT_SECRET, { expiresIn: -1 }),
    jwt.sign({ id: 1, role: 'admin' }, 'wrong-secret')])('rejects invalid/expired/forged tokens', async (token) => {
    expect((await request(app).get(`/api/reports/${endpoint}`)
      .set('Authorization', `Bearer ${token}`)).status).toBe(401);
  });

  test('denies regular users and ignores a claimed admin role in the query', async () => {
    const response = await request(app).get(`/api/reports/${endpoint}?role=admin&userId=1`)
      .set('Authorization', `Bearer ${userToken}`);
    expect(response.status).toBe(403);
    expect(response.body).toHaveProperty('error');
  });

  test('allows a real admin login and prevents caching report data', async () => {
    const login = await request(app).post('/api/auth/login')
      .send({ email: 'admin@queuesmart.test', password: 'Queue123!' });
    expect(login.status).toBe(200);
    const response = await request(app).get(`/api/reports/${endpoint}`)
      .set('Authorization', `Bearer ${login.body.token}`);
    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
  });

  test.each([
    { from: 'not-a-date' }, { to: '2026-02-30' }, { from: '2026-13-01' },
    { from: '' }, { to: '' }, { from: '2026-11-02', to: '2026-11-01' },
    { from: '2026-11-01T12:00:00' }, { from: '2026-11-01T24:00:00Z' },
    { serviceId: '0' }, { serviceId: '-1' }, { serviceId: '1.5' }, { serviceId: '1e2' },
    { serviceId: '2147483648' }, { serviceId: "1 OR 1=1" }, { serviceId: '' },
    { from: ['2026-11-01', '2026-11-02'] }, { serviceId: ['1', '2'] },
  ])('rejects invalid filters: %j', async (query) => {
    const response = await get(endpoint, query);
    expect(response.status).toBe(400);
    expect(response.body.error).toEqual(expect.any(String));
  });

  test('hides internal database details on failure', async () => {
    const spy = jest.spyOn(repository, endpoint).mockRejectedValueOnce(new Error('private SQL detail'));
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const response = await get(endpoint);
      expect(response.status).toBe(500);
      expect(response.body).toEqual({ error: 'Internal server error' });
    } finally { spy.mockRestore(); log.mockRestore(); }
  });
});

test('participation returns every visit, status, email, service and ISO timestamps', async () => {
  const response = await get('participation', day);
  expect(response.status).toBe(200);
  expect(response.body.rows).toHaveLength(6);
  expect(response.body.rows.find((row) => row.entryId === 1)).toEqual({
    entryId: 1, userId: 2, email: 'user@queuesmart.test', serviceId: 1,
    service: 'Student Inquiries', joinedAt: '2026-11-01T09:00:00.000Z',
    endedAt: '2026-11-01T09:10:00.000Z', outcome: 'served',
  });
  expect(response.body.rows.map((row) => row.entryId)).toEqual([6, 5, 4, 3, 2, 1]);
  expect(response.body.rows[0]).toMatchObject({ userId: 9001, email: null, endedAt: null, outcome: 'waiting' });
  expect(JSON.stringify(response.body)).not.toMatch(/password|passwordHash/);
});

test('participation filters by service and both dates together', async () => {
  const response = await get('participation', { ...day, serviceId: '2' });
  expect(response.body.rows.map((row) => row.entryId)).toEqual([6, 3]);
});

test('one-sided ranges and service-only filters are supported', async () => {
  expect((await get('participation', { from: '2026-11-01' })).body.rows).toHaveLength(6);
  expect((await get('participation', { to: '2026-10-31' })).body.rows.map((row) => row.entryId)).toEqual([7]);
  expect((await get('participation', { serviceId: '2' })).body.rows).toHaveLength(3);
  expect((await get('participation')).body.rows).toHaveLength(7);
});

test('calendar date range includes midnight and the very end of day, but excludes next midnight', async () => {
  const start = await insertEntry(1, 2, 'served', '2026-11-01T00:00:00Z', '2026-11-01T00:00:00Z');
  const end = await insertEntry(1, 2, 'served', '2026-11-01T23:59:59.999999Z', '2026-11-02T00:01:00Z');
  await insertEntry(1, 2, 'served', '2026-11-02T00:00:00Z', '2026-11-02T00:10:00Z');
  const rows = (await get('participation', day)).body.rows;
  expect(rows).toHaveLength(8);
  expect(rows.map((row) => row.entryId)).toEqual([end, 6, 5, 4, 3, 2, 1, start]);
});

test('timestamp bounds are inclusive and timezone offsets represent the same instant', async () => {
  const response = await get('participation', {
    from: '2026-11-01T04:00:00-05:00', to: '2026-11-01T09:00:00Z',
  });
  expect(response.status).toBe(200);
  expect(response.body.rows.map((row) => row.entryId)).toEqual([1]);
});

test('ties in arrival time have deterministic entry ID order', async () => {
  const id = await insertEntry(1, 2, 'served', '2026-11-01T09:00:00Z', '2026-11-01T09:05:00Z');
  expect((await get('participation', { to: '2026-11-01T09:00:00Z' })).body.rows.map((row) => row.entryId))
    .toEqual([id, 1, 7]);
});

test('services includes details, correct outcome counts, and zero-activity/closed services', async () => {
  const response = await get('services', day);
  expect(response.status).toBe(200);
  expect(response.body.rows).toEqual([
    { serviceId: 1, name: 'Student Inquiries', description: 'General help desk', durationMin: 10,
      priority: 'medium', status: 'open', waiting: 1, served: 2, canceled: 1 },
    { serviceId: 2, name: 'Enrollment Support', description: 'Course changes and enrollment', durationMin: 15,
      priority: 'high', status: 'open', waiting: 1, served: 1, canceled: 0 },
    { serviceId: 3, name: 'IT Helpdesk', description: 'Password resets, Wi-Fi', durationMin: 8,
      priority: 'low', status: 'closed', waiting: 0, served: 0, canceled: 0 },
  ]);
  expect((await get('services', { ...day, serviceId: '2' })).body.rows).toEqual([response.body.rows[1]]);
});

test('stats counts distinct users and served visits, weighting the overall average by visits', async () => {
  const response = await get('stats', day);
  expect(response.status).toBe(200);
  expect(response.body).toEqual({
    overall: { usersServed: 1, servedEntries: 3, averageWaitMin: 30 },
    byService: [
      { serviceId: 1, name: 'Student Inquiries', usersServed: 1, servedEntries: 2, averageWaitMin: 15 },
      { serviceId: 2, name: 'Enrollment Support', usersServed: 1, servedEntries: 1, averageWaitMin: 60 },
      { serviceId: 3, name: 'IT Helpdesk', usersServed: 0, servedEntries: 0, averageWaitMin: null },
    ],
  });
  expect((await get('stats')).body.overall).toEqual({ usersServed: 2, servedEntries: 4, averageWaitMin: 30 });
  expect((await get('stats', { ...day, serviceId: '1' })).body).toEqual({
    overall: { usersServed: 1, servedEntries: 2, averageWaitMin: 15 }, byService: [response.body.byService[0]],
  });
});

test('stats uses actual durations, supports zero waits, and rounds minutes to two decimals', async () => {
  await db.query('TRUNCATE "QueueEntry"');
  await insertEntry(1, 2, 'served', '2026-11-01T09:00:00Z', '2026-11-01T09:00:00Z');
  await insertEntry(1, 1, 'served', '2026-11-01T10:00:00Z', '2026-11-01T10:01:01Z');
  expect((await get('stats', day)).body.overall).toEqual({ usersServed: 2, servedEntries: 2, averageWaitMin: 0.51 });
});

test('negative legacy durations are counted as served but excluded from average waits', async () => {
  await db.query('TRUNCATE "QueueEntry"');
  await insertEntry(1, 2, 'served', '2026-11-01T09:00:00Z', '2026-11-01T08:00:00Z');
  expect((await get('stats', day)).body.overall).toEqual({ usersServed: 1, servedEntries: 1, averageWaitMin: null });
});

test.each([{ from: '2030-01-01' }, { serviceId: '999999' }])('empty filters return stable shapes: %j', async (filter) => {
  expect((await get('participation', filter)).body).toEqual({ rows: [] });
  const services = (await get('services', filter)).body.rows;
  const stats = (await get('stats', filter)).body;
  expect(stats.overall).toEqual({ usersServed: 0, servedEntries: 0, averageWaitMin: null });
  expect(services).toHaveLength(filter.serviceId ? 0 : 3);
  expect(stats.byService).toHaveLength(filter.serviceId ? 0 : 3);
  services.forEach((row) => expect(row).toMatchObject({ waiting: 0, served: 0, canceled: 0 }));
  stats.byService.forEach((row) => expect(row).toMatchObject(stats.overall));
});

test('empty database returns empty reports and zero/null overall stats', async () => {
  await db.query('TRUNCATE "Service", "Queue", "QueueEntry" CASCADE');
  expect((await get('participation')).body).toEqual({ rows: [] });
  expect((await get('services')).body).toEqual({ rows: [] });
  expect((await get('stats')).body).toEqual({
    overall: { usersServed: 0, servedEntries: 0, averageWaitMin: null }, byService: [],
  });
});

test('reports reflect real queue join/serve/cancel operations and survive reconnecting', async () => {
  await queue.resetQueues();
  await queue.joinQueue(2, 1);
  await queue.serveNext(1);
  await queue.joinQueue(2, 2);
  await queue.leaveQueue(2, 2);
  await db.close();
  const participation = await get('participation');
  expect(participation.body.rows).toHaveLength(2);
  expect(participation.body.rows.map((row) => row.outcome).sort()).toEqual(['canceled', 'served']);
  const stats = (await get('stats')).body;
  expect(stats.overall).toMatchObject({ usersServed: 1, servedEntries: 1 });
  expect(stats.overall.averageWaitMin).toBeGreaterThanOrEqual(0);
  const services = (await get('services')).body.rows;
  expect(services[0]).toMatchObject({ served: 1, waiting: 0, canceled: 0 });
  expect(services[1]).toMatchObject({ served: 0, waiting: 0, canceled: 1 });
});
