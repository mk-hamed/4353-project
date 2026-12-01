# Smart feature: shorter-wait alternative

When a user is about to join a queue, QueueSmart checks whether another open service would
get them served sooner and suggests it.

## What makes it smart

The backend (`GET /api/services/:id/alternatives`, `services/recommendationService.js`) does
not just compare queue lengths. It compares the wait a **new joiner would actually face** in
each service, which already accounts for each service's duration and priority (a higher-priority
service lets a newcomer skip lower-priority entries). It applies these rules:

- Only **open** services are considered, and never the service being viewed.
- A suggestion must save at least **5 minutes**, so a 1-minute difference never prompts a change.
- Suggestions are ranked by **minutes saved** (ties go to the lower service id) and limited to the **top 3**.
- If no service is meaningfully faster, `alternatives` is an **empty list** and the user sees nothing.
- An unknown service returns **404**; a bad id returns **400**.

Response shape:

```json
{
  "currentService": { "serviceId": 2, "name": "Enrollment Support", "estimatedWait": 15 },
  "alternatives": [
    { "serviceId": 1, "name": "Student Inquiries", "estimatedWait": 10, "minutesSaved": 5 }
  ]
}
```

## How it improves the user experience

Users usually pick a service by what they need, not by how busy it is. The card tells them,
at the moment they decide, when a different open service is shorter ("Student Inquiries is
about 5 min shorter right now") and lets them join it with one tap. When the choice
they are making is already the fastest, nothing appears, so the screen is not cluttered
with suggestions that do not help. Suggestions refresh every 5 seconds with the rest of the
page, so they follow the live queues.

## How it integrates with the existing system

- **One wait-time formula.** The recommendation reuses `getQueueSummaries()` from the queue
  module, which uses the shared `calculateWaitTime`. The numbers on the card are the same
  "Estimated wait" numbers shown on each service card, so they always agree.
- **Front end (`JoinQueue`).** `useAlternatives` asks the endpoint once per open service
  (`services/recommendationApi.js` uses the shared `apiRequest`). `SuggestionCard` shows the best
  alternative under that service. "Join <service> instead" uses the existing `joinQueue` action,
  so all the normal queue rules still apply (one queue per user, closed queues rejected, history and
  notifications created).
- **Never blocks joining.** Every service is asked separately, and a failure is stored only
  for that service. A failed request shows a small note ("Suggestions are unavailable right now. You
  can still join this queue.") and does not disable or delay any Join button. A later failed refresh keeps the last
  good suggestion instead of making it vanish.
- **States.** Loading ("Checking for a shorter wait..."), error (note above), empty (nothing shown),
  and suggestion. Suggestions are hidden while the user is already in a queue.

## Testing

- Backend (Member 2): `tests/recommendationService.test.js` and `tests/recommendations.routes.test.js`.
- Front end: `frontend/tests/recommendation.test.js` (API helper, choosing the best alternative, ignoring
  malformed data, card states, keeping the last good answer) and `frontend/tests/suggestionCard.test.js`
  (renders the real `SuggestionCard` for suggestion, empty, loading, error, already-queued and busy).
  Run with `npm run test:recommendations` in `frontend`.
