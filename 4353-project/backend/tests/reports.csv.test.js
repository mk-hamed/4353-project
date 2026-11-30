const request = require("supertest");
const jwt = require("jsonwebtoken");
const app = require("../app");
const db = require("../db/pool");
const { JWT_SECRET } = require("../config");

const adminToken = jwt.sign({ id: 1, role: "admin" }, JWT_SECRET);
const userToken = jwt.sign({ id: 2, role: "user" }, JWT_SECRET);
const get = (endpoint, query = {}, token = adminToken) =>
  request(app)
    .get(`/api/reports/${endpoint}`)
    .set("Authorization", `Bearer ${token}`)
    .query(query);

async function insertEntry(
  serviceId,
  userId,
  status,
  joinedAt,
  endedAt = null,
) {
  await db.query(
    `INSERT INTO "QueueEntry"
    ("queueId", "userId", "priorityRank", status, "joinedAt", "endedAt")
    SELECT "queueId", $2, 2, $3, $4, $5 FROM "Queue" WHERE "serviceId" = $1`,
    [serviceId, userId, status, joinedAt, endedAt],
  );
}

beforeEach(async () => {
  await db.query('TRUNCATE "QueueEntry" RESTART IDENTITY');
  await insertEntry(
    1,
    2,
    "served",
    "2026-11-01T09:00:00Z",
    "2026-11-01T09:10:00Z",
  );
  await insertEntry(2, 2, "waiting", "2026-11-01T11:00:00Z");
});

describe.each(["participation", "services", "stats"])(
  "CSV export: %s",
  (endpoint) => {
    test("returns CSV with attachment headers and CRLF lines", async () => {
      const res = await get(endpoint, { format: "csv" });
      expect(res.status).toBe(200);
      expect(res.headers["content-type"]).toMatch(/text\/csv/);
      expect(res.headers["content-disposition"]).toBe(
        `attachment; filename="${endpoint}.csv"`,
      );
      expect(res.headers["cache-control"]).toBe("no-store");
      expect(res.text.endsWith("\r\n")).toBe(true);
      expect(res.text.split("\r\n").length).toBeGreaterThan(2);
    });
    test("format=json and no format both return JSON", async () => {
      expect(
        (await get(endpoint, { format: "json" })).headers["content-type"],
      ).toMatch(/json/);
      expect((await get(endpoint)).headers["content-type"]).toMatch(/json/);
    });
    test("rejects unknown format with 400", async () => {
      const res = await get(endpoint, { format: "xml" });
      expect(res.status).toBe(400);
      expect(res.body).toHaveProperty("error");
    });
    test("csv still requires auth and admin role", async () => {
      expect(
        (await request(app).get(`/api/reports/${endpoint}?format=csv`)).status,
      ).toBe(401);
      expect((await get(endpoint, { format: "csv" }, userToken)).status).toBe(
        403,
      );
    });
  },
);

test("participation CSV has expected header and row", async () => {
  const res = await get("participation", {
    format: "csv",
    from: "2026-11-01",
    to: "2026-11-01",
  });
  const lines = res.text.trim().split("\r\n");
  expect(lines[0]).toBe(
    "Entry ID,User ID,Email,Service ID,Service,Joined At,Ended At,Outcome",
  );
  expect(lines).toHaveLength(3);
  expect(res.text).toContain("user@queuesmart.test");
});

test("stats CSV has overall row first", async () => {
  const lines = (await get("stats", { format: "csv" })).text
    .trim()
    .split("\r\n");
  expect(lines[0]).toBe(
    "Scope,Service ID,Service,Users Served,Served Entries,Average Wait (min)",
  );
  expect(lines[1]).toMatch(/^overall,,All services,/);
});

test("service names starting with a formula character are neutralized", async () => {
  const { rows } = await db.query(
    'SELECT name FROM "Service" WHERE "serviceId" = 1',
  );
  await db.query(
    `UPDATE "Service" SET name = '=HYPERLINK("x")' WHERE "serviceId" = 1`,
  );
  try {
    const res = await get("services", { format: "csv", serviceId: "1" });
    expect(res.text).toContain(`"'=HYPERLINK(""x"")"`);
  } finally {
    await db.query('UPDATE "Service" SET name = $1 WHERE "serviceId" = 1', [
      rows[0].name,
    ]);
  }
});
