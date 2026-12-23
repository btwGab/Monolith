/* Monolith Game Page: hero, synopsis/notes/rating, covers, screenshots lightbox, and saves backups */
import { state, els, nav, uiIcon, renderListIcon } from "./state.js";
import {
  apiPost, escapeHtml, showToast, formatPlaytime, formatRelativeTime, formatDateTime,
  getCoverUrl, getGameById, getGameLists, launchGame, launchEmulator, openFolder, openEmulatorFolder,
  setFullscreenSetting, renderCoverInner, wireCoverImages,
} from "./api.js";

// ==================== "EDITAR" DRAWER ====================
export function setGameDrawerOpen(open) {
  const drawer = document.getElementById("gp-drawer");
  const scrim = document.getElementById("gp-drawer-scrim");
  if (!drawer) return false;
  const wasOpen = drawer.classList.contains("open");
  drawer.classList.toggle("open", open);
  scrim?.classList.toggle("open", open);
  drawer.setAttribute("aria-hidden", String(!open));
  document.getElementById("gp-edit-btn")?.setAttribute("aria-expanded", String(open));
  if (open && !wasOpen) drawer.querySelector(".gp-drawer-body")?.scrollTo(0, 0);
  return wasOpen !== open;
}

/** Closes the drawer if it is open. Returns true when something was closed (used by Esc). */
export function closeGameDrawer() {
  return setGameDrawerOpen(false);
}

