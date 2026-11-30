import test from "node:test";
import assert from "node:assert/strict";
import { buildReportQuery } from "../src/utils/reportQuery.js";

test("empty filters give empty query", () => {
  assert.deepEqual(buildReportQuery({}), { query: "" });
});
test("builds query with all filters and format", () => {
  assert.deepEqual(
    buildReportQuery({ from: "2026-11-01", to: "2026-11-30", serviceId: "2", format: "csv" }),
    { query: "?from=2026-11-01&to=2026-11-30&serviceId=2&format=csv" },
  );
});
test("same-day range is allowed", () => {
  assert.ok(buildReportQuery({ from: "2026-11-01", to: "2026-11-01" }).query);
});
test("start after end is rejected", () => {
  assert.match(buildReportQuery({ from: "2026-11-02", to: "2026-11-01" }).error, /start date/);
});