/* Monolith Library Home (customizable shelves) and Minhas Listas collection views */
import { COLOR_CHOICES, state, els, nav, uiIcon, renderListIcon } from "./state.js";
import {
  apiPost, escapeHtml, showToast, getGameById, getLists, getListById,
  getRecentGames, syncGameListIdsFromLists, wireCoverImages, createGameCardHtml,
  getCoverUrl, renderCoverInner, formatPlaytime, formatRelativeTime, launchGame,
} from "./api.js";

// "Continuar jogando": the most recently played game, presented like the icon (poster + reflection)
export function renderContinueHero(game) {
  const g1 = game.gradient?.[0] || game.accent || "#52555f";
  const g2 = game.gradient?.[1] || "#1c1e24";
  const isRunning = game.isRunning || state.runningGameIds.has(game.id);
  const coverFailed = state.coverLoadFailed.has(`${game.id}:${state.coverVersions[game.id] || game.coverVersion || 0}`);
  const bgLayers = [
    coverFailed ? "" : `url('${getCoverUrl(game)}')`,
    `radial-gradient(circle at 70% 30%, ${g1}, ${g2} 60%, transparent 100%)`,
  ].filter(Boolean).join(", ");
  const meta = [
    escapeHtml(game.consoleName),
    escapeHtml(game.emulatorName),
    isRunning ? "Em execução agora" : `Jogado ${escapeHtml(formatRelativeTime(game.lastPlayed).toLowerCase())}`,
    game.playtimeSeconds >= 60 ? escapeHtml(formatPlaytime(game.playtimeSeconds)) : "",
  ].filter(Boolean);

  return `
    <section class="home-hero" style="--hero-accent:${g1};">
      <div class="home-hero-bg" style="background-image:${bgLayers};"></div>
      <div class="hero-poster" data-open-game="${game.id}" title="Abrir página do jogo">
        ${renderCoverInner(game, { showTopBadge: false })}
      </div>
      <div class="home-hero-info">
        <div class="hero-eyebrow">${isRunning ? "Jogando agora" : "Continuar jogando"}</div>
        <h1 class="home-hero-title">${escapeHtml(game.title)}</h1>
        <div class="hero-meta">${meta.map((m) => `<span>${m}</span>`).join(`<i aria-hidden="true"></i>`)}</div>
        <div class="hero-actions">
          ${
            game.needsEmulator
              ? `<button class="btn btn-warning btn-play-lg" data-integrate-emu="${game.consoleId}">${uiIcon("package", "ui-icon-md")} Integrar emulador</button>`
              : `<button class="btn btn-play btn-play-lg ${isRunning ? "running" : ""}" data-hero-play="${game.id}">
                   ${
                     isRunning
                       ? "● Jogando"
                       : `<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5Z"></path></svg> Jogar`
                   }
                 </button>`
          }
          <button class="btn btn-secondary hero-open-btn" data-open-game="${game.id}">Ver página do jogo</button>
        </div>
      </div>
    </section>
  `;
}

export function wireHeroPlay(root) {
  root.querySelectorAll("[data-hero-play]").forEach((btn) => {
    btn.addEventListener("click", () => launchGame(btn.dataset.heroPlay));
  });
}

// ==================== LIBRARY HOME VIEW (CUSTOMIZABLE SHELVES) ====================
export function getHomeLayout() {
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
    recent: hl.colors?.recent || "#e5e7eb",
    all: hl.colors?.all || "#e5e7eb",
  };
  return { order, collapsed, colors };
}

