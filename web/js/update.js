/* New version notice: a dialog when the app opens and a button in Appearance. The server asks GitHub
 * (updates.py); this file only shows the answer. */
import { state } from "./state.js";
import { apiGet, apiPost, showToast } from "./api.js";

const $ = (id) => document.getElementById(id);
const modal = $("update-modal");
const toggle = $("update-check-toggle");
const openButtons = [$("update-open-btn"), $("update-download-btn")];

const NOTE = $("update-check-note").textContent;

let info = null;
let waiting = 0;

const closeModal = () => modal.classList.add("hidden");

function syncAppearance() {
  if (!info) return;
  toggle.checked = info.enabled;
  $("update-check-note").textContent = `Você usa a versão ${info.current}. ${NOTE}`;
  const button = $("update-open-btn");
  button.classList.toggle("hidden", !info.available);
  button.querySelector("span").textContent = `Baixar a versão ${info.latest}`;
}

/** Nothing else on screen: the start screen is gone, no dialog or drawer is open, no game is running. */
function screenIsFree() {
  return Boolean(state.library)
    && !document.hidden
    && $("boot-intro").classList.contains("boot-hidden")
    && !state.runningGameIds.size
    && !document.querySelector(".modal-backdrop:not(.hidden), .gp-drawer.open, #shot-lightbox:not(.hidden)");
}

function openModal() {
  $("update-new").textContent = info.latest;
  $("update-old").textContent = info.current;
  modal.classList.remove("hidden");
  $("update-download-btn").focus({ preventScroll: true });
}

/** Waits for a quiet moment, twice in a row, so it never cuts an entrance animation. */
function openWhenFree() {
  clearInterval(waiting);
  let quiet = 0;
  waiting = setInterval(() => {
    quiet = screenIsFree() ? quiet + 1 : 0;
    if (quiet < 2) return;
    clearInterval(waiting);
    if (info.available && !info.skipped) openModal();
  }, 700);
}

async function check({ notify }) {
  try {
    info = await apiGet("/api/update");
  } catch (_) {
    return; // no notice is better than an error about the notice
  }
  syncAppearance();
  if (notify && info.available && !info.skipped) openWhenFree();
}

openButtons.forEach((btn) => btn.addEventListener("click", async () => {
  try {
    await apiPost("/api/update/open");
    closeModal();
    showToast("Página de download aberta no navegador.", "success");
  } catch (err) {
    showToast(err.message, "error");
  }
}));

$("update-skip-btn").addEventListener("click", async () => {
  closeModal();
  info.skipped = true;
  await apiPost("/api/settings", { updateSkipped: info.latest }).catch((err) => showToast(err.message, "error"));
});

$("update-modal-close").addEventListener("click", closeModal);
modal.addEventListener("click", (e) => {
  if (e.target === modal) closeModal();
});
window.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || modal.classList.contains("hidden")) return;
  e.stopImmediatePropagation(); // Esc closes only this dialog
  closeModal();
}, true);

toggle.addEventListener("change", async () => {
  window.MonolithAudio?.play("toggle");
  try {
    const res = await apiPost("/api/settings", { updateCheck: toggle.checked });
    state.library.settings = res.settings;
    await check({ notify: false });
  } catch (err) {
    showToast(err.message, "error");
  }
});

export const initUpdateNotice = () => check({ notify: true });
