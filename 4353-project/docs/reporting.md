# Reporting API — Member 4 (Toby Vu)

## Handoff to Member 1

This is the implemented JSON contract for the Reports screen and CSV serializer.
Member 1 should confirm these field names before wiring their screen to the endpoints.
The fixtures in `docs/report-examples.json` can be used as mock responses.
No frontend screen or CSV/PDF export is included in Member 4's change.

All requests require `Authorization: Bearer <token>` from an admin login.
The entire `/api/reports` router uses the existing `authenticate` and `requireAdmin`
middleware, before validation or querying data. Results have `Cache-Control: no-store`.

| Endpoint | Response | Purpose |
| --- | --- | --- |
| `GET /api/reports/participation` | `{ "rows": [...] }` | One row per queue visit, including waiting, served and canceled visits |
| `GET /api/reports/services` | `{ "rows": [...] }` | Service details and visit counts by outcome |
| `GET /api/reports/stats` | `{ "overall": {...}, "byService": [...] }` | Unique users served, completed visits, and average wait in minutes |

## Shared filters

All three endpoints accept these optional query parameters. Omit unused parameters
instead of sending empty strings. Filters are combined with AND.

| Parameter | Accepted values | Meaning |
| --- | --- | --- |
| `from` | `YYYY-MM-DD` or ISO timestamp with explicit timezone | Inclusive lower bound on `QueueEntry.joinedAt` |
| `to` | Same as `from` | Inclusive end date (entire UTC day), or inclusive exact timestamp |
| `serviceId` | Positive integer, at most 2147483647 | Restrict to one service |

Examples:

- `/api/reports/participation?from=2026-11-01&to=2026-11-30`
- `/api/reports/services?serviceId=1&from=2026-11-01`
- `/api/reports/stats?from=2026-11-01T00:00:00Z&to=2026-11-30T23:59:59Z`

Date-only values are UTC dates. `to=2026-11-30` uses an exclusive bound of
`2026-12-01T00:00:00Z` to include every fractional second of November 30.
Timestamp values require seconds and a `Z` or numeric offset, with up to three
fractional second digits. Encode a positive offset's `+` using URLSearchParams.
Invalid dates (including February 30), reversed ranges, repeated parameters,
and invalid service IDs return HTTP 400. An unknown but valid service ID returns
empty reports, not 404.

**Date semantics:** all reports select visits by their arrival time (`joinedAt`),
then report their current outcome. A person who joined before the range and was
served during it is excluded. A person who joined during the range and finished
later is included. Waiting counts for a historical range describe visits still
waiting now, not a reconstruction of the queue at that past date.

## Participation rows

| Field | JSON type | Meaning |
| --- | --- | --- |
| `entryId` | number | Queue visit identifier |
| `userId` | number | User identifier |
| `email` | string or null | Current account email; null for legacy entries without an account |
| `serviceId` | number | Service identifier |
| `service` | string | Current service name |
| `joinedAt` | ISO UTC string | Arrival time |
| `endedAt` | ISO UTC string or null | Served/canceled time; null while waiting |
| `outcome` | string | `waiting`, `served`, or `canceled` |

Rows sort by `joinedAt` descending, then `entryId` descending. Repeated visits by
the same person are separate rows. No credentials/password hashes are selected.
There is one row per visit, not one row per account with nested history.

## Service rows

Each row contains `serviceId`, `name`, `description`, `durationMin`, `priority`,
`status`, `waiting`, `served`, and `canceled`. The first six describe the current
service; the last three are integer visit counts for the selected arrival range.
Closed services and services with no matching visits are included with zero counts.
An optional `serviceId` restricts the catalog as well as the counts. Results sort
by service ID ascending. Service status is the catalog status, not queue status.

## Statistics

`overall` contains:

- `usersServed`: number of **distinct user IDs** with a served visit in the selection.
- `servedEntries`: number of served visits, including repeat visits by one user.
- `averageWaitMin`: average of `(endedAt - joinedAt) / 60 seconds` over served
  visits, rounded to two decimal places. Waiting and canceled visits are excluded.
  Returns `null` when no valid completed waits exist; display this as “N/A”, not zero.
  A real zero-minute wait is returned as `0`.

Each `byService` row adds `serviceId` and `name` to those same three metrics.
Services with no selected visits have `0`, `0`, and `null`. Rows sort by service ID.
A user served at two services counts once in `overall.usersServed` and once in each
service's `usersServed`, so summing per-service unique counts can exceed the overall
count. The overall wait is calculated from individual visits, not by averaging
service averages. All statistics are calculated in a single PostgreSQL statement.
Legacy rows whose `endedAt` precedes `joinedAt` count as served, but are excluded
from the wait average rather than creating negative waits.

## Data source and size

`History` on the current main branch is an in-memory array of generic records;
it is not a reliable persistent reporting source. The database-backed History
work in PR #21 is separate. Reports use the existing `QueueEntry` joined to `Queue`
and `Service`, with a left join to `UserCredentials` for email. This preserves
legacy entries without an account. Serving/canceling a queue entry already writes
`endedAt` and `status`, so no schema change or dependency on PR #21 is needed.
Names/emails reflect current catalog/account values, not historical snapshots.

Reports query live data. There is no pagination or silent row limit in this class
project; service and statistics aggregations run in PostgreSQL. Participation can
return all matching visits, so prefer a date range for larger data sets. If a limit
is added later, expose truncation/pagination explicitly so exports do not appear complete.
Separate report requests can differ if queue activity changes between requests.

## Errors

Errors follow the existing `{ "error": "message" }` convention:

- 400: invalid filters.
- 401: missing, invalid, expired, or incorrectly signed token.
- 403: valid token without the admin role.
- 500: database failure; only `Internal server error` is returned to the client.

## CSV integration (Member 1)

Add CSV handling inside `backend/routes/reports.js` after the shared authorization
middleware. Reuse the result of `reportService.participation`, `.services`, or
`.stats` for both JSON and CSV so filtering and totals cannot diverge. For the two
row reports, serialize `result.rows`. For stats, flatten `overall` plus `byService`
into rows with an explicit scope column. Keep null waits distinguishable from zero.
Set a CSV content type and download filename; escape formulas and CSV delimiters.
`?format=csv` is not implemented by this backend-only change: currently the routes
return JSON regardless of `format` until Member 1 connects their serializer.

## Running tests

From `4353-project/backend`, install with `npm ci`. Set `TEST_DATABASE_URL` to a
**dedicated test PostgreSQL database**, then run:

```sh
npm test -- reports.routes.test.js
npm test
npm run coverage
```

Existing test setup creates a random schema per suite, migrates and seeds it,
and removes that schema afterward. Tests use actual PostgreSQL queries and real
JWT middleware, including a login-to-report path and join/serve/cancel-to-report
flow. They cover totals, deduplication, weighted averages, every outcome, all
filters, UTC boundaries, explicit offsets, empty data, missing legacy accounts,
authorization, error handling, and persistence after reconnecting.

After all members merge their work, the team still needs the final frontend
suggestion flow and admin CSV-download end-to-end check.
