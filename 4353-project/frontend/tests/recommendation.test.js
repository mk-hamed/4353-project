import test, { afterEach } from "node:test";
import assert from "node:assert/strict";
import { getAlternatives } from "../src/services/recommendationApi.js";
import { bestAlternative, mergeOutcome, suggestionState, suggestionText } from "../src/utils/recommendation.js";

// apiRequest reads the login token from localStorage.
const store = {};
globalThis.localStorage = {
  getItem: (key) => store[key] ?? null,
  setItem: (key, value) => { store[key] = String(value); },
  removeItem: (key) => { delete store[key]; },
};

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
  delete store.queuesmart_token;
});

const alt = (serviceId, name, estimatedWait, minutesSaved) => ({ serviceId, name, estimatedWait, minutesSaved });
const response = (...alternatives) => ({
  currentService: { serviceId: 1, name: "IT Support", estimatedWait: 30 },
  alternatives,
});

// ---- API helper -------------------------------------------------------------------------

test("requests the alternatives endpoint for the service", async () => {
  let requested;
  globalThis.fetch = async (url, options) => {
    requested = { url, method: options.method };
    return { ok: true, json: async () => response(alt(2, "IT Helpdesk", 12, 18)) };
  };
  const data = await getAlternatives(1);
  assert.match(requested.url, /\/api\/services\/1\/alternatives$/);
  assert.equal(requested.method, "GET");
  assert.equal(data.alternatives[0].name, "IT Helpdesk");
});

test("encodes the service id and sends the saved login token", async () => {
  store.queuesmart_token = "abc.def";
  let requested;
  globalThis.fetch = async (url, options) => {
    requested = { url, headers: options.headers };
    return { ok: true, json: async () => response() };
  };
  await getAlternatives("a/b");
  assert.match(requested.url, /\/api\/services\/a%2Fb\/alternatives$/);
  assert.equal(requested.headers.Authorization, "Bearer abc.def");
});

test("an unknown service (404) rejects with the backend message", async () => {
  globalThis.fetch = async () => ({ ok: false, status: 404, json: async () => ({ error: "Service not found" }) });
  await assert.rejects(getAlternatives(999), /Service not found/);
});

test("a network failure rejects with a readable message", async () => {
  globalThis.fetch = async () => { throw new TypeError("Failed to fetch"); };
  await assert.rejects(getAlternatives(1), /Cannot reach the server/);
});

// ---- choosing what to show --------------------------------------------------------------

test("picks the alternative that saves the most time", () => {
  const best = bestAlternative(response(alt(2, "B", 20, 10), alt(3, "C", 12, 18), alt(4, "D", 25, 5)));
  assert.equal(best.serviceId, 3);
});

test("returns null for an empty list, a missing list, or a missing response", () => {
  assert.equal(bestAlternative(response()), null);
  assert.equal(bestAlternative({ currentService: {} }), null);
  assert.equal(bestAlternative({ alternatives: "none" }), null);
  assert.equal(bestAlternative(null), null);
  assert.equal(bestAlternative(undefined), null);
});

test("ignores malformed or non-saving entries instead of crashing", () => {
  const bad = [
    null,
    { serviceId: 2, name: "No numbers" },
    { serviceId: 3, name: "", estimatedWait: 5, minutesSaved: 20 },
    alt(4, "Zero saving", 30, 0),
    alt(5, "Negative saving", 40, -10),
    { serviceId: 6, name: "String minutes", estimatedWait: 5, minutesSaved: "20" },
    alt(7, "Not finite", 5, Infinity),
  ];
  assert.equal(bestAlternative(response(...bad)), null);
  assert.equal(bestAlternative(response(...bad, alt(8, "Good", 12, 18))).serviceId, 8);
});

test("suggestion text names the service and the minutes saved", () => {
  assert.equal(
    suggestionText(alt(2, "IT Helpdesk", 12, 18)),
    "IT Helpdesk is about 18 min shorter right now (12 min estimated wait).",
  );
});

// ---- card states ------------------------------------------------------------------------

test("loading until the first answer arrives", () => {
  assert.equal(suggestionState(undefined), "loading");
});

test("shows a suggestion when a better service exists", () => {
  assert.equal(suggestionState({ status: "ready", data: response(alt(2, "IT Helpdesk", 12, 18)) }), "suggestion");
});

test("empty state: nothing is shown when there is no better option", () => {
  assert.equal(suggestionState({ status: "ready", data: response() }), "hidden");
});

test("error state when the recommendation request failed", () => {
  assert.equal(suggestionState({ status: "error" }), "error");
});

test("hidden when the user is already in a queue, whatever the answer", () => {
  assert.equal(suggestionState({ status: "ready", data: response(alt(2, "B", 12, 18)) }, false), "hidden");
  assert.equal(suggestionState({ status: "error" }, false), "hidden");
  assert.equal(suggestionState(undefined, false), "hidden");
});

// ---- keeping answers between refreshes --------------------------------------------------

test("a successful answer replaces the previous one", () => {
  const next = mergeOutcome({ status: "error" }, { status: "fulfilled", value: response() });
  assert.deepEqual(next, { status: "ready", data: response() });
});

test("a failed refresh keeps the last good answer", () => {
  const good = { status: "ready", data: response(alt(2, "B", 12, 18)) };
  assert.equal(mergeOutcome(good, { status: "rejected", reason: new Error("down") }), good);
});

test("a failure with nothing to fall back on becomes the error state", () => {
  assert.deepEqual(mergeOutcome(undefined, { status: "rejected", reason: new Error("down") }), { status: "error" });
  assert.deepEqual(mergeOutcome({ status: "error" }, { status: "rejected", reason: new Error("down") }), { status: "error" });
});
