import { ApiError } from "./api";
import type { Dict } from "@/locales/ru";

/** What to tell a person when a request has failed. */
export function sayError(e: unknown, t: Dict): string {
  if (!(e instanceof ApiError)) {
    console.error(e);
    return t.errors.server;
  }
  if (e.code === "OFFLINE") return t.errors.noNet;
  if (e.code === "TOO_MANY") return t.errors.many;
  if (e.status === 401) return t.errors.session;
  return t.login.errors[e.code] ?? t.errors.server;
}
