import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

// Renders the real SuggestionCard.jsx (through Vite's server-side loader) to HTML.
let server;
let SuggestionCard;
before(async () => {
  server = await createServer({
    configFile: false,
    logLevel: "silent",
    appType: "custom",
    server: { middlewareMode: true },
    ssr: { external: ["react", "react-dom"] },
    plugins: (await import("@vitejs/plugin-react")).default(),
  });
  SuggestionCard = (await server.ssrLoadModule("/src/components/user/SuggestionCard.jsx")).default;
});
after(async () => { await server.close(); });

const html = (props) => renderToStaticMarkup(createElement(SuggestionCard, { onSelect() {}, busy: false, enabled: true, ...props }));
const ready = (...alternatives) => ({
  status: "ready",
  data: { currentService: { serviceId: 1, name: "IT Support", estimatedWait: 30 }, alternatives },
});
const helpdesk = { serviceId: 2, name: "IT Helpdesk", estimatedWait: 12, minutesSaved: 18 };

test("renders the suggestion sentence and a button naming the alternative", () => {
  const out = html({ entry: ready(helpdesk) });
  assert.match(out, /IT Helpdesk is about 18 min shorter right now/);
  assert.match(out, /Join IT Helpdesk instead/);
  assert.doesNotMatch(out, /disabled/);
});

test("renders nothing when there is no better option", () => {
  assert.equal(html({ entry: ready() }), "");
});

test("renders nothing while the user is already in a queue", () => {
  assert.equal(html({ entry: ready(helpdesk), enabled: false }), "");
});

test("renders a small loading note before the first answer", () => {
  assert.match(html({ entry: undefined }), /Checking for a shorter wait/);
});

test("renders an error note that says joining still works", () => {
  const out = html({ entry: { status: "error" } });
  assert.match(out, /Suggestions are unavailable right now/);
  assert.match(out, /still join this queue/);
  assert.doesNotMatch(out, /<button/);
});

test("disables the button while another action is running", () => {
  assert.match(html({ entry: ready(helpdesk), busy: true }), /<button[^>]*disabled/);
});
