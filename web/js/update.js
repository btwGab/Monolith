/* New version: a dialog when the app opens and a button in Appearance. The server asks GitHub
 * (updates.py) and installs (self_update.py); this file only shows the answers. */
import { state } from "./state.js";
import { apiGet, apiPost, showToast } from "./api.js";

const $ = (id) => document.getElementById(id);
const modal = $("update-modal");
const toggle = $("update-check-toggle");

const NOTE = $("update-check-note").textContent;

let info = null;
let waiting = 0;
let polling = 0;
let working = false; // from the click until it fails, is cancelled or the app closes

const HOW_INSTALL = "O Monolith baixa a nova, fecha e abre de novo já atualizado. Suas configurações e horas de jogo continuam lá.";
const HOW_BY_HAND = "Baixe o zip novo, feche o Monolith e extraia por cima da pasta atual. Suas configurações e horas de jogo continuam lá.";
const PHASES = {
  downloading: (job) => `Baixando a versão ${job.version}: ${job.percent}%`,
  installing: () => "Download conferido. Preparando a versão nova. Isso pode levar um minuto.",
  restarting: () => "Tudo pronto. O Monolith vai fechar e abrir de novo sozinho.",
  error: (job) => job.error,
};

function closeModal() {
  if (!working) modal.classList.add("hidden");
}

function syncAppearance() {
  if (!info) return;
  toggle.checked = info.enabled;
  $("update-check-note").textContent = `Você usa a versão ${info.current}. ${NOTE}`;
  const button = $("update-open-btn");
  button.classList.toggle("hidden", !info.available);
  button.querySelector("span").textContent = `${info.installable ? "Atualizar para" : "Baixar"} a versão ${info.latest}`;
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
  showJob(info.job);
  modal.classList.remove("hidden");
  $(info.installable ? "update-install-btn" : "update-download-btn").focus({ preventScroll: true });
}

function showJob(job) {
  const text = PHASES[job.phase]?.(job);
  working = Boolean(text) && job.phase !== "error";
  $("update-how").textContent = info.installable ? HOW_INSTALL : HOW_BY_HAND;
  $("update-job").classList.toggle("hidden", !text);
  $("update-job-text").textContent = text || "";
  $("update-job-bar").classList.toggle("hidden", !working);
  $("update-job-bar").value = job.phase === "downloading" ? job.percent : 100;
  $("update-cancel-btn").classList.toggle("hidden", job.phase !== "downloading");
  $("update-skip-btn").classList.toggle("hidden", working);
  $("update-modal-close").classList.toggle("hidden", working);
  const page = $("update-download-btn");
  page.classList.toggle("hidden", working);
  page.textContent = info.installable ? "Novidades" : "Abrir página de download";
  page.classList.toggle("btn-ghost", info.installable);
  page.classList.toggle("btn-primary", !info.installable);
  $("update-install-btn").classList.toggle("hidden", working || !info.installable);
}

function followJob() {
  clearInterval(polling);
  polling = setInterval(async () => {
    let job;
    try {
      job = await apiGet("/api/update/progress");
    } catch (_) {
      return; // closing: the last message stays until the window goes away
    }
    const had = working;
    showJob(job);
    if (working) return;
    clearInterval(polling);
    if (had) $("update-install-btn").focus({ preventScroll: true });
  }, 400);
}

async function install() {
  try {
    showJob(await apiPost("/api/update/install"));
    $("update-cancel-btn").focus({ preventScroll: true });
    followJob();
  } catch (err) {
    showJob({ phase: "error", error: err.message });
  }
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
  if (info.result?.ok) showToast(`Monolith atualizado para a versão ${info.current}.`, "success");
  else if (info.result) showToast(`A versão ${info.result.version} não abriu direito. O Monolith voltou para a ${info.current}.`, "error");
  if (notify && info.available && !info.skipped) openWhenFree();
}

async function openPage() {
  try {
    await apiPost("/api/update/open");
    if (!info.installable) closeModal();
    showToast("Página de download aberta no navegador.", "success");
  } catch (err) {
    showToast(err.message, "error");
  }
}

$("update-download-btn").addEventListener("click", openPage);
$("update-open-btn").addEventListener("click", () => (info.installable ? openModal() : openPage()));
$("update-install-btn").addEventListener("click", install);
$("update-cancel-btn").addEventListener("click", () => apiPost("/api/update/cancel").catch(() => {}));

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
