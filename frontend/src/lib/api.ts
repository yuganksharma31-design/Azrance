export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL || "/api/v1";

export function getOrCreateCartSession(): string {
  if (typeof window === "undefined") return "ssr-session";
  let token = window.localStorage.getItem("azrance_cart_session");
  if (!token) {
    token = "azr_" + Math.random().toString(36).slice(2) + Date.now().toString(36);
    window.localStorage.setItem("azrance_cart_session", token);
  }
  return token;
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers: Record<string, string> = {
    ...(options.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
    cache: "no-store",
    credentials: "same-origin",
  });

  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (data?.detail) {
        msg = typeof data.detail === "string" ? data.detail : JSON.stringify(data.detail);
      }
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  return res.json();
}
