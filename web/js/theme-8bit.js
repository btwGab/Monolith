/* Monolith "Portátil 8-bit" theme: this file joins the pieces. It only acts while the theme is on:
   it watches the main canvas, rearranges each page after it is drawn, keeps the selection and
   describes the chosen item in the text box, where the mascot talks.
   The look lives in css/08-theme-8bit.css, the drawings in art-8bit.js, the covers and medals in
   covers-8bit.js, the living screens in stage-8bit.js and the start screen in start-8bit.js. */
import { state, els, nav } from "./state.js";
import { wireArrowKeys } from "./arrow-keys.js";
import { formatHoursDetailed, formatIsoDateBr, formatRelativeTime, getGameById } from "./api.js";
import { palette, readPalette, showBoard } from "./art-8bit.js";
import { drawFace } from "./mascot-8bit.js";
import { allCanvases, draw8, loadPicture, paintCovers, pictures, redrawVisible, tint8 } from "./covers-8bit.js";
import {
  animate8, award8, awake8, blocks8, calm8, clearEffects8, curtain8, featsOf, idle8, layoutBanner8, layoutCase8, layoutHome8,
  layoutPortrait8, layoutStats8, levelOf, onSwap8, overlays8, react8, repaint8, sfx8, showcaseGame, stageInput8,
  startClock8, stopClock8, wait8,
} from "./stage-8bit.js";
import "./start-8bit.js";

const THEME = "8bit";
const IDLE_MS = 3 * 60 * 1000; // the start screen comes back after this long without input
const root = document.documentElement;

const isOn = () => root.dataset.theme === THEME;

// ==================== FRAME, TEXT BOX AND BARS ====================
const frame = document.createElement("div");
frame.className = "frame8";
frame.setAttribute("aria-hidden", "true");
frame.innerHTML = `<i class="led8"></i><span class="battery8">Bateria</span>
  <span class="keys8"><span><b>Setas</b> Mover</span><span><b>Enter</b> Escolher</span><span><b>Esc</b> Voltar</span></span><i class="speaker8"></i>`;
const box = document.createElement("div");
box.className = "say8";
box.setAttribute("aria-hidden", "true"); // repeats what the items already say
box.innerHTML = `<canvas class="face8"></canvas><p></p><p></p>`;
const [face, line1, line2] = box.children;

let talking = false;
let mood = { name: "", until: 0 };
/** How the mascot feels: a game running, a long rest, or what has just happened. */
function faceNow(t) {
  const name = performance.now() < mood.until ? mood.name : state.runningGameIds.size ? "busy" : idle8() > 45000 ? "sleep" : "calm";
  showBoard(face, drawFace(t, name, talking));
}
const feel = (name, ms = 4000) => (mood = { name, until: performance.now() + ms });

let typing = 0;
async function say(first, second = "") {
  const me = ++typing;
  const a = [...first];
  const b = [...second];
  if (!calm8.matches) {
    talking = true;
    for (let i = 0; i <= a.length + b.length; i += 3) {
      line1.textContent = a.slice(0, i).join("");
      line2.textContent = b.slice(0, Math.max(0, i - a.length)).join("");
      await wait8(16);
      if (typing !== me) return;
    }
  }
  talking = false;
  line1.textContent = first;
  line2.textContent = second;
}

const HINTS = {
  "tab:library": ["Biblioteca", "Continue de onde parou ou escolha outro jogo"],
  "tab:emulators": ["Emuladores", "Abra e configure cada emulador"],
  "tab:stats": ["Estatísticas", "Seu tempo de jogo, dia a dia"],
  "tab:manage": ["Gerenciar", "Adicione ou remova jogos e consoles"],
  "appearance-btn": ["Aparência", "Tema, cor, tamanho dos cards e sons"],
  "rescan-btn": ["Atualizar", "Procura jogos novos e capas que faltam"],
  "sidebar-home-btn": ["Início", "Continue de onde parou ou escolha outro jogo"],
  "sidebar-lists-btn": ["Minhas listas", "Suas coleções de jogos"],
  "sidebar-hof-btn": ["Hall da Fama", "Uma medalha para cada jogo que você zerou"],
  "sidebar-random-btn": ["Sortear jogo", "Escolhe um jogo que você ainda não zerou"],
  "gp-lists-btn": ["Listas", "Guarda este jogo em uma lista"],
};

