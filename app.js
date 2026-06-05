(function () {
  const data = window.RUG_DATA || { rugs: [], summary: {}, source: {} };
  const rugs = data.rugs || [];

  const state = {
    query: "",
    sizes: new Set(),
    pricedOnly: false,
    sort: "size-title",
    selectedId: rugs[0]?.id || "",
    compact: false,
  };

  const els = {
    grid: document.querySelector("#rug-grid"),
    details: document.querySelector("#details"),
    search: document.querySelector("#search"),
    sort: document.querySelector("#sort"),
    pricedOnly: document.querySelector("#priced-only"),
    sizeFilters: document.querySelector("#size-filters"),
    sourceLink: document.querySelector("#source-link"),
    toggleDensity: document.querySelector("#toggle-density"),
    total: document.querySelector("#stat-total"),
    priced: document.querySelector("#stat-priced"),
    visible: document.querySelector("#stat-visible"),
    resultHeading: document.querySelector("#result-heading"),
    activeFilters: document.querySelector("#active-filters"),
  };

  const sizeOrder = ["5 x 7", "6 x 9", "8 x 10", "9 x 12", "10 x 14"];
  const palette = [
    ["#9d3d34", "#d39b45"],
    ["#0e6f6a", "#88a65e"],
    ["#345f8d", "#c48a47"],
    ["#553f7a", "#d36c49"],
    ["#4d7347", "#b88424"],
    ["#7f3f5d", "#3e7d88"],
  ];

  function fmtPrice(price) {
    if (!Number.isFinite(price)) return "TBD";
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: 0,
    }).format(price);
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function hash(value) {
    return [...String(value)].reduce((acc, char) => acc + char.charCodeAt(0), 0);
  }

  function thumbStyle(rug) {
    const colors = palette[hash(rug.id) % palette.length];
    return `--thumb-a: ${colors[0]}; --thumb-b: ${colors[1]};`;
  }

  function thumbMarkup(rug, large = false) {
    const image = rug.thumbnail
      ? `<img src="${escapeHtml(rug.thumbnail)}" alt="Rug ${escapeHtml(rug.id)}">`
      : "";
    const label = rug.thumbnail ? "" : `<span class="thumb-label">Rug ${escapeHtml(rug.id)}</span>`;
    return `<div class="thumb" style="${thumbStyle(rug)}">${image}${label}</div>`;
  }

  function metaItems(rug) {
    return [rug.size, rug.country, rug.year, rug.style, rug.material]
      .filter(Boolean)
      .slice(0, 4)
      .map((value) => `<span>${escapeHtml(value)}</span>`)
      .join("");
  }

  function matchesSearch(rug) {
    if (!state.query) return true;
    const haystack = [rug.id, rug.size, rug.country, rug.year, rug.style, rug.material, rug.price]
      .filter((value) => value !== null && value !== undefined)
      .join(" ")
      .toLowerCase();
    return haystack.includes(state.query);
  }

  function sortRugs(items) {
    return [...items].sort((a, b) => {
      if (state.sort === "price-asc") {
        return (a.price ?? Number.MAX_SAFE_INTEGER) - (b.price ?? Number.MAX_SAFE_INTEGER);
      }
      if (state.sort === "price-desc") {
        return (b.price ?? -1) - (a.price ?? -1);
      }
      if (state.sort === "title") {
        return a.id.localeCompare(b.id, undefined, { numeric: true, sensitivity: "base" });
      }
      const sizeCompare = sizeOrder.indexOf(a.size) - sizeOrder.indexOf(b.size);
      if (sizeCompare !== 0) return sizeCompare;
      return a.id.localeCompare(b.id, undefined, { numeric: true, sensitivity: "base" });
    });
  }

  function visibleRugs() {
    return sortRugs(
      rugs.filter((rug) => {
        if (state.sizes.size && !state.sizes.has(rug.size)) return false;
        if (state.pricedOnly && !Number.isFinite(rug.price)) return false;
        return matchesSearch(rug);
      }),
    );
  }

  function renderSizeFilters() {
    els.sizeFilters.innerHTML = sizeOrder
      .map((size) => {
        const count = rugs.filter((rug) => rug.size === size).length;
        const active = state.sizes.has(size) ? " is-active" : "";
        return `<button class="chip${active}" type="button" data-size="${escapeHtml(size)}">${escapeHtml(size)} <span>${count}</span></button>`;
      })
      .join("");
  }

  function renderCards(items) {
    if (!items.length) {
      els.grid.innerHTML = `<div class="empty-grid">No rugs match the current filters.</div>`;
      return;
    }

    els.grid.innerHTML = items
      .map((rug) => {
        const selected = rug.id === state.selectedId ? " is-selected" : "";
        const priceClass = Number.isFinite(rug.price) ? "" : " missing";
        return `
          <button class="rug-card${selected}" type="button" data-id="${escapeHtml(rug.id)}">
            ${thumbMarkup(rug)}
            <span class="card-body">
              <span class="card-title-row">
                <span class="card-title">${escapeHtml(rug.id)}</span>
                <span class="price${priceClass}">${fmtPrice(rug.price)}</span>
              </span>
              <span class="meta">${metaItems(rug)}</span>
            </span>
          </button>
        `;
      })
      .join("");
  }

  function detailRow(label, value) {
    return `
      <div class="detail-row">
        <dt>${escapeHtml(label)}</dt>
        <dd>${escapeHtml(value || "TBD")}</dd>
      </div>
    `;
  }

  function renderDetails() {
    const rug = rugs.find((item) => item.id === state.selectedId);
    if (!rug) return;

    els.details.innerHTML = `
      <div class="details-content">
        <div class="detail-hero">${thumbMarkup(rug, true)}</div>
        <div>
          <p class="eyebrow">Rug details</p>
          <div class="detail-title">
            <h2>${escapeHtml(rug.id)}</h2>
            <span class="price${Number.isFinite(rug.price) ? "" : " missing"}">${fmtPrice(rug.price)}</span>
          </div>
          <dl class="detail-list">
            ${detailRow("Size", rug.size)}
            ${detailRow("Country", rug.country)}
            ${detailRow("Year", rug.year)}
            ${detailRow("Style", rug.style)}
            ${detailRow("Material", rug.material)}
          </dl>
          <div class="detail-actions">
            <a class="button primary" href="${escapeHtml(rug.imageUrl)}" target="_blank" rel="noreferrer">Open Folder</a>
            <a class="button" href="${escapeHtml(rug.downloadUrl)}" target="_blank" rel="noreferrer">Download Zip</a>
          </div>
          <p class="detail-note">The catalog has Dropbox folder links. Direct thumbnails can be added once those folders are synced into image URLs or a media pipeline.</p>
        </div>
      </div>
    `;
  }

  function renderActiveFilters(items) {
    const filters = [];
    if (state.query) filters.push(`Search: ${state.query}`);
    if (state.sizes.size) filters.push([...state.sizes].join(", "));
    if (state.pricedOnly) filters.push("Priced only");
    els.activeFilters.innerHTML = filters.map((filter) => `<span class="active-pill">${escapeHtml(filter)}</span>`).join("");
    els.resultHeading.textContent = `${items.length} rug${items.length === 1 ? "" : "s"}`;
  }

  function render() {
    const items = visibleRugs();
    els.grid.classList.toggle("compact", state.compact);
    els.total.textContent = String(data.summary.total ?? rugs.length);
    els.priced.textContent = String(data.summary.priced ?? rugs.filter((rug) => Number.isFinite(rug.price)).length);
    els.visible.textContent = String(items.length);
    renderSizeFilters();
    renderCards(items);
    renderDetails();
    renderActiveFilters(items);
  }

  function bindEvents() {
    els.search.addEventListener("input", (event) => {
      state.query = event.target.value.trim().toLowerCase();
      render();
    });

    els.sort.addEventListener("change", (event) => {
      state.sort = event.target.value;
      render();
    });

    els.pricedOnly.addEventListener("change", (event) => {
      state.pricedOnly = event.target.checked;
      render();
    });

    els.toggleDensity.addEventListener("click", () => {
      state.compact = !state.compact;
      render();
    });

    els.sizeFilters.addEventListener("click", (event) => {
      const button = event.target.closest("[data-size]");
      if (!button) return;
      const size = button.dataset.size;
      if (state.sizes.has(size)) state.sizes.delete(size);
      else state.sizes.add(size);
      render();
    });

    els.grid.addEventListener("click", (event) => {
      const card = event.target.closest("[data-id]");
      if (!card) return;
      state.selectedId = card.dataset.id;
      render();
    });
  }

  els.sourceLink.href = data.source.originalUrl || "#";
  bindEvents();
  render();
})();
