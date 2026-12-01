import { useEffect, useState } from "react";
import { getAlternatives } from "../services/recommendationApi.js";
import { mergeOutcome } from "../utils/recommendation.js";

const REFRESH_MS = 5000;

// Asks the backend for a faster alternative to each listed service and keeps the answers fresh.
// Every service is asked separately and failures are stored per service, so a failed
// recommendation can never break (or block) the rest of the Join Queue screen.
export function useAlternatives(serviceIds, enabled) {
  const key = serviceIds.join(",");
  const [results, setResults] = useState({});

  useEffect(() => {
    if (!enabled || key === "") return undefined;
    const ids = key.split(",");
    let cancelled = false;

    async function refresh() {
      const outcomes = await Promise.allSettled(ids.map((id) => getAlternatives(id)));
      if (cancelled) return;
      setResults((previous) => {
        const next = { ...previous };
        ids.forEach((id, index) => {
          next[id] = mergeOutcome(previous[id], outcomes[index]);
        });
        return next;
      });
    }

    refresh();
    const timer = setInterval(refresh, REFRESH_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [key, enabled]);

  return results;
}
