/* Monolith Emulators and Manage Library tabs */
import { state, els, nav, uiIcon } from "./state.js";
import { apiPost, escapeHtml, showToast, getGameById, renderCoverInner, wireCoverImages, loadLibrary } from "./api.js";

// ==================== EMULADORES TAB ====================
// What the emulator needs besides itself (PS1/PS2 BIOS, Switch keys and
// firmware, PS3 firmware). The server works out where each emulator looks.
function renderBiosStatus(c) {
  const b = c.bios;
  const ok = b.status === "ok";
  const folderLabel = b.kind === "BIOS" ? "Pasta da BIOS" : "Pasta";
  return `
    <div class="emu-bios ${ok ? "is-ok" : "is-missing"}" title="${escapeHtml(b.detail || "")}">
      <div class="emu-bios-line">
        <span class="emu-bios-kind">${escapeHtml(b.kind)}</span>
        <span class="emu-bios-summary">${escapeHtml(b.summary)}</span>
      </div>
      ${ok ? "" : `<p class="emu-bios-detail">${escapeHtml(b.detail || "")}</p>`}
      <div class="emu-bios-actions">
        ${b.fix ? `<button class="btn btn-secondary" data-bios-fix="${c.id}">${uiIcon("import", "ui-icon-sm")} ${escapeHtml(b.fix.label)}</button>` : ""}
        <button class="btn btn-ghost" data-bios-open="${c.id}">${uiIcon("folder", "ui-icon-sm")} ${folderLabel}</button>
      </div>
    </div>
  `;
}

function wireBiosActions() {
  els.mainCanvas.querySelectorAll("[data-bios-open]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      try {
        await apiPost("/api/emulator/bios-open", { consoleId: btn.dataset.biosOpen });
      } catch (err) {
        showToast(err.message, "error");
      }
    });
  });
  els.mainCanvas.querySelectorAll("[data-bios-fix]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      btn.textContent = "Copiando...";
      try {
        const res = await apiPost("/api/emulator/bios-fix", { consoleId: btn.dataset.biosFix });
        if (res.library) state.library = res.library;
        showToast(res.message || "Arquivos copiados.", "success");
        renderEmulatorsView();
      } catch (err) {
        showToast(err.message, "error");
        renderEmulatorsView();
      }
    });
  });
}

export function renderEmulatorsView() {
  const consoles = state.library.consoles || [];
  els.mainCanvas.innerHTML = `
    <div class="canvas-page">
      <div class="page-header">
        <div>
          <h1 class="page-title">Emuladores</h1>
          <p class="page-subtitle">Abra qualquer emulador manualmente para configurar controles, gráficos, BIOS ou fazer backup dos saves.</p>
        </div>
        <button id="emu-backup-all-btn" class="btn btn-secondary">${uiIcon("save")} Backup geral de saves</button>
      </div>

      <div class="emulators-grid">
        ${consoles
          .map((c) => {
            const g1 = c.gradient?.[0] || c.accent;
            const pending = c.needsEmulator;
            return `
              <article class="emu-card ${pending ? "is-pending" : ""}" style="--c-accent:${g1};">
                <div class="emu-card-head">
                  <div class="emu-banner-left">
                    <div class="emu-console-name"><span class="emu-console-dot" aria-hidden="true"></span>${escapeHtml(c.name)}</div>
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
                  ${c.bios ? renderBiosStatus(c) : ""}
                  <div class="emu-exts">
                    ${c.extensions
                      .slice(0, 6)
                      .map((ext) => `<span class="ext-tag">${escapeHtml(ext.replace(".", ""))}</span>`)
                      .join("")}
                  </div>
                  <div class="emu-actions">
                    ${
                      pending
                        ? `<button class="btn btn-warning" data-integrate-emu="${c.id}">${uiIcon("package")} Integrar emulador</button>`
                        : `<button class="btn btn-secondary emu-open-btn" data-launch-emu="${c.id}">
                             ${uiIcon("play", "ui-icon-sm")} Abrir ${escapeHtml(c.emulatorName)}
                           </button>`
                    }
                    <div class="emu-secondary-row">
                      <button class="btn btn-ghost" data-open-console-folder="${c.id}">${uiIcon("folder")} Pasta</button>
                      <button class="btn btn-ghost" data-open-emu-dir="${c.id}">${uiIcon("folder-open")} Emulador</button>
                      ${!pending ? `<button class="btn btn-ghost" data-integrate-emu="${c.id}">${uiIcon("settings")} Trocar</button>` : ""}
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

  nav.wireCommonActions(els.mainCanvas);
  wireBiosActions();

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
        backupAllBtn.innerHTML = `${uiIcon("save")} Backup geral de saves`;
      }
    });
  }
}

