// Loading the page again after an update or a lost connection: only once Home Assistant really serves it
import { test, mock, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import { transformWithOxc } from "vite";
import { watchVersion, whenServed, RETRY_MS, type VersionSource } from "./reload.ts";

const PAGE = "http://ha.test/wall_panel/index.html?home=tasks";

/** A browser and a Home Assistant: `answers` are what asking for the page gets, in turn (a status, "offline" for no
 *  connection, "silent" for no answer at all); the last one repeats. */
function world(t: TestContext, answers: (number | "offline" | "silent")[], version = "0.3.0") {
  mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000_000 });
  const loaded: string[] = [];
  const asked: { url: string; cache?: string }[] = [];
  const stored = new Map<string, string>();
  const listeners = new Set<() => void>();
  const set = (name: string, value: unknown) => {
    const before = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
    t.after(() => { if (before) Object.defineProperty(globalThis, name, before); else delete (globalThis as never)[name]; });
  };
  set("location", { href: PAGE, replace: (url: string) => loaded.push(url), reload: () => loaded.push("reload") });
  set("sessionStorage", { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => stored.set(k, v) });
  set("fetch", (url: string, init?: { cache?: string; signal?: AbortSignal }) => {
    asked.push({ url, cache: init?.cache });
    const answer = answers.length > 1 ? answers.shift()! : answers[0];
    if (answer === "offline") return Promise.reject(new TypeError("failed to fetch"));
    if (answer === "silent") return new Promise((_ok, fail) => init?.signal?.addEventListener("abort", () => fail(new Error("aborted"))));
    return Promise.resolve({ ok: answer >= 200 && answer < 300, status: answer });
  });
  t.after(() => mock.timers.reset());
  const connection: VersionSource = {
    sendMessagePromise: () => Promise.resolve({ version }),
    addEventListener: (_e, l) => { listeners.add(l); },
    removeEventListener: (_e, l) => { listeners.delete(l); },
  };
  const settle = () => new Promise<void>((done) => setImmediate(done));
  /** Let `ms` pass, with every promise on the way answered. */
  const pass = async (ms: number) => { await settle(); mock.timers.tick(ms); await settle(); };
  const ready = () => listeners.forEach((l) => l());
  return { connection, loaded, asked, listeners, pass, ready, set };
}

const NEW_PAGE = "http://ha.test/wall_panel/index.html?home=tasks&v=0.3.0";

test("after an update the wall waits until the new page is served: a 404 is never loaded", async (t) => {
  const w = world(t, [404, 404, 200]);
  watchVersion(w.connection, "0.2.1");
  await w.pass(0);
  assert.deepEqual(w.loaded, [], "Home Assistant is still starting");
  await w.pass(RETRY_MS);
  assert.deepEqual(w.loaded, []);
  await w.pass(RETRY_MS);
  assert.deepEqual(w.loaded, [NEW_PAGE]);
  assert.deepEqual(w.asked, Array(3).fill({ url: NEW_PAGE, cache: "no-store" }), "it asks for the very address it loads");
  await w.pass(RETRY_MS);
  assert.equal(w.asked.length, 3, "and stops asking");
});

test("no connection, or a request that never answers, is asked again", async (t) => {
  const w = world(t, ["offline", "silent", 200]);
  watchVersion(w.connection, "0.2.1");
  await w.pass(0);
  await w.pass(RETRY_MS);
  assert.equal(w.asked.length, 2);
  await w.pass(15_000);          // the silent one is given up
  assert.deepEqual(w.loaded, []);
  await w.pass(RETRY_MS);
  assert.deepEqual(w.loaded, [NEW_PAGE]);
});

test("only a newer version, and once per version in ten minutes", async (t) => {
  const same = world(t, [200], "0.2.1");
  watchVersion(same.connection, "0.2.1");
  await same.pass(0);
  watchVersion(same.connection, "0.4.0");
  await same.pass(0);
  assert.equal(same.asked.length, 0, "nothing to load for the same or an older version");
  mock.timers.reset();

  const w = world(t, [404, 200]);
  watchVersion(w.connection, "0.2.1");
  await w.pass(0);
  await w.pass(RETRY_MS);
  assert.deepEqual(w.loaded, [NEW_PAGE], "a page that was not there yet does not use up the one reload");
  w.ready();
  await w.pass(0);
  assert.equal(w.loaded.length, 1, "not again straight away");
  await w.pass(600_000);
  w.ready();
  await w.pass(0);
  await w.pass(0);
  assert.equal(w.loaded.length, 2);
});

test("reconnecting again replaces the wait, and stopping ends it", async (t) => {
  const w = world(t, [404]);
  const stop = watchVersion(w.connection, "0.2.1");
  await w.pass(0);
  w.ready();
  await w.pass(0);
  const before = w.asked.length;
  await w.pass(RETRY_MS);
  assert.equal(w.asked.length, before + 1, "one wait at a time");
  stop();
  await w.pass(RETRY_MS);
  assert.equal(w.asked.length, before + 1);
  assert.equal(w.listeners.size, 0);
});