function describeGame(g) {
  const played = g.playtimeSeconds >= 60 ? `${formatHoursDetailed(g.playtimeSeconds)} jogados` : g.lastPlayed ? "" : "ainda não jogado";
  const isRunning = g.isRunning || state.runningGameIds.has(g.id);
  const parts = [
    g.consoleName,
    `nível ${levelOf(g.playtimeSeconds).level}`,
    played,
    isRunning ? "jogando agora" : g.lastPlayed ? formatRelativeTime(g.lastPlayed).toLowerCase() : "",
    g.completed ? "zerado" : "",
    g.needsEmulator ? "falta o emulador" : "",
  ];
  return [g.releaseYear ? `${g.title} (${g.releaseYear})` : g.title, parts.filter(Boolean).join(", ")];
}

function describe(el) {
  if (el.dataset.say) return el.dataset.say.split("|");
  const hint = HINTS[el.dataset.tab ? `tab:${el.dataset.tab}` : el.id];
  if (hint) return hint;
  const game = getGameById(
    el.dataset.openGame || el.dataset.sidebarGame || el.querySelector("[data-open-game]")?.dataset.openGame
  );
  if (el.matches(".hof-card, .empty8")) {
    if (!game?.completed) return [game?.title || "", "Zere este jogo para ganhar a medalha"];
    const when = game.completedAt ? `Zerado em ${formatIsoDateBr(game.completedAt)}` : "Zerado";
    const time = game.playtimeSeconds >= 60 ? `, com ${formatHoursDetailed(game.playtimeSeconds)} de jogo` : "";
    return [game.title, `${when}${time}.${game.verdict ? ` “${game.verdict}”` : ""}`];
  }
  if (el.matches(".session-diary-row")) {
    const text = (s) => el.querySelector(s)?.textContent.replace(/\s+/g, " ").trim() || "";
    return [text(".session-title"), `${text(".session-sub")} • ${text(".top-game-hours")}`];
  }
  if (game && !el.matches("button:not([data-sidebar-game])")) return describeGame(game);
  if (el.matches("#gp-play-btn, [data-hero-play]")) {
    const g = getGameById(el.dataset.heroPlay || state.selectedGameId);
    return [el.classList.contains("running") ? "Jogando" : "Jogar", g ? `Abre no ${g.emulatorName}` : ""];
  }
  const text = (el.getAttribute("aria-label") || el.innerText || "").replace(/\s+/g, " ").trim();
  const title = el.title || "";
  if (el.matches(".activity-bar-col, .weekday-col") || !text) {
    const cut = title.indexOf(": ");
    return cut > 0 ? [title.slice(0, cut), title.slice(cut + 2)] : [title || text, ""];
  }
  return [text, title === text ? "" : title];
}

function describePage() {
  if (state.mainTab === "emulators") {
    const consoles = state.library?.consoles || [];
    const ready = consoles.filter((c) => !c.needsEmulator).length;
    return ["Emuladores", `${ready} de ${consoles.length} consoles prontos para jogar`];
  }
  if (state.mainTab === "stats") return ["Estatísticas", "Escolha um dia da horta ou um jogo para ver os números"];
  if (state.mainTab === "manage") return ["Gerenciar", "Escolha um console para adicionar jogos ou trocar o emulador"];
  const text = (s) => els.mainCanvas.querySelector(s)?.textContent.replace(/\s+/g, " ").trim() || "";
  return [text(".page-title, .stats-hero h1"), text(".page-subtitle, .stats-hero-sub")];
}

