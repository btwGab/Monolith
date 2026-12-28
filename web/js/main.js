/* Monolith Frontend Entrypoint — navigation, shared wiring, 3D tilt, global shortcuts, and bootstrap */
import { state, els, nav } from "./state.js";
import {
  apiPost, showToast, getGameById, getLists, updateDynamicAccent,
  loadLibrary, launchEmulator, openFolder, openEmulatorFolder, toggleGameInList, setFullscreenSetting,
} from "./api.js";
import { renderSidebar } from "./sidebar.js";
import { renderLibraryHomeView, renderListsView } from "./home.js";
import { renderGamePage, loadGameScreenshots, closeShotLightbox, closeGameDrawer } from "./game-page.js";
import { renderEmulatorsView, renderManageView } from "./emulators-manage.js";
import { pickRandomGame, renderHallOfFameView, renderStatsView, openHofModal, closeHofModal } from "./stats.js";
import { initTheme16 } from "./theme-16bit.js";
import { initTheme8 } from "./theme-8bit.js";
import { initThemeTv } from "./theme-canais.js";
import { initThemeMonolith } from "./theme-monolith.js";
import { initUpdateNotice } from "./update.js";
import {
  openListPickerModal, closeListPickerModal, renderListPickerItems,
  openListEditorModal, closeListEditorModal,
  openIntegrateEmulatorModal, closeIntegrateEmulatorModal,
  openCreateConsoleModal, closeCreateConsoleModal,
  closeAppearanceModal,
} from "./modals.js";

// ==================== NAVIGATION ====================
/** Changes the page. A theme may cover the screen first and call change() while it is covered. */
function goTo(change) {
  if (nav.transition) nav.transition(change);
  else change();
}

function openMainTab(tab) {
  const change = () => {
    state.mainTab = tab;
    if (tab !== "library") updateDynamicAccent("#e5e7eb");
    renderAll();
    els.mainCanvas.scrollTo({ top: 0 });
  };
  if (state.mainTab === tab) return change();
  window.MonolithAudio?.play("tab");
  goTo(change);
}

function openLibraryView(view, accent = "#e5e7eb") {
  window.MonolithAudio?.play("tab");
  const change = () => {
    state.mainTab = "library";
    state.libraryView = view;
    state.selectedGameId = null;
    updateDynamicAccent(accent);
    renderAll();
    els.mainCanvas.scrollTo({ top: 0 });
  };
  if (state.mainTab === "library" && state.libraryView === view) change();
  else goTo(change);
}

const openLibraryHome = () => openLibraryView("home");
const openLibraryHof = () => openLibraryView("hof", "#f59e0b");

function openLibraryLists(listId = null) {
  if (listId) state.activeListId = listId;
  openLibraryView("lists");
}

function openGamePage(gameId) {
  const game = getGameById(gameId);
  if (!game) return;
  const change = () => {
    const fromOtherTab = state.mainTab !== "library";
    state.mainTab = "library";
    state.libraryView = "game";
    state.selectedGameId = gameId;
    updateDynamicAccent(game.accent);

    // Update topbar & sidebar active states without jumping sidebar scroll!
    syncChromeState();
    if (fromOtherTab) renderSidebar();
    els.sidebarTree.querySelectorAll(".sidebar-game-row").forEach((row) => {
      row.classList.toggle("active", row.dataset.sidebarGame === gameId);
    });
    renderGamePage(getGameById(gameId) || game);
    els.mainCanvas.scrollTo({ top: 0 });
  };
  if (state.mainTab === "library" && state.libraryView === "game" && state.selectedGameId === gameId) return change();
  window.MonolithAudio?.play("select");
  goTo(change);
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
  els.sidebarHofBtn?.classList.toggle("active", state.mainTab === "library" && state.libraryView === "hof");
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
    if (state.libraryView === "map" && nav.renderMap) {
      nav.renderMap(); // only the 16-bit theme has a map
      return;
    }
    if (state.libraryView === "hof") {
      renderHallOfFameView();
      return;
    }
    renderLibraryHomeView();
  } else if (state.mainTab === "emulators") {
    renderEmulatorsView();
  } else if (state.mainTab === "stats") {
    renderStatsView();
  } else if (state.mainTab === "manage") {
    renderManageView();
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

  wire3DTilt(root);
}

