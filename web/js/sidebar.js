/* Monolith fixed left sidebar tree with drag-and-drop group and game reordering */
import { state, els, nav, renderListIcon } from "./state.js";
import { apiPost, escapeHtml, getCoverUrl, getGameById, getLists, getListById, syncGameListIdsFromLists, showToast } from "./api.js";

// ==================== LEFT SIDEBAR TREE (DRAG & DROP REORDERABLE) ====================
export function getSidebarLayout() {
  const raw = state.library?.sidebarLayout || {};
  return {
    consoleOrder: Array.isArray(raw.consoleOrder) ? raw.consoleOrder : [],
    listOrder: Array.isArray(raw.listOrder) ? raw.listOrder : [],
    gameOrder: raw.gameOrder && typeof raw.gameOrder === "object" ? raw.gameOrder : {},
    collapsed: Array.isArray(raw.collapsed) ? raw.collapsed : [],
  };
}

export function applyOrderByIds(items, orderIds, getId) {
  if (!orderIds || orderIds.length === 0) return items;
  const rank = new Map();
  orderIds.forEach((id, idx) => rank.set(id, idx));
  return [...items].sort((a, b) => {
    const ra = rank.has(getId(a)) ? rank.get(getId(a)) : Number.MAX_SAFE_INTEGER;
    const rb = rank.has(getId(b)) ? rank.get(getId(b)) : Number.MAX_SAFE_INTEGER;
    return ra - rb;
  });
}

export async function saveSidebarLayoutPatch(patch) {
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

export function renderSidebar() {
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
        name: lst.name,
        icon: lst.icon,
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
              ${
                grp.icon
                  ? `<span class="sidebar-list-icon" style="color:${grp.color};">${renderListIcon(grp.icon, "ui-icon-xs")}</span>`
                  : `<span class="sidebar-group-dot" style="--g-color:${grp.color};"></span>`
              }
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
                        <button class="sidebar-game-row ${isActive ? "active" : ""} ${g.completed ? "is-done" : ""}" style="--item-accent:${g.accent};" data-sidebar-game="${g.id}" data-parent-group="${escapeHtml(grp.key)}" ${canDrag ? 'draggable="true"' : ""} title="${escapeHtml(g.title)}${canDrag ? " (arraste para reordenar)" : ""}">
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
    btn.addEventListener("click", () => nav.openGamePage(btn.dataset.sidebarGame));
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
        if (state.mainTab === "library" && state.libraryView === "lists") nav.renderListsView();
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
        nav.renderLibraryHomeView();
      }
      saveSidebarLayoutPatch({ groupGames: { groupKey: pGroup, gameIds: nextIds } });
    });
  });
}