// ==================== SELECTION ====================
const PICKABLE = [
  ".game-card", ".hero-poster", ".mgr-game-tile", ".hof-card", ".empty8", ".top-game-row", ".session-diary-row",
  ".activity-bar-col", ".weekday-col", ".console-stat-row", ".emu-bios", "button", "label", "a", "select",
].join(", ");
let picked = null;
let pickedKey = null; // finds the same item again after the page is rendered anew

const keyOf = (el) => ({
  id: el.id,
  game: el.dataset.openGame || el.dataset.sidebarGame || "",
  cls: el.classList[0],
});

function findAgain(key) {
  if (!key) return null;
  if (key.id) return document.getElementById(key.id);
  if (!key.game || !key.cls) return null;
  return document.querySelector(`.${key.cls}:is([data-open-game="${key.game}"], [data-sidebar-game="${key.game}"])`);
}

/** Covers inside the game page stay colored; everywhere else color follows the selection. */
const tintable = (el) => (el.matches(".game-card, .mgr-game-tile, .hof-card") ? el.querySelectorAll("canvas.px8") : []);

function pick(el, { quiet = false, instant = false } = {}) {
  if (!el || el === picked) return;
  if (picked) {
    picked.classList.remove("is-picked8");
    tintable(picked).forEach((c) => tint8(c, false));
  }
  picked = el;
  pickedKey = keyOf(el);
  el.classList.add("is-picked8");
  tintable(el).forEach((c) => tint8(c, true, instant));
  if (el.matches(".hof-card, .empty8")) showcaseGame(el.dataset.openGame);
  if (!quiet) say(...describe(el));
}

function onPoint(e) {
  if (!isOn() || launching || roulette) return;
  const el = e.target.closest?.(PICKABLE);
  if (el?.closest(".topbar, .app-shell")) pick(el);
}

/** After a page is drawn: keep the selection, or choose the most useful starting item. */
function pickAfterRender(changedView) {
  const stale = picked && !picked.isConnected;
  if (stale) picked = null;
  if (!changedView) {
    if (stale) pick(findAgain(pickedKey) || els.mainCanvas.querySelector(".stage8 .pad-first"), { quiet: true, instant: true });
    return;
  }
  const inCase = els.mainCanvas.querySelector(`.hof-grid [data-open-game="${CSS.escape(caseGame || "")}"]`);
  const first = inCase || els.mainCanvas.querySelector(".stage8 .pad-first, #gp-play-btn, .game-card");
  if (first) pick(first, { quiet: true });
  if (state.libraryView === "game" && state.mainTab === "library") {
    const game = getGameById(state.selectedGameId);
    if (game && !roulette) say(...describeGame(game));
  } else if (onStage) say(...describeGame(onStage));
  else if (inCase) say(...describe(inCase));
  else say(...describePage());
}

// ==================== GAME PAGE: COVER AND ACTIONS | SHEET AND TEXTS ====================
function panel(title, ...children) {
  const section = document.createElement("section");
  section.className = "panel8";
  if (title) {
    const h = document.createElement("h2");
    h.className = "panel8-title";
    h.textContent = title;
    section.append(h);
  }
  section.append(...children.filter(Boolean));
  return section;
}