// ==================== 3D COLLECTOR COVER TILT & HOLOGRAPHIC GLARE ====================
function wire3DTilt(root) {
  if (!root) return;
  root.querySelectorAll("[data-tilt-3d]").forEach((card) => {
    if (card.dataset.tiltWired) return;
    card.dataset.tiltWired = "1";
    const maxDeg = Number(card.dataset.tilt3d) || 12;

    card.addEventListener("mousemove", (e) => {
      if (document.body.dataset.cover3d === "off") return;
      const rect = card.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const px = (e.clientX - rect.left) / rect.width;
      const py = (e.clientY - rect.top) / rect.height;
      const rotY = (px - 0.5) * 2 * maxDeg;
      const rotX = (0.5 - py) * 2 * maxDeg;
      card.classList.add("tilting");
      card.style.setProperty("--mx", `${(px * 100).toFixed(1)}%`);
      card.style.setProperty("--my", `${(py * 100).toFixed(1)}%`);
      card.style.transform = `rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg) scale3d(1.03, 1.03, 1.03)`;
    });

    card.addEventListener("mouseleave", () => {
      card.classList.remove("tilting");
      card.style.transform = "";
    });
  });
}

// Register shared navigation & modal hooks for sub-modules
Object.assign(nav, {
  openMainTab,
  openLibraryHome,
  openLibraryLists,
  openLibraryHof,
  openLibraryView,
  openGamePage,
  renderAll,
  renderSidebar,
  renderMainCanvas,
  renderLibraryHomeView,
  renderListsView,
  wireCommonActions,
  openHofModal,
  openListPickerModal,
  renderListPickerItems,
  openListEditorModal,
  openIntegrateEmulatorModal,
  openCreateConsoleModal,
});

// ==================== GLOBAL EVENTS & LIVE PLAYTIME SYNC ====================
els.brandBtn.addEventListener("click", openLibraryHome);

els.mainTabs.forEach((btn) => {
  btn.addEventListener("click", () => openMainTab(btn.dataset.tab));
});

els.sidebarHomeBtn.addEventListener("click", openLibraryHome);
els.sidebarListsBtn.addEventListener("click", () => openLibraryLists());
els.sidebarHofBtn?.addEventListener("click", openLibraryHof);
document.getElementById("sidebar-random-btn")?.addEventListener("click", () => pickRandomGame(true));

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

function toggleAppFullscreen() {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen?.().catch(() => {});
  } else {
    document.exitFullscreen?.().catch(() => {});
  }
}
window.__monolithToggleAppFullscreen = toggleAppFullscreen;
window.__monolithCloseGameDrawer = closeGameDrawer;

els.fullscreenToggle.addEventListener("change", () => setFullscreenSetting(els.fullscreenToggle.checked));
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
    } else if (!els.hofModal.classList.contains("hidden")) {
      closeHofModal();
    } else if (!els.appearanceModal.classList.contains("hidden")) {
      closeAppearanceModal();
    } else if (state.openColorPopoverShelf) {
      state.openColorPopoverShelf = null;
      if (state.mainTab === "library" && state.libraryView === "home") renderLibraryHomeView();
    } else if (!els.createConsoleModal.classList.contains("hidden")) closeCreateConsoleModal();
    else if (!els.emuIntegrateModal.classList.contains("hidden")) closeIntegrateEmulatorModal();
    else if (!els.listEditorModal.classList.contains("hidden")) closeListEditorModal();
    else if (!els.listPickerModal.classList.contains("hidden")) closeListPickerModal();
    else if (closeGameDrawer()) window.MonolithAudio?.play("back");
  } else if (!els.shotLightbox.classList.contains("hidden")) {
    if (e.key === "ArrowLeft") els.shotLightboxPrev.click();
    if (e.key === "ArrowRight") els.shotLightboxNext.click();
  } else if (e.key === "/" && document.activeElement.tagName !== "INPUT") {
    e.preventDefault();
    if (state.mainTab !== "library") {
      state.mainTab = "library"; // at once, so the field exists to be focused
      renderAll();
    }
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

initTheme16();
initTheme8();
initThemeTv();
initThemeMonolith(); // last: it leaves alone the hooks another theme has just set
loadLibrary(false);
initUpdateNotice();