// ==================== FULL GAME PAGE ====================
export function renderGamePage(game) {
  const g1 = game.gradient?.[0] || game.accent || "#9ca0ab";
  const g2 = game.gradient?.[1] || "#1c1e24";
  const gameLists = getGameLists(game);
  const pt = formatPlaytime(game.playtimeSeconds);
  const isRunning = game.isRunning || state.runningGameIds.has(game.id);

  // Keep the "Editar" drawer open when this same game page re-renders itself (cover, rating, rename...)
  const prevDrawer = document.getElementById("gp-drawer");
  const drawerOpen = Boolean(prevDrawer?.classList.contains("open") && prevDrawer.dataset.gameId === game.id);
  const genres = (game.genres || []).join(", ");
  const consoleBios = (state.library.consoles || []).find((c) => c.id === game.consoleId)?.bios;
  const biosWarning = consoleBios && consoleBios.status !== "ok" ? consoleBios : null;

  els.mainCanvas.innerHTML = `
    <div class="game-page" style="--console-accent:${g1};">
      <!-- Cinematic hero: blurred cover (or custom banner) + mirrored poster -->
      <section class="gp-hero">
        <div class="gp-hero-bg ${game.bannerUrl ? "custom-banner" : ""}" id="gp-hero-bg" style="${
          game.bannerUrl
            ? `background-image: url('${escapeHtml(game.bannerUrl)}');`
            : `background: radial-gradient(circle at 75% 30%, ${g1}, ${g2} 55%, #0c0c0e 100%);`
        }"></div>
        <div class="gp-hero-glow"></div>
        <div class="gp-hero-inner">
          <div class="tilt-3d-stage gp-cover-stage">
            <div class="gp-cover-frame tilt-3d-card" data-tilt-3d="16">
              ${renderCoverInner(game, { showTopBadge: false })}
              <div class="tilt-3d-glare" aria-hidden="true"></div>
            </div>
          </div>
          <div class="gp-hero-info">
            <div class="gp-kicker">
              <span class="gp-tag"><span class="gp-tag-dot" style="background:${g1};"></span>${escapeHtml(game.consoleName)}</span>
              ${game.releaseYear ? `<span class="gp-tag">${escapeHtml(game.releaseYear)}</span>` : ""}
              ${genres ? `<span class="gp-tag">${escapeHtml(genres)}</span>` : ""}
              ${game.needsEmulator ? `<span class="gp-tag gp-tag-warn">${uiIcon("alert", "ui-icon-xs")} Emulador pendente</span>` : ""}
              ${biosWarning ? `<span class="gp-tag gp-tag-warn" title="${escapeHtml(biosWarning.detail || "")}">${uiIcon("alert", "ui-icon-xs")} ${escapeHtml(biosWarning.summary)}</span>` : ""}
              ${isRunning ? `<span class="gp-tag gp-tag-live"><span class="gp-tag-dot"></span>Em execução</span>` : ""}
            </div>
            <div class="gp-title-row" id="gp-title-wrap">
              <h1 class="gp-title">${escapeHtml(game.title)}</h1>
            </div>
            ${
              gameLists.length > 0
                ? `<div class="gp-list-pills">
                    ${gameLists
                      .map(
                        (l) =>
                          `<span class="list-tag-pill"><span class="list-icon-badge" style="color:${l.color};">${renderListIcon(l.icon, "ui-icon-xs")}</span> ${escapeHtml(l.name)}</span>`
                      )
                      .join("")}
                   </div>`
                : ""
            }

            <div class="gp-action-bar">
              ${
                game.needsEmulator
                  ? `<button class="btn btn-warning btn-play-lg" data-integrate-emu="${game.consoleId}">
                       ${uiIcon("package", "ui-icon-md")} Integrar emulador
                     </button>`
                  : `<button class="btn btn-play btn-play-lg ${isRunning ? "running" : ""}" id="gp-play-btn">
                       ${
                         isRunning
                           ? `● Jogando`
                           : `<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5Z"></path></svg> Jogar`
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
                       <span>Tela cheia</span>
                     </label>`
                  : ""
              }
              <button class="btn btn-secondary" id="gp-lists-btn">
                ${uiIcon(gameLists.length > 0 ? "check" : "folder", "ui-icon-sm")} ${gameLists.length > 0 ? `Listas (${gameLists.length})` : "Listas"}
              </button>
              <button class="btn btn-secondary btn-hof ${game.completed ? "completed" : ""}" id="gp-hof-btn" title="Registrar zeramento e exibir no Hall da Fama">
                ${uiIcon(game.completed ? "trophy-filled" : "trophy", game.completed ? "ui-icon-gold" : "ui-icon-sm")} ${game.completed ? `Zerado${game.completions > 1 ? ` (${game.completions}x)` : ""}` : "Marcar zerado"}
              </button>
              <div class="star-rating" id="gp-star-rating" title="Avalie este jogo (1 a 5 estrelas)">
                ${[1, 2, 3, 4, 5]
                  .map(
                    (n) =>
                      `<button type="button" class="star-btn ${(game.rating || 0) >= n ? "filled" : ""}" data-rate="${n}" aria-label="${n} estrelas">${uiIcon((game.rating || 0) >= n ? "star-filled" : "star")}</button>`
                  )
                  .join("")}
              </div>
              <button class="btn btn-secondary gp-edit-btn" id="gp-edit-btn" title="Capa, arquivo, emulador, título e saves" aria-controls="gp-drawer" aria-expanded="${drawerOpen}">
                ${uiIcon("edit", "ui-icon-sm")} Editar
              </button>
            </div>

            <div class="gp-stats-row">
              <div class="gp-stat">
                <span class="gp-stat-label">Tempo jogado</span>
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
            </div>
          </div>
        </div>
      </section>

      <!-- Reading area: what the game is, my notes, my prints -->
      <section class="gp-body">
        <div class="gp-sect">
          <div class="gp-sect-head">
            <h3 class="gp-sect-title">Sobre o jogo</h3>
            <button type="button" class="gp-link-btn" id="gp-refresh-info-btn" title="Buscar sinopse novamente">Atualizar</button>
          </div>
          <div id="gp-synopsis-box">
            ${
              game.synopsis
                ? `<p class="gp-synopsis-text" id="gp-synopsis-text" title="Clique para expandir">${escapeHtml(game.synopsis)}</p>
                   ${game.wikiUrl ? `<a class="gp-wiki-link" href="${escapeHtml(game.wikiUrl)}" target="_blank" rel="noopener">Ler na Wikipédia ↗</a>` : ""}`
                : `<p class="gp-synopsis-text gp-synopsis-empty">${
                    game.metaFetched ? "Sinopse não encontrada automaticamente." : "Buscando sinopse, ano e gênero..."
                  }</p>`
            }
          </div>
        </div>

        <div class="gp-sect">
          <div class="gp-sect-head">
            <h3 class="gp-sect-title">Minhas anotações</h3>
            <span id="gp-notes-status" class="gp-sect-hint">Salvo automaticamente</span>
          </div>
          <textarea id="gp-notes-area" class="gp-notes-area" placeholder="Onde parou, senhas, cheats, dicas de chefe ou metas para este jogo...">${escapeHtml(game.notes || "")}</textarea>
        </div>

        <div class="gp-sect gp-sect-full">
          <div class="gp-sect-head">
            <h3 class="gp-sect-title">Prints</h3>
            <span class="gp-sect-hint">Ctrl + V cola um print da área de transferência</span>
          </div>
          <div class="shots-toolbar">
            <button class="btn btn-ghost" id="gp-shot-pick-btn">${uiIcon("image", "ui-icon-sm")} Adicionar print</button>
            <button class="btn btn-ghost" id="gp-shot-import-btn">${uiIcon("import", "ui-icon-sm")} Importar do emulador</button>
            ${
              game.bannerUrl
                ? `<button class="btn btn-ghost danger" id="gp-clear-banner-btn">Remover banner personalizado</button>`
                : ""
            }
          </div>
          <div id="gp-shots-container" class="shots-empty">Carregando prints...</div>
        </div>
      </section>
    </div>

    <!-- "Editar" drawer: management tools live here, out of the reading flow -->
    <div class="gp-drawer-scrim ${drawerOpen ? "open" : ""}" id="gp-drawer-scrim"></div>
    <aside class="gp-drawer ${drawerOpen ? "open" : ""}" id="gp-drawer" data-game-id="${game.id}" aria-label="Editar jogo" aria-hidden="${!drawerOpen}">
      <div class="gp-drawer-head">
        <div class="gp-drawer-heading">
          <h3>Editar jogo</h3>
          <p>${escapeHtml(game.title)}</p>
        </div>
        <button type="button" class="icon-btn gp-drawer-close" id="gp-drawer-close" title="Fechar (Esc)">${uiIcon("close", "ui-icon-sm")}</button>
      </div>

      <div class="gp-drawer-body">
        <section class="gp-dsec">
          <h4>Capa</h4>
          <div class="cover-controls gp-dgrid">
            <button id="gp-cover-search-btn" class="btn btn-ghost">${uiIcon("search", "ui-icon-sm")} Buscar opções</button>
            <label class="btn btn-ghost">
              ${uiIcon("image", "ui-icon-sm")} Escolher do PC
              <input id="gp-cover-file" type="file" accept="image/png,image/jpeg,image/webp" hidden />
            </label>
          </div>
          <div class="cover-url-group">
            <input id="gp-cover-url" type="url" placeholder="Ou cole a URL de uma imagem..." />
            <button id="gp-cover-url-save" class="btn btn-neutral-strong">Salvar</button>
          </div>
          <div id="gp-cover-results" class="cover-search-results hidden"></div>
          <button id="gp-cover-reset-btn" class="btn btn-ghost danger gp-dbtn-wide">Remover capa</button>
        </section>

        <section class="gp-dsec">
          <div class="gp-dsec-head">
            <h4>Informações</h4>
            ${game.metaManual ? `<span class="gp-dsec-note">Editado por você</span>` : ""}
          </div>
          <div class="gp-meta-row">
            <label class="gp-field gp-field-year">
              <span>Ano</span>
              <input id="gp-meta-year" type="text" inputmode="numeric" maxlength="4" placeholder="1998" value="${escapeHtml(game.releaseYear || "")}" />
            </label>
            <label class="gp-field">
              <span>Gêneros</span>
              <input id="gp-meta-genres" type="text" maxlength="120" placeholder="Plataforma, Aventura" value="${escapeHtml((game.genres || []).join(", "))}" />
            </label>
          </div>
          <label class="gp-field">
            <span>Sinopse</span>
            <textarea id="gp-meta-synopsis" rows="6" maxlength="3000" placeholder="Escreva a sinopse ou busque de um artigo abaixo.">${escapeHtml(game.synopsis || "")}</textarea>
          </label>
          <button id="gp-meta-save" class="btn btn-neutral-strong gp-dbtn-wide">Salvar informações</button>
          <div class="gp-field">
            <span>Veio o artigo errado? Indique o certo</span>
            <div class="cover-url-group">
              <input id="gp-meta-article" type="text" placeholder="Link ou título do artigo na Wikipédia" />
              <button id="gp-meta-article-btn" class="btn btn-neutral-strong">Usar</button>
            </div>
          </div>
        </section>

        <section class="gp-dsec">
          <h4>Arquivo e emulador</h4>
          <div class="gp-info-rows">
            <div class="gp-info-row"><span class="gp-info-key">Arquivo</span><span class="gp-info-val">${escapeHtml(game.fileName)}</span></div>
            <div class="gp-info-row"><span class="gp-info-key">Formato</span><span class="gp-info-val">${escapeHtml(game.extension)}</span></div>
            <div class="gp-info-row"><span class="gp-info-key">Tamanho</span><span class="gp-info-val">${escapeHtml(game.sizeFormatted)}</span></div>
            <div class="gp-info-row"><span class="gp-info-key">Console</span><span class="gp-info-val">${escapeHtml(game.consoleName)}</span></div>
            <div class="gp-info-row"><span class="gp-info-key">Emulador</span><span class="gp-info-val">${escapeHtml(game.emulatorName)}</span></div>
          </div>
          <div class="gp-quick-actions gp-dgrid">
            <button class="btn btn-ghost" id="gp-open-folder">${uiIcon("folder", "ui-icon-sm")} Abrir pasta</button>
            <button class="btn btn-ghost" id="gp-open-emu">${uiIcon("joystick", "ui-icon-sm")} Abrir emulador</button>
            <button class="btn btn-ghost" data-integrate-emu="${game.consoleId}">${uiIcon("settings", "ui-icon-sm")} Trocar emulador</button>
            <button class="btn btn-ghost" id="gp-rename-btn" title="Renomear título exibido">${uiIcon("edit", "ui-icon-sm")} Renomear</button>
          </div>
        </section>

        <section class="gp-dsec">
          <div class="gp-dsec-head">
            <h4>Saves</h4>
            <button id="gp-autobackup-toggle" class="pill-toggle ${state.library.settings?.autoBackupSaves !== false ? "active" : ""}" title="Salvar backup automático (.zip) ao fechar o emulador">
              <span>Backup ao fechar</span>
              <span class="toggle-dot"></span>
            </button>
          </div>
          <div id="gp-saves-container" class="shots-empty">Detectando saves do emulador...</div>
        </section>
      </div>
    </aside>
  `;

  wireCoverImages(els.mainCanvas);
  nav.wireCommonActions(els.mainCanvas);

  // "Editar" drawer
  document.getElementById("gp-edit-btn")?.addEventListener("click", () => {
    window.MonolithAudio?.play("select");
    setGameDrawerOpen(true);
  });
  const closeDrawerWithSound = () => {
    if (setGameDrawerOpen(false)) window.MonolithAudio?.play("back");
  };
  document.getElementById("gp-drawer-close")?.addEventListener("click", closeDrawerWithSound);
  document.getElementById("gp-drawer-scrim")?.addEventListener("click", closeDrawerWithSound);

  // Long synopses start clamped; a click expands/collapses them
  const synText = document.getElementById("gp-synopsis-text");
  if (synText) {
    requestAnimationFrame(() => {
      if (synText.scrollHeight - synText.clientHeight > 4) synText.classList.add("is-clamped");
      else synText.removeAttribute("title");
    });
    synText.addEventListener("click", () => {
      if (!synText.classList.contains("is-clamped") && !synText.classList.contains("expanded")) return;
      synText.classList.toggle("expanded");
      synText.classList.toggle("is-clamped");
    });
  }

  const playBtn = document.getElementById("gp-play-btn");
  if (playBtn) playBtn.addEventListener("click", () => launchGame(game.id));

  const gpFsCheck = document.getElementById("gp-fs-checkbox");
  if (gpFsCheck) gpFsCheck.addEventListener("change", () => setFullscreenSetting(gpFsCheck.checked));

  const listsBtn = document.getElementById("gp-lists-btn");
  if (listsBtn) listsBtn.addEventListener("click", () => nav.openListPickerModal(game.id));

  const hofBtn = document.getElementById("gp-hof-btn");
  if (hofBtn) hofBtn.addEventListener("click", () => nav.openHofModal(game.id));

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
          nav.renderSidebar();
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
        nav.renderSidebar();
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
              nav.renderSidebar();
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
        nav.renderSidebar();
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
      setGameDrawerOpen(false);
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
        nav.renderSidebar();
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
          nav.renderSidebar();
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

  // Synopsis / year / genres: fetched once, refetched when the stored data came
  // from the older lookup, on "Atualizar", or from an article the user points to.
  const applyMeta = (m) => {
    game.metaFetched = true;
    game.metaStale = false;
    game.metaManual = !!m.metaManual;
    game.synopsis = m.synopsis || "";
    game.releaseYear = m.releaseYear || null;
    game.genres = m.genres || [];
    game.wikiUrl = m.wikiUrl || "";
  };
  const fetchInfo = async ({ force = false, article = "" } = {}) => {
    const sbox = document.getElementById("gp-synopsis-box");
    const loud = force || !!article;
    if (loud && sbox) {
      sbox.innerHTML = `<p class="gp-synopsis-text gp-synopsis-empty">Buscando na Wikipédia...</p>`;
    }
    try {
      const res = await apiPost("/api/game/fetch-info", { gameId: game.id, force, article });
      if (state.selectedGameId !== game.id) return;
      applyMeta(res.meta || {});
      if (article) showToast("Informações atualizadas pelo artigo.", "success");
      else if (force && !res.found) showToast("Nenhum artigo de jogo confiável encontrado.", "info");
      renderGamePage(game);
    } catch (err) {
      if (state.selectedGameId !== game.id) return;
      if (loud) {
        showToast(err.message, "error");
        renderGamePage(game);
      }
    }
  };

  document.getElementById("gp-refresh-info-btn")?.addEventListener("click", () => fetchInfo({ force: true }));
  if ((!game.metaFetched && !game.synopsis) || game.metaStale) {
    fetchInfo();
  }

  document.getElementById("gp-meta-save")?.addEventListener("click", async () => {
    try {
      const res = await apiPost("/api/game/meta", {
        gameId: game.id,
        releaseYear: document.getElementById("gp-meta-year")?.value || "",
        genres: document.getElementById("gp-meta-genres")?.value || "",
        synopsis: document.getElementById("gp-meta-synopsis")?.value || "",
      });
      if (res.library) state.library = res.library;
      showToast("Informações salvas.", "success");
      const updated = getGameById(game.id);
      if (updated && state.selectedGameId === game.id) renderGamePage(updated);
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  const articleInput = document.getElementById("gp-meta-article");
  const useArticle = () => {
    const ref = (articleInput?.value || "").trim();
    if (!ref) {
      articleInput?.focus();
      return;
    }
    fetchInfo({ article: ref });
  };
  document.getElementById("gp-meta-article-btn")?.addEventListener("click", useArticle);
  articleInput?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      useArticle();
    }
  });
}

// ==================== SCREENSHOTS GALLERY & LIGHTBOX ====================
let lightboxShots = [];
let lightboxIndex = 0;
let lightboxGameId = null;

export async function loadGameScreenshots(game) {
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
                ${isBanner ? `${uiIcon("check", "ui-icon-xs")} Banner` : `${uiIcon("image", "ui-icon-xs")} Banner`}
              </button>
              <button type="button" class="shot-mini-btn danger" data-shot-del="${escapeHtml(s.fileName)}" title="Excluir print">${uiIcon("close", "ui-icon-xs")}</button>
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

export async function setGameBanner(gameId, fileName) {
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

export async function deleteGameScreenshot(gameId, fileName) {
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

export function openShotLightbox(gameId, shots, idx, bannerFile) {
  lightboxGameId = gameId;
  lightboxShots = shots;
  lightboxIndex = Math.max(0, Math.min(idx, shots.length - 1));
  updateShotLightbox(bannerFile);
  els.shotLightbox.classList.remove("hidden");
}

export function updateShotLightbox(bannerFile = null) {
  const s = lightboxShots[lightboxIndex];
  if (!s) {
    closeShotLightbox();
    return;
  }
  const g = getGameById(lightboxGameId);
  const activeBanner = bannerFile !== null ? bannerFile : g?.bannerFile;
  els.shotLightboxImg.src = s.url;
  els.shotLightboxMeta.textContent = `${lightboxIndex + 1} / ${lightboxShots.length} • ${s.sizeFormatted}`;
  els.shotLightboxBanner.innerHTML =
    activeBanner === s.fileName
      ? `${uiIcon("check")} <span>Remover do Banner</span>`
      : `${uiIcon("image")} <span>Usar como Banner de fundo</span>`;
}

export function closeShotLightbox() {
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

export async function loadGameSavesPanel(game) {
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
          <button class="btn btn-play" id="gp-backup-now-btn">${uiIcon("save")} Fazer Backup Agora</button>
          <button class="btn btn-ghost" id="gp-open-saves-dir">${uiIcon("folder")} Abrir saves</button>
          <button class="btn btn-ghost" id="gp-pick-saves-dir">${uiIcon("settings")} Definir pasta de saves</button>
          <button class="btn btn-ghost" id="gp-open-backups-dir">${uiIcon("package")} Abrir backups</button>
          <button class="btn btn-ghost" id="gp-pick-backups-dir">${uiIcon("folder-open")} Mudar pasta de backups</button>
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
                          <button class="btn btn-ghost danger" style="padding:6px 10px; font-size:12px;" data-delete-bk="${idx}" title="Apagar este backup">${uiIcon("close", "ui-icon-xs")}</button>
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
        await apiPost("/api/saves/open-folder", { target: "backups_root", gameId: game.id });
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
          const res = await apiPost("/api/saves/restore", { path: bk.path, gameId: game.id });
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
