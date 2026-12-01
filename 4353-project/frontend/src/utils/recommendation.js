// Pure helpers for the "shorter wait" suggestion (no React, so they can be unit tested).
// Rules about WHICH service is better live in the backend (Member 2); the front end only
// checks that the answer is usable and decides what to show.

const isNumber = (value) => typeof value === "number" && Number.isFinite(value);

function usable(alternative) {
  return (
    alternative &&
    (typeof alternative.serviceId === "number" || typeof alternative.serviceId === "string") &&
    typeof alternative.name === "string" &&
    alternative.name.trim() !== "" &&
    isNumber(alternative.estimatedWait) &&
    isNumber(alternative.minutesSaved) &&
    alternative.minutesSaved > 0
  );
}

// The best alternative from a backend response, or null when there is nothing worth showing.
// Malformed entries are ignored instead of crashing the Join Queue screen.
export function bestAlternative(response) {
  const list = response && Array.isArray(response.alternatives) ? response.alternatives : [];
  const valid = list.filter(usable);
  if (valid.length === 0) return null;
  // Largest saving first (the backend already sorts, but never rely on it for display).
  return valid.reduce((best, item) => (item.minutesSaved > best.minutesSaved ? item : best));
}

export function suggestionText(alternative) {
  const minutes = alternative.minutesSaved;
  return `${alternative.name} is about ${minutes} min shorter right now (${alternative.estimatedWait} min estimated wait).`;
}

// What the card should do for one service: 'hidden' | 'loading' | 'error' | 'suggestion'.
//   entry   = undefined (not asked yet) or { status: 'ready', data } or { status: 'error' }
//   enabled = false when the user is already in a queue (no suggestion needed)
export function suggestionState(entry, enabled = true) {
  if (!enabled) return "hidden";
  if (!entry) return "loading";
  if (entry.status === "error") return "error";
  return bestAlternative(entry.data) ? "suggestion" : "hidden";
}

// Combine the previous result for a service with the newest request outcome.
// A later failure keeps the last good answer so the card does not flicker away every poll.
export function mergeOutcome(previous, outcome) {
  if (outcome.status === "fulfilled") return { status: "ready", data: outcome.value };
  if (previous && previous.status === "ready") return previous;
  return { status: "error" };
}