/** Rearranges the rendered page. The nodes are moved, not copied, so every button keeps working. */
function layoutGamePage(game) {
  const page = els.mainCanvas.querySelector(".game-page");
  if (!page || page.querySelector(".sheet8")) return;
  const take = (s) => page.querySelector(s);
  const facts = document.createElement("dl");
  facts.className = "facts8";
  const fact = (label, value) => {
    if (!value) return;
    const row = document.createElement("div");
    const dt = document.createElement("dt");
    const dd = document.createElement("dd");
    dt.textContent = label;
    dd.append(value);
    row.append(dt, dd);
    facts.append(row);
  };
  const sessions = (state.library?.sessions || []).filter((s) => s.gameId === game.id).length;
  fact("Console", game.consoleShortName);
  fact("Ano", game.releaseYear);
  fact("Gênero", (game.genres || [])[0]);
  fact("Tempo", game.playtimeSeconds > 0 ? formatHoursDetailed(game.playtimeSeconds) : "Nenhum");
  fact("Sessões", String(sessions));
  fact("Última vez", game.lastPlayed ? formatRelativeTime(game.lastPlayed) : "Nunca");
  fact("Emulador", game.emulatorName);
  fact("Zerado", game.completed ? formatIsoDateBr(game.completedAt) || "Sim" : "Ainda não");
  fact("Nota", take(".star-rating"));

  const alerts = document.createElement("div");
  alerts.className = "alerts8";
  alerts.append(...page.querySelectorAll(".gp-tag-warn, .gp-tag-live"));

  const left = document.createElement("div");
  const portrait = panel("", take(".gp-cover-stage"));
  left.append(portrait, panel("Ação", take(".gp-action-bar")));
  const right = document.createElement("div");
  const sheet = panel("Ficha", take(".gp-title-row"), alerts, facts, take(".gp-list-pills"));
  const feats = featsOf(game);
  right.append(sheet, panel(feats.title, feats.list), ...page.querySelectorAll(".gp-sect"));
  const layout = document.createElement("div");
  layout.className = "sheet8";
  layout.append(left, right);
  page.prepend(layout);
  layoutPortrait8(portrait, game);
}

// ==================== SCREEN EFFECTS ====================
function setFade(level) {
  palette.fade = level;
  if (level) root.dataset.fade = level;
  else delete root.dataset.fade;
  if (level) redrawVisible();
  else allCanvases().forEach((c) => draw8(c)); // covers below the fold were painted while faded
  repaint8();
}

let fadeRun = 0;
/** A new page comes up from the background color, one tone at a time. With hundreds of covers each
    step would take longer than the whole effect, so the page just appears. */
async function fadeIn() {
  const me = ++fadeRun;
  if (els.mainCanvas.getElementsByTagName("img").length > 300) return palette.fade && setFade(0);
  for (const level of [3, 2, 1, 0]) {
    setFade(level);
    if (level) await wait8(level === 3 ? 70 : 55);
    if (me !== fadeRun) return;
  }
}

/** The screen closes in a spiral, the mascot runs in the dark while the emulator opens, and the
    page is back behind it by the time the game is closed. */
let launching = 0;
async function launch(game) {
  if (!isOn() || calm8.matches) return;
  const me = (launching = performance.now());
  react8("cheer", 8);
  feel("happy", 900);
  await wait8(220);
  await blocks8(true, 460);
  if (me !== launching) return;
  curtain8(`Abrindo ${game.title}`);
  overlays8[1].classList.add("hidden");
  await wait8(1100);
  if (me !== launching) return;
  overlays8[1].classList.remove("hidden");
  curtain8("");
  await blocks8(false, 380);
  if (me !== launching) return;
  launching = 0;
  if (state.runningGameIds.has(game.id)) say(`Jogando ${game.title}`, "A luz da bateria fica acesa até você fechar o jogo");
}

// ---- "Sortear jogo": covers and names roll until one stops ----
let roulette = null;
function startRoulette(pool, chosen, announce) {
  if (!isOn() || calm8.matches || pool.length < 2) return false;
  const picks = [];
  for (let i = 0; i < 9; i++) {
    const options = pool.filter((g) => g.id !== picks[picks.length - 1]?.id && g.id !== chosen.id);
    if (!options.length) break;
    picks.push(options[Math.floor(Math.random() * options.length)]);
  }
  roulette = { chosen, picks, announce, started: false };
  return "page";
}