// ==================== GERENCIAR TAB (WIREFRAME LAYOUT) ====================
export function renderManageView() {
  const consoles = state.library.consoles || [];
  const libRoot = state.library.libraryRoot || "";

  els.mainCanvas.innerHTML = `
    <div class="canvas-page">
      <div class="page-header">
        <div>
          <h1 class="page-title">Gerenciar biblioteca</h1>
          <p class="page-subtitle">Adicione ou remova jogos em cada console, altere arquivos dos emuladores ou crie novos consoles.</p>
        </div>

        <div class="mgr-header-controls">
          <button id="mgr-change-root-btn" class="mgr-root-btn" title="Pasta raiz: ${escapeHtml(libRoot)} (clique para alterar)">
            <span>${uiIcon("folder")}</span>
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
            const cGames = state.library.games.filter((g) => g.consoleId === c.id);
            const pending = c.needsEmulator;

            return `
              <section class="mgr-console-row" style="--c-accent:${g1};">
                <div class="mgr-row-head">
                  <div class="mgr-row-title-wrap">
                    <span class="mgr-row-dot"></span>
                    <h2 class="mgr-row-title">${escapeHtml(c.name)}</h2>
                    <span class="mgr-row-count">${cGames.length} ${cGames.length === 1 ? "jogo" : "jogos"}</span>
                  </div>
                  <div class="mgr-row-head-actions">
                    <button class="mgr-head-btn" data-open-console-folder="${c.id}">${uiIcon("folder", "ui-icon-sm")} Pasta de jogos</button>
                    <button class="mgr-head-btn danger" data-mgr-remove-console="${c.id}">Remover console</button>
                  </div>
                </div>

                <div class="mgr-row-body">
                  <div class="mgr-emu-box">
                    <div class="mgr-emu-tile">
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
                        ${uiIcon("folder-open", "ui-icon-xs")} Abrir pasta do emulador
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
                          ${uiIcon("folder", "ui-icon-xs")} Pasta
                        </button>
                      </div>

                      ${cGames
                        .map(
                          (g) => `
                            <article class="mgr-game-tile ${g.completed ? "is-completed" : ""}">
                              <div class="mgr-game-cover" data-console="${escapeHtml(g.consoleShortName)}" data-open-game="${g.id}" title="Abrir página de ${escapeHtml(g.title)}">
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
            Criar emulador
          </span>
          <span class="mgr-create-emu-sub">Adicione um novo console pronto ou personalizado com pasta Jogos automática</span>
        </button>
      </div>
    </div>
  `;

  wireCoverImages(els.mainCanvas);
  nav.wireCommonActions(els.mainCanvas);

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
  if (createBtn) createBtn.addEventListener("click", () => nav.openCreateConsoleModal());
}

export async function quickAddGames(consoleId, mode = "files") {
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
    nav.renderAll();
  } catch (err) {
    showToast(`Erro ao adicionar jogo: ${err.message}`, "error");
  }
}

export async function removeGameFromDisk(gameId) {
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
    nav.renderAll();
  } catch (err) {
    showToast(err.message, "error");
  }
}

export async function removeConsoleFromLibrary(consoleId) {
  const c = state.library?.consoles.find((x) => x.id === consoleId);
  if (!c) return;
  if (!confirm(`Remover "${c.name}" da lista do Monolith?\n\nSeus arquivos de jogos e emulador no disco NÃO serão apagados.`)) return;
  try {
    const res = await apiPost("/api/console/delete", { consoleId });
    if (res.library) state.library = res.library;
    showToast(res.message || `"${c.name}" removido.`);
    nav.renderAll();
  } catch (err) {
    showToast(err.message, "error");
  }
}
