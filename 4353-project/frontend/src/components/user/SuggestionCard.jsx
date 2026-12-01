import { bestAlternative, suggestionState, suggestionText } from "../../utils/recommendation.js";

// "Try a shorter line" card shown under a service on Join Queue (Member 3).
// Shows nothing when there is no better option. Loading and error are small notes, and none
// of the states disables the original Join Queue button.
export default function SuggestionCard({ entry, enabled, busy, onSelect }) {
  const state = suggestionState(entry, enabled);
  if (state === "hidden") return null;

  if (state === "loading") {
    return <p className="qs-queue-note qs-suggestion-note">Checking for a shorter wait...</p>;
  }
  if (state === "error") {
    return (
      <p className="qs-queue-note qs-suggestion-note">
        Suggestions are unavailable right now. You can still join this queue.
      </p>
    );
  }

  const best = bestAlternative(entry.data);
  return (
    <div className="qs-suggestion" role="status">
      <p>
        <strong>Shorter wait available.</strong> {suggestionText(best)}
      </p>
      <button className="secondary" disabled={busy} onClick={() => onSelect(best.serviceId)}>
        Join {best.name} instead
      </button>
    </div>
  );
}
