/* Monolith modals: List Picker, List Editor, Integrate Emulator, Create Console, and Appearance */
import { ICON_CHOICES, COLOR_CHOICES, state, els, nav, uiIcon, renderListIcon, normalizeListIconKey } from "./state.js";
import {
  apiPost, escapeHtml, showToast, getGameById, getLists,
  syncGameListIdsFromLists, toggleGameInList, openEmulatorFolder, applyAppearanceSettings,
} from "./api.js";

// ==================== LIST PICKER MODAL ====================
export function openListPickerModal(gameId) {
  const game = getGameById(gameId);
  if (!game) return;
  state.pickerGameId = gameId;
  els.listPickerGameTitle.textContent = `${game.title} (${game.consoleShortName})`;
  els.listPickerNewName.value = "";
  renderListPickerItems(game);
  els.listPickerModal.classList.remove("hidden");
}

export function closeListPickerModal() {
  state.pickerGameId = null;
  els.listPickerModal.classList.add("hidden");
}

export function renderListPickerItems(game) {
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
            <span class="list-tab-icon">${renderListIcon(l.icon, "ui-icon-sm")}</span>
            <span class="list-picker-name">${escapeHtml(l.name)}</span>
          </div>
          <span class="list-picker-check">${checked ? uiIcon("check", "ui-icon-xs") : ""}</span>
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
    const res = await apiPost("/api/lists/create", { name, icon: "gem", color, gameId: state.pickerGameId });
    state.library.lists = res.lists;
    syncGameListIdsFromLists();
    els.listPickerNewName.value = "";
    showToast(`Lista "${name}" criada e jogo adicionado!`, "success");
    const game = getGameById(state.pickerGameId);
    if (game) renderListPickerItems(game);
    nav.renderSidebar();
    nav.renderMainCanvas();
  } catch (err) {
    showToast(err.message, "error");
  }
});

// ==================== LIST EDITOR MODAL ====================
export function renderEditorPickers() {
  els.listIconPicker.innerHTML = ICON_CHOICES.map(
    (ic) => `<button type="button" class="icon-choice ${ic === state.editorIcon ? "selected" : ""}" data-pick-icon="${ic}" title="${ic}">${renderListIcon(ic)}</button>`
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

export function openListEditorModal(existing = null) {
  state.editingListId = existing ? existing.id : null;
  els.listEditorHeading.textContent = existing ? "Editar lista" : "Nova lista";
  els.listEditorSubmit.textContent = existing ? "Salvar" : "Criar lista";
  els.listEditorName.value = existing ? existing.name : "";
  state.editorIcon = existing ? normalizeListIconKey(existing.icon) : ICON_CHOICES[0];
  state.editorColor = existing ? existing.color : COLOR_CHOICES[getLists().length % COLOR_CHOICES.length];
  renderEditorPickers();
  els.listEditorModal.classList.remove("hidden");
  setTimeout(() => els.listEditorName.focus(), 40);
}

export function closeListEditorModal() {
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
    nav.renderAll();
  } catch (err) {
    showToast(err.message, "error");
  }
});

// ==================== INTEGRATE EMULATOR MODAL ====================
export function openIntegrateEmulatorModal(consoleId) {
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

export function closeIntegrateEmulatorModal() {
  state.integrateConsoleId = null;
  els.emuIntegrateModal.classList.add("hidden");
}

export function selectEmulatorCandidate(exePath, profile) {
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

export function renderEmulatorCandidates(candidates) {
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

export function parseArgsString(str) {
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
    nav.renderAll();
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    els.emuLinkSubmit.disabled = false;
  }
});

// ==================== CREATE CONSOLE MODAL ====================
let selectedNewPresetId = "__custom__";
let selectedNewColor = COLOR_CHOICES[0];

export function renderCreateConsolePickers() {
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

export function openCreateConsoleModal() {
  const presets = state.library?.presets || [];
  selectedNewPresetId = presets.length > 0 ? presets[0].id : "__custom__";
  selectedNewColor = COLOR_CHOICES[(state.library?.consoles?.length || 0) % COLOR_CHOICES.length];
  els.customConsoleName.value = "";
  renderCreateConsolePickers();
  els.createConsoleModal.classList.remove("hidden");
}

export function closeCreateConsoleModal() {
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
    nav.renderAll();
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    els.createConsoleSubmit.disabled = false;
  }
});

// ==================== APPEARANCE, THEMES & SOUNDS MODAL ====================
export function syncAppearanceModalUI() {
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
  if (els.cover3dToggle) els.cover3dToggle.checked = s.cover3dEffect !== false;
  const crtToggle = document.getElementById("crt-lines-toggle");
  if (crtToggle) crtToggle.checked = s.crtLines === true;
  const bootToggle = document.getElementById("boot-intro-toggle");
  if (bootToggle) bootToggle.checked = s.bootIntro !== false;
}

export function openAppearanceModal() {
  window.MonolithAudio?.play("select");
  syncAppearanceModalUI();
  els.appearanceModal.classList.remove("hidden");
}

export function closeAppearanceModal() {
  els.appearanceModal.classList.add("hidden");
}

export async function updateAppearancePatch(patch) {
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

els.cover3dToggle?.addEventListener("change", () => {
  window.MonolithAudio?.play("toggle");
  updateAppearancePatch({ cover3dEffect: Boolean(els.cover3dToggle.checked) });
});

document.getElementById("crt-lines-toggle")?.addEventListener("change", (e) => {
  window.MonolithAudio?.play("toggle");
  updateAppearancePatch({ crtLines: Boolean(e.target.checked) });
});

document.getElementById("boot-intro-toggle")?.addEventListener("change", (e) => {
  window.MonolithAudio?.play("toggle");
  const on = Boolean(e.target.checked);
  window.MonolithBoot?.savePrefs({ intro: on });
  updateAppearancePatch({ bootIntro: on });
});

document.getElementById("boot-preview-btn")?.addEventListener("click", () => {
  window.MonolithBoot?.play({ force: true });
});