test("the reconnecting screen reloads after half a minute, and only once the page is there", async (t) => {
  const w = world(t, ["offline", 404, 200]);
  whenServed(PAGE, () => location.reload(), 30_000, 30_000);
  await w.pass(29_000);
  assert.equal(w.asked.length, 0);
  await w.pass(1_000);
  await w.pass(30_000);
  assert.deepEqual(w.loaded, [], "neither without a connection nor onto a 404");
  await w.pass(30_000);
  assert.deepEqual(w.loaded, ["reload"]);
});

// ---- the screens' own two reloads: App.tsx and Wall.tsx run as they are, with React and the kit stood in for ---------

/** What the screens import that runs for real; everything else they import is a stand-in. */
const REAL = new Set(["./Wall.tsx", "./reload.ts", "./model.ts", "./i18n.ts"]);
let effects: (() => void | (() => void))[] = [];
let hass: unknown;
const standIns: Record<string, unknown> = {
  useEffect: (effect: () => void) => { effects.push(effect); },
  useState: (first: unknown) => [typeof first === "function" ? first() : first, () => {}],
  useRef: (current: unknown) => ({ current }),
  useCallback: (f: unknown) => f,
  useHass: (select: (s: unknown) => unknown) => select(hass),
  useWall: () => ({ tabs: [], states: {} }),
  jsx: (type: unknown, props: unknown) => ({ type, props }),
  jsxs: (type: unknown, props: unknown) => ({ type, props }),
};
Object.assign(globalThis, { __standIns: standIns });

const sources = new Map<string, string>();     // what Node is given instead of a file: the screens and the stand-ins
const screens = new Set<string>();
const imported = new Map<string, Set<string>>();
for (const file of ["App.tsx", "Wall.tsx"]) {
  const url = new URL(file, import.meta.url);
  const { code } = await transformWithOxc(readFileSync(url, "utf8"), fileURLToPath(url), { jsx: { runtime: "automatic" } });
  screens.add(url.href);
  sources.set(url.href, code.replaceAll("import.meta.env", "({})"));
  for (const [, names, from] of code.matchAll(/import\s*\{([^}]*)\}\s*from\s*"([^"]+)"/g)) {
    if (REAL.has(from)) continue;
    const wanted = imported.get(from) ?? new Set<string>();
    names.split(",").map((n) => n.trim().split(/\s+as\s+/)[0]).filter(Boolean).forEach((n) => wanted.add(n));
    imported.set(from, wanted);
  }
}
for (const [from, names] of imported) {
  sources.set(`stand-in:${from}`, [...names].map((n) => `export const ${n} = globalThis.__standIns.${n} ?? (() => null);`).join("\n"));
}
registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL && screens.has(context.parentURL) && !REAL.has(specifier)) {
      return { url: `stand-in:${specifier}`, shortCircuit: true };
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    const source = sources.get(url);
    return source === undefined ? next(url, context) : { format: "module", source, shortCircuit: true };
  },
});

/** The wall's own page in a browser (not framed), running version 0.2.1 beside `w`'s Home Assistant. Returns what runs
 *  the effects a render asked for; they are cleaned up when the test ends, while the browser is still there. */
function inBrowser(t: TestContext, w: ReturnType<typeof world>) {
  const stops: (() => void)[] = [];
  t.after(() => stops.forEach((stop) => stop()));
  const window = { location: globalThis.location, addEventListener() {}, removeEventListener() {}, top: null as unknown };
  window.top = window;
  w.set("window", window);
  w.set("document", { visibilityState: "visible", addEventListener() {}, removeEventListener() {} });
  w.set("navigator", { language: "en" });
  w.set("__WALL_VERSION__", "0.2.1");
  hass = { connection: w.connection, locale: null, config: null, helpers: {} };
  effects = [];
  return () => {
    for (const effect of effects) {
      const stop = effect();
      if (typeof stop === "function") stops.push(stop);
    }
  };
}

test("Wall.tsx's version check goes through the wait: the new page is not loaded while it is a 404", async (t) => {
  const w = world(t, [404, 200]);
  const mount = inBrowser(t, w);
  const { Wall } = await import("./Wall.tsx" as string);
  Wall();
  mount();
  await w.pass(0);
  assert.deepEqual(w.loaded, [], "loaded a page that is not there");
  await w.pass(RETRY_MS);
  assert.deepEqual(w.loaded, [NEW_PAGE]);
});

test("App.tsx's reconnecting screen goes through the wait: it does not reload onto a 404", async (t) => {
  const w = world(t, [404, 200]);
  const mount = inBrowser(t, w);
  const { default: App } = await import("./App.tsx" as string);
  type Node = { type?: unknown; props?: { options?: { renderError?: () => Node }; children?: Node | Node[] } };
  const find = (node: Node | undefined): (() => Node) | undefined =>
    node?.props?.options?.renderError ?? [node?.props?.children ?? []].flat().map(find).find(Boolean);
  const renderError = find(App() as Node);
  assert.ok(renderError, "App.tsx says what to show when Home Assistant cannot be reached");
  const screen = renderError();
  effects = [];
  (screen.type as (props: unknown) => unknown)(screen.props);
  mount();
  await w.pass(30_000);
  assert.deepEqual(w.loaded, [], "reloaded onto a page that is not there");
  await w.pass(30_000);
  assert.deepEqual(w.loaded, ["reload"]);
});
