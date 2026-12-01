import { apiRequest } from "../api/client.js";

// Smart feature (Member 3 front end, Member 2 backend):
// GET /api/services/:id/alternatives ->
//   { currentService: { serviceId, name, estimatedWait },
//     alternatives: [{ serviceId, name, estimatedWait, minutesSaved }] }
// The backend decides which services qualify; this file only fetches the answer.
export const getAlternatives = (serviceId) =>
  apiRequest(`/api/services/${encodeURIComponent(serviceId)}/alternatives`);
