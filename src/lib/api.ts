/** Talking to the shop server: one place for the address, the login token and errors. */

const host = window.location.hostname;
const local = /^(localhost|127\.|10\.|192\.168\.|\[?::1)/.test(host);
export const API_URL: string = import.meta.env.VITE_API_URL || (local ? `http://${host}:8090` : "https://api.medicare.uz");

export class ApiError extends Error {
  constructor(
    public code: string,
    message: string,
    public status = 0,
    public data: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

/* ---------- the login token ---------- */

const read = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string | null) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* private mode: the session lives until the page is closed */
  }
};

export const tokens = {
  access: read("token"),
  refresh: read("refreshToken"),
  set(access: string | null, refresh: string | null) {
    this.access = access;
    this.refresh = refresh;
    write("token", access);
    write("refreshToken", refresh);
  },
};

let onSignedOut = () => {};
export const whenSignedOut = (fn: () => void) => {
  onSignedOut = fn;
};

let refreshing: Promise<boolean> | null = null;
/**
 * The access token lives for minutes. Several requests, or several tabs, may find it stale
 * at once: only the first one changes it, the others wait and take the new one.
 */
function renew(stale: string | null): Promise<boolean> {
  refreshing ??= (async () => {
    const job = async () => {
      const saved = read("token");
      if (saved && saved !== stale) {
        tokens.access = saved;
        tokens.refresh = read("refreshToken");
        return true;
      }
      if (!tokens.refresh) return false;
      try {
        const s = await send<{ accessToken: string; refreshToken: string }>("/api/auth/refresh", { method: "POST", body: { refreshToken: tokens.refresh } }, null);
        tokens.set(s.accessToken, s.refreshToken);
        return true;
      } catch (e) {
        // no connection is not a reason to throw a person out
        if (e instanceof ApiError && e.status === 0) throw e;
        return false;
      }
    };
    return navigator.locks ? navigator.locks.request("medicare-refresh", job) : job();
  })().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

/* ---------- requests ---------- */

interface Options {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  /** When the session is over, repeat the request as a guest instead of failing. */
  guestOk?: boolean;
  signal?: AbortSignal;
}

async function send<T>(path: string, { method = "GET", body, signal }: Options, token: string | null): Promise<T> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 25_000);
  signal?.addEventListener("abort", () => stop.abort());
  let res: Response;
  try {
    res = await fetch(API_URL + path, {
      method,
      headers: { ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: stop.signal,
    });
  } catch {
    throw new ApiError(signal?.aborted ? "ABORTED" : "OFFLINE", "No connection");
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new ApiError(data.code || "SERVER", data.message || res.statusText, res.status, data);
  }
  return res.headers.get("content-type")?.includes("json") ? res.json() : ((await res.blob()) as T);
}

export async function api<T>(path: string, options: Options = {}): Promise<T> {
  const token = tokens.access;
  try {
    return await send<T>(path, options, token);
  } catch (e) {
    if (!(e instanceof ApiError) || e.status !== 401 || !token) throw e;
    if (await renew(token)) return send<T>(path, options, tokens.access);
    tokens.set(null, null);
    onSignedOut();
    if (options.guestOk) return send<T>(path, options, null);
    throw e;
  }
}
