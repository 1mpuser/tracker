import { getPreferenceValues, OAuth } from "@raycast/api";
import { createHash } from "node:crypto";
import { todayLocal } from "../../frontend/lib/date";
import type { DayView } from "../../frontend/types/api";

export type { DayView, GtdItem, GtdStatus } from "../../frontend/types/api";

function endpoint() {
  const raw = getPreferenceValues<{ apiUrl?: string }>().apiUrl || "https://perfotracker.ru/api";
  const url = new URL(raw);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))) {
    throw new Error("Для удалённого API укажи HTTPS-адрес");
  }
  if (url.username || url.password || url.search || url.hash) throw new Error("Проверь адрес API в настройках расширения");
  return url.href.replace(/\/+$/, "");
}

function credentials(base: string) {
  return new OAuth.PKCEClient({
    providerName: "PerfTracker",
    providerId: createHash("sha256").update(base).digest("hex"),
    redirectMethod: OAuth.RedirectMethod.Web,
  });
}

export class SignInRequired extends Error {
  constructor() { super("Войди в PerfTracker"); }
}

async function request<T>(path: string, method: string, body?: unknown, login = false): Promise<T> {
  const base = endpoint();
  const store = credentials(base);
  const token = login ? undefined : (await store.getTokens())?.accessToken;
  if (!login && !token) throw new SignInRequired();
  const res = await fetch(base + path, {
    method,
    headers: { "Content-Type": "application/json", ...(token && { Cookie: "sid=" + token }) },
    redirect: "error",
    signal: AbortSignal.timeout(30000),
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 401 && !login) throw new SignInRequired();
  if (!res.ok) {
    const error = await res.json().catch(() => null);
    throw new Error(error?.message || "Ошибка сервера " + res.status);
  }
  const sid = res.headers.getSetCookie().map(c => /^sid=([^;]+)/.exec(c)?.[1]).find(Boolean);
  if (login && !sid) throw new Error("Сервер не вернул сессию");
  if (sid && sid !== token) await store.setTokens({ accessToken: sid });
  return res.json() as Promise<T>;
}

export const api = <T>(path: string, method = "GET", data?: unknown) => request<T>(path, method, data);
export const login = (email: string, password: string) => request("/auth/login", "POST", { email: email.trim(), password }, true);

export async function today() {
  const { user } = await api<{ user: { timezone: string } }>("/auth/me");
  return todayLocal(user.timezone);
}

export const loadDay = (date: string) => api<DayView>("/days/" + date);
