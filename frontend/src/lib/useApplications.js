import { useCallback, useEffect, useState } from "react";
import { applicationsApi, asList, getToken } from "./api";

/**
 * Loads the signed-in user's applications once and indexes them by
 * opportunity id, so cards can tell "already tracking" from "not yet".
 * Returns { byOppId, loading, refresh }. When nobody is signed in the
 * map is simply empty — the Start Application button then sends the user to login
 * (a 401 from the create call also redirects via rgp:unauthorized).
 */
export function useMyApplications() {
  const [byOppId, setByOppId] = useState({});
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    if (!getToken()) {
      setByOppId({});
      setLoading(false);
      return;
    }
    try {
      const apps = asList(await applicationsApi.list(), "applications");
      const map = {};
      for (const a of apps) {
        if (a.opportunity_id !== undefined && a.opportunity_id !== null) {
          map[String(a.opportunity_id)] = a;
        }
      }
      setByOppId(map);
    } catch {
      // Not signed in, token expired, or backend down: treat as "none yet".
      // The Start Application button itself will surface a real error / redirect.
      setByOppId({});
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { byOppId, loading, refresh };
}
