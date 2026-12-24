// Auth & Bookmark client for TapForge.
// Uses /api/* when served by website/server.py, and falls back to salted SHA-256
// browser-local demo storage on static hosts (such as GitHub Pages).
window.TapForgeAuth = (() => {
  const USERS_KEY = "tapforge_demo_users_v2";
  const SESSION_KEY = "tapforge_demo_session_v2";
  let storageMode = "server"; // "server" | "browser-demo"

  function getStorageMode() {
    return storageMode;
  }

  function randomSaltHex() {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  }

  async function hashPassword(password, salt) {
    const data = new TextEncoder().encode(`${salt}:${password}`);
    const digest = await crypto.subtle.digest("SHA-256", data);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  }

  function readDemoUsers() {
    try {
      const parsed = JSON.parse(localStorage.getItem(USERS_KEY) || "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function writeDemoUsers(users) {
    localStorage.setItem(USERS_KEY, JSON.stringify(users));
  }

  function toPublicUser(u) {
    return {
      id: u.id,
      name: u.name,
      email: u.email,
      bookmarks: Array.isArray(u.bookmarks) ? u.bookmarks : [],
    };
  }

  async function handleDemoFallback(url, options) {
    storageMode = "browser-demo";
    const users = readDemoUsers();
    const sessionEmail = localStorage.getItem(SESSION_KEY);
    const body = options.body ? JSON.parse(options.body) : {};

    if (url === "/api/me") {
      const user = users.find((u) => u.email === sessionEmail);
      return { user: user ? toPublicUser(user) : null };
    }

    if (url === "/api/signup") {
      const name = String(body.name || "").trim();
      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");
      if (name.length < 2) throw new Error("Name must be at least 2 characters.");
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
        throw new Error("Please enter a valid email address.");
      }
      if (password.length < 6) throw new Error("Password must be at least 6 characters.");
      if (users.some((u) => u.email === email)) {
        throw new Error("An account with this email already exists.");
      }

      const salt = randomSaltHex();
      const passwordHash = await hashPassword(password, salt);
      const newUser = {
        id: Date.now(),
        name,
        email,
        salt,
        passwordHash,
        bookmarks: [],
      };
      users.push(newUser);
      writeDemoUsers(users);
      localStorage.setItem(SESSION_KEY, email);
      return { user: toPublicUser(newUser) };
    }

    if (url === "/api/login") {
      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");
      const user = users.find((u) => u.email === email);
      if (!user) throw new Error("Invalid email or password.");
      const candidateHash = await hashPassword(password, user.salt);
      if (candidateHash !== user.passwordHash) {
        throw new Error("Invalid email or password.");
      }
      localStorage.setItem(SESSION_KEY, email);
      return { user: toPublicUser(user) };
    }

    if (url === "/api/logout") {
      localStorage.removeItem(SESSION_KEY);
      return { ok: true };
    }

    if (url === "/api/bookmarks") {
      const idx = users.findIndex((u) => u.email === sessionEmail);
      if (idx === -1) throw new Error("Please log in to save tools.");
      const toolId = String(body.tool_id || "").trim();
      const existing = Array.isArray(users[idx].bookmarks) ? users[idx].bookmarks : [];
      const next = existing.includes(toolId)
        ? existing.filter((id) => id !== toolId)
        : Array.from(new Set([...existing, toolId]));
      users[idx].bookmarks = next;
      writeDemoUsers(users);
      return { user: toPublicUser(users[idx]) };
    }

    throw new Error("Endpoint not found.");
  }

  async function request(url, options = {}) {
    if (storageMode === "browser-demo") {
      return handleDemoFallback(url, options);
    }

    try {
      const res = await fetch(url, {
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", ...(options.headers || {}) },
        ...options,
      });
      if (res.status === 404 || res.status === 405 || res.status === 501) {
        return handleDemoFallback(url, options);
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Request failed (${res.status})`);
      }
      storageMode = "server";
      return data;
    } catch (err) {
      // Network error on static host without /api backend
      if (err instanceof TypeError) {
        return handleDemoFallback(url, options);
      }
      throw err;
    }
  }

  return {
    getStorageMode,
    getMe: () => request("/api/me", { method: "GET" }),
    signup: (payload) => request("/api/signup", { method: "POST", body: JSON.stringify(payload) }),
    login: (payload) => request("/api/login", { method: "POST", body: JSON.stringify(payload) }),
    logout: () => request("/api/logout", { method: "POST", body: "{}" }),
    toggleBookmark: (toolId) =>
      request("/api/bookmarks", { method: "POST", body: JSON.stringify({ tool_id: toolId }) }),
  };
})();