async function runRoulette() {
  const r = roulette;
  r.started = true;
  const title = els.mainCanvas.querySelector(".gp-title");
  const canvas = els.mainCanvas.querySelector(".gp-cover-frame canvas.px8:not(.badge8)");
  const chosenKey = canvas?.dataset.key;
  const keys = r.picks.map((g) => loadPicture(g, 124));
  const current = () => roulette === r && title?.isConnected;
  await wait8(120);
  for (let i = 0; i < r.picks.length && current(); i++) {
    typing++;
    title.textContent = line1.textContent = r.picks[i].title;
    line2.textContent = "Sorteando...";
    if (canvas && pictures.has(keys[i])) {
      canvas.dataset.key = keys[i];
      draw8(canvas);
    }
    sfx8("move");
    await wait8(70 + i * 16);
  }
  if (title) title.textContent = r.chosen.title;
  if (canvas) {
    canvas.dataset.key = chosenKey;
    draw8(canvas);
    tint8(canvas, true);
  }
  endRoulette(r);
}

function endRoulette(r) {
  if (roulette !== r) return;
  roulette = null;
  r.announce();
  feel("happy");
  say(...describeGame(r.chosen));
}

// ==================== MOUNTING ====================
let mounted = false;
let lastView = "";
let lastCompleted = null; // { id, completed } of the game on screen, to celebrate a new medal
let onStage = null; // the game on the stage of the home
let caseGame = ""; // the place of the medal case in the display
let levels = null; // game id -> level, to notice when one goes up

/** A game goes up when it is closed and its time is added. */
function checkLevels() {
  const total = state.library.games.reduce((n, g) => n + (g.playtimeSeconds || 0), 0);
  const now = new Map([["player", levelOf(total).level], ...state.library.games.map((g) => [g.id, levelOf(g.playtimeSeconds).level])]);
  const before = levels;
  levels = now;
  const up = before && state.library.games.find((g) => before.has(g.id) && now.get(g.id) > before.get(g.id));
  if (!up) return false;
  sfx8("level");
  feel("wow", 1200);
  setTimeout(() => feel("happy"), 1200);
  react8("cheer", 26);
  const player = now.get("player") > before.get("player") ? ` E você chegou ao nível ${now.get("player")}!` : "";
  say("Subiu de nível!", `${up.title} chegou ao nível ${now.get(up.id)}.${player}`);
  return true;
}

function newMedal(game) {
  els.mainCanvas.querySelector(".gp-cover-frame .badge8")?.classList.add("new8");
  sfx8("medal");
  feel("wow", 1500);
  setTimeout(() => feel("happy", 5000), 1500);
  say("Medalha conquistada!", `${game.title} entrou na sua coleção do Hall da Fama`);
  award8(game);
}

function mount() {
  if (!isOn()) {
    if (mounted) unmount();
    return;
  }
  if (!mounted) {
    mounted = true;
    document.body.append(frame, box, ...overlays8);
    readPalette();
    startClock8(onTick);
    animate8(face, faceNow);
  }
  // Set on every page: a theme that is leaving clears it
  window.MonolithPad.intercept = takeInput;
  if (!state.library) return;
  frame.classList.toggle("is-on", state.runningGameIds.size > 0);

  const view = [state.mainTab, state.libraryView, state.selectedGameId, state.statsSubTab].join("|");
  const changedView = view !== lastView;
  const isFirst = !lastView;
  lastView = view;

  const inLibrary = state.mainTab === "library";
  const game = inLibrary && state.libraryView === "game" ? getGameById(state.selectedGameId) : null;
  if (roulette?.started && game?.id !== roulette.chosen.id) endRoulette(roulette);
  onStage = inLibrary && state.libraryView === "home" ? layoutHome8() : null;
  if (game) layoutGamePage(game);
  layoutStats8(changedView);
  caseGame = layoutCase8() || caseGame;
  if (state.mainTab === "emulators") layoutBanner8("workshop");
  if (state.mainTab === "manage") layoutBanner8("storage");
  if (inLibrary && state.libraryView === "lists") layoutBanner8("archive");
  if (changedView && !isFirst && !calm8.matches) fadeIn();
  paintCovers();
  els.mainCanvas.querySelectorAll(".hero-poster canvas.px8").forEach((c) => tint8(c, true, !changedView));

  if (game) {
    const rolling = roulette?.chosen.id === game.id;
    els.mainCanvas.querySelectorAll(".gp-cover-frame canvas.px8").forEach((c) => {
      if (!rolling) tint8(c, true, !changedView);
    });
    if (rolling && !roulette.started) runRoulette();
    const won = lastCompleted?.id === game.id && !lastCompleted.completed && game.completed;
    lastCompleted = { id: game.id, completed: Boolean(game.completed) };
    if (won) {
      newMedal(game);
      return pickAfterRender(false);
    }
  }
  const up = checkLevels();
  pickAfterRender(changedView && !up);
}

