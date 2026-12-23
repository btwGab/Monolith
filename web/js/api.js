/* Monolith REST API client, formatting helpers, cover rendering, and shared actions */
import { state, els, nav, uiIcon, renderListIcon } from "./state.js";

// ==================== API & FORMAT HELPERS ====================
export async function apiGet(url) {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function apiPost(url, body = {}) {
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

export function showToast(message, type = "info") {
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

export function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function formatRelativeTime(unixSec) {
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

export function formatPlaytime(totalSeconds) {
  const sec = Math.max(0, Number(totalSeconds) || 0);
  if (sec < 60) return sec > 0 ? "< 1 min" : "0 min";
  const mins = Math.floor(sec / 60);
  if (mins < 60) return `${mins} min`;
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `${hours}h ${remMins}min` : `${hours}h`;
}

export function getCoverUrl(game) {
  const v = state.coverVersions[game.id] || game.coverVersion || 0;
  return `/api/cover/${encodeURIComponent(game.id)}${v ? `?v=${v}` : ""}`;
}

export function getGameById(id) {
  return state.library?.games.find((g) => g.id === id) || null;
}

export function getLists() {
  return state.library?.lists || [];
}

export function getListById(id) {
  return getLists().find((l) => l.id === id) || null;
}

export function getGameLists(game) {
  const ids = new Set(game.listIds || []);
  return getLists().filter((l) => ids.has(l.id));
}

export function getRecentGames() {
  if (!state.library) return [];
  return state.library.recent.map((r) => getGameById(r.gameId)).filter(Boolean);
}

export function syncGameListIdsFromLists() {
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

export function updateDynamicAccent(color) {
  document.documentElement.style.setProperty("--console-accent", color || "#e5e7eb");
}

export function applyAppearanceSettings(settings = {}) {
  const theme = settings.theme || "monolith";
  const color = settings.colors?.[theme] || "";
  const cardSize = settings.cardSize || "md";
  const uiSound = settings.uiSound || "switch";
  const vol = typeof settings.uiSoundVolume === "number" ? settings.uiSoundVolume : 0.45;
  const cover3d = settings.cover3dEffect !== false;
  document.documentElement.dataset.theme = theme;
  document.documentElement.dataset.color = color;
  document.documentElement.dataset.cardSize = cardSize;
  document.body.dataset.cover3d = cover3d ? "on" : "off";
  document.body.dataset.crt = settings.crtLines === true ? "on" : "off";
  document.body.dataset.pixelCovers = settings.pixelCoversColor === true ? "color" : "tones";
  window.MonolithAudio?.configure(uiSound, vol);
  window.MonolithBoot?.savePrefs({ intro: settings.bootIntro !== false, sound: uiSound, vol, theme, color });
}

// ==================== DATA LOADING & ACTIONS ====================
export async function loadLibrary(rescan = false, silent = false) {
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
    nav.renderAll();
    if (rescan && !silent) {
      showToast(`Biblioteca atualizada: ${data.games.length} jogos.`, "success");
    }
  } catch (err) {
    if (!silent) showToast(`Erro ao carregar biblioteca: ${err.message}`, "error");
  } finally {
    els.rescanBtn.classList.remove("spinning");
  }
}

export async function launchGame(gameId, fullscreenOverride = null) {
  const game = getGameById(gameId);
  if (!game) return;
  if (game.needsEmulator) {
    showToast(`Integre o emulador de ${game.consoleName} para jogar!`);
    nav.openIntegrateEmulatorModal(game.consoleId);
    return;
  }
  try {
    window.MonolithAudio?.play("play");
    nav.launchEffects.forEach((effect) => effect(game));
    const payload = { gameId };
    if (fullscreenOverride !== null) payload.fullscreen = fullscreenOverride;
    const res = await apiPost("/api/launch/game", payload);
    showToast(res.message || `Abrindo ${game.title}...`, "success");
    state.runningGameIds.add(gameId);
    game.isRunning = true;
    nav.renderAll();
    setTimeout(() => loadLibrary(false, true), 450);
  } catch (err) {
    if (err.data?.needsEmulator) {
      showToast(err.message);
      nav.openIntegrateEmulatorModal(err.data.consoleId || game.consoleId);
    } else {
      showToast(err.message, "error");
    }
  }
}

export async function launchEmulator(consoleId) {
  const c = state.library?.consoles.find((x) => x.id === consoleId);
  if (c && c.needsEmulator) {
    nav.openIntegrateEmulatorModal(consoleId);
    return;
  }
  try {
    const res = await apiPost("/api/launch/emulator", { consoleId });
    showToast(res.message || "Abrindo emulador...", "success");
  } catch (err) {
    if (err.data?.needsEmulator) nav.openIntegrateEmulatorModal(consoleId);
    else showToast(err.message, "error");
  }
}

export async function openFolder(opts) {
  try {
    await apiPost("/api/open-folder", opts);
  } catch (err) {
    showToast(err.message, "error");
  }
}

export async function openEmulatorFolder(consoleId) {
  try {
    await apiPost("/api/emulator/open-folder", { consoleId });
  } catch (err) {
    showToast(err.message, "error");
  }
}

export async function toggleGameInList(listId, gameId, explicitInList = null) {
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
    nav.renderSidebar();
    nav.renderMainCanvas();
    if (state.pickerGameId === gameId) nav.renderListPickerItems(game);
  } catch (err) {
    showToast(err.message, "error");
  }
}

export function syncFullscreenCheckboxes(enabled) {
  const val = Boolean(enabled);
  if (els.fullscreenToggle) els.fullscreenToggle.checked = val;
  if (els.fullscreenToggleLabel) els.fullscreenToggleLabel.classList.toggle("active", val);
  const gpCheck = document.getElementById("gp-fs-checkbox");
  if (gpCheck) {
    gpCheck.checked = val;
    gpCheck.closest(".fs-checkbox-pill")?.classList.toggle("active", val);
  }
}

export async function setFullscreenSetting(nextVal) {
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
export function renderCoverInner(game, { showTopBadge = true } = {}) {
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

export function wireCoverImages(container) {
  container.querySelectorAll("img.card-cover-img").forEach((img) => {
    const wrap = img.closest(".card-cover-wrap, .gp-cover-frame, .mgr-game-cover, .hero-poster");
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

export function createGameCardHtml(game, { isRecent = false, removeFromListId = null } = {}) {
  const gameLists = getGameLists(game);
  const pt = formatPlaytime(game.playtimeSeconds);
  // Meta line: console (dot + short name) · last played (recent shelf) or play time
  const subLeft = game.consoleShortName;
  const subRight = isRecent ? formatRelativeTime(game.lastPlayed) : game.playtimeSeconds >= 60 ? pt : "";

  return `
    <article class="game-card tilt-3d-stage ${game.completed ? "is-completed" : ""}" style="--card-accent:${game.accent};" data-open-game="${game.id}" tabindex="0">
      <div class="card-cover-wrap tilt-3d-card" data-tilt-3d="10" data-console="${escapeHtml(game.consoleShortName)}">
        ${renderCoverInner(game, { showTopBadge: false })}
        <div class="tilt-3d-glare" aria-hidden="true"></div>
        ${game.needsEmulator ? `<span class="card-pending-badge">Emulador pendente</span>` : game.rating > 0 ? `<span class="card-rating-badge">${uiIcon("star-filled", "ui-icon-xs")} ${game.rating}</span>` : ""}
        ${game.completed ? `<span class="card-completed-badge" title="Jogo Zerado (Hall da Fama)">${uiIcon("trophy-filled", "ui-icon-xs")}${game.completions > 1 ? ` ${game.completions}x` : ""}</span>` : ""}
        ${game.isRunning ? `<span class="card-running-pill">● JOGANDO</span>` : ""}
        ${
          gameLists.length > 0
            ? `<div class="card-list-badges">
                ${gameLists
                  .slice(0, 3)
                  .map(
                    (l) =>
                      `<span class="card-list-dot" style="--dot-color:${l.color};" title="${escapeHtml(l.name)}">${renderListIcon(l.icon, "ui-icon-xs")}</span>`
                  )
                  .join("")}
              </div>`
            : ""
        }
      </div>
      <div class="card-info">
        <div class="card-title" title="${escapeHtml(game.title)}">${escapeHtml(game.title)}</div>
        <div class="card-sub">
          <span class="card-sub-dot" aria-hidden="true"></span>
          <span>${escapeHtml(subLeft)}${subRight ? ` · ${escapeHtml(subRight)}` : ""}</span>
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

export function formatDateTime(unixSec) {
  if (!unixSec) return "";
  const d = new Date(unixSec * 1000);
  return d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });
}

export function formatHoursDetailed(totalSec) {
  const sec = Math.max(0, Math.floor(totalSec || 0));
  if (sec < 60) return `${sec}s`;
  const mins = Math.floor(sec / 60);
  if (mins < 60) return `${mins} min`;
  const hours = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${hours}h ${rem}m` : `${hours}h`;
}

export function formatIsoDateBr(iso) {
  if (!iso) return "";
  const parts = String(iso).split("-");
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}
