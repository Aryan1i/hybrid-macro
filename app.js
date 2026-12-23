(() => {
  const catalog = window.TOOLS_CATALOG || [];

  const catalogView = document.getElementById("catalog-view");
  const detailView = document.getElementById("detail-view");
  const toolsGrid = document.getElementById("tools-grid");
  const toolCount = document.getElementById("tool-count");
  const searchInput = document.getElementById("search-input");
  const filterPills = document.querySelectorAll(".pill");

  let activePlatform = "all";
  let searchQuery = "";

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

  function renderCatalog() {
    const filtered = catalog.filter((t) => {
      const matchesPlatform =
        activePlatform === "all" ||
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
      .map(
        (t) => `
      <article class="tool-card">
        <div>
          <div class="tool-card-top">
            <span class="tool-name">${esc(t.name)}</span>
            <span class="status-badge">v${esc(t.version)}</span>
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
      </article>`
      )
      .join("");

    const comingSoonCard = `
      <article class="tool-card coming-card">
        <div>
          <div class="tool-card-top">
            <span class="tool-name muted">+ More tools soon</span>
          </div>
          <p class="tool-desc">
            This hub is built to grow. Add new tools to <code>website/data/tools.js</code> and they automatically appear here with install tabs and documentation.
          </p>
        </div>
      </article>`;

    toolsGrid.innerHTML = cardsHtml + comingSoonCard;

    toolsGrid.querySelectorAll("[data-open-tool]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-open-tool");
        window.location.hash = `tool/${id}`;
      });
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
            <span>${esc(block.label || "Terminal")}</span>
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
          <a class="btn btn-primary" href="${esc(tool.repoUrl)}" target="_blank" rel="noopener">View on GitHub</a>
        </div>
      </div>

      <section class="install-box">
        <div class="install-tabs">
          <div class="tab-group" id="install-tab-group">
            ${tool.installMethods
              .map(
                (m, idx) =>
                  `<button class="tab-btn ${idx === 0 ? "active" : ""}" data-install-tab="${esc(m.id)}">${esc(m.label)}</button>`
              )
              .join("")}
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

    const installCodeEl = document.getElementById("install-code");
    const copyInstallBtn = document.getElementById("copy-install-btn");
    let currentInstallText = firstInstall.commands.join("\n");

    copyInstallBtn.addEventListener("click", () => copyText(currentInstallText, copyInstallBtn));

    detailView.querySelectorAll("[data-install-tab]").forEach((tabBtn) => {
      tabBtn.addEventListener("click", () => {
        const methodId = tabBtn.getAttribute("data-install-tab");
        const method = tool.installMethods.find((m) => m.id === methodId);
        if (!method) return;
        detailView
          .querySelectorAll("[data-install-tab]")
          .forEach((b) => b.classList.remove("active"));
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
        detailView
          .querySelectorAll("[data-doc-target]")
          .forEach((b) => b.classList.remove("active"));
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
  handleRoute();
})();
