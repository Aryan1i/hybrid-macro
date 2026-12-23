(() => {
  const catalog = window.TOOLS_CATALOG || [];

  const catalogView = document.getElementById("catalog-view");
  const detailView = document.getElementById("detail-view");
  const toolsGrid = document.getElementById("tools-grid");
  const toolCount = document.getElementById("tool-count");
  const searchInput = document.getElementById("search-input");
  const filterPills = document.querySelectorAll(".pill");
  const savedFilterPill = document.getElementById("saved-filter-pill");
  const authArea = document.getElementById("auth-area");

  const authModal = document.getElementById("auth-modal");
  const authCloseBtn = document.getElementById("auth-close-btn");
  const authTabs = document.querySelectorAll(".auth-tab");
  const authForm = document.getElementById("auth-form");
  const authModalTitle = document.getElementById("auth-modal-title");
  const authSubtitle = document.getElementById("auth-subtitle");
  const nameFieldWrap = document.getElementById("name-field-wrap");
  const authName = document.getElementById("auth-name");
  const authEmail = document.getElementById("auth-email");
  const authPassword = document.getElementById("auth-password");
  const authError = document.getElementById("auth-error");
  const authSubmitBtn = document.getElementById("auth-submit-btn");

  let activePlatform = "all";
  let searchQuery = "";
  let currentUser = null;
  let authMode = "login";

  function esc(str) {
    return String(str)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  }

  function copyText(text, btn) {
    navigator.clipboard.writeText(text).then(() => {
      const prev = btn.textContent;
      btn.textContent = "Copied!";
      setTimeout(() => {
        btn.textContent = prev;
      }, 1400);
    });
  }

  function initialsFor(name) {
    const parts = String(name || "U").trim().split(/\s+/);
    return parts.slice(0, 2).map((p) => p[0]?.toUpperCase() || "").join("") || "U";
  }

  function isBookmarked(toolId) {
    return Boolean(currentUser && Array.isArray(currentUser.bookmarks) && currentUser.bookmarks.includes(toolId));
  }

  async function apiRequest(url, options = {}) {
    const res = await fetch(url, {
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", ...(options.headers || {}) },
      ...options,
    });
    if (res.status === 404 && url.startsWith("/api/")) {
      return localAuthFallback(url, options);
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data;
  }

  // Fallback for static hosting (e.g. Vercel / GitHub Pages) when server.py is not running
  function localAuthFallback(url, options) {
    const USERS_KEY = "tapforge_users_v1";
    const SESSION_KEY = "tapforge_session_v1";
    const users = JSON.parse(localStorage.getItem(USERS_KEY) || "[]");
    const sessionEmail = localStorage.getItem(SESSION_KEY);
    const body = options.body ? JSON.parse(options.body) : {};

    const toPublic = (u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      bookmarks: u.bookmarks || [],
    });

    if (url === "/api/me") {
      const u = users.find((x) => x.email === sessionEmail);
      return { user: u ? toPublic(u) : null };
    }

    if (url === "/api/signup") {
      const name = String(body.name || "").trim();
      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");
      if (name.length < 2) throw new Error("Name must be at least 2 characters.");
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error("Please enter a valid email address.");
      if (password.length < 6) throw new Error("Password must be at least 6 characters.");
      if (users.some((x) => x.email === email)) throw new Error("An account with this email already exists.");

      const newUser = { id: Date.now(), name, email, password, bookmarks: [] };
      users.push(newUser);
      localStorage.setItem(USERS_KEY, JSON.stringify(users));
      localStorage.setItem(SESSION_KEY, email);
      return { user: toPublic(newUser) };
    }

    if (url === "/api/login") {
      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");
      const u = users.find((x) => x.email === email && x.password === password);
      if (!u) throw new Error("Invalid email or password.");
      localStorage.setItem(SESSION_KEY, email);
      return { user: toPublic(u) };
    }

    if (url === "/api/logout") {
      localStorage.removeItem(SESSION_KEY);
      return { ok: true };
    }

    if (url === "/api/bookmarks") {
      const idx = users.findIndex((x) => x.email === sessionEmail);
      if (idx === -1) throw new Error("Please log in to save tools.");
      const toolId = String(body.tool_id || "").trim();
      const bm = users[idx].bookmarks || [];
      users[idx].bookmarks = bm.includes(toolId) ? bm.filter((id) => id !== toolId) : [...bm, toolId];
      localStorage.setItem(USERS_KEY, JSON.stringify(users));
      return { user: toPublic(users[idx]) };
    }

    throw new Error("Endpoint not found");
  }

  function renderAuthHeader() {
    if (currentUser) {
      savedFilterPill.classList.remove("hidden");
      const count = (currentUser.bookmarks || []).length;
      authArea.innerHTML = `
        <div class="user-pill">
          <span class="user-avatar">${esc(initialsFor(currentUser.name))}</span>
          <span class="user-name">${esc(currentUser.name)}</span>
          <span class="muted" style="font-size:0.78rem">★ ${count}</span>
          <button class="btn btn-ghost btn-sm" id="logout-btn">Log out</button>
        </div>`;
      document.getElementById("logout-btn").addEventListener("click", handleLogout);
    } else {
      savedFilterPill.classList.add("hidden");
      if (activePlatform === "saved") {
        activePlatform = "all";
        filterPills.forEach((p) => p.classList.toggle("active", p.dataset.platform === "all"));
      }
      authArea.innerHTML = `
        <button class="btn btn-ghost" id="open-login-btn">Log in</button>
        <button class="btn btn-primary" id="open-signup-btn">Sign up</button>`;
      document.getElementById("open-login-btn").addEventListener("click", () => openAuthModal("login"));
      document.getElementById("open-signup-btn").addEventListener("click", () => openAuthModal("signup"));
    }
  }

  function setAuthMode(mode) {
    authMode = mode;
    authError.classList.add("hidden");
    authTabs.forEach((t) => t.classList.toggle("active", t.dataset.authMode === mode));
    if (mode === "signup") {
      nameFieldWrap.classList.remove("hidden");
      authModalTitle.textContent = "Create your account";
      authSubtitle.textContent = "Sign up to save tools, bookmark docs, and track your setup.";
      authSubmitBtn.textContent = "Create account";
      authPassword.setAttribute("autocomplete", "new-password");
    } else {
      nameFieldWrap.classList.add("hidden");
      authModalTitle.textContent = "Welcome back";
      authSubtitle.textContent = "Log in to access your saved tools and bookmarks.";
      authSubmitBtn.textContent = "Log in";
      authPassword.setAttribute("autocomplete", "current-password");
    }
  }

  function openAuthModal(mode = "login") {
    setAuthMode(mode);
    authModal.classList.remove("hidden");
    (mode === "signup" ? authName : authEmail).focus();
  }

  function closeAuthModal() {
    authModal.classList.add("hidden");
    authError.classList.add("hidden");
  }

  async function loadCurrentUser() {
    try {
      const data = await apiRequest("/api/me", { method: "GET" });
      currentUser = data.user || null;
    } catch {
      currentUser = null;
    }
    renderAuthHeader();
    handleRoute();
  }

  async function handleLogout() {
    try {
      await apiRequest("/api/logout", { method: "POST", body: "{}" });
    } catch {
      // ignore
    }
    currentUser = null;
    renderAuthHeader();
    handleRoute();
  }

  async function toggleBookmark(toolId) {
    if (!currentUser) {
      openAuthModal("signup");
      return;
    }
    try {
      const data = await apiRequest("/api/bookmarks", {
        method: "POST",
        body: JSON.stringify({ tool_id: toolId }),
      });
      currentUser = data.user;
      renderAuthHeader();
      handleRoute();
    } catch (err) {
      alert(err.message);
    }
  }

  function renderCatalog() {
    const filtered = catalog.filter((t) => {
      const matchesPlatform =
        activePlatform === "all" ||
        (activePlatform === "saved" && isBookmarked(t.id)) ||
        t.platforms.map((p) => p.toLowerCase()).includes(activePlatform);
      const q = searchQuery.trim().toLowerCase();
      const matchesQuery =
        !q ||
        t.name.toLowerCase().includes(q) ||
        t.tagline.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q);
      return matchesPlatform && matchesQuery;
    });

    toolCount.textContent = `${filtered.length} tool${filtered.length === 1 ? "" : "s"}`;

    const cardsHtml = filtered
      .map((t) => {
        const saved = isBookmarked(t.id);
        return `
      <article class="tool-card">
        <div>
          <div class="tool-card-top">
            <div class="tool-title-wrap">
              <span class="tool-name">${esc(t.name)}</span>
              <span class="status-badge">v${esc(t.version)}</span>
            </div>
            <button
              class="bookmark-btn ${saved ? "saved" : ""}"
              data-bookmark="${esc(t.id)}"
              title="${saved ? "Saved to account" : "Save tool"}"
              aria-label="${saved ? "Remove bookmark" : "Save tool"}"
            >${saved ? "★" : "☆"}</button>
          </div>
          <p class="tool-tagline">${esc(t.tagline)}</p>
          <p class="tool-desc">${esc(t.description)}</p>
          <div class="tag-row">
            ${t.platforms.map((p) => `<span class="tag">${esc(p)}</span>`).join("")}
          </div>
        </div>
        <div class="card-actions">
          <button class="btn btn-primary" data-open-tool="${esc(t.id)}">Features & Docs</button>
          <a class="btn" href="${esc(t.repoUrl)}" target="_blank" rel="noopener">GitHub</a>
        </div>
      </article>`;
      })
      .join("");

    const comingSoonCard = `
      <article class="tool-card coming-card">
        <div>
          <div class="tool-card-top">
            <span class="tool-name muted">+ More tools soon</span>
          </div>
          <p class="tool-desc">
            Add new tools to <code>website/data/tools.js</code> and they automatically appear here with install tabs, bookmarks, and docs.
          </p>
        </div>
      </article>`;

    toolsGrid.innerHTML = cardsHtml + comingSoonCard;

    toolsGrid.querySelectorAll("[data-open-tool]").forEach((btn) => {
      btn.addEventListener("click", () => {
        window.location.hash = `tool/${btn.getAttribute("data-open-tool")}`;
      });
    });

    toolsGrid.querySelectorAll("[data-bookmark]").forEach((btn) => {
      btn.addEventListener("click", () => toggleBookmark(btn.getAttribute("data-bookmark")));
    });
  }

  function renderDocBlock(block) {
    if (block.type === "p") {
      return `<p>${esc(block.text)}</p>`;
    }
    if (block.type === "list") {
      return `<ul>${block.items.map((item) => `<li>${esc(item)}</li>`).join("")}</ul>`;
    }
    if (block.type === "code") {
      return `
        <div class="doc-code-wrap">
          <div class="doc-code-head">
            <div class="term-left">
              <span class="term-dots"><span class="dot-red"></span><span class="dot-yellow"></span><span class="dot-green"></span></span>
              <span>${esc(block.label || "Terminal")}</span>
            </div>
            <button class="copy-btn" data-copy="${esc(block.code)}">Copy</button>
          </div>
          <pre class="code-block"><code>${esc(block.code)}</code></pre>
        </div>`;
    }
    return "";
  }

  function renderDetail(toolId) {
    const tool = catalog.find((t) => t.id === toolId);
    if (!tool) {
      showCatalog();
      return;
    }

    catalogView.classList.add("hidden");
    detailView.classList.remove("hidden");

    const firstInstall = tool.installMethods[0];
    const saved = isBookmarked(tool.id);

    detailView.innerHTML = `
      <button class="btn back-btn" id="back-to-catalog">← All Tools</button>

      <div class="detail-hero">
        <div>
          <h1>${esc(tool.name)}</h1>
          <p>${esc(tool.description)}</p>
          <div class="tag-row">
            <span class="status-badge">v${esc(tool.version)}</span>
            ${tool.platforms.map((p) => `<span class="tag">${esc(p)}</span>`).join("")}
          </div>
        </div>
        <div class="card-actions">
          <button class="btn" id="detail-bookmark-btn">${saved ? "★ Saved" : "☆ Save Tool"}</button>
          <a class="btn btn-primary" href="${esc(tool.repoUrl)}" target="_blank" rel="noopener">View on GitHub</a>
        </div>
      </div>

      <section class="install-box">
        <div class="install-tabs">
          <div class="term-left">
            <span class="term-dots"><span class="dot-red"></span><span class="dot-yellow"></span><span class="dot-green"></span></span>
            <div class="tab-group" id="install-tab-group">
              ${tool.installMethods
                .map(
                  (m, idx) =>
                    `<button class="tab-btn ${idx === 0 ? "active" : ""}" data-install-tab="${esc(m.id)}">${esc(m.label)}</button>`
                )
                .join("")}
            </div>
          </div>
          <button class="copy-btn" id="copy-install-btn">Copy</button>
        </div>
        <pre class="code-block"><code id="install-code">${esc(firstInstall.commands.join("\n"))}</code></pre>
      </section>

      <h2>Features</h2>
      <div class="features-grid">
        ${tool.features
          .map(
            (f) => `
          <div class="feature-card">
            <h3>${esc(f.title)}</h3>
            <p>${esc(f.body)}</p>
          </div>`
          )
          .join("")}
      </div>

      <h2>Documentation</h2>
      <div class="docs-layout">
        <nav class="docs-sidebar" aria-label="Documentation sections">
          ${tool.docs
            .map(
              (d, idx) =>
                `<button class="docs-nav-link ${idx === 0 ? "active" : ""}" data-doc-target="doc-${esc(d.id)}">${esc(d.title)}</button>`
            )
            .join("")}
        </nav>
        <div>
          ${tool.docs
            .map(
              (d) => `
            <section class="doc-section" id="doc-${esc(d.id)}">
              <h3>${esc(d.title)}</h3>
              ${d.content.map(renderDocBlock).join("")}
            </section>`
            )
            .join("")}
        </div>
      </div>
    `;

    document.getElementById("back-to-catalog").addEventListener("click", () => {
      window.location.hash = "";
    });
    document.getElementById("detail-bookmark-btn").addEventListener("click", () => {
      toggleBookmark(tool.id);
    });

    const installCodeEl = document.getElementById("install-code");
    const copyInstallBtn = document.getElementById("copy-install-btn");
    let currentInstallText = firstInstall.commands.join("\n");

    copyInstallBtn.addEventListener("click", () => copyText(currentInstallText, copyInstallBtn));

    detailView.querySelectorAll("[data-install-tab]").forEach((tabBtn) => {
      tabBtn.addEventListener("click", () => {
        const methodId = tabBtn.getAttribute("data-install-tab");
        const method = tool.installMethods.find((m) => m.id === methodId);
        if (!method) return;
        detailView.querySelectorAll("[data-install-tab]").forEach((b) => b.classList.remove("active"));
        tabBtn.classList.add("active");
        currentInstallText = method.commands.join("\n");
        installCodeEl.textContent = currentInstallText;
      });
    });

    detailView.querySelectorAll("[data-copy]").forEach((btn) => {
      btn.addEventListener("click", () => copyText(btn.getAttribute("data-copy"), btn));
    });

    detailView.querySelectorAll("[data-doc-target]").forEach((navBtn) => {
      navBtn.addEventListener("click", () => {
        detailView.querySelectorAll("[data-doc-target]").forEach((b) => b.classList.remove("active"));
        navBtn.classList.add("active");
        const target = document.getElementById(navBtn.getAttribute("data-doc-target"));
        if (target) {
          target.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      });
    });

    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function showCatalog() {
    detailView.classList.add("hidden");
    catalogView.classList.remove("hidden");
    renderCatalog();
  }

  function handleRoute() {
    const hash = window.location.hash;
    if (hash.startsWith("#tool/")) {
      renderDetail(hash.slice(6));
    } else {
      showCatalog();
    }
  }

  authCloseBtn.addEventListener("click", closeAuthModal);
  authModal.addEventListener("click", (e) => {
    if (e.target === authModal) closeAuthModal();
  });
  authTabs.forEach((tab) => {
    tab.addEventListener("click", () => setAuthMode(tab.dataset.authMode));
  });

  authForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    authError.classList.add("hidden");
    const endpoint = authMode === "signup" ? "/api/signup" : "/api/login";
    const payload = {
      name: authName.value,
      email: authEmail.value,
      password: authPassword.value,
    };

    try {
      const data = await apiRequest(endpoint, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      currentUser = data.user;
      authForm.reset();
      closeAuthModal();
      renderAuthHeader();
      handleRoute();
    } catch (err) {
      authError.textContent = err.message;
      authError.classList.remove("hidden");
    }
  });

  searchInput.addEventListener("input", (e) => {
    searchQuery = e.target.value;
    renderCatalog();
  });

  filterPills.forEach((pill) => {
    pill.addEventListener("click", () => {
      filterPills.forEach((p) => p.classList.remove("active"));
      pill.classList.add("active");
      activePlatform = pill.getAttribute("data-platform");
      renderCatalog();
    });
  });

  document.getElementById("nav-tools").addEventListener("click", () => {
    window.location.hash = "";
  });

  document.getElementById("nav-docs").addEventListener("click", () => {
    if (catalog.length > 0) {
      window.location.hash = `tool/${catalog[0].id}`;
    }
  });

  window.addEventListener("hashchange", handleRoute);
  loadCurrentUser();
})();
