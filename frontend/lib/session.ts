import type { Session } from "./types";

const KEY = "khata-session";
const API = process.env.NEXT_PUBLIC_API_BASE_URL || "/api/v1";

export async function getSession(): Promise<Session | null> {
  if (typeof window === "undefined") return null;
  const stored = window.localStorage.getItem(KEY);
  if (stored) return JSON.parse(stored) as Session;
  try {
    const response = await fetch(`${API}/auth/demo-login`, { method: "POST" });
    if (!response.ok) return null;
    const login = await response.json() as { access_token: string; user_id: string; store_id: string };
    const session: Session = { accessToken: login.access_token, userId: login.user_id, storeId: login.store_id, deviceId: crypto.randomUUID(), provider: "demo" };
    window.localStorage.setItem(KEY, JSON.stringify(session));
    return session;
  } catch {
    return null;
  }
}

export async function loginWithGoogle(credential: string): Promise<Session> {
  const response = await fetch(`${API}/auth/google`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ credential }),
  });
  if (!response.ok) throw new Error((await response.json().catch(() => null) as { detail?: string } | null)?.detail || "Google sign-in failed");
  const login = await response.json() as { access_token: string; user_id: string; store_id: string };
  const session: Session = { accessToken: login.access_token, userId: login.user_id, storeId: login.store_id, deviceId: crypto.randomUUID(), provider: "google" };
  window.localStorage.setItem(KEY, JSON.stringify(session));
  return session;
}

export async function loginWithFirebase(idToken: string): Promise<Session> {
  const response = await fetch(`${API}/auth/firebase`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ id_token: idToken }),
  });
  if (!response.ok) throw new Error((await response.json().catch(() => null) as { detail?: string } | null)?.detail || "Firebase sign-in failed");
  const login = await response.json() as { access_token: string; user_id: string; store_id: string };
  const session: Session = { accessToken: login.access_token, userId: login.user_id, storeId: login.store_id, deviceId: crypto.randomUUID(), provider: "firebase" };
  window.localStorage.setItem(KEY, JSON.stringify(session));
  return session;
}

export function clearSession() {
  if (typeof window !== "undefined") window.localStorage.removeItem(KEY);
}