export async function saveHomeLayoutPatch(patch) {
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

export function renderShelfColorPopover(shelfId, currentColor) {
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

export function renderLibraryHomeView() {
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
              ${icon ? `<span class="shelf-list-icon" style="color:${color};">${renderListIcon(icon, "ui-icon-sm")}</span>` : ""}
              <h2 class="shelf-title">${escapeHtml(title)}</h2>
              <span class="shelf-count">${count}</span>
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
            : `<div class="empty-recent-banner"><img src="/assets/emblem-gamepad.svg" alt="" class="hero-emblem-sm" /><span>Selecione um jogo e clique em <strong>Jogar</strong> — até 8 jogos recentes aparecerão aqui.</span></div>`;
        return buildShelfShell({
          id: "recent",
          title: "Jogados recentemente",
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
                Todos <span class="filter-pill-count">${state.library.games.length}</span>
              </button>
              ${consolesWithGames
                .map(
                  (c) => `
                  <button class="filter-pill ${state.consoleFilter === c.id ? "active" : ""}" data-filter-console="${c.id}">
                    ${escapeHtml(c.shortName)} <span class="filter-pill-count">${c.gameCount}</span>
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
                   <img src="/assets/emblem-gamepad.svg" alt="" class="hero-emblem" />
                   <h3>Nenhum jogo na biblioteca</h3>
                   <p>Vá na aba <strong>Gerenciar</strong> para adicionar jogos ou criar novos consoles.</p>
                   <button class="btn btn-primary" id="home-go-manage">Ir para Gerenciar</button>
                 </div>`
          }
        `;
        return buildShelfShell({
          id: "all",
          title: "Todos os jogos",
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
            : `<div class="empty-recent-banner">Nenhum jogo em <strong>${escapeHtml(lst.name)}</strong> ainda — abra um jogo e clique em <strong>Listas</strong> para adicionar.</div>`;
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

  const heroGame = nav.heroGame?.() || recentGames[0]; // a theme may keep another game in the hero
  els.mainCanvas.innerHTML = `
    <div class="canvas-page home-page">
      ${heroGame ? renderContinueHero(heroGame) : ""}
      <div id="home-shelves-container">${shelvesHtml}</div>
    </div>`;

  wireCoverImages(els.mainCanvas);
  nav.wireCommonActions(els.mainCanvas);
  wireHomeShelfCustomization();

  wireHeroPlay(els.mainCanvas);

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
  if (goManage) goManage.addEventListener("click", () => nav.openMainTab("manage"));
}

export function wireHomeShelfCustomization() {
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
    nav.renderSidebar();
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

// ==================== MINHAS LISTAS (COLLECTIONS) VIEW ====================
export function renderListsView() {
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
          <h1 class="page-title">Minhas listas</h1>
          <p class="page-subtitle">Organize seus jogos em coleções personalizadas (favoritos, finalizados, jogando agora...).</p>
        </div>
        <button id="create-new-list-btn" class="btn btn-primary">+ Nova lista</button>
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
                    <span class="list-tab-icon">${renderListIcon(l.icon, "ui-icon-sm")}</span>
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
                  <div class="active-list-icon-lg">${renderListIcon(activeList.icon, "ui-icon-lg")}</div>
                  <div>
                    <div class="active-list-name">${escapeHtml(activeList.name)}</div>
                    <div class="active-list-sub">${activeGames.length} ${activeGames.length === 1 ? "jogo" : "jogos"}</div>
                  </div>
                </div>
                <div class="active-list-actions">
                  <button class="btn btn-ghost" id="edit-active-list-btn">${uiIcon("edit")} Editar</button>
                  <button class="btn btn-ghost danger" id="delete-active-list-btn">Excluir</button>
                </div>
              </div>

              ${
                activeGames.length > 0
                  ? `<div class="games-grid">${activeGames
                      .map((g) => createGameCardHtml(g, { removeFromListId: activeList.id }))
                      .join("")}</div>`
                  : `<div class="empty-state">
                       <div class="empty-state-icon" style="color:${activeList.color};">${renderListIcon(activeList.icon, "ui-icon-xl")}</div>
                       <h3>Nenhum jogo em “${escapeHtml(activeList.name)}”</h3>
                       <p>Abra qualquer jogo na barra lateral e clique em <strong>Listas</strong> para adicionar aqui.</p>
                     </div>`
              }
            `
              : ""
          }
        `
          : `<div class="empty-state">
               <div class="empty-state-icon">${uiIcon("gem", "ui-icon-xl")}</div>
               <h3>Nenhuma lista criada</h3>
               <button class="btn btn-primary" id="empty-create-list-btn">+ Criar primeira lista</button>
             </div>`
      }
    </div>
  `;

  wireCoverImages(els.mainCanvas);
  nav.wireCommonActions(els.mainCanvas);

  const createBtn = document.getElementById("create-new-list-btn");
  if (createBtn) createBtn.addEventListener("click", () => nav.openListEditorModal(null));
  const emptyCreateBtn = document.getElementById("empty-create-list-btn");
  if (emptyCreateBtn) emptyCreateBtn.addEventListener("click", () => nav.openListEditorModal(null));

  els.mainCanvas.querySelectorAll("[data-select-list]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.activeListId = btn.dataset.selectList;
      renderListsView();
    });
  });

  const editBtn = document.getElementById("edit-active-list-btn");
  if (editBtn && activeList) editBtn.addEventListener("click", () => nav.openListEditorModal(activeList));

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
        nav.renderAll();
      } catch (err) {
        showToast(err.message, "error");
      }
    });
  }
}