/** Arrows and controller: the award closes, and on the stage left and right change the game. */
function takeInput(action) {
  awake8();
  if (award8.close) {
    award8.close();
    return true;
  }
  return !launching && stageInput8(action);
}

function onTick() {
  if (state.runningGameIds.size || launching || window.MonolithBoot?.covers()) return awake8();
  if (idle8() < IDLE_MS || state.library?.settings?.bootIntro === false) return;
  if (document.querySelector(".modal-backdrop:not(.hidden), .gp-drawer.open, .lightbox-backdrop:not(.hidden), .award8")) return;
  if (document.activeElement?.matches("input:not([type='checkbox']), textarea, select")) return;
  window.MonolithPad?.blur();
  window.MonolithBoot?.play({ idle: true });
}

function onEnter() {
  awake8();
  if (!mounted || !state.library) return;
  if (onStage) say(...describeGame(onStage));
}

function unmount() {
  mounted = false;
  lastView = caseGame = "";
  picked = pickedKey = lastCompleted = roulette = onStage = levels = null;
  typing++;
  fadeRun++;
  launching = 0;
  palette.fade = 0;
  delete root.dataset.fade;
  stopClock8();
  clearEffects8();
  for (const o of [frame, box, ...overlays8]) o.remove();
  if (window.MonolithPad.intercept === takeInput) window.MonolithPad.intercept = null;
  document.querySelectorAll(".is-picked8").forEach((e) => e.classList.remove("is-picked8"));
  if (state.library) nav.renderAll(); // puts the rearranged pages back
}

let lastLook = "";
function onAppearanceChange() {
  const look = [root.dataset.theme, root.dataset.color, root.dataset.cardSize, document.body.dataset.pixelCovers].join("|");
  if (look === lastLook) return;
  lastLook = look;
  if (isOn()) readPalette();
  mount();
  if (!isOn()) return;
  allCanvases().forEach((c) => draw8(c));
  repaint8();
}

export function initTheme8() {
  new MutationObserver(mount).observe(els.mainCanvas, { childList: true });
  const looks = new MutationObserver(onAppearanceChange);
  looks.observe(root, { attributes: true, attributeFilter: ["data-theme", "data-color", "data-card-size"] });
  looks.observe(document.body, { attributes: true, attributeFilter: ["data-pixel-covers"] });
  document.addEventListener("mouseover", onPoint);
  document.addEventListener("focusin", onPoint);
  document.addEventListener("monolith:focus", onPoint);
  wireArrowKeys(isOn);
  const used = () => isOn() && awake8();
  for (const type of ["pointermove", "pointerdown", "wheel", "keydown", "monolith:input"]) document.addEventListener(type, used, { capture: true, passive: true });
  document.addEventListener("monolith:enter", onEnter);
  onSwap8((game) => {
    onStage = game;
    if (!picked?.isConnected) pick(els.mainCanvas.querySelector(".stage8 .pad-first"), { quiet: true });
    say(...describeGame(game));
  });
  nav.launchEffects.push(launch);
  nav.rouletteEffects.push(startRoulette);
  if (isOn()) mount(); // the frame is there before the library arrives
}
