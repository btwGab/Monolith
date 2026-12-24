/* Native Web Gamepad API spatial navigation for Monolith (0% CPU when disconnected) */
(() => {
  const FOCUS_SELECTOR = [
    ".main-tab",
    "#appearance-btn",
    ".sidebar-nav-btn",
    ".sidebar-game-row",
    ".game-card",
    "#gp-play-btn",
    ".gp-fs-check",
    "#gp-lists-btn",
    "#gp-hof-btn",
    "#gp-edit-btn",
    ".shots-toolbar .btn",
    ".hero-poster",
    ".home-hero .btn",
    ".stats-hero-actions .btn",
    ".stats-subtab",
    ".activity-bar-col",
    ".top-game-row",
    ".session-diary-row",
    ".hof-card",
    ".empty8",
    ".day16",
    ".ped16",
    ".map-enter16",
    ".scenery16",
    ".stage-m .btn",
    ".day-m",
    ".tv-c[data-open-game]",
    ".set-c",
    ".day-c",
    ".week-c button",
    ".back-c",
    ".zap-c",
    ".mgr-game-cover",
    ".gp-drawer.open .btn",
    ".gp-drawer.open .pill-toggle",
    ".filter-pill",
    ".list-tab-card",
    ".emu-actions .btn",
    ".emu-bios-actions .btn",
    ".mgr-add-main-btn",
    ".mgr-emu-btn",
    ".mgr-create-emu-banner",
    ".list-picker-row",
    ".preset-pick-btn",
    ".theme-card",
    ".modal-card .seg-btn",
    ".modal-card .appearance-check-row",
    ".emu-candidate-row",
    ".shot-thumb",
    ".modal-card:not(.hidden) .btn",
  ].join(", ");

  let rafId = null;
  let connectedCount = 0;
  let currentFocus = null;
  const prevButtons = new Map();
  let lastMoveTime = 0;
  let activeDir = null;
  let dirHoldStart = 0;

  const hud = document.getElementById("gamepad-hud");
  const hudLabel = document.getElementById("gamepad-hud-name");

  function clearFocusRing() {
    if (currentFocus) {
      currentFocus.classList.remove("gp-focus");
      currentFocus = null;
    }
  }

  // Hide controller ring whenever mouse moves
  window.addEventListener("mousemove", clearFocusRing, { passive: true });

  function isVisible(el) {
    if (!el || !el.isConnected || el.disabled) return false;
    if (el.closest(".hidden")) return false;
    const rect = el.getBoundingClientRect();
    if (rect.width < 4 || rect.height < 4) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== "hidden" && cs.opacity !== "0";
  }

  function getActiveScopeRoot() {
    // If lightbox or any modal is open, restrict focus strictly inside it
    const lightbox = document.getElementById("shot-lightbox");
    if (lightbox && !lightbox.classList.contains("hidden")) return lightbox;
    const modals = Array.from(document.querySelectorAll(".modal-backdrop:not(.hidden)"));
    if (modals.length > 0) return modals[modals.length - 1];
    const drawer = document.querySelector(".gp-drawer.open");
    if (drawer) return drawer;
    return document.body; // top bar included
  }

  function getFocusableList() {
    const root = getActiveScopeRoot();
    return Array.from(root.querySelectorAll(FOCUS_SELECTOR)).filter(isVisible);
  }

  function setFocus(el) {
    if (!el || !isVisible(el)) return;
    if (currentFocus && currentFocus !== el) {
      currentFocus.classList.remove("gp-focus");
    }
    currentFocus = el;
    el.classList.add("gp-focus");
    el.dispatchEvent(new CustomEvent("monolith:focus", { bubbles: true }));
    el.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
  }

  function ensureInitialFocus() {
    if (currentFocus && isVisible(currentFocus) && getActiveScopeRoot().contains(currentFocus)) {
      return currentFocus;
    }
    const root = getActiveScopeRoot();
    // The console themes say where to start: the item already chosen or the main button
    const chosen = root.querySelector(".is-picked8, .pad-first");
    if (chosen && chosen.matches(FOCUS_SELECTOR) && isVisible(chosen)) {
      setFocus(chosen);
      return chosen;
    }
    const playBtn = root.querySelector("#gp-play-btn");
    if (playBtn && isVisible(playBtn)) {
      setFocus(playBtn);
      return playBtn;
    }
    const list = getFocusableList();
    const first = list.find((el) => !el.closest(".topbar")) || list[0];
    if (!first) return null;
    setFocus(first);
    return first;
  }

  const areaOf = (el) => el.closest(".modal-card, .gp-drawer, .topbar, .sidebar, .main-canvas");

  /** A screen may use the controls itself (the 16-bit map). Returns true when it did. */
  function takenByScreen(action) {
    document.dispatchEvent(new CustomEvent("monolith:input"));
    if (window.MonolithBoot?.takesInput()) return true;
    return Boolean(window.MonolithPad.intercept?.(action));
  }

  function moveFocus(dir) {
    if (takenByScreen(dir)) return;
    const cur = ensureInitialFocus();
    if (!cur) return;
    const list = getFocusableList();
    if (list.length <= 1) return;

    // Stay in the same area (top bar, sidebar, page) while it has something that way.
    // Only then cross to another one, and only to an item that is already on screen.
    const from = cur.getBoundingClientRect();
    const area = areaOf(cur);
    const horizontal = dir === "left" || dir === "right";
    let best = null;
    let bestScore = Infinity;

    for (const cand of list) {
      if (cand === cur || cand.contains(cur) || cur.contains(cand)) continue;
      const to = cand.getBoundingClientRect();
      const gap = { right: to.left - from.right, left: from.left - to.right, down: to.top - from.bottom, up: from.top - to.bottom }[dir];
      if (gap < -6) continue;

      const candArea = areaOf(cand);
      const sameArea = candArea === area;
      if (sameArea) {
        // Left and right never change rows
        if (horizontal && (to.bottom < from.top + 4 || to.top > from.bottom - 4)) continue;
      } else {
        const topbarInvolved = Boolean(area?.matches(".topbar") || candArea?.matches(".topbar"));
        if (horizontal === topbarInvolved) continue;
        const box = candArea?.getBoundingClientRect();
        if (box && (to.top < box.top - 8 || to.bottom > box.bottom + 8)) continue;
      }

      const sideGap = Math.max(0, to.left - from.right, from.left - to.right);
      const offset = horizontal
        ? Math.abs(to.top + to.height / 2 - from.top - from.height / 2)
        : sideGap * 3 + Math.abs(to.left + to.width / 2 - from.left - from.width / 2) * 0.3;
      const score = gap + offset + (sameArea ? 0 : 100000);
      if (score < bestScore) {
        bestScore = score;
        best = cand;
      }
    }

    if (best) {
      setFocus(best);
      window.MonolithAudio?.play("move");
    }
  }

  // The console themes drive the same navigation from the keyboard (js/arrow-keys.js)
  window.MonolithPad = {
    intercept: null,
    takes: takenByScreen,
    move: moveFocus,
    focus: setFocus,
    focusFirst: ensureInitialFocus,
    blur: clearFocusRing,
    current: () => (currentFocus && isVisible(currentFocus) ? currentFocus : null),
  };

  function toggleAppFullscreen() {
    if (typeof window.__monolithToggleAppFullscreen === "function") {
      window.__monolithToggleAppFullscreen();
    } else if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }

  function switchMainTab(delta) {
    const tabs = Array.from(document.querySelectorAll(".main-tab"));
    if (!tabs.length) return;
    const idx = Math.max(0, tabs.findIndex((t) => t.classList.contains("active")));
    const next = tabs[(idx + delta + tabs.length) % tabs.length];
    if (next) {
      clearFocusRing();
      next.click();
      setTimeout(ensureInitialFocus, 60);
    }
  }

  function handleBack() {
    const lightbox = document.getElementById("shot-lightbox");
    if (lightbox && !lightbox.classList.contains("hidden")) {
      document.getElementById("shot-lightbox-close")?.click();
      clearFocusRing();
      return;
    }
    const openModals = Array.from(document.querySelectorAll(".modal-backdrop:not(.hidden)"));
    if (openModals.length > 0) {
      openModals[openModals.length - 1].querySelector(".modal-close")?.click();
      clearFocusRing();
      return;
    }
    // Close the game page's "Editar" drawer
    if (document.querySelector(".gp-drawer.open")) {
      window.__monolithCloseGameDrawer?.();
      clearFocusRing();
      setTimeout(ensureInitialFocus, 60);
      return;
    }
    // Go back from Game Page / Lists to Library Home
    const homeBtn = document.getElementById("sidebar-home-btn");
    if (homeBtn && !homeBtn.classList.contains("active")) {
      homeBtn.click();
      setTimeout(ensureInitialFocus, 60);
    }
  }

  function handleButtonDown(btnIdx) {
    if (takenByScreen(btnIdx === 0 ? "ok" : "button")) return;
    // Lightbox left/right shortcut via LB/RB
    const lightbox = document.getElementById("shot-lightbox");
    const inLightbox = lightbox && !lightbox.classList.contains("hidden");

    if (btnIdx === 0) {
      // A / Cross -> Activate focused element
      const el = ensureInitialFocus();
      if (el) {
        window.MonolithAudio?.play("select");
        el.click();
      }
    } else if (btnIdx === 1) {
      // B / Circle -> Back / Close
      window.MonolithAudio?.play("back");
      handleBack();
    } else if (btnIdx === 2) {
      // X / Square -> Instant Play on Game Page
      const playBtn = document.getElementById("gp-play-btn");
      if (playBtn && isVisible(playBtn)) playBtn.click();
    } else if (btnIdx === 3) {
      // Y / Triangle -> Toggle App Fullscreen (F11 mode)
      window.MonolithAudio?.play("toggle");
      toggleAppFullscreen();
    } else if (btnIdx === 4) {
      // LB
      window.MonolithAudio?.play("tab");
      if (inLightbox) document.getElementById("shot-lightbox-prev")?.click();
      else switchMainTab(-1);
    } else if (btnIdx === 5) {
      // RB
      window.MonolithAudio?.play("tab");
      if (inLightbox) document.getElementById("shot-lightbox-next")?.click();
      else switchMainTab(1);
    } else if (btnIdx === 8) {
      // Select / View -> Library Home
      window.MonolithAudio?.play("back");
      document.getElementById("sidebar-home-btn")?.click();
      setTimeout(ensureInitialFocus, 60);
    } else if (btnIdx === 9) {
      // Start / Menu -> Focus Play button
      const playBtn = document.getElementById("gp-play-btn");
      if (playBtn && isVisible(playBtn)) {
        window.MonolithAudio?.play("move");
        setFocus(playBtn);
      }
    }
  }

  function getPressedDirection(gp) {
    if (gp.buttons[12]?.pressed) return "up";
    if (gp.buttons[13]?.pressed) return "down";
    if (gp.buttons[14]?.pressed) return "left";
    if (gp.buttons[15]?.pressed) return "right";
    const ax = gp.axes[0] || 0;
    const ay = gp.axes[1] || 0;
    if (Math.abs(ax) > 0.55 || Math.abs(ay) > 0.55) {
      return Math.abs(ax) > Math.abs(ay) ? (ax > 0 ? "right" : "left") : ay > 0 ? "down" : "up";
    }
    return null;
  }

  function pollLoop(now) {
    const pads = navigator.getGamepads ? Array.from(navigator.getGamepads()).filter(Boolean) : [];
    if (pads.length === 0) {
      stopPolling();
      return;
    }

    const gp = pads[0];

    // Right stick smooth scroll on main canvas
    const ry = gp.axes[3] || 0;
    if (Math.abs(ry) > 0.28) {
      const canvas = document.getElementById("main-canvas");
      if (canvas) canvas.scrollTop += ry * 14;
    }

    // Directional navigation with repeat delay
    const dir = getPressedDirection(gp);
    if (dir) {
      const lightbox = document.getElementById("shot-lightbox");
      const inLightbox = lightbox && !lightbox.classList.contains("hidden");
      if (dir !== activeDir) {
        activeDir = dir;
        dirHoldStart = now;
        lastMoveTime = now;
        if (inLightbox && dir === "left") document.getElementById("shot-lightbox-prev")?.click();
        else if (inLightbox && dir === "right") document.getElementById("shot-lightbox-next")?.click();
        else moveFocus(dir);
      } else if (now - dirHoldStart > 280 && now - lastMoveTime > 115) {
        lastMoveTime = now;
        if (inLightbox && dir === "left") document.getElementById("shot-lightbox-prev")?.click();
        else if (inLightbox && dir === "right") document.getElementById("shot-lightbox-next")?.click();
        else moveFocus(dir);
      }
    } else {
      activeDir = null;
    }

    // Edge-triggered button presses
    const prev = prevButtons.get(gp.index) || [];
    const next = [];
    for (let i = 0; i < gp.buttons.length; i++) {
      const down = Boolean(gp.buttons[i]?.pressed);
      next[i] = down;
      if (down && !prev[i] && (i < 12)) {
        handleButtonDown(i);
      }
    }
    prevButtons.set(gp.index, next);

    rafId = requestAnimationFrame(pollLoop);
  }

  function updateHud(name = "") {
    if (!hud) return;
    if (connectedCount > 0) {
      hud.classList.remove("hidden");
      if (hudLabel && name) {
        hudLabel.textContent = name.replace(/\s*\([^)]*\)/g, "").trim().slice(0, 28) || "Controle conectado";
      }
    } else {
      hud.classList.add("hidden");
      clearFocusRing();
    }
  }

  function startPolling(name) {
    updateHud(name);
    if (!rafId) rafId = requestAnimationFrame(pollLoop);
  }

  function stopPolling() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    connectedCount = 0;
    updateHud();
  }

  window.addEventListener("gamepadconnected", (e) => {
    connectedCount++;
    startPolling(e.gamepad?.id || "Controle conectado");
  });

  window.addEventListener("gamepaddisconnected", (e) => {
    prevButtons.delete(e.gamepad?.index);
    const pads = navigator.getGamepads ? Array.from(navigator.getGamepads()).filter(Boolean) : [];
    connectedCount = pads.length;
    if (connectedCount === 0) stopPolling();
    else updateHud(pads[0]?.id || "Controle conectado");
  });

  // Check if a controller was already plugged in before page loaded
  setTimeout(() => {
    const pads = navigator.getGamepads ? Array.from(navigator.getGamepads()).filter(Boolean) : [];
    if (pads.length > 0) {
      connectedCount = pads.length;
      startPolling(pads[0].id || "Controle conectado");
    }
  }, 500);
})();
