(() => {
  const catalog = window.TOOLS_CATALOG || [];
  const authClient = window.TapForgeAuth;

  const catalogView = document.getElementById("catalog-view");
  const detailView = document.getElementById("detail-view");
  const toolsGrid = document.getElementById("tools-grid");
  const toolCount = document.getElementById("tool-count");
  const liveRegion = document.getElementById("catalog-live-region");
  const searchInput = document.getElementById("search-input");
  const clearSearchBtn = document.getElementById("clear-search-btn");
  const filterPills = document.querySelectorAll(".pill");
  const savedFilterPill = document.getElementById("saved-filter-pill");

  const authArea = document.getElementById("auth-area");
  const mobileAuthSlot = document.getElementById("mobile-auth-slot");
  const hamburgerBtn = document.getElementById("hamburger-btn");
  const mobileMenu = document.getElementById("mobile-menu");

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
  const togglePwBtn = document.getElementById("toggle-pw-btn");
  const authStorageNotice = document.getElementById("auth-storage-notice");
  const authError = document.getElementById("auth-error");
  const authSubmitBtn = document.getElementById("auth-submit-btn");
  const toastEl = document.getElementById("toast");

  let activePlatform = "all";
  let searchQuery = "";
  let currentUser = null;
  let authMode = "login";
  let isSubmittingAuth = false;
  let lastFocusedTrigger = null;
  let docObserver = null;
  let toastTimer = null;

  function esc(str) {
    return String(str)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  }

  function showToast(message) {
    clearTimeout(toastTimer);
    toastEl.textContent = message;
    toastEl.classList.remove("hidden");
    toastTimer = setTimeout(() => {
      toastEl.classList.add("hidden");
    }, 3200);
  }

  async function copyText(text, btn) {
    const prev = btn.textContent;
    try {
      if (!navigator.clipboard || !navigator.clipboard.writeText) {
        throw new Error("Clipboard unavailable");
      }
      await navigator.clipboard.writeText(text);
      btn.textContent = "Copied!";
    } catch {
      btn.textContent = "Copy failed";
      showToast("Clipboard access was denied. Please copy the command manually.");
    }
    setTimeout(() => {
      btn.textContent = prev;
    }, 1500);
  }

  function initialsFor(name) {
    const parts = String(name || "U").trim().split(/\s+/);
    return parts.slice(0, 2).map((p) => (p[0] ? p[0].toUpperCase() : "")).join("") || "U";
  }

  function isBookmarked(toolId) {
    return Boolean(currentUser && Array.isArray(currentUser.bookmarks) && currentUser.bookmarks.includes(toolId));
  }

  function setNavActive(section) {
    const navTools = document.getElementById("nav-tools");
    const navDocs = document.getElementById("nav-docs");
    if (navTools) navTools.toggleAttribute("aria-current", section === "tools");
    if (navDocs) navDocs.toggleAttribute("aria-current", section === "docs");
    if (section === "tools" && navTools) navTools.setAttribute("aria-current", "page");
    else if (navTools) navTools.removeAttribute("aria-current");
    if (section === "docs" && navDocs) navDocs.setAttribute("aria-current", "page");
    else if (navDocs) navDocs.removeAttribute("aria-current");
  }

  function setMobileMenuOpen(open) {
    mobileMenu.classList.toggle("hidden", !open);
    hamburgerBtn.setAttribute("aria-expanded", String(open));
  }

  function renderAuthHeader() {
    if (currentUser) {
      savedFilterPill.classList.remove("hidden");
      const count = (currentUser.bookmarks || []).length;
      const pillHtml = `
        <div class="user-pill">
          <span class="user-avatar" aria-hidden="true">${esc(initialsFor(currentUser.name))}</span>
          <span class="user-name">${esc(currentUser.name)}</span>
          <span class="muted" style="font-size:0.78rem" aria-label="${count} saved tools">★ ${count}</span>
          <button type="button" class="btn btn-ghost btn-sm" data-logout-btn>Log out</button>
        </div>`;
      authArea.innerHTML = pillHtml;
      mobileAuthSlot.innerHTML = pillHtml;
      document.querySelectorAll("[data-logout-btn]").forEach((btn) => {
        btn.addEventListener("click", handleLogout);
      });
    } else {
      savedFilterPill.classList.add("hidden");
      if (activePlatform === "saved") {
        setPlatformFilter("all");
      }
      const buttonsHtml = `
        <button type="button" class="btn btn-ghost" data-auth-trigger="login">Log in</button>
        <button type="button" class="btn btn-primary" data-auth-trigger="signup">Sign up</button>`;
      authArea.innerHTML = buttonsHtml;
      mobileAuthSlot.innerHTML = buttonsHtml;
      document.querySelectorAll("[data-auth-trigger]").forEach((btn) => {
        btn.addEventListener("click", () => {
          setMobileMenuOpen(false);
          openAuthModal(btn.getAttribute("data-auth-trigger"), btn);
        });
      });
    }
  }

  function updateStorageNotice() {
    const mode = authClient.getStorageMode();
    authStorageNotice.textContent =
      mode === "server"
        ? "Connected to local SQLite server. Accounts and bookmarks are stored on this machine."
        : "Browser-local demo mode: accounts and saved tools are stored only in this browser (no cloud sync).";
  }

  function setAuthMode(mode) {
    authMode = mode;
    authError.classList.add("hidden");
    authTabs.forEach((t) => {
      const active = t.dataset.authMode === mode;
      t.setAttribute("aria-selected", String(active));
    });

    if (mode === "signup") {
      nameFieldWrap.classList.remove("hidden");
      authModalTitle.textContent = "Create your account";
      authSubtitle.textContent = "Create an account to save tools on this device.";
      authSubmitBtn.textContent = "Create account";
      authPassword.setAttribute("autocomplete", "new-password");
    } else {
      nameFieldWrap.classList.add("hidden");
      authModalTitle.textContent = "Welcome back";
      authSubtitle.textContent = "Log in to view your saved tools on this device.";
      authSubmitBtn.textContent = "Log in";
      authPassword.setAttribute("autocomplete", "current-password");
    }
    updateStorageNotice();
  }

  function getModalFocusable() {
    return Array.from(
      authModal.querySelectorAll(
        'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
    ).filter((el) => el.offsetParent !== null);
  }

  function openAuthModal(mode = "login", triggerEl = null, customNotice = "") {
    lastFocusedTrigger = triggerEl || document.activeElement;
    setAuthMode(mode);
    if (customNotice) {
      authSubtitle.textContent = customNotice;
    }
    authModal.classList.remove("hidden");
    document.body.style.overflow = "hidden";
    const initialTarget = mode === "signup" ? authName : authEmail;
    requestAnimationFrame(() => initialTarget.focus());
  }

  function closeAuthModal() {
    if (authModal.classList.contains("hidden")) return;
    authModal.classList.add("hidden");
    authError.classList.add("hidden");
    document.body.style.overflow = "";
    if (lastFocusedTrigger && typeof lastFocusedTrigger.focus === "function") {
      lastFocusedTrigger.focus();
    }
    lastFocusedTrigger = null;
  }

  async function loadCurrentUser() {
    try {
      const data = await authClient.getMe();
      currentUser = data.user || null;
    } catch {
      currentUser = null;
    }
    renderAuthHeader();
    handleRoute();
  }

  async function handleLogout() {
    try {
      await authClient.logout();
    } catch {
      // ignore
    }
    currentUser = null;
    setMobileMenuOpen(false);
    renderAuthHeader();
    handleRoute();
    showToast("Logged out.");
  }

  async function toggleBookmark(toolId, triggerEl) {
    if (!currentUser) {
      openAuthModal(
        "login",
        triggerEl,
        "Log in or create an account to save tools on this device."
      );
      return;
    }
    try {
      const data = await authClient.toggleBookmark(toolId);
      currentUser = data.user;
      renderAuthHeader();
      handleRoute();
      showToast(isBookmarked(toolId) ? "Saved tool to your bookmarks." : "Removed tool from bookmarks.");
    } catch (err) {
      showToast(err.message);
    }
  }

  function setPlatformFilter(platform) {
    activePlatform = platform;
    filterPills.forEach((p) => {
      const isMatch = p.getAttribute("data-platform") === platform;
      p.classList.toggle("active", isMatch);
      p.setAttribute("aria-pressed", String(isMatch));
    });
  }

  function resetAllFilters() {
    searchQuery = "";
    searchInput.value = "";
    clearSearchBtn.classList.add("hidden");
    setPlatformFilter("all");
    renderCatalog();
    searchInput.focus();
  }

  function matchesSearch(tool, query) {
    if (!query) return true;
    const haystack = [
      tool.name,
      tool.tagline,
      tool.description,
      ...(tool.tags || []),
      ...(tool.hostPlatforms || []),
      ...(tool.targetPlatforms || []),
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(query);
  }

  function renderCatalog() {
    const q = searchQuery.trim().toLowerCase();
    const filtered = catalog.filter((t) => {
      const allPlatforms = [...(t.hostPlatforms || []), ...(t.targetPlatforms || [])].map((p) =>
        p.toLowerCase()
      );
      const matchesPlatform =
        activePlatform === "all" ||
        (activePlatform === "saved" && isBookmarked(t.id)) ||
        allPlatforms.includes(activePlatform);
      return matchesPlatform && matchesSearch(t, q);
    });

    const countLabel = `${filtered.length} tool${filtered.length === 1 ? "" : "s"}`;
    toolCount.textContent = countLabel;
    liveRegion.textContent = `Showing ${countLabel}.`;

    if (filtered.length === 0) {
      toolsGrid.innerHTML = `
        <div class="empty-state">
          <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <h3>No tools found.</h3>
          <p>Try a different search keyword or clear your active platform filter.</p>
          <button type="button" class="btn btn-primary" id="reset-filters-btn">Reset Filters</button>
        </div>`;
      document.getElementById("reset-filters-btn").addEventListener("click", resetAllFilters);
      return;
    }

    const cardsHtml = filtered
      .map((t) => {
        const saved = isBookmarked(t.id);
        return `
      <article class="tool-card">
        <div>
          <div class="tool-card-top">
            <div class="tool-title-wrap">
              <span class="tool-icon" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <polyline points="4 17 10 11 4 5" />
                  <line x1="12" y1="19" x2="20" y2="19" />
                </svg>
              </span>
              <span class="tool-name">${esc(t.name)}</span>
              <span class="status-badge">v${esc(t.version)}</span>
            </div>
            <button
              type="button"
              class="bookmark-btn ${saved ? "saved" : ""}"
              data-bookmark="${esc(t.id)}"
              aria-pressed="${saved}"
              aria-label="${saved ? `Remove ${esc(t.name)} from saved tools` : `Save ${esc(t.name)}`}"
              title="${saved ? "Remove from saved tools" : "Save tool"}"
            >${saved ? "★" : "☆"}</button>
          </div>
          <p class="tool-tagline">${esc(t.tagline)}</p>
          <p class="tool-desc">${esc(t.description)}</p>
          <div class="platform-meta">
            <div class="platform-row">
              <span class="platform-label">Host OS:</span>
              ${(t.hostPlatforms || []).map((p) => `<span class="tag">${esc(p)}</span>`).join("")}
            </div>
            <div class="platform-row">
              <span class="platform-label">Target:</span>
              ${(t.targetPlatforms || []).map((p) => `<span class="tag tag-target">${esc(p)}</span>`).join("")}
            </div>
          </div>
          <div class="tag-row">
            ${(t.tags || []).slice(0, 4).map((tag) => `<span class="tag">#${esc(tag)}</span>`).join("")}
          </div>
        </div>
        <div class="card-actions">
          <a class="btn btn-primary" href="#tool/${esc(t.id)}">Docs &amp; Install</a>
          <a class="btn" href="${esc(t.repoUrl)}" target="_blank" rel="noopener noreferrer">GitHub</a>
        </div>
      </article>`;
      })
      .join("");

    const showComingSoon = activePlatform === "all" && !q;
    const comingSoonCard = showComingSoon
      ? `
      <article class="tool-card coming-card">
        <div>
          <div class="tool-card-top">
            <span class="tool-name muted">More tools coming soon</span>
          </div>
          <p class="tool-desc">
            More open-source developer tools are coming soon. Follow releases or contribute ideas on GitHub.
          </p>
          <div class="card-actions">
            <a class="btn" href="https://github.com/Aryan1i/hybrid-macro" target="_blank" rel="noopener noreferrer">Contribute on GitHub</a>
          </div>
        </div>
      </article>`
      : "";

    toolsGrid.innerHTML = cardsHtml + comingSoonCard;

    toolsGrid.querySelectorAll("[data-bookmark]").forEach((btn) => {
      btn.addEventListener("click", () => toggleBookmark(btn.getAttribute("data-bookmark"), btn));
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
              <span class="term-dots" aria-hidden="true"><span class="dot-red"></span><span class="dot-yellow"></span><span class="dot-green"></span></span>
              <span>${esc(block.label || "Terminal")}</span>
            </div>
            <button type="button" class="copy-btn" data-copy="${esc(block.code)}">Copy</button>
          </div>
          <pre class="code-block"><code>${esc(block.code)}</code></pre>
        </div>`;
    }
    return "";
  }

  function teardownDocObserver() {
    if (docObserver) {
      docObserver.disconnect();
      docObserver = null;
    }
  }

  function renderDetail(toolId, subSection = "") {
    const tool = catalog.find((t) => t.id === toolId);
    if (!tool) {
      window.location.hash = "";
      return;
    }

    teardownDocObserver();
    setNavActive("docs");
    catalogView.classList.add("hidden");
    detailView.classList.remove("hidden");

    const firstInstall = tool.installMethods[0];
    const saved = isBookmarked(tool.id);

    detailView.innerHTML = `
      <nav class="breadcrumb" aria-label="Breadcrumb">
        <a href="#catalog">Tools</a>
        <span aria-hidden="true">/</span>
        <span aria-current="page">${esc(tool.name)}</span>
      </nav>

      <div class="detail-hero">
        <div>
          <h1>${esc(tool.name)}</h1>
          <p>${esc(tool.description)}</p>
          <div class="platform-meta">
            <div class="platform-row">
              <span class="status-badge">v${esc(tool.version)}</span>
              <span class="platform-label">Host OS:</span>
              ${(tool.hostPlatforms || []).map((p) => `<span class="tag">${esc(p)}</span>`).join("")}
              <span class="platform-label">Target:</span>
              ${(tool.targetPlatforms || []).map((p) => `<span class="tag tag-target">${esc(p)}</span>`).join("")}
            </div>
          </div>
        </div>
        <div class="card-actions">
          <button
            type="button"
            class="btn"
            id="detail-bookmark-btn"
            aria-pressed="${saved}"
          >${saved ? "★ Saved" : "☆ Save Tool"}</button>
          <a class="btn btn-primary" href="${esc(tool.repoUrl)}" target="_blank" rel="noopener noreferrer">View on GitHub</a>
        </div>
      </div>

      <h2 class="install-heading" id="install-section">Install ${esc(tool.name)}</h2>
      <section class="install-box" aria-labelledby="install-section">
        <div class="install-tabs">
          <div class="term-left">
            <span class="term-dots" aria-hidden="true"><span class="dot-red"></span><span class="dot-yellow"></span><span class="dot-green"></span></span>
            <div class="tab-group" role="tablist" aria-label="Installation methods" id="install-tab-group">
              ${tool.installMethods
                .map(
                  (m, idx) => `
                  <button
                    type="button"
                    role="tab"
                    id="tab-${esc(m.id)}"
                    class="tab-btn"
                    aria-selected="${idx === 0}"
                    aria-controls="install-panel"
                    tabindex="${idx === 0 ? "0" : "-1"}"
                    data-install-tab="${esc(m.id)}"
                  >${esc(m.label)}</button>`
                )
                .join("")}
            </div>
          </div>
          <button type="button" class="copy-btn" id="copy-install-btn">Copy</button>
        </div>
        <div role="tabpanel" id="install-panel" aria-labelledby="tab-${esc(firstInstall.id)}">
          <pre class="code-block"><code id="install-code">${esc(firstInstall.commands.join("\n"))}</code></pre>
        </div>
      </section>

      <h2>Key Features</h2>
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
      <details class="docs-mobile-toc">
        <summary>Table of Contents (${tool.docs.length} sections)</summary>
        <div style="display:flex;flex-direction:column;gap:4px;margin-top:10px;">
          ${tool.docs
            .map(
              (d) =>
                `<button type="button" class="docs-nav-link" data-doc-target="doc-${esc(d.id)}">${esc(d.title)}</button>`
            )
            .join("")}
        </div>
      </details>

      <div class="docs-layout">
        <nav class="docs-sidebar" aria-label="Documentation sections">
          ${tool.docs
            .map(
              (d, idx) =>
                `<button type="button" class="docs-nav-link ${idx === 0 ? "active" : ""}" data-doc-target="doc-${esc(d.id)}">${esc(d.title)}</button>`
            )
            .join("")}
        </nav>
        <div>
          ${tool.docs
            .map(
              (d) => `
            <section class="doc-section" id="doc-${esc(d.id)}">
              <div class="doc-section-head">
                <h3>${esc(d.title)}</h3>
                <button
                  type="button"
                  class="doc-anchor-btn"
                  data-copy-link="#tool/${esc(tool.id)}#doc-${esc(d.id)}"
                  aria-label="Copy link to ${esc(d.title)}"
                >Copy link</button>
              </div>
              ${d.content.map(renderDocBlock).join("")}
            </section>`
            )
            .join("")}
        </div>
      </div>
    `;

    const detailBookmarkBtn = document.getElementById("detail-bookmark-btn");
    detailBookmarkBtn.addEventListener("click", () => toggleBookmark(tool.id, detailBookmarkBtn));

    const installCodeEl = document.getElementById("install-code");
    const installPanel = document.getElementById("install-panel");
    const copyInstallBtn = document.getElementById("copy-install-btn");
    const installTabs = Array.from(detailView.querySelectorAll("[data-install-tab]"));
    let currentInstallText = firstInstall.commands.join("\n");

    function selectInstallTab(tabBtn) {
      const methodId = tabBtn.getAttribute("data-install-tab");
      const method = tool.installMethods.find((m) => m.id === methodId);
      if (!method) return;
      installTabs.forEach((b) => {
        const selected = b === tabBtn;
        b.setAttribute("aria-selected", String(selected));
        b.setAttribute("tabindex", selected ? "0" : "-1");
      });
      installPanel.setAttribute("aria-labelledby", tabBtn.id);
      currentInstallText = method.commands.join("\n");
      installCodeEl.textContent = currentInstallText;
    }

    installTabs.forEach((tabBtn, idx) => {
      tabBtn.addEventListener("click", () => selectInstallTab(tabBtn));
      tabBtn.addEventListener("keydown", (e) => {
        if (e.key === "ArrowRight") {
          const next = installTabs[(idx + 1) % installTabs.length];
          selectInstallTab(next);
          next.focus();
        } else if (e.key === "ArrowLeft") {
          const prev = installTabs[(idx - 1 + installTabs.length) % installTabs.length];
          selectInstallTab(prev);
          prev.focus();
        }
      });
    });

    copyInstallBtn.addEventListener("click", () => copyText(currentInstallText, copyInstallBtn));

    detailView.querySelectorAll("[data-copy]").forEach((btn) => {
      btn.addEventListener("click", () => copyText(btn.getAttribute("data-copy"), btn));
    });

    detailView.querySelectorAll("[data-copy-link]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const hashPart = btn.getAttribute("data-copy-link");
        const fullUrl = `${window.location.origin}${window.location.pathname}${hashPart}`;
        copyText(fullUrl, btn);
      });
    });

    function setActiveDocNav(docId) {
      detailView.querySelectorAll("[data-doc-target]").forEach((b) => {
        b.classList.toggle("active", b.getAttribute("data-doc-target") === docId);
      });
    }

    detailView.querySelectorAll("[data-doc-target]").forEach((navBtn) => {
      navBtn.addEventListener("click", () => {
        const targetId = navBtn.getAttribute("data-doc-target");
        setActiveDocNav(targetId);
        const target = document.getElementById(targetId);
        if (target) {
          target.scrollIntoView({ behavior: "smooth", block: "start" });
        }
        const mobileToc = detailView.querySelector(".docs-mobile-toc");
        if (mobileToc) mobileToc.removeAttribute("open");
      });
    });

    if ("IntersectionObserver" in window) {
      const sections = detailView.querySelectorAll(".doc-section");
      docObserver = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) {
              setActiveDocNav(entry.target.id);
              break;
            }
          }
        },
        { rootMargin: "-90px 0px -65% 0px", threshold: 0 }
      );
      sections.forEach((sec) => docObserver.observe(sec));
    }

    if (subSection) {
      const target = document.getElementById(subSection);
      if (target) {
        requestAnimationFrame(() => target.scrollIntoView({ block: "start" }));
        setActiveDocNav(subSection);
        return;
      }
    }
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function showCatalog(scrollToCatalog = false) {
    teardownDocObserver();
    setNavActive("tools");
    detailView.classList.add("hidden");
    catalogView.classList.remove("hidden");
    renderCatalog();
    if (scrollToCatalog) {
      document.getElementById("catalog").scrollIntoView({ behavior: "smooth" });
    }
  }

  function handleRoute() {
    const hash = window.location.hash;
    if (hash.startsWith("#tool/")) {
      const rest = hash.slice(6);
      const [toolId, subSection] = rest.split("#");
      renderDetail(toolId, subSection || "");
    } else if (hash === "#catalog") {
      showCatalog(true);
    } else {
      showCatalog(false);
    }
  }

  // Hamburger & Keyboard Escape / Modal Focus Trap
  hamburgerBtn.addEventListener("click", () => {
    const isOpen = hamburgerBtn.getAttribute("aria-expanded") === "true";
    setMobileMenuOpen(!isOpen);
  });

  mobileMenu.querySelectorAll(".mobile-nav-link").forEach((link) => {
    link.addEventListener("click", () => setMobileMenuOpen(false));
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (!authModal.classList.contains("hidden")) {
        e.preventDefault();
        closeAuthModal();
      } else if (hamburgerBtn.getAttribute("aria-expanded") === "true") {
        e.preventDefault();
        setMobileMenuOpen(false);
        hamburgerBtn.focus();
      }
      return;
    }

    if (e.key === "Tab" && !authModal.classList.contains("hidden")) {
      const focusable = getModalFocusable();
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  });

  authCloseBtn.addEventListener("click", closeAuthModal);
  authModal.addEventListener("click", (e) => {
    if (e.target === authModal) closeAuthModal();
  });

  authTabs.forEach((tab) => {
    tab.addEventListener("click", () => setAuthMode(tab.dataset.authMode));
  });

  togglePwBtn.addEventListener("click", () => {
    const showing = authPassword.type === "text";
    authPassword.type = showing ? "password" : "text";
    togglePwBtn.textContent = showing ? "Show" : "Hide";
    togglePwBtn.setAttribute("aria-label", showing ? "Show password" : "Hide password");
    togglePwBtn.setAttribute("aria-pressed", String(!showing));
  });

  authForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (isSubmittingAuth) return;

    authError.classList.add("hidden");
    isSubmittingAuth = true;
    authSubmitBtn.disabled = true;
    const prevLabel = authSubmitBtn.textContent;
    authSubmitBtn.textContent = authMode === "signup" ? "Creating account..." : "Logging in...";

    const payload = {
      name: authName.value,
      email: authEmail.value,
      password: authPassword.value,
    };

    try {
      const data =
        authMode === "signup"
          ? await authClient.signup(payload)
          : await authClient.login(payload);
      currentUser = data.user;
      authForm.reset();
      authPassword.type = "password";
      togglePwBtn.textContent = "Show";
      togglePwBtn.setAttribute("aria-pressed", "false");
      closeAuthModal();
      renderAuthHeader();
      handleRoute();
      showToast(authMode === "signup" ? "Account created." : "Logged in.");
    } catch (err) {
      authError.textContent = err.message;
      authError.classList.remove("hidden");
    } finally {
      isSubmittingAuth = false;
      authSubmitBtn.disabled = false;
      authSubmitBtn.textContent = prevLabel;
    }
  });

  searchInput.addEventListener("input", (e) => {
    searchQuery = e.target.value;
    clearSearchBtn.classList.toggle("hidden", searchQuery.length === 0);
    renderCatalog();
  });

  clearSearchBtn.addEventListener("click", () => {
    searchQuery = "";
    searchInput.value = "";
    clearSearchBtn.classList.add("hidden");
    renderCatalog();
    searchInput.focus();
  });

  filterPills.forEach((pill) => {
    pill.addEventListener("click", () => {
      setPlatformFilter(pill.getAttribute("data-platform"));
      renderCatalog();
    });
  });

  window.addEventListener("hashchange", handleRoute);
  loadCurrentUser();
})();
