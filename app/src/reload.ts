/*
 * Loading the page again without landing on nothing, with no React in it (tested with `npm test`). Home Assistant
 * answers its websocket early in its start-up, well before Wall Panel has put its page back; a browser sent to the page
 * then gets a bare "404: Not Found" with no script in it to try again, and the wall stays there. So the page is asked
 * for first, and loaded only once it is really being served.
 */

export const RETRY_MS = 20_000;                // how soon a new version's page is asked for again
const PROBE_MS = 15_000;                       // a request with no answer by then is given up, and made again later
const RELOADED_KEY = "wall-panel-reloaded";    // the version last reloaded for, and when (a guard against reload loops)

/** Whether Home Assistant serves `url` right now. */
async function served(url: string): Promise<boolean> {
  const abort = new AbortController();
  const limit = setTimeout(() => abort.abort(), PROBE_MS);
  try {
    return (await fetch(url, { cache: "no-store", signal: abort.signal })).ok;
  } catch {
    return false;
  } finally {
    clearTimeout(limit);
  }
}

/** After `firstMs`, call `load` as soon as `url` is served; while it is not, ask again every `retryMs`. Returns a stop. */
export function whenServed(url: string, load: () => void, retryMs: number, firstMs = 0): () => void {
  let stopped = false;
  const ask = async () => {
    const ok = await served(url);
    if (stopped) return;
    if (ok) load();
    else timer = setTimeout(ask, retryMs);
  };
  let timer = setTimeout(ask, firstMs);
  return () => { stopped = true; clearTimeout(timer); };
}

export const newer = (a: string, b: string) => {
  const pa = a.split(".").map((n) => parseInt(n, 10) || 0), pb = b.split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) > (pb[i] ?? 0);
  return false;
};

/** What the version check needs of Home Assistant's connection. */
export interface VersionSource {
  sendMessagePromise: (message: { type: string; integration: string }) => Promise<{ version?: string } | null>;
  addEventListener?: (event: "ready", listener: () => void) => void;
  removeEventListener?: (event: "ready", listener: () => void) => void;
}

function reloadedLately(version: string): boolean {
  try {
    const [last, at] = (sessionStorage.getItem(RELOADED_KEY) ?? "").split("@");
    return last === version && Date.now() - Number(at) < 600_000;
  } catch {
    return false;      // private mode: the version guard still holds
  }
}

/** Now and after every reconnect: when Home Assistant has a newer Wall Panel than `running`, load its page as soon as
 *  that page is served. The address carries the version, so no cache hands back the old one. Only ever for a newer
 *  version, and once per version in ten minutes: between an update's download and the restart Home Assistant still
 *  reports the old version. Returns a stop. */
export function watchVersion(connection: VersionSource, running: string): () => void {
  let stopped = false;
  let stopWaiting = () => {};
  const check = () => {
    connection.sendMessagePromise({ type: "manifest/get", integration: "wall_panel" })
      .then((m) => {
        const version = m?.version;
        if (stopped || !version || !newer(version, running) || reloadedLately(version)) return;
        const url = new URL(location.href);
        url.searchParams.set("v", version);
        stopWaiting();     // one wait at a time: this reconnect's replaces the last one's
        stopWaiting = whenServed(url.toString(), () => {
          try { sessionStorage.setItem(RELOADED_KEY, `${version}@${Date.now()}`); } catch { /* private mode */ }
          location.replace(url.toString());
        }, RETRY_MS);
      })
      .catch(() => { /* not allowed, or the dev server: carry on */ });
  };
  check();
  connection.addEventListener?.("ready", check);
  return () => {
    stopped = true;
    stopWaiting();
    connection.removeEventListener?.("ready", check);
  };
}
