# Reporting backend — Toby Vu (Member 4)

Implemented admin-only participation, service activity, and statistics endpoints
with shared date-range and service filters. Reports read persistent PostgreSQL
QueueEntry data, so no schema changes are required. Added parameterized queries,
strict filter validation, distinct users-served counts, visit-weighted average
waits, and consistent empty-result handling. Documented the JSON contract and
provided sample responses for Member 1's Reports screen and CSV integration.

## Validation — November 30, 2026

Tested against PostgreSQL 17.7 using a dedicated local test database and the
repository's existing isolated-schema test setup. No shared application data was used.

| Check | Result |
| --- | --- |
| Reporting Jest suite | 86 tests passed |
| Full backend suite through `npm run coverage` | 14 suites, 330 tests passed |
| Report repository coverage | 100% statements, branches, functions, and lines |
| Reports router coverage | 100% statements, branches, functions, and lines |
| Report service coverage | 96.87% statements, 94.73% branches, 100% functions and lines |
| Full backend line coverage | 94.02% |
| Frontend `npm run test:auth` with a running seeded backend | 8 tests passed |
| Frontend `npm run test:services` | 6 tests passed |
| Frontend `npm run build` | Passed |
| JavaScript syntax checks and `git diff --check` | Passed |

The reporting tests execute real SQL and cover outcome totals, repeated visits,
distinct user counts across services, weighted/rounded waits, actual queue
join/serve/cancel operations, persistence after reconnecting, date boundaries,
timezones, combined and individual filters, empty results, legacy missing users,
401/403 responses, and safe database error responses.

## Team handoff

Member 1 still needs to confirm/use the documented JSON contract and integrate
the Reports UI and CSV serializer. CSV export and recommendation UI are outside
Member 4's scope. The final browser flow involving recommendations and CSV
downloads must be tested after those members' changes merge. This validation
does not claim that those unimplemented features have been tested.
