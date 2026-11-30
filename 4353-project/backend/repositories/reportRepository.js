const db = require('../db/pool');

// Filter one population of queue visits by arrival time for all three reports.
// Only fixed SQL fragments are interpolated; all user input is bound as parameters.
function entryFilter(filters) {
  return `($1::timestamptz IS NULL OR e."joinedAt" >= $1)
    AND ($2::timestamptz IS NULL OR e."joinedAt" ${filters.toExclusive ? '<' : '<='} $2)`;
}

const values = (filters) => [filters.from, filters.to, filters.serviceId];

async function participation(filters) {
  const { rows } = await db.query(`SELECT e."entryId", e."userId", u.email,
      s."serviceId", s.name AS service, e."joinedAt", e."endedAt", e.status AS outcome
    FROM "QueueEntry" e
    JOIN "Queue" q ON q."queueId" = e."queueId"
    JOIN "Service" s ON s."serviceId" = q."serviceId"
    LEFT JOIN "UserCredentials" u ON u."userId" = e."userId"
    WHERE ${entryFilter(filters)} AND ($3::int IS NULL OR s."serviceId" = $3)
    ORDER BY e."joinedAt" DESC, e."entryId" DESC`, values(filters));
  return rows;
}

async function services(filters) {
  const { rows } = await db.query(`SELECT s."serviceId", s.name, s.description,
      s."expectedDuration" AS "durationMin", s."priorityLevel" AS priority, s.status,
      COUNT(e."entryId") FILTER (WHERE e.status = 'waiting')::int AS waiting,
      COUNT(e."entryId") FILTER (WHERE e.status = 'served')::int AS served,
      COUNT(e."entryId") FILTER (WHERE e.status = 'canceled')::int AS canceled
    FROM "Service" s
    LEFT JOIN "Queue" q ON q."serviceId" = s."serviceId"
    LEFT JOIN "QueueEntry" e ON e."queueId" = q."queueId" AND ${entryFilter(filters)}
    WHERE ($3::int IS NULL OR s."serviceId" = $3)
    GROUP BY s."serviceId" ORDER BY s."serviceId"`, values(filters));
  return rows;
}

async function stats(filters) {
  // GROUPING SETS computes the overall and per-service results in one DB snapshot.
  // The overall average is weighted by visits, not an average of service averages.
  const { rows } = await db.query(`SELECT GROUPING(s."serviceId") AS overall,
      s."serviceId", s.name,
      COUNT(DISTINCT e."userId") FILTER (WHERE e.status = 'served')::int AS "usersServed",
      COUNT(e."entryId") FILTER (WHERE e.status = 'served')::int AS "servedEntries",
      ROUND(AVG(EXTRACT(EPOCH FROM (e."endedAt" - e."joinedAt")) / 60)
        FILTER (WHERE e.status = 'served' AND e."endedAt" >= e."joinedAt"), 2)::float8 AS "averageWaitMin"
    FROM "Service" s
    LEFT JOIN "Queue" q ON q."serviceId" = s."serviceId"
    LEFT JOIN "QueueEntry" e ON e."queueId" = q."queueId" AND ${entryFilter(filters)}
    WHERE ($3::int IS NULL OR s."serviceId" = $3)
    GROUP BY GROUPING SETS ((), (s."serviceId", s.name))
    ORDER BY s."serviceId" NULLS FIRST`, values(filters));
  const overall = rows.find((row) => row.overall === 1);
  const metrics = (row) => ({
    usersServed: row.usersServed,
    servedEntries: row.servedEntries,
    averageWaitMin: row.averageWaitMin,
  });
  return {
    overall: metrics(overall),
    byService: rows.filter((row) => row.overall === 0).map((row) => ({
      serviceId: row.serviceId, name: row.name, ...metrics(row),
    })),
  };
}

module.exports = { participation, services, stats };
