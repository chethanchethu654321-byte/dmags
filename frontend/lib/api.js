const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api";

const getToken = () => (typeof window !== "undefined" ? localStorage.getItem("token") : "");

// Single in-flight refresh shared by concurrent 401s so we rotate the refresh
// token exactly once.
let refreshPromise = null;

async function tryRefreshSession() {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const response = await fetch(`${API_URL}/auth/refresh`, {
          method: "POST",
          credentials: "include"
        });
        if (!response.ok) return null;
        const data = await response.json().catch(() => null);
        if (!data || !data.token) return null;
        localStorage.setItem("token", data.token);
        if (data.user) localStorage.setItem("user", JSON.stringify(data.user));
        return data.token;
      } catch {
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
  const doFetch = (token) =>
    fetch(`${API_URL}${path}`, {
      ...options,
      credentials: "include",
      headers: {
        ...(options.headers || {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      }
    });

  let response = await doFetch(getToken());

  // Access tokens are short-lived; on 401 try one silent refresh and retry.
  const isAuthPath = path.startsWith("/auth/");
  if (response.status === 401 && !isAuthPath && typeof window !== "undefined") {
    const newToken = await tryRefreshSession();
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
