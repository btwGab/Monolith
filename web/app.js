(() => {
  const ICON_CHOICES = ["★", "✓", "▶", "♥", "🏆", "🔥", "🎮", "📌", "💎", "⚡"];
  const COLOR_CHOICES = [
    "#22c55e",
    "#3b82f6",
    "#f59e0b",
    "#ef4444",
    "#ec4899",
    "#a855f7",
    "#14b8a6",
    "#f97316",
    "#06b6d4",
    "#e5e7eb",
  ];

  const state = {
    library: null,
    mainTab: "library", // library | emulators | manage
    libraryView: "home", // home | lists | game
    selectedGameId: null,
    activeListId: null,

    // Sidebar state
    sidebarGroupBy: "consoles", // consoles | lists
    sidebarQuery: "",
    collapsedGroups: new Set(),

    // Home All-Games shelf filters & open color popover
    consoleFilter: "all",
    sortBy: "title", // title | recent | playtime | console
    openColorPopoverShelf: null,

    // Manage tab transfer mode
    transferMode: "move",

    // Live running games tracking
    runningGameIds: new Set(),

    // Modals
    pickerGameId: null,
    editingListId: null,
    editorIcon: ICON_CHOICES[0],
    editorColor: COLOR_CHOICES[0],
    integrateConsoleId: null,
    integrateCandidates: [],
    integrateSelectedExe: null,

    // Cover cache busting
    coverVersions: {},
    coverLoadFailed: new Set(),
  };

  const els = {
    brandBtn: document.getElementById("brand-btn"),
    mainTabs: document.querySelectorAll(".main-tab"),
    fullscreenToggle: document.getElementById("fullscreen-toggle"),
    fullscreenToggleLabel: document.getElementById("fullscreen-toggle-label"),
    appearanceBtn: document.getElementById("appearance-btn"),
    appFullscreenBtn: document.getElementById("app-fullscreen-btn"),
    rescanBtn: document.getElementById("rescan-btn"),

    sidebar: document.getElementById("library-sidebar"),
    sidebarHomeBtn: document.getElementById("sidebar-home-btn"),
    sidebarListsBtn: document.getElementById("sidebar-lists-btn"),
    sidebarSearchInput: document.getElementById("sidebar-search-input"),
    sidebarSearchClear: document.getElementById("sidebar-search-clear"),
    sidebarGroupTabs: document.querySelectorAll("[data-sidebar-group]"),
    sidebarTree: document.getElementById("sidebar-tree"),
    mainCanvas: document.getElementById("main-canvas"),

    // List Picker Modal
    listPickerModal: document.getElementById("list-picker-modal"),
    listPickerClose: document.getElementById("list-picker-close"),
    listPickerGameTitle: document.getElementById("list-picker-game-title"),
    listPickerItems: document.getElementById("list-picker-items"),
    listPickerQuickForm: document.getElementById("list-picker-quick-form"),
    listPickerNewName: document.getElementById("list-picker-new-name"),

    // List Editor Modal
    listEditorModal: document.getElementById("list-editor-modal"),
    listEditorClose: document.getElementById("list-editor-close"),
    listEditorCancel: document.getElementById("list-editor-cancel"),
    listEditorHeading: document.getElementById("list-editor-heading"),
    listEditorForm: document.getElementById("list-editor-form"),
    listEditorName: document.getElementById("list-editor-name"),
    listIconPicker: document.getElementById("list-icon-picker"),
    listColorPicker: document.getElementById("list-color-picker"),
    listEditorSubmit: document.getElementById("list-editor-submit"),

    // Integrate Emulator Modal
    emuIntegrateModal: document.getElementById("emu-integrate-modal"),
    emuIntegrateClose: document.getElementById("emu-integrate-close"),
    emuIntegrateHeading: document.getElementById("emu-integrate-heading"),
    emuIntegrateSub: document.getElementById("emu-integrate-sub"),
    emuPickArchiveBtn: document.getElementById("emu-pick-archive-btn"),
    emuPickExeBtn: document.getElementById("emu-pick-exe-btn"),
    emuOpenDirBtn: document.getElementById("emu-open-dir-btn"),
    emuExtractStatus: document.getElementById("emu-extract-status"),
    emuCandidatesSection: document.getElementById("emu-candidates-section"),
    emuCandidatesList: document.getElementById("emu-candidates-list"),
    emuLinkForm: document.getElementById("emu-link-form"),
    emuLinkName: document.getElementById("emu-link-name"),
    emuLinkExePreview: document.getElementById("emu-link-exe-preview"),
    emuLinkArgs: document.getElementById("emu-link-args"),
    emuLinkFsArgs: document.getElementById("emu-link-fs-args"),
    emuLinkCancel: document.getElementById("emu-link-cancel"),
    emuLinkSubmit: document.getElementById("emu-link-submit"),

    // Create Console Modal
    createConsoleModal: document.getElementById("create-console-modal"),
    createConsoleClose: document.getElementById("create-console-close"),
    createConsoleCancel: document.getElementById("create-console-cancel"),
    createConsoleForm: document.getElementById("create-console-form"),
    consolePresetsGrid: document.getElementById("console-presets-grid"),
    customConsoleFields: document.getElementById("custom-console-fields"),
    customConsoleName: document.getElementById("custom-console-name"),
    customConsoleColors: document.getElementById("custom-console-colors"),
    createConsoleSubmit: document.getElementById("create-console-submit"),

    // Appearance Modal
    appearanceModal: document.getElementById("appearance-modal"),
    appearanceClose: document.getElementById("appearance-close"),
    themePickerGrid: document.getElementById("theme-picker-grid"),
    cardSizePicker: document.getElementById("card-size-picker"),
    soundProfilePicker: document.getElementById("sound-profile-picker"),
    soundVolumeField: document.getElementById("sound-volume-field"),
    soundVolumeSlider: document.getElementById("sound-volume-slider"),
    soundVolumeValue: document.getElementById("sound-volume-value"),
    soundTestBtn: document.getElementById("sound-test-btn"),

    // Screenshot Lightbox
    shotLightbox: document.getElementById("shot-lightbox"),
    shotLightboxClose: document.getElementById("shot-lightbox-close"),
    shotLightboxPrev: document.getElementById("shot-lightbox-prev"),
    shotLightboxNext: document.getElementById("shot-lightbox-next"),
    shotLightboxImg: document.getElementById("shot-lightbox-img"),
    shotLightboxMeta: document.getElementById("shot-lightbox-meta"),
    shotLightboxBanner: document.getElementById("shot-lightbox-banner"),
    shotLightboxDelete: document.getElementById("shot-lightbox-delete"),

    toastContainer: document.getElementById("toast-container"),
  };

  // ==================== API & FORMAT HELPERS ====================
  async function apiGet(url) {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  async function apiPost(url, body = {}) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) {
      const err = new Error(data.error || `Erro HTTP ${res.status}`);
      err.data = data;
      throw err;
    }
    return data;
  }

  function showToast(message, type = "info") {
    const t = document.createElement("div");
    t.className = `toast ${type}`;
    t.textContent = message;
    els.toastContainer.appendChild(t);
    setTimeout(() => {
      t.style.opacity = "0";
      t.style.transform = "translateY(8px)";
      t.style.transition = "all 0.22s ease";
      setTimeout(() => t.remove(), 240);
    }, 3200);
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function formatRelativeTime(unixSec) {
    if (!unixSec) return "Ainda não jogado";
    const diff = Math.max(0, Math.floor(Date.now() / 1000) - unixSec);
    if (diff < 60) return "Agora mesmo";
    if (diff < 3600) return `Há ${Math.floor(diff / 60)} min`;
    if (diff < 86400) return `Há ${Math.floor(diff / 3600)} h`;
    const days = Math.floor(diff / 86400);
    if (days === 1) return "Ontem";
    if (days < 30) return `Há ${days} dias`;
    return new Date(unixSec * 1000).toLocaleDateString("pt-BR");
  }

  function formatPlaytime(totalSeconds) {
    const sec = Math.max(0, Number(totalSeconds) || 0);
    if (sec < 60) return sec > 0 ? "< 1 min" : "0 min";
    const mins = Math.floor(sec / 60);
    if (mins < 60) return `${mins} min`;
    const hours = Math.floor(mins / 60);
    const remMins = mins % 60;
    return remMins > 0 ? `${hours}h ${remMins}min` : `${hours}h`;
  }

  function getCoverUrl(game) {
    const v = state.coverVersions[game.id] || game.coverVersion || 0;
    return `/api/cover/${encodeURIComponent(game.id)}${v ? `?v=${v}` : ""}`;
  }

  function getGameById(id) {
    return state.library?.games.find((g) => g.id === id) || null;
  }

  function getLists() {
    return state.library?.lists || [];
  }

  function getListById(id) {
    return getLists().find((l) => l.id === id) || null;
  }

  function getGameLists(game) {
    const ids = new Set(game.listIds || []);
    return getLists().filter((l) => ids.has(l.id));
  }

  function getRecentGames() {
    if (!state.library) return [];
    return state.library.recent.map((r) => getGameById(r.gameId)).filter(Boolean);
  }

  function syncGameListIdsFromLists() {
    const map = {};
    for (const l of getLists()) {
      for (const gid of l.games || []) {
        if (!map[gid]) map[gid] = [];
        map[gid].push(l.id);
      }
    }
    for (const g of state.library.games) {
      g.listIds = map[g.id] || [];
    }
  }

  function updateDynamicAccent(color) {
    document.documentElement.style.setProperty("--console-accent", color || "#e5e7eb");
  }

  function applyAppearanceSettings(settings = {}) {
    const theme = settings.theme || "graphite";
    const cardSize = settings.cardSize || "md";
    const uiSound = settings.uiSound || "switch";
    const vol = typeof settings.uiSoundVolume === "number" ? settings.uiSoundVolume : 0.45;
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.cardSize = cardSize;
    window.MonolithAudio?.configure(uiSound, vol);
  }

  // ==================== DATA LOADING & ACTIONS ====================
  async function loadLibrary(rescan = false, silent = false) {
    if (rescan) {
      els.rescanBtn.classList.add("spinning");
      state.coverLoadFailed.clear();
      await apiPost("/api/covers/retry-missing", {}).catch(() => {});
    }
    try {
      const data = await apiGet(`/api/library${rescan ? "?rescan=1" : ""}`);
      state.library = data;
      state.runningGameIds = new Set(data.games.filter((g) => g.isRunning).map((g) => g.id));
      if (!state.activeListId || !getListById(state.activeListId)) {
        state.activeListId = data.lists?.[0]?.id || null;
      }
      if (state.selectedGameId && !getGameById(state.selectedGameId)) {
        state.selectedGameId = null;
        if (state.libraryView === "game") state.libraryView = "home";
      }
      if (!state.sidebarCollapsedLoaded && Array.isArray(data.sidebarLayout?.collapsed)) {
        state.collapsedGroups = new Set(data.sidebarLayout.collapsed);
        state.sidebarCollapsedLoaded = true;
      }
      syncFullscreenCheckboxes(data.settings?.fullscreen !== false);
      applyAppearanceSettings(data.settings);
      renderAll();
      if (rescan && !silent) {
        showToast(`Biblioteca atualizada: ${data.games.length} jogos.`, "success");
      }
    } catch (err) {
      if (!silent) showToast(`Erro ao carregar biblioteca: ${err.message}`, "error");
    } finally {
      els.rescanBtn.classList.remove("spinning");
    }
  }

  async function launchGame(gameId, fullscreenOverride = null) {
    const game = getGameById(gameId);
    if (!game) return;
    if (game.needsEmulator) {
      showToast(`Integre o emulador de ${game.consoleName} para jogar!`);
      openIntegrateEmulatorModal(game.consoleId);
      return;
    }
    try {
      window.MonolithAudio?.play("play");
      const payload = { gameId };
      if (fullscreenOverride !== null) payload.fullscreen = fullscreenOverride;
      const res = await apiPost("/api/launch/game", payload);
      showToast(res.message || `Abrindo ${game.title}...`, "success");
      state.runningGameIds.add(gameId);
      game.isRunning = true;
      renderAll();
      setTimeout(() => loadLibrary(false, true), 450);
    } catch (err) {
      if (err.data?.needsEmulator) {
        showToast(err.message);
        openIntegrateEmulatorModal(err.data.consoleId || game.consoleId);
      } else {
        showToast(err.message, "error");
      }
    }
  }

  async function launchEmulator(consoleId) {
    const c = state.library?.consoles.find((x) => x.id === consoleId);
    if (c && c.needsEmulator) {
      openIntegrateEmulatorModal(consoleId);
      return;
    }
    try {
      const res = await apiPost("/api/launch/emulator", { consoleId });
      showToast(res.message || "Abrindo emulador...", "success");
    } catch (err) {
      if (err.data?.needsEmulator) openIntegrateEmulatorModal(consoleId);
      else showToast(err.message, "error");
    }
  }

  async function openFolder(opts) {
    try {
      await apiPost("/api/open-folder", opts);
    } catch (err) {
      showToast(err.message, "error");
    }
  }

  async function openEmulatorFolder(consoleId) {
    try {
      await apiPost("/api/emulator/open-folder", { consoleId });
    } catch (err) {
      showToast(err.message, "error");
    }
  }

  async function toggleGameInList(listId, gameId, explicitInList = null) {
    const lst = getListById(listId);
    const game = getGameById(gameId);
    if (!lst || !game) return;
    try {
      const body = { listId, gameId };
      if (explicitInList !== null) body.inList = explicitInList;
      const res = await apiPost("/api/lists/toggle-game", body);
      state.library.lists = res.lists;
      syncGameListIdsFromLists();
      showToast(
        res.inList
          ? `"${game.title}" adicionado em ${lst.name}.`
          : `"${game.title}" removido de ${lst.name}.`
      );
      renderSidebar();
      renderMainCanvas();
      if (state.pickerGameId === gameId) renderListPickerItems(game);
    } catch (err) {
      showToast(err.message, "error");
    }
  }

  function syncFullscreenCheckboxes(enabled) {
    const val = Boolean(enabled);
    if (els.fullscreenToggle) els.fullscreenToggle.checked = val;
    if (els.fullscreenToggleLabel) els.fullscreenToggleLabel.classList.toggle("active", val);
    const gpCheck = document.getElementById("gp-fs-checkbox");
    if (gpCheck) {
      gpCheck.checked = val;
      gpCheck.closest(".fs-checkbox-pill")?.classList.toggle("active", val);
    }
  }

  async function setFullscreenSetting(nextVal) {
    const target = Boolean(nextVal);
    syncFullscreenCheckboxes(target);
    window.MonolithAudio?.play("toggle");
    try {
      const res = await apiPost("/api/settings", { fullscreen: target });
      state.library.settings = res.settings;
      syncFullscreenCheckboxes(res.settings.fullscreen !== false);
      showToast(
        res.settings.fullscreen
          ? "Iniciar jogos em Tela Cheia ativado."
          : "Iniciar jogos em Modo Janela ativado."
      );
    } catch (err) {
      syncFullscreenCheckboxes(state.library?.settings?.fullscreen !== false);
      showToast(err.message, "error");
    }
  }

  // ==================== COVER HELPERS ====================
  function renderCoverInner(game, { showTopBadge = true } = {}) {
    const g1 = game.gradient?.[0] || game.accent || "#52555f";
    const g2 = game.gradient?.[1] || "#1c1e24";
    const coverUrl = getCoverUrl(game);
    const failed = state.coverLoadFailed.has(`${game.id}:${state.coverVersions[game.id] || game.coverVersion || 0}`);

    return `
      <div class="card-poster-fallback" style="--c-grad-1:${g1}; --c-grad-2:${g2};">
        <span class="poster-console-strip">${escapeHtml(game.consoleShortName)}</span>
        <div class="poster-title-center">${escapeHtml(game.title)}</div>
        <div class="poster-footer-tag">
          <span>${escapeHtml(game.emulatorName)}</span>
          <span>${escapeHtml(game.extension)}</span>
        </div>
      </div>
      ${
        !failed
          ? `<div class="card-cover-blur"></div>
             <img class="card-cover-img" src="${coverUrl}" alt="${escapeHtml(game.title)}" loading="lazy" data-game-id="${game.id}" />`
          : ""
      }
      ${showTopBadge ? `<span class="card-badge-top" style="border-left: 3px solid ${g1};">${escapeHtml(game.consoleShortName)}</span>` : ""}
    `;
  }

  function wireCoverImages(container) {
    container.querySelectorAll("img.card-cover-img").forEach((img) => {
      const wrap = img.closest(".card-cover-wrap, .gp-cover-frame, .mgr-game-cover");
      const gid = img.dataset.gameId;
      const g = getGameById(gid);
      const cacheKey = `${gid}:${state.coverVersions[gid] || g?.coverVersion || 0}`;

      const onSuccess = () => {
        if (wrap) {
          wrap.classList.add("has-image");
          const blur = wrap.querySelector(".card-cover-blur");
          if (blur) blur.style.backgroundImage = `url("${img.src}")`;
        }
        if (state.mainTab === "library" && state.libraryView === "game" && state.selectedGameId === gid) {
          const heroBg = document.getElementById("gp-hero-bg");
          if (heroBg && !heroBg.classList.contains("custom-banner")) {
            heroBg.style.backgroundImage = `url("${img.src}")`;
          }
        }
      };

      if (img.complete && img.naturalWidth > 0) {
        onSuccess();
      } else {
        img.addEventListener("load", onSuccess, { once: true });
        img.addEventListener(
          "error",
          () => {
            state.coverLoadFailed.add(cacheKey);
            img.remove();
          },
          { once: true }
        );
      }
    });
  }

  function createGameCardHtml(game, { isRecent = false, removeFromListId = null } = {}) {
    const gameLists = getGameLists(game);
    const pt = formatPlaytime(game.playtimeSeconds);
    const subLeft = isRecent ? formatRelativeTime(game.lastPlayed) : game.consoleShortName;
    const subRight = game.playtimeSeconds >= 60 ? pt : game.sizeFormatted;

    return `
      <article class="game-card" style="--card-accent:${game.accent};" data-open-game="${game.id}" tabindex="0">
        <div class="card-cover-wrap">
          ${renderCoverInner(game)}
          ${game.needsEmulator ? `<span class="card-pending-badge">Emulador pendente</span>` : game.rating > 0 ? `<span class="card-rating-badge">★ ${game.rating}</span>` : ""}
          ${game.isRunning ? `<span class="card-running-pill">● JOGANDO</span>` : ""}
          ${
            gameLists.length > 0
              ? `<div class="card-list-badges">
                  ${gameLists
                    .slice(0, 3)
                    .map(
                      (l) =>
                        `<span class="card-list-dot" style="--dot-color:${l.color};" title="${escapeHtml(l.name)}">${escapeHtml(l.icon)}</span>`
                    )
                    .join("")}
                </div>`
              : ""
          }
        </div>
        <div class="card-info">
          <div class="card-title" title="${escapeHtml(game.title)}">${escapeHtml(game.title)}</div>
          <div class="card-sub">
            <span>${escapeHtml(subLeft)}</span>
            <span>${escapeHtml(subRight)}</span>
          </div>
          ${
            removeFromListId
              ? `<button class="card-remove-list-btn" data-remove-from-list="${removeFromListId}" data-game-id="${game.id}">Remover da lista</button>`
              : ""
          }
        </div>
      </article>
    `;
  }

  // ==================== NAVIGATION ====================
  function openMainTab(tab) {
    if (state.mainTab !== tab) window.MonolithAudio?.play("tab");
    state.mainTab = tab;
    if (tab !== "library") updateDynamicAccent("#e5e7eb");
    renderAll();
    els.mainCanvas.scrollTo({ top: 0 });
  }

  function openLibraryHome() {
    window.MonolithAudio?.play("tab");
    state.mainTab = "library";
    state.libraryView = "home";
    state.selectedGameId = null;
    updateDynamicAccent("#e5e7eb");
    renderAll();
    els.mainCanvas.scrollTo({ top: 0 });
  }

  function openLibraryLists(listId = null) {
    window.MonolithAudio?.play("tab");
    state.mainTab = "library";
    state.libraryView = "lists";
    state.selectedGameId = null;
    if (listId) state.activeListId = listId;
    updateDynamicAccent("#e5e7eb");
    renderAll();
    els.mainCanvas.scrollTo({ top: 0 });
  }

  function openGamePage(gameId) {
    const game = getGameById(gameId);
    if (!game) return;
    if (state.selectedGameId !== gameId || state.libraryView !== "game") {
      window.MonolithAudio?.play("select");
    }
    state.mainTab = "library";
    state.libraryView = "game";
    state.selectedGameId = gameId;
    updateDynamicAccent(game.accent);

    // Update topbar & sidebar active states without jumping sidebar scroll!
    syncChromeState();
    els.sidebarTree.querySelectorAll(".sidebar-game-row").forEach((row) => {
      row.classList.toggle("active", row.dataset.sidebarGame === gameId);
    });
    renderGamePage(game);
    els.mainCanvas.scrollTo({ top: 0 });
  }

  // ==================== RENDERING ORCHESTRATION ====================
  function syncChromeState() {
    els.mainTabs.forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tab === state.mainTab);
    });
    const showSidebar = state.mainTab === "library";
    els.sidebar.classList.toggle("hidden", !showSidebar);
    els.sidebarHomeBtn.classList.toggle("active", state.mainTab === "library" && state.libraryView === "home");
    els.sidebarListsBtn.classList.toggle("active", state.mainTab === "library" && state.libraryView === "lists");
    els.sidebarGroupTabs.forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.sidebarGroup === state.sidebarGroupBy);
    });
  }

  function renderAll() {
    if (!state.library) return;
    syncChromeState();
    if (state.mainTab === "library") {
      renderSidebar();
    }
    renderMainCanvas();
  }

  function renderMainCanvas() {
    if (!state.library) return;
    if (state.mainTab === "library") {
      if (state.libraryView === "game" && state.selectedGameId) {
        const g = getGameById(state.selectedGameId);
        if (g) {
          updateDynamicAccent(g.accent);
          renderGamePage(g);
          return;
        }
      }
      if (state.libraryView === "lists") {
        renderListsView();
        return;
      }
      renderLibraryHomeView();
    } else if (state.mainTab === "emulators") {
      renderEmulatorsView();
    } else if (state.mainTab === "manage") {
      renderManageView();
    }
  }

  // ==================== LEFT SIDEBAR TREE (DRAG & DROP REORDERABLE) ====================
  function getSidebarLayout() {
    const raw = state.library?.sidebarLayout || {};
    return {
      consoleOrder: Array.isArray(raw.consoleOrder) ? raw.consoleOrder : [],
      listOrder: Array.isArray(raw.listOrder) ? raw.listOrder : [],
      gameOrder: raw.gameOrder && typeof raw.gameOrder === "object" ? raw.gameOrder : {},
      collapsed: Array.isArray(raw.collapsed) ? raw.collapsed : [],
    };
  }

  function applyOrderByIds(items, orderIds, getId) {
    if (!orderIds || orderIds.length === 0) return items;
    const rank = new Map();
    orderIds.forEach((id, idx) => rank.set(id, idx));
    return [...items].sort((a, b) => {
      const ra = rank.has(getId(a)) ? rank.get(getId(a)) : Number.MAX_SAFE_INTEGER;
      const rb = rank.has(getId(b)) ? rank.get(getId(b)) : Number.MAX_SAFE_INTEGER;
      return ra - rb;
    });
  }

  async function saveSidebarLayoutPatch(patch) {
    try {
      const res = await apiPost("/api/sidebar-layout", patch);
      if (res.sidebarLayout) state.library.sidebarLayout = res.sidebarLayout;
      if (res.lists) {
        state.library.lists = res.lists;
        syncGameListIdsFromLists();
      }
    } catch (err) {
      showToast(`Erro ao salvar ordem da barra lateral: ${err.message}`, "error");
    }
  }

  function renderSidebar() {
    const q = state.sidebarQuery.trim().toLowerCase();
    const allGames = state.library.games || [];
    const sbLayout = getSidebarLayout();
    const canDrag = !q;

    const matchesQuery = (g) => {
      if (!q) return true;
      return (
        g.title.toLowerCase().includes(q) ||
        g.consoleName.toLowerCase().includes(q) ||
        g.consoleShortName.toLowerCase().includes(q)
      );
    };

    const groups = [];

    if (state.sidebarGroupBy === "consoles") {
      const orderedConsoles = applyOrderByIds(
        state.library.consoles || [],
        sbLayout.consoleOrder,
        (c) => c.id
      );
      for (const c of orderedConsoles) {
        const key = `c:${c.id}`;
        const rawGames = allGames.filter((g) => g.consoleId === c.id && matchesQuery(g));
        if (rawGames.length === 0) continue;
        const games = applyOrderByIds(rawGames, sbLayout.gameOrder[key], (g) => g.id);
        groups.push({
          key,
          rawId: c.id,
          name: c.name,
          color: c.accent,
          games,
        });
      }
    } else {
      const orderedLists = applyOrderByIds(getLists(), sbLayout.listOrder, (l) => l.id);
      for (const lst of orderedLists) {
        const key = `l:${lst.id}`;
        const rawGames = (lst.games || [])
          .map((id) => getGameById(id))
          .filter((g) => g && matchesQuery(g));
        if (q && rawGames.length === 0) continue;
        const games = applyOrderByIds(rawGames, sbLayout.gameOrder[key], (g) => g.id);
        groups.push({
          key,
          rawId: lst.id,
          name: `${lst.icon} ${lst.name}`,
          color: lst.color,
          games,
        });
      }
    }

    if (groups.length === 0) {
      els.sidebarTree.innerHTML = `<div class="sidebar-empty">${
        q ? "Nenhum jogo encontrado." : "Nenhum jogo nesta visualização."
      }</div>`;
      return;
    }

    els.sidebarTree.innerHTML = groups
      .map((grp) => {
        const collapsed = !q && state.collapsedGroups.has(grp.key);
        return `
          <div class="sidebar-group ${collapsed ? "collapsed" : ""}" data-group-key="${escapeHtml(grp.key)}" data-group-raw-id="${escapeHtml(grp.rawId)}">
            <button class="sidebar-group-header" data-toggle-group="${escapeHtml(grp.key)}" ${canDrag ? 'draggable="true" title="Clique para recolher ou arraste para reordenar"' : ""}>
              <span class="sidebar-group-left">
                <span class="sidebar-chevron">▾</span>
                <span class="sidebar-group-dot" style="--g-color:${grp.color};"></span>
                <span class="sidebar-group-name">${escapeHtml(grp.name)}</span>
              </span>
              <span class="sidebar-group-right">
                ${canDrag ? `<span class="sidebar-drag-grip" aria-hidden="true">⋮⋮</span>` : ""}
                <span class="sidebar-group-count">${grp.games.length}</span>
              </span>
            </button>
            <div class="sidebar-group-wrap">
              <div class="sidebar-group-items">
              ${
                grp.games.length > 0
                  ? grp.games
                      .map((g) => {
                        const isActive = state.libraryView === "game" && state.selectedGameId === g.id;
                        const coverUrl = getCoverUrl(g);
                        const failed = state.coverLoadFailed.has(`${g.id}:${state.coverVersions[g.id] || g.coverVersion || 0}`);
                        return `
                          <button class="sidebar-game-row ${isActive ? "active" : ""}" style="--item-accent:${g.accent};" data-sidebar-game="${g.id}" data-parent-group="${escapeHtml(grp.key)}" ${canDrag ? 'draggable="true"' : ""} title="${escapeHtml(g.title)}${canDrag ? " (arraste para reordenar)" : ""}">
                            <span class="sidebar-mini-thumb" style="--c-grad-1:${g.gradient?.[0] || g.accent}; --c-grad-2:${g.gradient?.[1] || "#181a20"};">
                              ${escapeHtml(g.consoleShortName.slice(0, 3))}
                              ${!failed ? `<img src="${coverUrl}" alt="" loading="lazy" onerror="this.remove()" />` : ""}
                            </span>
                            <span class="sidebar-game-label">${escapeHtml(g.title)}</span>
                            ${g.isRunning ? `<span class="sidebar-running-dot" title="Em execução"></span>` : ""}
                          </button>
                        `;
                      })
                      .join("")
                  : `<div class="sidebar-empty" style="padding:8px;">Lista vazia</div>`
              }
              </div>
            </div>
          </div>
        `;
      })
      .join("");

    els.sidebarTree.querySelectorAll("[data-toggle-group]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.dataset.toggleGroup;
        window.MonolithAudio?.play("toggle");
        if (state.collapsedGroups.has(key)) state.collapsedGroups.delete(key);
        else state.collapsedGroups.add(key);
        const grpEl = btn.closest(".sidebar-group");
        const isCol = state.collapsedGroups.has(key);
        grpEl.classList.toggle("collapsed", isCol);
        const nextCollapsed = Array.from(state.collapsedGroups);
        if (!state.library.sidebarLayout) state.library.sidebarLayout = getSidebarLayout();
        state.library.sidebarLayout.collapsed = nextCollapsed;
        saveSidebarLayoutPatch({ collapsed: nextCollapsed });
      });
    });

    els.sidebarTree.querySelectorAll("[data-sidebar-game]").forEach((btn) => {
      btn.addEventListener("click", () => openGamePage(btn.dataset.sidebarGame));
    });

    // Drag & Drop reordering for both groups (Consoles/Lists) and games within each group
    if (!canDrag) return;

    let dragKind = null; // "group" | "game"
    let draggedGroupKey = null;
    let draggedGameId = null;
    let draggedGameGroup = null;
    let dropPos = "before";

    const clearSidebarMarkers = () => {
      els.sidebarTree
        .querySelectorAll(".sidebar-group, .sidebar-game-row")
        .forEach((el) => el.classList.remove("drop-before", "drop-after", "dragging"));
    };

    // 1. Group drag (drag from header)
    els.sidebarTree.querySelectorAll(".sidebar-group").forEach((grpEl) => {
      const gKey = grpEl.dataset.groupKey;
      const header = grpEl.querySelector(".sidebar-group-header");
      if (!header) return;

      header.addEventListener("dragstart", (e) => {
        dragKind = "group";
        draggedGroupKey = gKey;
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", `group:${gKey}`);
        setTimeout(() => grpEl.classList.add("dragging"), 0);
      });

      header.addEventListener("dragend", () => {
        dragKind = null;
        draggedGroupKey = null;
        clearSidebarMarkers();
      });

      grpEl.addEventListener("dragover", (e) => {
        if (dragKind !== "group" || !draggedGroupKey || draggedGroupKey === gKey) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        const rect = grpEl.getBoundingClientRect();
        dropPos = e.clientY < rect.top + rect.height / 2 ? "before" : "after";
        els.sidebarTree.querySelectorAll(".sidebar-group").forEach((x) => {
          if (x !== grpEl) x.classList.remove("drop-before", "drop-after");
        });
        grpEl.classList.toggle("drop-before", dropPos === "before");
        grpEl.classList.toggle("drop-after", dropPos === "after");
      });

      grpEl.addEventListener("drop", (e) => {
        if (dragKind !== "group" || !draggedGroupKey || draggedGroupKey === gKey) return;
        e.preventDefault();
        const visibleRawIds = groups.map((g) => g.rawId);
        const fromId = draggedGroupKey.slice(2);
        const toId = gKey.slice(2);

        const nextOrder = visibleRawIds.filter((id) => id !== fromId);
        let toIdx = nextOrder.indexOf(toId);
        if (toIdx === -1) return;
        if (dropPos === "after") toIdx += 1;
        nextOrder.splice(toIdx, 0, fromId);

        // Preserve any non-visible consoles/lists at the end
        const allIds =
          state.sidebarGroupBy === "consoles"
            ? (state.library.consoles || []).map((c) => c.id)
            : getLists().map((l) => l.id);
        for (const id of allIds) {
          if (!nextOrder.includes(id)) nextOrder.push(id);
        }

        clearSidebarMarkers();
        dragKind = null;
        draggedGroupKey = null;
        window.MonolithAudio?.play("toggle");

        if (!state.library.sidebarLayout) state.library.sidebarLayout = getSidebarLayout();
        if (state.sidebarGroupBy === "consoles") {
          state.library.sidebarLayout.consoleOrder = nextOrder;
          renderSidebar();
          saveSidebarLayoutPatch({ consoleOrder: nextOrder });
        } else {
          state.library.sidebarLayout.listOrder = nextOrder;
          // Also reorder local lists array immediately for crisp UX
          const byId = new Map(getLists().map((l) => [l.id, l]));
          state.library.lists = nextOrder.map((id) => byId.get(id)).filter(Boolean);
          renderSidebar();
          if (state.mainTab === "library" && state.libraryView === "lists") renderListsView();
          saveSidebarLayoutPatch({ listOrder: nextOrder });
        }
      });
    });

    // 2. Game row drag within the same group
    els.sidebarTree.querySelectorAll(".sidebar-game-row").forEach((row) => {
      const gId = row.dataset.sidebarGame;
      const pGroup = row.dataset.parentGroup;

      row.addEventListener("dragstart", (e) => {
        e.stopPropagation();
        dragKind = "game";
        draggedGameId = gId;
        draggedGameGroup = pGroup;
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", `game:${pGroup}:${gId}`);
        setTimeout(() => row.classList.add("dragging"), 0);
      });

      row.addEventListener("dragend", () => {
        dragKind = null;
        draggedGameId = null;
        draggedGameGroup = null;
        clearSidebarMarkers();
      });

      row.addEventListener("dragover", (e) => {
        if (dragKind !== "game" || draggedGameGroup !== pGroup || draggedGameId === gId) return;
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = "move";
        const rect = row.getBoundingClientRect();
        dropPos = e.clientY < rect.top + rect.height / 2 ? "before" : "after";
        els.sidebarTree.querySelectorAll(".sidebar-game-row").forEach((x) => {
          if (x !== row) x.classList.remove("drop-before", "drop-after");
        });
        row.classList.toggle("drop-before", dropPos === "before");
        row.classList.toggle("drop-after", dropPos === "after");
      });

      row.addEventListener("drop", (e) => {
        if (dragKind !== "game" || draggedGameGroup !== pGroup || draggedGameId === gId) return;
        e.preventDefault();
        e.stopPropagation();

        const targetGrp = groups.find((g) => g.key === pGroup);
        if (!targetGrp) return;
        const currentIds = targetGrp.games.map((g) => g.id);
        const nextIds = currentIds.filter((id) => id !== draggedGameId);
        let toIdx = nextIds.indexOf(gId);
        if (toIdx === -1) return;
        if (dropPos === "after") toIdx += 1;
        nextIds.splice(toIdx, 0, draggedGameId);

        clearSidebarMarkers();
        dragKind = null;
        draggedGameId = null;
        draggedGameGroup = null;
        window.MonolithAudio?.play("toggle");

        if (!state.library.sidebarLayout) state.library.sidebarLayout = getSidebarLayout();
        if (!state.library.sidebarLayout.gameOrder) state.library.sidebarLayout.gameOrder = {};
        state.library.sidebarLayout.gameOrder[pGroup] = nextIds;

        if (pGroup.startsWith("l:")) {
          const lst = getListById(pGroup.slice(2));
          if (lst) lst.games = nextIds;
        }

        renderSidebar();
        if (pGroup.startsWith("l:") && state.mainTab === "library" && state.libraryView === "home") {
          renderLibraryHomeView();
        }
        saveSidebarLayoutPatch({ groupGames: { groupKey: pGroup, gameIds: nextIds } });
      });
    });
  }

  // ==================== LIBRARY HOME VIEW (CUSTOMIZABLE SHELVES) ====================
  function getHomeLayout() {
    const lists = getLists();
    const fallbackOrder = ["recent", ...lists.map((l) => `list:${l.id}`), "all"];
    const hl = state.library?.homeLayout || {};
    const validSet = new Set(fallbackOrder);
    const order = [];
    for (const sid of hl.order || []) {
      if (validSet.has(sid) && !order.includes(sid)) order.push(sid);
    }
    for (const sid of fallbackOrder) {
      if (!order.includes(sid)) {
        if (sid.startsWith("list:") && order.includes("all")) {
          order.splice(order.indexOf("all"), 0, sid);
        } else {
          order.push(sid);
        }
      }
    }
    const collapsed = new Set((hl.collapsed || []).filter((sid) => validSet.has(sid)));
    const colors = {
      recent: hl.colors?.recent || "#22c55e",
      all: hl.colors?.all || "#e5e7eb",
    };
    return { order, collapsed, colors };
  }

  async function saveHomeLayoutPatch(patch) {
    try {
      const res = await apiPost("/api/home-layout", patch);
      if (res.homeLayout) state.library.homeLayout = res.homeLayout;
      if (res.lists) {
        state.library.lists = res.lists;
        syncGameListIdsFromLists();
      }
    } catch (err) {
      showToast(`Erro ao salvar layout: ${err.message}`, "error");
    }
  }

  function renderShelfColorPopover(shelfId, currentColor) {
    return `
      <div class="shelf-color-popover" data-color-popover="${escapeHtml(shelfId)}">
        <div class="popover-swatches">
          ${COLOR_CHOICES.map(
            (col) => `
              <button type="button" class="popover-swatch ${col.toLowerCase() === currentColor.toLowerCase() ? "active" : ""}" style="background:${col};" data-set-shelf-color="${escapeHtml(shelfId)}" data-color-val="${col}" title="${col}"></button>
            `
          ).join("")}
        </div>
        <label class="popover-custom-color">
          <span>Cor personalizada</span>
          <input type="color" value="${escapeHtml(currentColor)}" data-custom-shelf-color="${escapeHtml(shelfId)}" />
        </label>
      </div>
    `;
  }

  function renderLibraryHomeView() {
    const layout = getHomeLayout();
    const recentGames = getRecentGames().slice(0, 8);
    const consolesWithGames = state.library.consoles.filter((c) => c.gameCount > 0);

    let allFiltered = [...state.library.games];
    if (state.consoleFilter !== "all") {
      allFiltered = allFiltered.filter((g) => g.consoleId === state.consoleFilter);
    }
    if (state.sortBy === "title") {
      allFiltered.sort((a, b) => a.title.localeCompare(b.title));
    } else if (state.sortBy === "recent") {
      allFiltered.sort((a, b) => (b.lastPlayed || 0) - (a.lastPlayed || 0) || a.title.localeCompare(b.title));
    } else if (state.sortBy === "playtime") {
      allFiltered.sort((a, b) => (b.playtimeSeconds || 0) - (a.playtimeSeconds || 0) || a.title.localeCompare(b.title));
    } else if (state.sortBy === "rating") {
      allFiltered.sort((a, b) => (b.rating || 0) - (a.rating || 0) || a.title.localeCompare(b.title));
    } else if (state.sortBy === "console") {
      allFiltered.sort((a, b) => a.consoleName.localeCompare(b.consoleName) || a.title.localeCompare(b.title));
    }

    const buildShelfShell = ({ id, title, icon = null, count, color, extraRightHtml = "", bodyHtml }) => {
      const isCollapsed = layout.collapsed.has(id);
      const isPopoverOpen = state.openColorPopoverShelf === id;
      return `
        <section class="shelf-section ${isCollapsed ? "collapsed" : ""}" data-shelf-id="${escapeHtml(id)}" style="--shelf-color:${color};">
          <div class="shelf-header">
            <div class="shelf-title-group">
              <div class="shelf-drag-handle" data-drag-handle="${escapeHtml(id)}" title="Arraste para mudar a ordem • Clique na cor ao lado para editar">
                <span class="shelf-grip-dots">⋮⋮</span>
                <span class="shelf-bar" style="--shelf-color:${color};"></span>
              </div>
              <button type="button" class="shelf-toggle-btn" data-toggle-shelf="${escapeHtml(id)}" title="${isCollapsed ? "Expandir seção" : "Retrair seção"}">
                <span class="shelf-chevron">▾</span>
                ${icon ? `<span style="color:${color};">${escapeHtml(icon)}</span>` : ""}
                <h2 class="shelf-title">${escapeHtml(title)}</h2>
                <span class="shelf-count">(${count})</span>
              </button>
            </div>

            <div class="shelf-header-right">
              <button type="button" class="shelf-color-btn" data-open-color-picker="${escapeHtml(id)}" title="Alterar cor desta seção">
                <span class="shelf-color-swatch-dot" style="--shelf-color:${color};"></span>
              </button>
              ${isPopoverOpen ? renderShelfColorPopover(id, color) : ""}
              ${extraRightHtml}
            </div>
          </div>

          <div class="shelf-body-wrap">
            <div class="shelf-body">${bodyHtml}</div>
          </div>
        </section>
      `;
    };

    const shelvesHtml = layout.order
      .map((shelfId) => {
        if (shelfId === "recent") {
          const body =
            recentGames.length > 0
              ? `<div class="shelf-scroll">${recentGames.map((g) => createGameCardHtml(g, { isRecent: true })).join("")}</div>`
              : `<div class="empty-recent-banner">🎮 Selecione um jogo e clique em <strong>Jogar</strong> — até 8 jogos recentes aparecerão aqui.</div>`;
          return buildShelfShell({
            id: "recent",
            title: "Jogados Recentemente",
            count: recentGames.length,
            color: layout.colors.recent,
            bodyHtml: body,
          });
        }

        if (shelfId === "all") {
          const body = `
            <div class="filter-toolbar">
              <div class="filter-pills">
                <button class="filter-pill ${state.consoleFilter === "all" ? "active" : ""}" data-filter-console="all">
                  Todos (${state.library.games.length})
                </button>
                ${consolesWithGames
                  .map(
                    (c) => `
                    <button class="filter-pill ${state.consoleFilter === c.id ? "active" : ""}" data-filter-console="${c.id}">
                      ${escapeHtml(c.shortName)} (${c.gameCount})
                    </button>`
                  )
                  .join("")}
              </div>

              <select id="home-sort-select" class="sort-select">
                <option value="title" ${state.sortBy === "title" ? "selected" : ""}>Ordenar: A – Z</option>
                <option value="recent" ${state.sortBy === "recent" ? "selected" : ""}>Ordenar: Mais Recentes</option>
                <option value="playtime" ${state.sortBy === "playtime" ? "selected" : ""}>Ordenar: Tempo de Jogo</option>
                <option value="rating" ${state.sortBy === "rating" ? "selected" : ""}>Ordenar: Melhor Avaliados</option>
                <option value="console" ${state.sortBy === "console" ? "selected" : ""}>Ordenar: Console</option>
              </select>
            </div>

            ${
              allFiltered.length > 0
                ? `<div class="games-grid">${allFiltered.map((g) => createGameCardHtml(g)).join("")}</div>`
                : `<div class="empty-state">
                     <div class="empty-state-icon">🎮</div>
                     <h3>Nenhum jogo na biblioteca</h3>
                     <p>Vá na aba <strong>GERENCIAR</strong> para adicionar jogos ou criar novos consoles.</p>
                     <button class="btn btn-primary" id="home-go-manage">Ir para Gerenciar</button>
                   </div>`
            }
          `;
          return buildShelfShell({
            id: "all",
            title: "Todos os Jogos",
            count: allFiltered.length,
            color: layout.colors.all,
            bodyHtml: body,
          });
        }

        if (shelfId.startsWith("list:")) {
          const lid = shelfId.slice(5);
          const lst = getListById(lid);
          if (!lst) return "";
          const games = (lst.games || []).map((id) => getGameById(id)).filter(Boolean);
          const body =
            games.length > 0
              ? `<div class="shelf-scroll">${games.map((g) => createGameCardHtml(g)).join("")}</div>`
              : `<div class="empty-recent-banner">Nenhum jogo em <strong>${escapeHtml(lst.name)}</strong> ainda — abra um jogo e clique em <strong>+ Listas</strong> para adicionar.</div>`;
          return buildShelfShell({
            id: shelfId,
            title: lst.name,
            icon: lst.icon,
            count: games.length,
            color: lst.color,
            extraRightHtml: `<button class="shelf-action" data-open-list="${lst.id}">Abrir coleção ›</button>`,
            bodyHtml: body,
          });
        }

        return "";
      })
      .join("");

    els.mainCanvas.innerHTML = `<div class="canvas-page" id="home-shelves-container">${shelvesHtml}</div>`;

    wireCoverImages(els.mainCanvas);
    wireCommonActions(els.mainCanvas);
    wireHomeShelfCustomization();

    els.mainCanvas.querySelectorAll("[data-filter-console]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.consoleFilter = btn.dataset.filterConsole;
        renderLibraryHomeView();
      });
    });

    const sortSel = document.getElementById("home-sort-select");
    if (sortSel) {
      sortSel.addEventListener("change", () => {
        state.sortBy = sortSel.value;
        renderLibraryHomeView();
      });
    }

    const goManage = document.getElementById("home-go-manage");
    if (goManage) goManage.addEventListener("click", () => openMainTab("manage"));
  }

  function wireHomeShelfCustomization() {
    const container = document.getElementById("home-shelves-container");
    if (!container) return;

    // 1. Expand / Collapse shelves
    container.querySelectorAll("[data-toggle-shelf]").forEach((btn) => {
      btn.addEventListener("click", () => {
        window.MonolithAudio?.play("toggle");
        const sid = btn.dataset.toggleShelf;
        const layout = getHomeLayout();
        if (layout.collapsed.has(sid)) layout.collapsed.delete(sid);
        else layout.collapsed.add(sid);

        const nextCollapsed = Array.from(layout.collapsed);
        if (!state.library.homeLayout) state.library.homeLayout = {};
        state.library.homeLayout.collapsed = nextCollapsed;

        const sec = btn.closest(".shelf-section");
        const isCol = layout.collapsed.has(sid);
        if (sec) sec.classList.toggle("collapsed", isCol);
        saveHomeLayoutPatch({ collapsed: nextCollapsed });
      });
    });

    // 2. Color Picker Popover per shelf
    container.querySelectorAll("[data-open-color-picker]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const sid = btn.dataset.openColorPicker;
        state.openColorPopoverShelf = state.openColorPopoverShelf === sid ? null : sid;
        renderLibraryHomeView();
      });
    });

    const applyColor = async (sid, newColor) => {
      state.openColorPopoverShelf = null;
      if (sid.startsWith("list:")) {
        const lid = sid.slice(5);
        const lst = getListById(lid);
        if (lst) lst.color = newColor;
      } else {
        if (!state.library.homeLayout) state.library.homeLayout = getHomeLayout();
        if (!state.library.homeLayout.colors) state.library.homeLayout.colors = {};
        state.library.homeLayout.colors[sid] = newColor;
      }
      renderSidebar();
      renderLibraryHomeView();
      await saveHomeLayoutPatch({ shelfColor: { shelfId: sid, color: newColor } });
    };

    container.querySelectorAll("[data-set-shelf-color]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        applyColor(btn.dataset.setShelfColor, btn.dataset.colorVal);
      });
    });

    container.querySelectorAll("[data-custom-shelf-color]").forEach((inp) => {
      inp.addEventListener("click", (e) => e.stopPropagation());
      inp.addEventListener("change", (e) => {
        e.stopPropagation();
        applyColor(inp.dataset.customShelfColor, inp.value);
      });
    });

    // 3. Drag & Drop Reordering via the colored handle
    let draggedShelfId = null;
    let dropPosition = "before";

    const clearDropMarkers = () => {
      container.querySelectorAll(".shelf-section").forEach((sec) => {
        sec.classList.remove("drop-before", "drop-after", "dragging");
      });
    };

    container.querySelectorAll("[data-drag-handle]").forEach((handle) => {
      const section = handle.closest(".shelf-section");
      if (!section) return;

      handle.addEventListener("mousedown", () => {
        section.setAttribute("draggable", "true");
      });
      handle.addEventListener("mouseup", () => {
        section.removeAttribute("draggable");
      });
      // Clicking the colored bar without dragging also opens color picker!
      handle.addEventListener("click", (e) => {
        e.stopPropagation();
        const sid = handle.dataset.dragHandle;
        state.openColorPopoverShelf = state.openColorPopoverShelf === sid ? null : sid;
        renderLibraryHomeView();
      });
    });

    container.querySelectorAll(".shelf-section").forEach((section) => {
      const targetId = section.dataset.shelfId;

      section.addEventListener("dragstart", (e) => {
        draggedShelfId = targetId;
        state.openColorPopoverShelf = null;
        section.classList.add("dragging");
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", targetId);
      });

      section.addEventListener("dragend", () => {
        section.removeAttribute("draggable");
        draggedShelfId = null;
        clearDropMarkers();
      });

      section.addEventListener("dragover", (e) => {
        if (!draggedShelfId || draggedShelfId === targetId) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";

        const rect = section.getBoundingClientRect();
        const isAfter = e.clientY > rect.top + rect.height / 2;
        dropPosition = isAfter ? "after" : "before";

        container.querySelectorAll(".shelf-section").forEach((s) => {
          s.classList.remove("drop-before", "drop-after");
        });
        section.style.setProperty("--drop-color", getComputedStyle(section).getPropertyValue("--shelf-color") || "#22c55e");
        section.classList.add(isAfter ? "drop-after" : "drop-before");
      });

      section.addEventListener("drop", async (e) => {
        e.preventDefault();
        if (!draggedShelfId || draggedShelfId === targetId) return;

        const layout = getHomeLayout();
        const nextOrder = layout.order.filter((id) => id !== draggedShelfId);
        let insertIdx = nextOrder.indexOf(targetId);
        if (insertIdx === -1) insertIdx = nextOrder.length;
        if (dropPosition === "after") insertIdx += 1;
        nextOrder.splice(insertIdx, 0, draggedShelfId);

        if (!state.library.homeLayout) state.library.homeLayout = {};
        state.library.homeLayout.order = nextOrder;
        draggedShelfId = null;
        clearDropMarkers();
        renderLibraryHomeView();
        await saveHomeLayoutPatch({ order: nextOrder });
      });
    });
  }

  // ==================== STEAM-STYLE FULL GAME PAGE ====================
  function renderGamePage(game) {
    const g1 = game.gradient?.[0] || game.accent || "#9ca0ab";
    const g2 = game.gradient?.[1] || "#1c1e24";
    const gameLists = getGameLists(game);
    const pt = formatPlaytime(game.playtimeSeconds);
    const isRunning = game.isRunning || state.runningGameIds.has(game.id);

    els.mainCanvas.innerHTML = `
      <div class="game-page" style="--console-accent:${g1};">
        <!-- Panoramic Hero Banner -->
        <section class="gp-hero">
          <div class="gp-hero-bg ${game.bannerUrl ? "custom-banner" : ""}" id="gp-hero-bg" style="${
            game.bannerUrl
              ? `background-image: url('${escapeHtml(game.bannerUrl)}');`
              : `background: radial-gradient(circle at 75% 30%, ${g1}, ${g2} 55%, #121316 100%);`
          }"></div>
          <div class="gp-hero-glow"></div>
          <div class="gp-hero-inner">
            <div class="gp-cover-frame">
              ${renderCoverInner(game, { showTopBadge: false })}
            </div>
            <div class="gp-hero-info">
              <div class="gp-kicker">
                <span class="console-pill" style="--console-accent:${g1};">${escapeHtml(game.consoleName)}</span>
                ${game.releaseYear ? `<span class="meta-year-pill">${escapeHtml(game.releaseYear)}</span>` : ""}
                ${(game.genres || []).map((gn) => `<span class="meta-genre-pill">${escapeHtml(gn)}</span>`).join("")}
                ${game.needsEmulator ? `<span class="list-tag-pill" style="border-color:#f59e0b; color:#fbbf24;">⚠ Emulador pendente</span>` : ""}
                ${isRunning ? `<span class="list-tag-pill" style="border-color:#22c55e; color:#4ade80;">● Em execução</span>` : ""}
              </div>
              <div class="gp-title-row" id="gp-title-wrap">
                <h1 class="gp-title">${escapeHtml(game.title)}</h1>
                <button type="button" class="gp-rename-btn" id="gp-rename-btn" title="Renomear título exibido">✏️</button>
              </div>
              ${
                gameLists.length > 0
                  ? `<div class="gp-list-pills">
                      ${gameLists
                        .map(
                          (l) =>
                            `<span class="list-tag-pill" style="border-color:${l.color};"><span style="color:${l.color};">${escapeHtml(l.icon)}</span> ${escapeHtml(l.name)}</span>`
                        )
                        .join("")}
                     </div>`
                  : ""
              }
            </div>
          </div>
        </section>

        <!-- Steam-style Action Strip -->
        <section class="gp-action-bar">
          <div class="gp-action-left">
            ${
              game.needsEmulator
                ? `<button class="btn btn-warning btn-play-lg" data-integrate-emu="${game.consoleId}">
                     📦 INTEGRAR EMULADOR
                   </button>`
                : `<button class="btn btn-play btn-play-lg ${isRunning ? "running" : ""}" id="gp-play-btn">
                     ${
                       isRunning
                         ? `● JOGANDO`
                         : `<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"></polygon></svg> JOGAR`
                     }
                   </button>`
            }
            ${
              !game.needsEmulator
                ? `<label class="fs-checkbox-pill gp-fs-check ${state.library?.settings?.fullscreen !== false ? "active" : ""}" title="Iniciar o jogo em tela cheia ao clicar em Jogar">
                     <input type="checkbox" id="gp-fs-checkbox" ${state.library?.settings?.fullscreen !== false ? "checked" : ""} />
                     <span class="fs-check-indicator" aria-hidden="true">
                       <svg viewBox="0 0 12 10" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                         <polyline points="1.5 5.2 4.5 8.2 10.5 1.8"></polyline>
                       </svg>
                     </span>
                     <span>Tela Cheia</span>
                   </label>`
                : ""
            }
            <button class="btn btn-secondary" id="gp-lists-btn">
              ${gameLists.length > 0 ? `✓ Listas (${gameLists.length})` : "+ Listas"}
            </button>
            <div class="star-rating" id="gp-star-rating" title="Avalie este jogo (1 a 5 estrelas)">
              ${[1, 2, 3, 4, 5]
                .map(
                  (n) =>
                    `<button type="button" class="star-btn ${(game.rating || 0) >= n ? "filled" : ""}" data-rate="${n}" aria-label="${n} estrelas">★</button>`
                )
                .join("")}
            </div>
          </div>

          <div class="gp-stats-row">
            <div class="gp-stat">
              <span class="gp-stat-label">Tempo de jogo</span>
              <span class="gp-stat-value ${isRunning ? "running-text" : ""}">${escapeHtml(pt)}</span>
            </div>
            <div class="gp-stat">
              <span class="gp-stat-label">Última sessão</span>
              <span class="gp-stat-value">${escapeHtml(formatRelativeTime(game.lastPlayed))}</span>
            </div>
            <div class="gp-stat">
              <span class="gp-stat-label">Emulador</span>
              <span class="gp-stat-value">${escapeHtml(game.emulatorName)}</span>
            </div>
            <div class="gp-stat">
              <span class="gp-stat-label">Tamanho</span>
              <span class="gp-stat-value">${escapeHtml(game.sizeFormatted)}</span>
            </div>
          </div>
        </section>

        <!-- Integrated Details & Cover Panels -->
        <section class="gp-body">
          <!-- Synopsis / About Panel -->
          <div class="gp-panel">
            <div class="gp-panel-header">
              <h3 class="gp-panel-title">Sobre o Jogo</h3>
              <button type="button" class="btn btn-ghost" id="gp-refresh-info-btn" style="padding:4px 9px; font-size:11.5px;" title="Buscar sinopse novamente">↻ Atualizar</button>
            </div>
            <div id="gp-synopsis-box">
              ${
                game.synopsis
                  ? `<p class="gp-synopsis-text">${escapeHtml(game.synopsis)}</p>
                     ${game.wikiUrl ? `<a class="gp-wiki-link" href="${escapeHtml(game.wikiUrl)}" target="_blank" rel="noopener">Ler mais na Wikipedia ↗</a>` : ""}`
                  : `<p class="gp-synopsis-text" style="color:var(--text-dim);">${
                      game.metaFetched ? "Sinopse não encontrada automaticamente." : "Buscando sinopse, ano e gênero..."
                    }</p>`
              }
            </div>
          </div>

          <!-- Personal Notes Panel -->
          <div class="gp-panel">
            <div class="gp-panel-header">
              <h3 class="gp-panel-title">Minhas Anotações</h3>
              <span id="gp-notes-status" class="gp-panel-hint">Salvo automaticamente</span>
            </div>
            <textarea id="gp-notes-area" class="gp-notes-area" placeholder="Anote onde parou, senhas, cheats, dicas de chefe ou metas para este jogo...">${escapeHtml(game.notes || "")}</textarea>
          </div>

          <div class="gp-panel">
            <h3 class="gp-panel-title">Detalhes & Ações Rápidas</h3>
            <div class="gp-info-rows">
              <div class="gp-info-row">
                <span class="gp-info-key">Arquivo</span>
                <span class="gp-info-val">${escapeHtml(game.fileName)}</span>
              </div>
              <div class="gp-info-row">
                <span class="gp-info-key">Formato</span>
                <span class="gp-info-val">${escapeHtml(game.extension)}</span>
              </div>
              <div class="gp-info-row">
                <span class="gp-info-key">Console</span>
                <span class="gp-info-val">${escapeHtml(game.consoleName)}</span>
              </div>
              <div class="gp-info-row">
                <span class="gp-info-key">Emulador</span>
                <span class="gp-info-val">${escapeHtml(game.emulatorName)}</span>
              </div>
            </div>
            <div class="gp-quick-actions">
              <button class="btn btn-ghost" id="gp-open-folder">📁 Abrir pasta do jogo</button>
              <button class="btn btn-ghost" id="gp-open-emu">🕹️ Abrir emulador</button>
              <button class="btn btn-ghost" data-integrate-emu="${game.consoleId}">⚙ Alterar emulador</button>
            </div>
          </div>

          <div class="gp-panel">
            <h3 class="gp-panel-title">Capa do Jogo</h3>
            <div class="cover-controls">
              <label class="btn btn-ghost">
                🖼️ Escolher do PC
                <input id="gp-cover-file" type="file" accept="image/png,image/jpeg,image/webp" hidden />
              </label>
              <div class="cover-url-group">
                <input id="gp-cover-url" type="url" placeholder="Ou cole a URL de uma imagem..." />
                <button id="gp-cover-url-save" class="btn btn-neutral-strong">Salvar URL</button>
              </div>
              <button id="gp-cover-search-btn" class="btn btn-ghost">🔍 Buscar opções de capa</button>
              <button id="gp-cover-reset-btn" class="btn btn-ghost danger">Remover capa</button>
            </div>
            <div id="gp-cover-results" class="cover-search-results hidden"></div>
          </div>

          <!-- Screenshots Gallery Panel -->
          <div class="gp-panel gp-panel-full">
            <div class="gp-panel-header">
              <h3 class="gp-panel-title">Screenshots & Banner</h3>
              <span class="gp-panel-hint">Dica: aperte Ctrl + V aqui para colar um print direto da área de transferência</span>
            </div>
            <div class="shots-toolbar">
              <button class="btn btn-primary" id="gp-shot-pick-btn">+ Adicionar Print</button>
              <button class="btn btn-ghost" id="gp-shot-import-btn">📥 Importar do Emulador</button>
              ${
                game.bannerUrl
                  ? `<button class="btn btn-ghost danger" id="gp-clear-banner-btn">Remover banner personalizado</button>`
                  : ""
              }
            </div>
            <div id="gp-shots-container" class="shots-empty">Carregando screenshots...</div>
          </div>

          <!-- Save Backups Panel -->
          <div class="gp-panel gp-panel-full">
            <div class="gp-panel-header">
              <h3 class="gp-panel-title">Backup & Restauração de Saves</h3>
              <button id="gp-autobackup-toggle" class="pill-toggle ${state.library.settings?.autoBackupSaves !== false ? "active" : ""}" title="Salvar backup automático (.zip) ao fechar o emulador">
                <span>Auto-backup ao fechar</span>
                <span class="toggle-dot"></span>
              </button>
            </div>
            <div id="gp-saves-container" class="shots-empty">Detectando saves do emulador...</div>
          </div>
        </section>
      </div>
    `;

    wireCoverImages(els.mainCanvas);
    wireCommonActions(els.mainCanvas);

    const playBtn = document.getElementById("gp-play-btn");
    if (playBtn) playBtn.addEventListener("click", () => launchGame(game.id));

    const gpFsCheck = document.getElementById("gp-fs-checkbox");
    if (gpFsCheck) gpFsCheck.addEventListener("change", () => setFullscreenSetting(gpFsCheck.checked));

    const listsBtn = document.getElementById("gp-lists-btn");
    if (listsBtn) listsBtn.addEventListener("click", () => openListPickerModal(game.id));

    const openFolderBtn = document.getElementById("gp-open-folder");
    if (openFolderBtn) openFolderBtn.addEventListener("click", () => openFolder({ gameId: game.id }));

    const openEmuBtn = document.getElementById("gp-open-emu");
    if (openEmuBtn) openEmuBtn.addEventListener("click", () => launchEmulator(game.consoleId));

    // Integrated Cover Customization Handlers
    const fileInput = document.getElementById("gp-cover-file");
    if (fileInput) {
      fileInput.addEventListener("change", () => {
        const file = fileInput.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = async () => {
          try {
            const res = await apiPost("/api/cover/upload", { gameId: game.id, dataUrl: reader.result });
            state.coverVersions[game.id] = res.coverVersion || Date.now();
            showToast("Capa atualizada!", "success");
            renderSidebar();
            renderGamePage(game);
          } catch (err) {
            showToast(err.message, "error");
          }
        };
        reader.readAsDataURL(file);
      });
    }

    const urlSaveBtn = document.getElementById("gp-cover-url-save");
    const urlInput = document.getElementById("gp-cover-url");
    if (urlSaveBtn && urlInput) {
      urlSaveBtn.addEventListener("click", async () => {
        const url = urlInput.value.trim();
        if (!url) return;
        try {
          showToast("Baixando capa...");
          const res = await apiPost("/api/cover/upload", { gameId: game.id, url });
          state.coverVersions[game.id] = res.coverVersion || Date.now();
          showToast("Capa salva!", "success");
          renderSidebar();
          renderGamePage(game);
        } catch (err) {
          showToast(err.message, "error");
        }
      });
    }

    const searchBtn = document.getElementById("gp-cover-search-btn");
    const resultsBox = document.getElementById("gp-cover-results");
    if (searchBtn && resultsBox) {
      searchBtn.addEventListener("click", async () => {
        searchBtn.disabled = true;
        resultsBox.classList.remove("hidden");
        resultsBox.innerHTML = `<p class="modal-subtitle" style="grid-column:1/-1;">Buscando capas em GameTDB, Libretro e Wikipedia...</p>`;
        try {
          const res = await apiPost("/api/cover/search", { gameId: game.id });
          const opts = res.options || [];
          if (!opts.length) {
            resultsBox.innerHTML = `<p class="modal-subtitle" style="grid-column:1/-1;">Nenhuma capa encontrada automaticamente. Envie uma imagem do PC ou cole uma URL acima.</p>`;
            return;
          }
          resultsBox.innerHTML = opts
            .map(
              (o, idx) => `
              <button type="button" class="cover-option-card" data-pick-cover-idx="${idx}" title="Usar esta capa (${escapeHtml(o.source)})">
                <img src="${escapeHtml(o.url)}" alt="Capa ${idx + 1}" />
                <span class="cover-option-source">${escapeHtml(o.source)}</span>
              </button>
            `
            )
            .join("");

          resultsBox.querySelectorAll("[data-pick-cover-idx]").forEach((btn) => {
            btn.addEventListener("click", async () => {
              const chosen = opts[Number(btn.dataset.pickCoverIdx)];
              if (!chosen) return;
              try {
                showToast(`Aplicando capa (${chosen.source})...`);
                const saved = await apiPost("/api/cover/upload", { gameId: game.id, url: chosen.url });
                state.coverVersions[game.id] = saved.coverVersion || Date.now();
                showToast("Capa aplicada!", "success");
                renderSidebar();
                renderGamePage(game);
              } catch (err) {
                showToast(err.message, "error");
              }
            });
          });
        } catch (err) {
          resultsBox.classList.add("hidden");
          showToast(err.message, "error");
        } finally {
          searchBtn.disabled = false;
        }
      });
    }

    const resetBtn = document.getElementById("gp-cover-reset-btn");
    if (resetBtn) {
      resetBtn.addEventListener("click", async () => {
        try {
          await apiPost("/api/cover/reset", { gameId: game.id });
          state.coverVersions[game.id] = Date.now();
          state.coverLoadFailed.add(`${game.id}:${state.coverVersions[game.id]}`);
          showToast("Capa removida.");
          renderSidebar();
          renderGamePage(game);
        } catch (err) {
          showToast(err.message, "error");
        }
      });
    }

    // Screenshots & Saves Panel Async Hydration
    const shotPickBtn = document.getElementById("gp-shot-pick-btn");
    if (shotPickBtn) {
      shotPickBtn.addEventListener("click", async () => {
        try {
          const res = await apiPost("/api/screenshots/pick", { gameId: game.id });
          if (res.cancelled) return;
          if (res.added > 0) showToast(`${res.added} print(s) adicionado(s)!`, "success");
          loadGameScreenshots(game);
        } catch (err) {
          showToast(err.message, "error");
        }
      });
    }

    const shotImportBtn = document.getElementById("gp-shot-import-btn");
    if (shotImportBtn) {
      shotImportBtn.addEventListener("click", async () => {
        shotImportBtn.disabled = true;
        try {
          const res = await apiPost("/api/screenshots/import-emu", { gameId: game.id });
          showToast(res.message || "Prints verificados!", res.added > 0 ? "success" : "info");
          loadGameScreenshots(game);
        } catch (err) {
          showToast(err.message, "error");
        } finally {
          shotImportBtn.disabled = false;
        }
      });
    }

    const clearBannerBtn = document.getElementById("gp-clear-banner-btn");
    if (clearBannerBtn) {
      clearBannerBtn.addEventListener("click", () => setGameBanner(game.id, null));
    }

    const autoBkBtn = document.getElementById("gp-autobackup-toggle");
    if (autoBkBtn) {
      autoBkBtn.addEventListener("click", async () => {
        const cur = state.library.settings?.autoBackupSaves !== false;
        try {
          const res = await apiPost("/api/settings", { autoBackupSaves: !cur });
          state.library.settings = res.settings;
          autoBkBtn.classList.toggle("active", Boolean(res.settings.autoBackupSaves));
          showToast(
            res.settings.autoBackupSaves
              ? "Backup automático ativado ao fechar o emulador."
              : "Backup automático desativado."
          );
        } catch (err) {
          showToast(err.message, "error");
        }
      });
    }

    loadGameScreenshots(game);
    loadGameSavesPanel(game);

    // Inline Rename Title
    const renameBtn = document.getElementById("gp-rename-btn");
    if (renameBtn) {
      renameBtn.addEventListener("click", () => {
        const wrap = document.getElementById("gp-title-wrap");
        if (!wrap) return;
        wrap.innerHTML = `
          <form class="gp-rename-inline" id="gp-rename-form">
            <input id="gp-rename-input" type="text" maxlength="120" value="${escapeHtml(game.title)}" autocomplete="off" />
            <button type="submit" class="btn btn-play" style="padding:8px 14px;">Salvar</button>
            ${game.customTitle ? `<button type="button" id="gp-rename-reset" class="btn btn-ghost">Original</button>` : ""}
            <button type="button" id="gp-rename-cancel" class="btn btn-ghost">Cancelar</button>
          </form>
        `;
        const inp = document.getElementById("gp-rename-input");
        inp?.focus();
        inp?.select();

        document.getElementById("gp-rename-cancel")?.addEventListener("click", () => renderGamePage(game));
        document.getElementById("gp-rename-reset")?.addEventListener("click", async () => {
          const res = await apiPost("/api/game/meta", { gameId: game.id, customTitle: "" });
          if (res.library) state.library = res.library;
          showToast("Título original restaurado.");
          renderSidebar();
          const updated = getGameById(game.id);
          if (updated) renderGamePage(updated);
        });
        document.getElementById("gp-rename-form")?.addEventListener("submit", async (e) => {
          e.preventDefault();
          const newTitle = inp.value.trim();
          if (!newTitle) return;
          try {
            const res = await apiPost("/api/game/meta", { gameId: game.id, customTitle: newTitle });
            if (res.library) state.library = res.library;
            showToast("Título atualizado!", "success");
            renderSidebar();
            const updated = getGameById(game.id);
            if (updated) renderGamePage(updated);
          } catch (err) {
            showToast(err.message, "error");
          }
        });
      });
    }

    // Star Rating (1-5)
    document.querySelectorAll("#gp-star-rating [data-rate]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const clicked = Number(btn.dataset.rate);
        const nextRating = game.rating === clicked ? 0 : clicked;
        window.MonolithAudio?.play("select");
        try {
          const res = await apiPost("/api/game/meta", { gameId: game.id, rating: nextRating });
          if (res.library) state.library = res.library;
          const updated = getGameById(game.id);
          if (updated && state.selectedGameId === game.id) renderGamePage(updated);
        } catch (err) {
          showToast(err.message, "error");
        }
      });
    });

    // Personal Notes Auto-save (debounced)
    const notesArea = document.getElementById("gp-notes-area");
    const notesStatus = document.getElementById("gp-notes-status");
    if (notesArea) {
      let noteTimer = null;
      notesArea.addEventListener("input", () => {
        if (notesStatus) notesStatus.textContent = "Salvando...";
        clearTimeout(noteTimer);
        noteTimer = setTimeout(async () => {
          try {
            const val = notesArea.value;
            game.notes = val;
            await apiPost("/api/game/meta", { gameId: game.id, notes: val });
            if (notesStatus) notesStatus.textContent = "✓ Salvo";
          } catch (_) {
            if (notesStatus) notesStatus.textContent = "Erro ao salvar";
          }
        }, 550);
      });
    }

    // Auto-fetch Synopsis / Year / Genres once (and manual refresh)
    const fetchInfo = async (force = false) => {
      const sbox = document.getElementById("gp-synopsis-box");
      if (force && sbox) {
        sbox.innerHTML = `<p class="gp-synopsis-text" style="color:var(--text-dim);">Buscando sinopse na Wikipedia...</p>`;
      }
      try {
        const res = await apiPost("/api/game/fetch-info", { gameId: game.id, force });
        if (state.selectedGameId !== game.id) return;
        const m = res.meta || {};
        game.metaFetched = true;
        game.synopsis = m.synopsis || "";
        game.releaseYear = m.releaseYear || null;
        game.genres = m.genres || [];
        game.wikiUrl = m.wikiUrl || "";
        if (m.synopsis || force) {
          renderGamePage(game);
        } else if (sbox) {
          sbox.innerHTML = `<p class="gp-synopsis-text" style="color:var(--text-dim);">Sinopse não encontrada automaticamente.</p>`;
        }
      } catch (_) {}
    };

    document.getElementById("gp-refresh-info-btn")?.addEventListener("click", () => fetchInfo(true));
    if (!game.metaFetched && !game.synopsis) {
      fetchInfo(false);
    }
  }

  // ==================== SCREENSHOTS GALLERY & LIGHTBOX ====================
  let lightboxShots = [];
  let lightboxIndex = 0;
  let lightboxGameId = null;

  async function loadGameScreenshots(game) {
    const box = document.getElementById("gp-shots-container");
    if (!box) return;
    try {
      const res = await apiPost("/api/screenshots/list", { gameId: game.id });
      const shots = res.screenshots || [];
      const bannerFile = res.bannerFile || null;

      if (state.selectedGameId !== game.id) return;

      if (!shots.length) {
        box.className = "shots-empty";
        box.innerHTML = `Nenhuma screenshot salva ainda. Clique em <strong>+ Adicionar Print</strong>, importe do emulador ou aperte <strong>Ctrl + V</strong> aqui!`;
        return;
      }

      box.className = "shots-grid";
      box.innerHTML = shots
        .map((s, idx) => {
          const isBanner = bannerFile === s.fileName;
          return `
            <div class="shot-card shot-thumb ${isBanner ? "is-banner" : ""}" data-open-shot="${idx}" tabindex="0">
              <img src="${escapeHtml(s.url)}" alt="Screenshot ${idx + 1}" loading="lazy" />
              ${isBanner ? `<span class="shot-banner-badge">Banner ativo</span>` : ""}
              <div class="shot-card-overlay">
                <button type="button" class="shot-mini-btn" data-shot-banner="${escapeHtml(s.fileName)}" title="Usar como banner de fundo">
                  ${isBanner ? "✓ Banner" : "🖼️ Banner"}
                </button>
                <button type="button" class="shot-mini-btn danger" data-shot-del="${escapeHtml(s.fileName)}" title="Excluir print">✕</button>
              </div>
            </div>
          `;
        })
        .join("");

      box.querySelectorAll("[data-open-shot]").forEach((card) => {
        card.addEventListener("click", () => openShotLightbox(game.id, shots, Number(card.dataset.openShot), bannerFile));
      });
      box.querySelectorAll("[data-shot-banner]").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          const fn = btn.dataset.shotBanner;
          setGameBanner(game.id, bannerFile === fn ? null : fn);
        });
      });
      box.querySelectorAll("[data-shot-del]").forEach((btn) => {
        btn.addEventListener("click", async (e) => {
          e.stopPropagation();
          await deleteGameScreenshot(game.id, btn.dataset.shotDel);
        });
      });
    } catch (err) {
      box.className = "shots-empty";
      box.textContent = `Erro ao carregar screenshots: ${err.message}`;
    }
  }

  async function setGameBanner(gameId, fileName) {
    try {
      const res = await apiPost("/api/screenshots/set-banner", { gameId, fileName });
      if (res.library) state.library = res.library;
      showToast(fileName ? "Banner de fundo atualizado!" : "Banner personalizado removido.", "success");
      const g = getGameById(gameId);
      if (g && state.selectedGameId === gameId) renderGamePage(g);
    } catch (err) {
      showToast(err.message, "error");
    }
  }

  async function deleteGameScreenshot(gameId, fileName) {
    if (!confirm("Excluir esta screenshot?")) return;
    try {
      const res = await apiPost("/api/screenshots/delete", { gameId, fileName });
      const g = getGameById(gameId);
      if (g && g.bannerFile === fileName) {
        g.bannerFile = null;
        g.bannerUrl = null;
      }
      showToast("Screenshot excluída.");
      if (g && state.selectedGameId === gameId) renderGamePage(g);
      return res;
    } catch (err) {
      showToast(err.message, "error");
    }
  }

  function openShotLightbox(gameId, shots, idx, bannerFile) {
    lightboxGameId = gameId;
    lightboxShots = shots;
    lightboxIndex = Math.max(0, Math.min(idx, shots.length - 1));
    updateShotLightbox(bannerFile);
    els.shotLightbox.classList.remove("hidden");
  }

  function updateShotLightbox(bannerFile = null) {
    const s = lightboxShots[lightboxIndex];
    if (!s) {
      closeShotLightbox();
      return;
    }
    const g = getGameById(lightboxGameId);
    const activeBanner = bannerFile !== null ? bannerFile : g?.bannerFile;
    els.shotLightboxImg.src = s.url;
    els.shotLightboxMeta.textContent = `${lightboxIndex + 1} / ${lightboxShots.length} • ${s.sizeFormatted}`;
    els.shotLightboxBanner.textContent =
      activeBanner === s.fileName ? "✓ Remover do Banner" : "🖼️ Usar como Banner de fundo";
  }

  function closeShotLightbox() {
    els.shotLightbox.classList.add("hidden");
    lightboxShots = [];
    lightboxGameId = null;
  }

  els.shotLightboxClose.addEventListener("click", closeShotLightbox);
  els.shotLightbox.addEventListener("click", (e) => {
    if (e.target === els.shotLightbox) closeShotLightbox();
  });
  els.shotLightboxPrev.addEventListener("click", () => {
    if (!lightboxShots.length) return;
    lightboxIndex = (lightboxIndex - 1 + lightboxShots.length) % lightboxShots.length;
    updateShotLightbox();
  });
  els.shotLightboxNext.addEventListener("click", () => {
    if (!lightboxShots.length) return;
    lightboxIndex = (lightboxIndex + 1) % lightboxShots.length;
    updateShotLightbox();
  });
  els.shotLightboxBanner.addEventListener("click", async () => {
    const s = lightboxShots[lightboxIndex];
    const g = getGameById(lightboxGameId);
    if (!s || !g) return;
    await setGameBanner(lightboxGameId, g.bannerFile === s.fileName ? null : s.fileName);
    updateShotLightbox();
  });
  els.shotLightboxDelete.addEventListener("click", async () => {
    const s = lightboxShots[lightboxIndex];
    if (!s || !lightboxGameId) return;
    const gid = lightboxGameId;
    await deleteGameScreenshot(gid, s.fileName);
    lightboxShots.splice(lightboxIndex, 1);
    if (!lightboxShots.length) closeShotLightbox();
    else {
      lightboxIndex = Math.min(lightboxIndex, lightboxShots.length - 1);
      updateShotLightbox();
    }
  });

  // ==================== SAVES BACKUP & RESTORE PANEL ====================
  function formatDateTime(unixSec) {
    if (!unixSec) return "";
    const d = new Date(unixSec * 1000);
    return d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });
  }

  async function loadGameSavesPanel(game) {
    const box = document.getElementById("gp-saves-container");
    if (!box) return;
    try {
      const info = await apiPost("/api/saves/info", { gameId: game.id });
      if (state.selectedGameId !== game.id) return;

      const scopeLabel =
        info.scope === "game"
          ? "Save individual detectado"
          : info.scope === "console"
          ? `Pasta de saves do emulador (${game.emulatorName})`
          : "Nenhum save detectado ainda";

      const backups = info.backups || [];
      box.className = "";
      box.innerHTML = `
        <div style="display:flex; flex-direction:column; gap:12px;">
          <div class="saves-meta-bar">
            <div>
              <strong>${escapeHtml(scopeLabel)}:</strong>
              <span class="saves-path-text">${escapeHtml(info.primaryDir || "Não localizada")}</span>
            </div>
            <div>
              <strong>Destino dos backups:</strong>
              <span class="saves-path-text">${escapeHtml(info.backupsRoot)}</span>
            </div>
          </div>

          <div class="saves-actions-row">
            <button class="btn btn-play" id="gp-backup-now-btn">💾 Fazer Backup Agora</button>
            <button class="btn btn-ghost" id="gp-open-saves-dir">📁 Abrir saves</button>
            <button class="btn btn-ghost" id="gp-pick-saves-dir">⚙ Definir pasta de saves</button>
            <button class="btn btn-ghost" id="gp-open-backups-dir">📦 Abrir backups</button>
            <button class="btn btn-ghost" id="gp-pick-backups-dir">📂 Mudar pasta de backups</button>
          </div>

          ${
            backups.length > 0
              ? `<div class="backups-list">
                  ${backups
                    .map((b, idx) => {
                      const tagLabel = b.trigger === "auto" ? "Auto" : b.trigger === "pre_restore" ? "Pré-restauração" : "Manual";
                      return `
                        <div class="backup-row">
                          <div class="backup-info">
                            <div class="backup-title">
                              <span>${escapeHtml(formatDateTime(b.createdAt))}</span>
                              <span class="backup-tag ${escapeHtml(b.trigger)}">${tagLabel}</span>
                            </div>
                            <div class="backup-sub">${escapeHtml(b.fileName)} • ${b.fileCount} arq. • ${escapeHtml(b.sizeFormatted)}</div>
                          </div>
                          <div class="backup-row-actions">
                            <button class="btn btn-neutral-strong" style="padding:6px 12px; font-size:12px;" data-restore-bk="${idx}">Restaurar</button>
                            <button class="btn btn-ghost danger" style="padding:6px 10px; font-size:12px;" data-delete-bk="${idx}" title="Apagar este backup">✕</button>
                          </div>
                        </div>
                      `;
                    })
                    .join("")}
                 </div>`
              : `<div class="shots-empty">Nenhum backup salvo ainda para este jogo. Clique em <strong>Fazer Backup Agora</strong> (ou jogue e feche o emulador com Auto-backup ligado).</div>`
          }
        </div>
      `;

      document.getElementById("gp-backup-now-btn")?.addEventListener("click", async (e) => {
        const btn = e.currentTarget;
        btn.disabled = true;
        try {
          const res = await apiPost("/api/saves/backup", { mode: "game", gameId: game.id });
          showToast(res.message || "Backup salvo!", "success");
          loadGameSavesPanel(game);
        } catch (err) {
          showToast(err.message, "error");
        } finally {
          btn.disabled = false;
        }
      });

      document.getElementById("gp-open-saves-dir")?.addEventListener("click", async () => {
        try {
          await apiPost("/api/saves/open-folder", { target: "console_save", gameId: game.id });
        } catch (err) {
          showToast(err.message, "error");
        }
      });

      document.getElementById("gp-pick-saves-dir")?.addEventListener("click", async () => {
        try {
          const res = await apiPost("/api/saves/pick-folder", { target: "console_save", consoleId: game.consoleId });
          if (!res.cancelled) {
            showToast("Pasta de saves configurada!", "success");
            loadGameSavesPanel(game);
          }
        } catch (err) {
          showToast(err.message, "error");
        }
      });

      document.getElementById("gp-open-backups-dir")?.addEventListener("click", async () => {
        try {
          await apiPost("/api/saves/open-folder", { target: "backups_root" });
        } catch (err) {
          showToast(err.message, "error");
        }
      });

      document.getElementById("gp-pick-backups-dir")?.addEventListener("click", async () => {
        try {
          const res = await apiPost("/api/saves/pick-folder", { target: "backups_root" });
          if (!res.cancelled) {
            if (res.library) state.library = res.library;
            showToast(`Pasta de backups alterada para: ${res.backupsRoot}`, "success");
            loadGameSavesPanel(game);
          }
        } catch (err) {
          showToast(err.message, "error");
        }
      });

      box.querySelectorAll("[data-restore-bk]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const bk = backups[Number(btn.dataset.restoreBk)];
          if (!bk) return;
          if (!confirm(`Restaurar o backup de ${formatDateTime(bk.createdAt)}?\n\nO Monolith fará uma cópia de segurança automática do seu save atual antes de restaurar.`)) return;
          try {
            const res = await apiPost("/api/saves/restore", { path: bk.path });
            showToast(res.message || "Backup restaurado!", "success");
            loadGameSavesPanel(game);
          } catch (err) {
            showToast(err.message, "error");
          }
        });
      });

      box.querySelectorAll("[data-delete-bk]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const bk = backups[Number(btn.dataset.deleteBk)];
          if (!bk || !confirm("Excluir este arquivo de backup .zip?")) return;
          try {
            await apiPost("/api/saves/delete-backup", { path: bk.path });
            showToast("Backup excluído.");
            loadGameSavesPanel(game);
          } catch (err) {
            showToast(err.message, "error");
          }
        });
      });
    } catch (err) {
      box.className = "shots-empty";
      box.textContent = `Erro ao verificar saves: ${err.message}`;
    }
  }

  // ==================== MINHAS LISTAS (COLLECTIONS) VIEW ====================
  function renderListsView() {
    const lists = getLists();
    if (!state.activeListId || !getListById(state.activeListId)) {
      state.activeListId = lists[0]?.id || null;
    }
    const activeList = state.activeListId ? getListById(state.activeListId) : null;
    const activeGames = activeList
      ? (activeList.games || []).map((id) => getGameById(id)).filter(Boolean)
      : [];

    els.mainCanvas.innerHTML = `
      <div class="canvas-page">
        <div class="page-header">
          <div>
            <h1 class="page-title">Minhas Listas</h1>
            <p class="page-subtitle">Organize seus jogos em coleções personalizadas (Favoritos, Finalizados, Jogando Agora...).</p>
          </div>
          <button id="create-new-list-btn" class="btn btn-primary">+ Nova Lista</button>
        </div>

        ${
          lists.length > 0
            ? `
            <div class="lists-tabs-bar">
              ${lists
                .map((l) => {
                  const count = (l.games || []).filter((id) => getGameById(id)).length;
                  return `
                    <button class="list-tab-card ${l.id === state.activeListId ? "active" : ""}" style="--list-color:${l.color};" data-select-list="${l.id}">
                      <span class="list-tab-icon">${escapeHtml(l.icon)}</span>
                      <span>${escapeHtml(l.name)}</span>
                      <span class="list-tab-count">${count}</span>
                    </button>
                  `;
                })
                .join("")}
            </div>

            ${
              activeList
                ? `
                <div class="active-list-header" style="--list-color:${activeList.color};">
                  <div class="active-list-title-wrap">
                    <div class="active-list-icon-lg">${escapeHtml(activeList.icon)}</div>
                    <div>
                      <div class="active-list-name">${escapeHtml(activeList.name)}</div>
                      <div class="active-list-sub">${activeGames.length} ${activeGames.length === 1 ? "jogo" : "jogos"}</div>
                    </div>
                  </div>
                  <div class="active-list-actions">
                    <button class="btn btn-ghost" id="edit-active-list-btn">✏️ Editar</button>
                    <button class="btn btn-ghost danger" id="delete-active-list-btn">Excluir</button>
                  </div>
                </div>

                ${
                  activeGames.length > 0
                    ? `<div class="games-grid">${activeGames
                        .map((g) => createGameCardHtml(g, { removeFromListId: activeList.id }))
                        .join("")}</div>`
                    : `<div class="empty-state">
                         <div class="empty-state-icon" style="color:${activeList.color};">${escapeHtml(activeList.icon)}</div>
                         <h3>Nenhum jogo em “${escapeHtml(activeList.name)}”</h3>
                         <p>Abra qualquer jogo na barra lateral e clique em <strong>+ Listas</strong> para adicionar aqui.</p>
                       </div>`
                }
              `
                : ""
            }
          `
            : `<div class="empty-state">
                 <div class="empty-state-icon">◈</div>
                 <h3>Nenhuma lista criada</h3>
                 <button class="btn btn-primary" id="empty-create-list-btn">+ Criar Primeira Lista</button>
               </div>`
        }
      </div>
    `;

    wireCoverImages(els.mainCanvas);
    wireCommonActions(els.mainCanvas);

    const createBtn = document.getElementById("create-new-list-btn");
    if (createBtn) createBtn.addEventListener("click", () => openListEditorModal(null));
    const emptyCreateBtn = document.getElementById("empty-create-list-btn");
    if (emptyCreateBtn) emptyCreateBtn.addEventListener("click", () => openListEditorModal(null));

    els.mainCanvas.querySelectorAll("[data-select-list]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activeListId = btn.dataset.selectList;
        renderListsView();
      });
    });

    const editBtn = document.getElementById("edit-active-list-btn");
    if (editBtn && activeList) editBtn.addEventListener("click", () => openListEditorModal(activeList));

    const delBtn = document.getElementById("delete-active-list-btn");
    if (delBtn && activeList) {
      delBtn.addEventListener("click", async () => {
        if (!confirm(`Excluir a lista "${activeList.name}"? Seus jogos não serão apagados.`)) return;
        try {
          const res = await apiPost("/api/lists/delete", { listId: activeList.id });
          state.library.lists = res.lists;
          syncGameListIdsFromLists();
          state.activeListId = res.lists[0]?.id || null;
          showToast(`Lista "${activeList.name}" excluída.`);
          renderAll();
        } catch (err) {
          showToast(err.message, "error");
        }
      });
    }
  }

  // ==================== EMULADORES TAB ====================
  function renderEmulatorsView() {
    const consoles = state.library.consoles || [];
    els.mainCanvas.innerHTML = `
      <div class="canvas-page">
        <div class="page-header">
          <div>
            <h1 class="page-title">Emuladores</h1>
            <p class="page-subtitle">Abra qualquer emulador manualmente para configurar controles, gráficos, BIOS ou fazer backup dos saves.</p>
          </div>
          <button id="emu-backup-all-btn" class="btn btn-play">💾 Backup Geral de Saves</button>
        </div>

        <div class="emulators-grid">
          ${consoles
            .map((c) => {
              const g1 = c.gradient?.[0] || c.accent;
              const g2 = c.gradient?.[1] || "#1f2128";
              const pending = c.needsEmulator;
              return `
                <article class="emu-card">
                  <div class="emu-card-banner" style="--c-grad-1:${g1}; --c-grad-2:${g2};">
                    <div class="emu-banner-left">
                      <div class="emu-console-name">${escapeHtml(c.name)}</div>
                      <div class="emu-engine-name">${escapeHtml(c.emulatorName || "Sem emulador vinculado")}</div>
                    </div>
                    <span class="emu-badge-mono">${escapeHtml(c.shortName)}</span>
                  </div>
                  <div class="emu-card-body">
                    <div class="emu-stats">
                      <span class="status-dot ${pending ? "pending" : ""}">
                        ${pending ? "Emulador pendente" : "Instalado"}
                      </span>
                      <span><strong>${c.gameCount}</strong> ${c.gameCount === 1 ? "jogo" : "jogos"}</span>
                    </div>
                    <div class="emu-exts">
                      ${c.extensions
                        .slice(0, 6)
                        .map((ext) => `<span class="ext-tag">${escapeHtml(ext.replace(".", ""))}</span>`)
                        .join("")}
                    </div>
                    <div class="emu-actions">
                      ${
                        pending
                          ? `<button class="btn btn-warning" data-integrate-emu="${c.id}">📦 Integrar Emulador</button>`
                          : `<button class="btn btn-play" data-launch-emu="${c.id}">
                               <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"></polygon></svg>
                               Abrir ${escapeHtml(c.emulatorName)}
                             </button>`
                      }
                      <div class="emu-secondary-row">
                        <button class="btn btn-ghost" data-open-console-folder="${c.id}">📁 Pasta</button>
                        <button class="btn btn-ghost" data-open-emu-dir="${c.id}">📂 Emulador</button>
                        ${!pending ? `<button class="btn btn-ghost" data-integrate-emu="${c.id}">⚙ Trocar</button>` : ""}
                      </div>
                    </div>
                  </div>
                </article>
              `;
            })
            .join("")}
        </div>
      </div>
    `;

    wireCommonActions(els.mainCanvas);

    const backupAllBtn = document.getElementById("emu-backup-all-btn");
    if (backupAllBtn) {
      backupAllBtn.addEventListener("click", async () => {
        backupAllBtn.disabled = true;
        backupAllBtn.textContent = "Fazendo backup...";
        try {
          const res = await apiPost("/api/saves/backup", { mode: "all" });
          showToast(res.message || "Backup geral concluído!", "success");
        } catch (err) {
          showToast(err.message, "error");
        } finally {
          backupAllBtn.disabled = false;
          backupAllBtn.textContent = "💾 Backup Geral de Saves";
        }
      });
    }
  }

  // ==================== GERENCIAR TAB (WIREFRAME LAYOUT) ====================
  function renderManageView() {
    const consoles = state.library.consoles || [];
    const libRoot = state.library.libraryRoot || "";

    els.mainCanvas.innerHTML = `
      <div class="canvas-page">
        <div class="page-header">
          <div>
            <h1 class="page-title">Gerenciar Biblioteca</h1>
            <p class="page-subtitle">Adicione ou remova jogos em cada console, altere arquivos dos emuladores ou crie novos consoles.</p>
          </div>

          <div class="mgr-header-controls">
            <button id="mgr-change-root-btn" class="mgr-root-btn" title="Pasta raiz: ${escapeHtml(libRoot)} (clique para alterar)">
              <span>📁</span>
              <span class="mgr-root-path">${escapeHtml(libRoot)}</span>
            </button>

            <div class="segmented-control" role="group" aria-label="Modo ao adicionar jogos">
              <button class="seg-btn ${state.transferMode === "move" ? "active" : ""}" data-transfer-mode="move">Mover</button>
              <button class="seg-btn ${state.transferMode === "copy" ? "active" : ""}" data-transfer-mode="copy">Copiar</button>
            </div>
          </div>
        </div>

        <div class="mgr-rows-stack">
          ${consoles
            .map((c) => {
              const g1 = c.gradient?.[0] || c.accent || "#52555f";
              const g2 = c.gradient?.[1] || "#1c1e24";
              const cGames = state.library.games.filter((g) => g.consoleId === c.id);
              const pending = c.needsEmulator;

              return `
                <section class="mgr-console-row">
                  <div class="mgr-row-head">
                    <div class="mgr-row-title-wrap">
                      <span class="mgr-row-dot" style="--c-accent:${g1};"></span>
                      <h2 class="mgr-row-title">${escapeHtml(c.name)}</h2>
                      <span class="mgr-row-count">(${cGames.length} ${cGames.length === 1 ? "jogo" : "jogos"})</span>
                    </div>
                    <div class="mgr-row-head-actions">
                      <button class="mgr-head-btn" data-open-console-folder="${c.id}">📁 Pasta de Jogos</button>
                      <button class="mgr-head-btn danger" data-mgr-remove-console="${c.id}">Remover console</button>
                    </div>
                  </div>

                  <div class="mgr-row-body">
                    <div class="mgr-emu-box">
                      <div class="mgr-emu-tile" style="--c-grad-1:${g1}; --c-grad-2:${g2};">
                        <span class="mgr-emu-short">${escapeHtml(c.shortName)}</span>
                        <span class="mgr-emu-engine">${escapeHtml(c.emulatorName || "Sem emulador")}</span>
                      </div>
                      <div class="mgr-emu-controls">
                        <span class="status-dot ${pending ? "pending" : ""}">
                          ${pending ? "Emulador pendente" : "Instalado"}
                        </span>
                        <button class="mgr-emu-btn ${pending ? "pending" : ""}" data-integrate-emu="${c.id}">
                          ${pending ? "Integrar arquivos do emulador" : "Alterar arquivos do emulador"}
                        </button>
                        <button class="mgr-emu-sublink" data-open-emu-dir="${c.id}">
                          📁 Abrir pasta do emulador
                        </button>
                      </div>
                    </div>

                    <div class="mgr-games-box">
                      <div class="mgr-games-strip">
                        <div class="mgr-add-game-tile">
                          <button class="mgr-add-main-btn" data-mgr-add-files="${c.id}">
                            <span class="mgr-add-plus">+</span>
                            <span>Adicionar jogo</span>
                          </button>
                          <button class="mgr-add-folder-btn" data-mgr-add-folder="${c.id}" title="Selecionar pasta de jogo (ex: PS1 .bin + .cue)">
                            📁 Pasta
                          </button>
                        </div>

                        ${cGames
                          .map(
                            (g) => `
                              <article class="mgr-game-tile">
                                <div class="mgr-game-cover" data-open-game="${g.id}" title="Abrir página de ${escapeHtml(g.title)}">
                                  ${renderCoverInner(g, { showTopBadge: false })}
                                </div>
                                <div class="mgr-game-footer">
                                  <div class="mgr-game-name" data-open-game="${g.id}" title="${escapeHtml(g.title)}">${escapeHtml(g.title)}</div>
                                  <button class="mgr-remove-game-btn" data-mgr-remove-game="${g.id}">Remover jogo</button>
                                </div>
                              </article>
                            `
                          )
                          .join("")}
                      </div>
                    </div>
                  </div>
                </section>
              `;
            })
            .join("")}

          <button id="mgr-create-emu-btn" class="mgr-create-emu-banner">
            <span class="mgr-create-emu-label">
              <span class="mgr-add-plus">+</span>
              Criar Emulador
            </span>
            <span class="mgr-create-emu-sub">Adicione um novo console pronto ou personalizado com pasta Jogos automática</span>
          </button>
        </div>
      </div>
    `;

    wireCoverImages(els.mainCanvas);
    wireCommonActions(els.mainCanvas);

    const changeRootBtn = document.getElementById("mgr-change-root-btn");
    if (changeRootBtn) {
      changeRootBtn.addEventListener("click", async () => {
        try {
          const res = await apiPost("/api/settings/library-root", {});
          if (res.cancelled) return;
          if (res.library) state.library = res.library;
          showToast(`Pasta raiz alterada para: ${res.libraryRoot}`, "success");
          renderManageView();
        } catch (err) {
          showToast(err.message, "error");
        }
      });
    }

    els.mainCanvas.querySelectorAll("[data-transfer-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.transferMode = btn.dataset.transferMode;
        renderManageView();
      });
    });

    els.mainCanvas.querySelectorAll("[data-mgr-add-files]").forEach((btn) => {
      btn.addEventListener("click", () => quickAddGames(btn.dataset.mgrAddFiles, "files"));
    });

    els.mainCanvas.querySelectorAll("[data-mgr-add-folder]").forEach((btn) => {
      btn.addEventListener("click", () => quickAddGames(btn.dataset.mgrAddFolder, "folder"));
    });

    els.mainCanvas.querySelectorAll("[data-mgr-remove-game]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        removeGameFromDisk(btn.dataset.mgrRemoveGame);
      });
    });

    els.mainCanvas.querySelectorAll("[data-mgr-remove-console]").forEach((btn) => {
      btn.addEventListener("click", () => removeConsoleFromLibrary(btn.dataset.mgrRemoveConsole));
    });

    const createBtn = document.getElementById("mgr-create-emu-btn");
    if (createBtn) createBtn.addEventListener("click", openCreateConsoleModal);
  }

  async function quickAddGames(consoleId, mode = "files") {
    const c = state.library?.consoles.find((x) => x.id === consoleId);
    if (!c) return;
    try {
      const res = await apiPost("/api/install/quick-add", {
        consoleId,
        mode,
        transferMode: state.transferMode,
      });
      if (res.cancelled) return;
      if (res.library) state.library = res.library;
      showToast(
        `${res.installedCount} ${res.installedCount === 1 ? "jogo adicionado" : "jogos adicionados"} em ${c.name}!`,
        "success"
      );
      if (res.errors?.length) showToast(`Aviso: ${res.errors[0].name} — ${res.errors[0].error}`, "error");
      renderAll();
    } catch (err) {
      showToast(`Erro ao adicionar jogo: ${err.message}`, "error");
    }
  }

  async function removeGameFromDisk(gameId) {
    const g = getGameById(gameId);
    if (!g) return;
    if (!confirm(`Mover "${g.title}" (${g.fileName}) para a Lixeira do Windows?`)) return;
    try {
      const res = await apiPost("/api/game/delete", { gameId });
      if (res.library) state.library = res.library;
      if (state.selectedGameId === gameId) {
        state.selectedGameId = null;
        if (state.libraryView === "game") state.libraryView = "home";
      }
      showToast(res.message || `"${g.title}" removido.`, "success");
      renderAll();
    } catch (err) {
      showToast(err.message, "error");
    }
  }

  async function removeConsoleFromLibrary(consoleId) {
    const c = state.library?.consoles.find((x) => x.id === consoleId);
    if (!c) return;
    if (!confirm(`Remover "${c.name}" da lista do Monolith?\n\nSeus arquivos de jogos e emulador no disco NÃO serão apagados.`)) return;
    try {
      const res = await apiPost("/api/console/delete", { consoleId });
      if (res.library) state.library = res.library;
      showToast(res.message || `"${c.name}" removido.`);
      renderAll();
    } catch (err) {
      showToast(err.message, "error");
    }
  }

  // ==================== COMMON DELEGATED WIRING ====================
  function wireCommonActions(root) {
    root.querySelectorAll("[data-open-game]").forEach((el) => {
      el.addEventListener("click", () => openGamePage(el.dataset.openGame));
      el.addEventListener("keydown", (e) => {
        if (e.key === "Enter") openGamePage(el.dataset.openGame);
      });
    });

    root.querySelectorAll("[data-open-list]").forEach((btn) => {
      btn.addEventListener("click", () => openLibraryLists(btn.dataset.openList));
    });

    root.querySelectorAll("[data-remove-from-list]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        toggleGameInList(btn.dataset.removeFromList, btn.dataset.gameId, false);
      });
    });

    root.querySelectorAll("[data-launch-emu]").forEach((btn) => {
      btn.addEventListener("click", () => launchEmulator(btn.dataset.launchEmu));
    });

    root.querySelectorAll("[data-integrate-emu]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        openIntegrateEmulatorModal(btn.dataset.integrateEmu);
      });
    });

    root.querySelectorAll("[data-open-console-folder]").forEach((btn) => {
      btn.addEventListener("click", () => openFolder({ consoleId: btn.dataset.openConsoleFolder }));
    });

    root.querySelectorAll("[data-open-emu-dir]").forEach((btn) => {
      btn.addEventListener("click", () => openEmulatorFolder(btn.dataset.openEmuDir));
    });
  }

  // ==================== LIST PICKER MODAL ====================
  function openListPickerModal(gameId) {
    const game = getGameById(gameId);
    if (!game) return;
    state.pickerGameId = gameId;
    els.listPickerGameTitle.textContent = `${game.title} (${game.consoleShortName})`;
    els.listPickerNewName.value = "";
    renderListPickerItems(game);
    els.listPickerModal.classList.remove("hidden");
  }

  function closeListPickerModal() {
    state.pickerGameId = null;
    els.listPickerModal.classList.add("hidden");
  }

  function renderListPickerItems(game) {
    const lists = getLists();
    const inIds = new Set(game.listIds || []);
    if (!lists.length) {
      els.listPickerItems.innerHTML = `<p class="modal-subtitle">Nenhuma lista criada ainda.</p>`;
      return;
    }
    els.listPickerItems.innerHTML = lists
      .map((l) => {
        const checked = inIds.has(l.id);
        return `
          <div class="list-picker-row ${checked ? "checked" : ""}" style="--list-color:${l.color};" data-toggle-list-id="${l.id}">
            <div class="list-picker-left">
              <span class="list-tab-icon">${escapeHtml(l.icon)}</span>
              <span class="list-picker-name">${escapeHtml(l.name)}</span>
            </div>
            <span class="list-picker-check">${checked ? "✓" : ""}</span>
          </div>
        `;
      })
      .join("");
    els.listPickerItems.querySelectorAll("[data-toggle-list-id]").forEach((row) => {
      row.addEventListener("click", () => toggleGameInList(row.dataset.toggleListId, game.id));
    });
  }

  els.listPickerClose.addEventListener("click", closeListPickerModal);
  els.listPickerModal.addEventListener("click", (e) => {
    if (e.target === els.listPickerModal) closeListPickerModal();
  });

  els.listPickerQuickForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = els.listPickerNewName.value.trim();
    if (!name || !state.pickerGameId) return;
    try {
      const color = COLOR_CHOICES[getLists().length % COLOR_CHOICES.length];
      const res = await apiPost("/api/lists/create", { name, icon: "◈", color, gameId: state.pickerGameId });
      state.library.lists = res.lists;
      syncGameListIdsFromLists();
      els.listPickerNewName.value = "";
      showToast(`Lista "${name}" criada e jogo adicionado!`, "success");
      const game = getGameById(state.pickerGameId);
      if (game) renderListPickerItems(game);
      renderSidebar();
      renderMainCanvas();
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  // ==================== LIST EDITOR MODAL ====================
  function renderEditorPickers() {
    els.listIconPicker.innerHTML = ICON_CHOICES.map(
      (ic) => `<button type="button" class="icon-choice ${ic === state.editorIcon ? "selected" : ""}" data-pick-icon="${ic}">${ic}</button>`
    ).join("");
    els.listColorPicker.innerHTML = COLOR_CHOICES.map(
      (col) => `<button type="button" class="color-choice ${col === state.editorColor ? "selected" : ""}" style="background:${col};" data-pick-color="${col}"></button>`
    ).join("");
    els.listIconPicker.querySelectorAll("[data-pick-icon]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.editorIcon = btn.dataset.pickIcon;
        renderEditorPickers();
      });
    });
    els.listColorPicker.querySelectorAll("[data-pick-color]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.editorColor = btn.dataset.pickColor;
        renderEditorPickers();
      });
    });
  }

  function openListEditorModal(existing = null) {
    state.editingListId = existing ? existing.id : null;
    els.listEditorHeading.textContent = existing ? "Editar Lista" : "Nova Lista";
    els.listEditorSubmit.textContent = existing ? "Salvar" : "Criar Lista";
    els.listEditorName.value = existing ? existing.name : "";
    state.editorIcon = existing ? existing.icon : ICON_CHOICES[0];
    state.editorColor = existing ? existing.color : COLOR_CHOICES[getLists().length % COLOR_CHOICES.length];
    renderEditorPickers();
    els.listEditorModal.classList.remove("hidden");
    setTimeout(() => els.listEditorName.focus(), 40);
  }

  function closeListEditorModal() {
    state.editingListId = null;
    els.listEditorModal.classList.add("hidden");
  }

  els.listEditorClose.addEventListener("click", closeListEditorModal);
  els.listEditorCancel.addEventListener("click", closeListEditorModal);
  els.listEditorModal.addEventListener("click", (e) => {
    if (e.target === els.listEditorModal) closeListEditorModal();
  });

  els.listEditorForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = els.listEditorName.value.trim();
    if (!name) return;
    try {
      if (state.editingListId) {
        const res = await apiPost("/api/lists/update", {
          listId: state.editingListId,
          name,
          icon: state.editorIcon,
          color: state.editorColor,
        });
        state.library.lists = res.lists;
        showToast(`Lista "${name}" atualizada!`, "success");
      } else {
        const res = await apiPost("/api/lists/create", {
          name,
          icon: state.editorIcon,
          color: state.editorColor,
        });
        state.library.lists = res.lists;
        state.activeListId = res.list.id;
        showToast(`Lista "${name}" criada!`, "success");
      }
      syncGameListIdsFromLists();
      closeListEditorModal();
      renderAll();
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  // ==================== INTEGRATE EMULATOR MODAL ====================
  function openIntegrateEmulatorModal(consoleId) {
    const c = state.library?.consoles.find((x) => x.id === consoleId);
    if (!c) return;
    state.integrateConsoleId = consoleId;
    state.integrateCandidates = [];
    state.integrateSelectedExe = null;
    els.emuIntegrateHeading.textContent = `Integrar Emulador — ${c.name}`;
    els.emuIntegrateSub.textContent = "Selecione o .zip / .7z do emulador baixado para extrair na pasta do console, ou escolha um .exe já extraído.";
    els.emuExtractStatus.classList.add("hidden");
    els.emuCandidatesSection.classList.add("hidden");
    els.emuLinkForm.classList.add("hidden");
    els.emuIntegrateModal.classList.remove("hidden");
  }

  function closeIntegrateEmulatorModal() {
    state.integrateConsoleId = null;
    els.emuIntegrateModal.classList.add("hidden");
  }

  function selectEmulatorCandidate(exePath, profile) {
    state.integrateSelectedExe = exePath;
    els.emuLinkExePreview.textContent = exePath;
    els.emuLinkName.value = profile?.name || "";
    els.emuLinkArgs.value = (profile?.args || ["{rom}"]).join(" ");
    els.emuLinkFsArgs.value = (profile?.fullscreenArgs || ["{rom}"]).join(" ");
    els.emuLinkForm.classList.remove("hidden");
    els.emuCandidatesList.querySelectorAll(".emu-candidate-row").forEach((row) => {
      row.classList.toggle("selected", row.dataset.exePath === exePath);
    });
  }

  function renderEmulatorCandidates(candidates) {
    state.integrateCandidates = candidates;
    if (!candidates.length) {
      els.emuCandidatesSection.classList.add("hidden");
      els.emuExtractStatus.classList.remove("hidden");
      els.emuExtractStatus.textContent = "Nenhum .exe encontrado no compactado. Selecione o .exe manualmente.";
      return;
    }
    els.emuCandidatesSection.classList.remove("hidden");
    els.emuCandidatesList.innerHTML = candidates
      .map(
        (c) => `
        <div class="emu-candidate-row ${c.recommended ? "selected" : ""}" data-exe-path="${escapeHtml(c.path)}">
          <div>
            <div class="emu-cand-name">${escapeHtml(c.name)}</div>
            <div class="emu-cand-path">${escapeHtml(c.relPath)}</div>
          </div>
          ${c.recommended ? `<span class="rec-pill">Recomendado</span>` : ""}
        </div>
      `
      )
      .join("");
    els.emuCandidatesList.querySelectorAll(".emu-candidate-row").forEach((row) => {
      row.addEventListener("click", () => {
        const cand = candidates.find((x) => x.path === row.dataset.exePath);
        if (cand) selectEmulatorCandidate(cand.path, cand.profile);
      });
    });
    selectEmulatorCandidate(candidates[0].path, candidates[0].profile);
  }

  els.emuIntegrateClose.addEventListener("click", closeIntegrateEmulatorModal);
  els.emuLinkCancel.addEventListener("click", closeIntegrateEmulatorModal);
  els.emuIntegrateModal.addEventListener("click", (e) => {
    if (e.target === els.emuIntegrateModal) closeIntegrateEmulatorModal();
  });

  els.emuPickArchiveBtn.addEventListener("click", async () => {
    if (!state.integrateConsoleId) return;
    try {
      const picked = await apiPost("/api/emulator/pick", { mode: "emu_archive" });
      if (!picked.path) return;
      els.emuExtractStatus.classList.remove("hidden");
      els.emuExtractStatus.textContent = `Extraindo ${picked.name}...`;
      els.emuPickArchiveBtn.disabled = true;
      els.emuPickExeBtn.disabled = true;
      const res = await apiPost("/api/emulator/extract-archive", {
        consoleId: state.integrateConsoleId,
        archivePath: picked.path,
      });
      els.emuExtractStatus.textContent = `Extraído em: ${res.extractedDir}`;
      renderEmulatorCandidates(res.candidates || []);
    } catch (err) {
      els.emuExtractStatus.classList.add("hidden");
      showToast(err.message, "error");
    } finally {
      els.emuPickArchiveBtn.disabled = false;
      els.emuPickExeBtn.disabled = false;
    }
  });

  els.emuPickExeBtn.addEventListener("click", async () => {
    if (!state.integrateConsoleId) return;
    try {
      const picked = await apiPost("/api/emulator/pick", { mode: "emu_exe" });
      if (!picked.path) return;
      els.emuCandidatesSection.classList.add("hidden");
      els.emuExtractStatus.classList.add("hidden");
      selectEmulatorCandidate(picked.path, picked.profile);
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  els.emuOpenDirBtn.addEventListener("click", () => {
    if (state.integrateConsoleId) openEmulatorFolder(state.integrateConsoleId);
  });

  function parseArgsString(str) {
    const trimmed = str.trim();
    if (!trimmed) return ["{rom}"];
    return (trimmed.match(/(?:[^\s"]+|"[^"]*")+/g) || ["{rom}"]).map((p) => p.replace(/^"|"$/g, ""));
  }

  els.emuLinkForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!state.integrateConsoleId || !state.integrateSelectedExe) return;
    try {
      els.emuLinkSubmit.disabled = true;
      const res = await apiPost("/api/emulator/link", {
        consoleId: state.integrateConsoleId,
        exePath: state.integrateSelectedExe,
        emulatorName: els.emuLinkName.value.trim(),
        args: parseArgsString(els.emuLinkArgs.value),
        fullscreenArgs: parseArgsString(els.emuLinkFsArgs.value),
      });
      if (res.library) state.library = res.library;
      showToast(res.message || "Emulador integrado!", "success");
      closeIntegrateEmulatorModal();
      renderAll();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      els.emuLinkSubmit.disabled = false;
    }
  });

  // ==================== CREATE CONSOLE MODAL ====================
  let selectedNewPresetId = "__custom__";
  let selectedNewColor = COLOR_CHOICES[0];

  function renderCreateConsolePickers() {
    const presets = state.library?.presets || [];
    const items = [
      ...presets.map((p) => ({ id: p.id, name: p.name, color: p.accent })),
      { id: "__custom__", name: "Personalizado...", color: "#9ca0ab" },
    ];
    els.consolePresetsGrid.innerHTML = items
      .map(
        (it) => `
        <button type="button" class="preset-pick-btn ${selectedNewPresetId === it.id ? "selected" : ""}" data-pick-preset="${it.id}">
          <span class="preset-color-dot" style="background:${it.color};"></span>
          <span>${escapeHtml(it.name)}</span>
        </button>
      `
      )
      .join("");
    els.consolePresetsGrid.querySelectorAll("[data-pick-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        selectedNewPresetId = btn.dataset.pickPreset;
        renderCreateConsolePickers();
      });
    });

    const isCustom = selectedNewPresetId === "__custom__";
    els.customConsoleFields.classList.toggle("hidden", !isCustom);
    if (isCustom) {
      els.customConsoleColors.innerHTML = COLOR_CHOICES.map(
        (col) =>
          `<button type="button" class="color-choice ${col === selectedNewColor ? "selected" : ""}" style="background:${col};" data-pick-new-color="${col}"></button>`
      ).join("");
      els.customConsoleColors.querySelectorAll("[data-pick-new-color]").forEach((btn) => {
        btn.addEventListener("click", () => {
          selectedNewColor = btn.dataset.pickNewColor;
          renderCreateConsolePickers();
        });
      });
    }
  }

  function openCreateConsoleModal() {
    const presets = state.library?.presets || [];
    selectedNewPresetId = presets.length > 0 ? presets[0].id : "__custom__";
    selectedNewColor = COLOR_CHOICES[(state.library?.consoles?.length || 0) % COLOR_CHOICES.length];
    els.customConsoleName.value = "";
    renderCreateConsolePickers();
    els.createConsoleModal.classList.remove("hidden");
  }

  function closeCreateConsoleModal() {
    els.createConsoleModal.classList.add("hidden");
  }

  els.createConsoleClose.addEventListener("click", closeCreateConsoleModal);
  els.createConsoleCancel.addEventListener("click", closeCreateConsoleModal);
  els.createConsoleModal.addEventListener("click", (e) => {
    if (e.target === els.createConsoleModal) closeCreateConsoleModal();
  });

  els.createConsoleForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const isCustom = selectedNewPresetId === "__custom__";
    const name = els.customConsoleName.value.trim();
    if (isCustom && !name) {
      showToast("Digite um nome para o novo console.", "error");
      els.customConsoleName.focus();
      return;
    }
    try {
      els.createConsoleSubmit.disabled = true;
      const res = await apiPost("/api/console/create", {
        presetId: isCustom ? "__custom__" : selectedNewPresetId,
        name,
        color: selectedNewColor,
      });
      if (res.library) state.library = res.library;
      showToast(res.message || "Console criado!", "success");
      closeCreateConsoleModal();
      renderAll();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      els.createConsoleSubmit.disabled = false;
    }
  });

  // ==================== GLOBAL EVENTS & LIVE PLAYTIME SYNC ====================
  els.brandBtn.addEventListener("click", openLibraryHome);

  els.mainTabs.forEach((btn) => {
    btn.addEventListener("click", () => openMainTab(btn.dataset.tab));
  });

  els.sidebarHomeBtn.addEventListener("click", openLibraryHome);
  els.sidebarListsBtn.addEventListener("click", () => openLibraryLists());

  els.sidebarGroupTabs.forEach((btn) => {
    btn.addEventListener("click", () => {
      state.sidebarGroupBy = btn.dataset.sidebarGroup;
      syncChromeState();
      renderSidebar();
    });
  });

  els.sidebarSearchInput.addEventListener("input", () => {
    state.sidebarQuery = els.sidebarSearchInput.value;
    els.sidebarSearchClear.classList.toggle("hidden", state.sidebarQuery.length === 0);
    renderSidebar();
  });

  els.sidebarSearchClear.addEventListener("click", () => {
    state.sidebarQuery = "";
    els.sidebarSearchInput.value = "";
    els.sidebarSearchClear.classList.add("hidden");
    renderSidebar();
  });

  // ==================== APPEARANCE, THEMES & SOUNDS MODAL ====================
  function syncAppearanceModalUI() {
    const s = state.library?.settings || {};
    const theme = s.theme || "graphite";
    const cardSize = s.cardSize || "md";
    const uiSound = s.uiSound || "switch";
    const vol = Math.round(((typeof s.uiSoundVolume === "number" ? s.uiSoundVolume : 0.45) * 100));

    els.themePickerGrid?.querySelectorAll("[data-pick-theme]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.pickTheme === theme);
    });
    els.cardSizePicker?.querySelectorAll("[data-pick-cardsize]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.pickCardsize === cardSize);
    });
    els.soundProfilePicker?.querySelectorAll("[data-pick-sound]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.pickSound === uiSound);
    });
    if (els.soundVolumeSlider) els.soundVolumeSlider.value = String(vol);
    if (els.soundVolumeValue) els.soundVolumeValue.textContent = `${vol}%`;
    if (els.soundVolumeField) els.soundVolumeField.classList.toggle("hidden", uiSound === "off");
  }

  function openAppearanceModal() {
    window.MonolithAudio?.play("select");
    syncAppearanceModalUI();
    els.appearanceModal.classList.remove("hidden");
  }

  function closeAppearanceModal() {
    els.appearanceModal.classList.add("hidden");
  }

  async function updateAppearancePatch(patch) {
    try {
      const res = await apiPost("/api/settings", patch);
      state.library.settings = res.settings;
      applyAppearanceSettings(res.settings);
      syncAppearanceModalUI();
    } catch (err) {
      showToast(err.message, "error");
    }
  }

  els.appearanceBtn?.addEventListener("click", openAppearanceModal);
  els.appearanceClose?.addEventListener("click", closeAppearanceModal);
  els.appearanceModal?.addEventListener("click", (e) => {
    if (e.target === els.appearanceModal) closeAppearanceModal();
  });

  els.themePickerGrid?.querySelectorAll("[data-pick-theme]").forEach((btn) => {
    btn.addEventListener("click", () => {
      window.MonolithAudio?.play("toggle");
      updateAppearancePatch({ theme: btn.dataset.pickTheme });
    });
  });

  els.cardSizePicker?.querySelectorAll("[data-pick-cardsize]").forEach((btn) => {
    btn.addEventListener("click", () => {
      window.MonolithAudio?.play("toggle");
      updateAppearancePatch({ cardSize: btn.dataset.pickCardsize });
    });
  });

  els.soundProfilePicker?.querySelectorAll("[data-pick-sound]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      await updateAppearancePatch({ uiSound: btn.dataset.pickSound });
      if (btn.dataset.pickSound !== "off") window.MonolithAudio?.play("select");
    });
  });

  els.soundVolumeSlider?.addEventListener("input", () => {
    const pct = Number(els.soundVolumeSlider.value);
    if (els.soundVolumeValue) els.soundVolumeValue.textContent = `${pct}%`;
    const curSound = state.library?.settings?.uiSound || "switch";
    window.MonolithAudio?.configure(curSound, pct / 100);
  });

  els.soundVolumeSlider?.addEventListener("change", () => {
    const pct = Number(els.soundVolumeSlider.value);
    updateAppearancePatch({ uiSoundVolume: pct / 100 });
    window.MonolithAudio?.play("select");
  });

  els.soundTestBtn?.addEventListener("click", () => {
    window.MonolithAudio?.play("play");
  });

  function toggleAppFullscreen() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }
  window.__monolithToggleAppFullscreen = toggleAppFullscreen;

  els.fullscreenToggle.addEventListener("change", () => setFullscreenSetting(els.fullscreenToggle.checked));
  if (els.appFullscreenBtn) els.appFullscreenBtn.addEventListener("click", toggleAppFullscreen);
  els.rescanBtn.addEventListener("click", () => loadLibrary(true));

  // Paste screenshot directly on Game Page with Ctrl + V!
  window.addEventListener("paste", (e) => {
    if (state.mainTab !== "library" || state.libraryView !== "game" || !state.selectedGameId) return;
    if (document.activeElement && ["INPUT", "TEXTAREA"].includes(document.activeElement.tagName)) return;
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.type && item.type.startsWith("image/")) {
        e.preventDefault();
        const file = item.getAsFile();
        if (!file) return;
        const gid = state.selectedGameId;
        const reader = new FileReader();
        reader.onload = async () => {
          try {
            showToast("Salvando screenshot colada...");
            await apiPost("/api/screenshots/upload", { gameId: gid, dataUrl: reader.result });
            showToast("Screenshot colada e salva na galeria!", "success");
            const g = getGameById(gid);
            if (g && state.selectedGameId === gid) loadGameScreenshots(g);
          } catch (err) {
            showToast(err.message, "error");
          }
        };
        reader.readAsDataURL(file);
        return;
      }
    }
  });

  document.addEventListener("click", (e) => {
    if (
      state.openColorPopoverShelf &&
      !e.target.closest(".shelf-color-popover") &&
      !e.target.closest("[data-open-color-picker]") &&
      !e.target.closest("[data-drag-handle]")
    ) {
      state.openColorPopoverShelf = null;
      if (state.mainTab === "library" && state.libraryView === "home") {
        renderLibraryHomeView();
      }
    }
  });

  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (!els.shotLightbox.classList.contains("hidden")) {
        closeShotLightbox();
      } else if (!els.appearanceModal.classList.contains("hidden")) {
        closeAppearanceModal();
      } else if (state.openColorPopoverShelf) {
        state.openColorPopoverShelf = null;
        if (state.mainTab === "library" && state.libraryView === "home") renderLibraryHomeView();
      } else if (!els.createConsoleModal.classList.contains("hidden")) closeCreateConsoleModal();
      else if (!els.emuIntegrateModal.classList.contains("hidden")) closeIntegrateEmulatorModal();
      else if (!els.listEditorModal.classList.contains("hidden")) closeListEditorModal();
      else if (!els.listPickerModal.classList.contains("hidden")) closeListPickerModal();
    } else if (!els.shotLightbox.classList.contains("hidden")) {
      if (e.key === "ArrowLeft") els.shotLightboxPrev.click();
      if (e.key === "ArrowRight") els.shotLightboxNext.click();
    } else if (e.key === "/" && document.activeElement.tagName !== "INPUT") {
      e.preventDefault();
      if (state.mainTab !== "library") openMainTab("library");
      els.sidebarSearchInput.focus();
    }
  });

  // Heartbeat + detect when a running game closes so playtime updates automatically!
  setInterval(async () => {
    try {
      const res = await apiPost("/api/ping", {});
      const nextRunning = new Set(res.runningGameIds || []);
      const changed =
        nextRunning.size !== state.runningGameIds.size ||
        Array.from(nextRunning).some((id) => !state.runningGameIds.has(id));
      if (changed) {
        state.runningGameIds = nextRunning;
        loadLibrary(false, true);
      }
    } catch (_) {}
  }, 4000);

  loadLibrary(false);
})();
