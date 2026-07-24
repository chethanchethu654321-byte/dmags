const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api";

// The access token lives ONLY in memory (module scope), never localStorage, so
// an XSS payload cannot read it from persistent storage (TOS-013). It is lost on
// full reload and re-hydrated from the httpOnly refresh cookie via refreshSession().
let accessToken = null;

export function setAccessToken(token) {
  accessToken = token || null;
}

export function getAccessToken() {
  return accessToken;
}

const getToken = () => accessToken;

// Single in-flight refresh shared by concurrent 401s so we rotate the refresh
// token exactly once.
let refreshPromise = null;

// refreshSession() returns null both when the session is genuinely gone (401)
// and when the network is unreachable. Callers that need to tell those apart
// read this flag; it keeps refreshSession's token|null contract unchanged
// (P1-004 — a transient outage used to look identical to a logout).
let refreshFailedFromNetwork = false;

/** True when the last refresh attempt failed because the API was unreachable. */
export function lastRefreshFailedFromNetwork() {
  return refreshFailedFromNetwork;
}

/**
 * Exchanges the httpOnly refresh cookie for a fresh in-memory access token.
 * Returns the token, or null if there is no valid session. Also refreshes the
 * cached (non-sensitive) user object for UX.
 */
export async function refreshSession() {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const response = await fetch(`${API_URL}/auth/refresh`, {
          method: "POST",
          credentials: "include"
        });
        // A response of any status means we reached the server, so this is an
        // authentication outcome, not a connectivity one.
        refreshFailedFromNetwork = false;
        if (!response.ok) return null;
        const data = await response.json().catch(() => null);
        if (!data || !data.token) return null;
        setAccessToken(data.token);
        if (data.user && typeof window !== "undefined") {
          localStorage.setItem("user", JSON.stringify(data.user));
        }
        return data.token;
      } catch {
        // fetch itself threw — DNS/offline/connection refused/CORS failure.
        refreshFailedFromNetwork = true;
        return null;
      } finally {
        // Allow a future refresh attempt after this one settles.
        setTimeout(() => {
          refreshPromise = null;
        }, 0);
      }
    })();
  }
  return refreshPromise;
}

async function authorizedFetch(path, options = {}) {
  // `public: true` marks an endpoint that needs no auth (e.g. the landing page's
  // pricing). We skip the refresh-cookie bootstrap and the 401-retry for it, so a
  // logged-out visitor no longer triggers a spurious POST /auth/refresh -> 401
  // (harmless but it logged a console error on every public page load).
  const { public: isPublic, ...fetchOptions } = options;
  const doFetch = (token) =>
    fetch(`${API_URL}${path}`, {
      ...fetchOptions,
      credentials: "include",
      headers: {
        ...(fetchOptions.headers || {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      }
    });

  // On reload the in-memory token is gone; hydrate from the refresh cookie once
  // before the first call so we don't force an unnecessary 401 round-trip.
  const isAuthPath = path.startsWith("/auth/");
  const skipRefresh = isAuthPath || isPublic;
  if (!getToken() && !skipRefresh && typeof window !== "undefined") {
    await refreshSession();
  }

  let response = await doFetch(getToken());

  // Access tokens are short-lived; on 401 try one silent refresh and retry.
  if (response.status === 401 && !skipRefresh && typeof window !== "undefined") {
    const newToken = await refreshSession();
    if (newToken) {
      response = await doFetch(newToken);
    }
  }
  return response;
}

export async function apiRequest(path, options = {}) {
  const response = await authorizedFetch(path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {})
    }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || "Request failed");
  return data;
}

/** Multipart upload — the browser sets the Content-Type boundary itself. */
export async function apiUpload(path, formData) {
  const response = await authorizedFetch(path, { method: "POST", body: formData });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || "Upload failed");
  return data;
}

export async function apiDownloadBlob(path) {
  const response = await authorizedFetch(path);
  if (!response.ok) {
    let message = "Download failed";
    try {
      const err = await response.json();
      message = err.message || message;
    } catch {
      /* ignore */
    }
    throw new Error(message);
  }
  return response.blob();
}
