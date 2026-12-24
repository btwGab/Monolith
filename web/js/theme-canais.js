/* Canais theme: a wall of TV sets, where each game is a channel. The app renders its pages as
   always; this file rearranges them after each render (moving the nodes, so every button keeps
   working) and leaves nothing behind when another theme is chosen. */
import { state, els, nav } from "./state.js";
import { getGameById, getRecentGames } from "./api.js";
import { wireArrowKeys } from "./arrow-keys.js";
import { calmTv, channelTv, defsTv, iconsTv, lineupTv, makeTv, sfxTv, timeTv } from "./stage-canais.js";
import { dropWallTv, findOnWallTv, layoutWallTv, litTileTv, moveOnWallTv, switchOnTv, turnWallTv, wallGameTv, wallTv, wireWallTv } from "./wall-canais.js";
import { announceLaunchTv, celebrateTv, channelNowTv, coverTv, growChannelTv, layoutChannelTv, leaveChannelTv, messageTv, resetChannelTv, rollChannelsTv, screenTv, setOriginTv, shrinkChannelTv } from "./channel-canais.js";
import { dropPagesTv, layoutForecastTv, layoutHallTv, showSetTv, wirePagesTv } from "./pages-canais.js";
import "./start-canais.js";

const THEME = "canais";
const IDLE_MS = 180000;
const root = document.documentElement;
const isOn = () => root.dataset.theme === THEME;
const $ = (s, from = document) => from.querySelector(s);

// ==================== THE FRONT PANEL ====================
const display = makeTv("div", "disp-c", '<b class="dnum-c"></b><div class="dtxt-c"><b></b><span></span></div>');
display.setAttribute("aria-live", "polite");
const clock = makeTv("div", "clock-c");
const power = makeTv("button", "icon-btn power-c", '<svg class="ic-c" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v8M6.5 6.5a8 8 0 1 0 11 0"/></svg>');
power.title = "Ver a tela de início";
power.setAttribute("aria-label", power.title);
power.addEventListener("click", () => window.MonolithBoot?.play({ force: true }));

function say(number, title, detail = "") {
  display.firstChild.textContent = number;
  $(".dtxt-c b", display).textContent = title;
  $(".dtxt-c span", display).textContent = detail;
}

function sayGame(game) {
  const where = [game.consoleShortName, timeTv(game.playtimeSeconds).toLowerCase(), game.completed ? "zerado" : ""];
  say(channelTv(game), game.title, state.runningGameIds.has(game.id) ? "No ar agora" : where.filter(Boolean).join(", "));
}

function tick() {
  const d = new Date();
  const time = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const date = d.toLocaleDateString("pt-BR", { weekday: "short", day: "numeric", month: "short" }).replaceAll(".", "").replace(" de ", " ");
  if (clock.dataset.now !== time) {
    clock.dataset.now = time;
    clock.innerHTML = `${time}<small>${date}</small>`;
  }
  checkIdle();
}

const TAB_ICONS = { library: iconsTv.tv, emulators: iconsTv.pad, stats: iconsTv.sun, manage: iconsTv.box };

// ==================== THE GUIDE ====================
// The side menu becomes a line on top (pages and search) and a guide that slides from the left
const guide = makeTv("div", "guide-c");
const guideBtn = makeTv("button", "sidebar-nav-btn guide-btn-c", `${iconsTv.guide}<span>Guia</span>`);
guideBtn.title = "Todos os canais, por console ou por lista";
const isGuideOpen = () => root.dataset.guideC === "open";

function openGuide(open) {
  if (open === isGuideOpen()) return;
  if (open) root.dataset.guideC = "open";
  else delete root.dataset.guideC;
  guideBtn.setAttribute("aria-expanded", String(open));
}

function buildShell() {
  const { sidebar } = els;
  const top = $("#topbar");
  top.prepend(display);
  $(".topbar-right", top).append(power);
  els.mainTabs.forEach((tab) => tab.insertAdjacentHTML("afterbegin", TAB_ICONS[tab.dataset.tab] || ""));
  guide.append($(".sidebar-group-switch", sidebar), els.sidebarTree);
  $(".sidebar-top-nav", sidebar).append(guideBtn);
  sidebar.append(guide);
  document.body.append(defsTv, clock, screenTv, coverTv, messageTv);
}

function dropShell() {
  const { sidebar } = els;
  openGuide(false);
  $(".sidebar-controls", sidebar).append($(".sidebar-group-switch", guide));
  sidebar.append(els.sidebarTree);
  els.mainTabs.forEach((tab) => $(".ic-c", tab)?.remove());
  for (const el of [guide, guideBtn, display, power, defsTv, clock, screenTv, coverTv, messageTv]) el.remove();
}

guideBtn.addEventListener("click", () => {
  sfxTv("toggle");
  openGuide(!isGuideOpen());
});

// ==================== PAGES ====================
function layoutHome() {
  const page = $(".home-page", els.mainCanvas);
  if (!page || $(".wall-c", page)) return;
  const shelf = $('.shelf-section[data-shelf-id="all"]', page);
  const ids = shelf ? [...shelf.querySelectorAll("[data-open-game]")].map((el) => el.dataset.openGame) : lineupTv().map((g) => g.id);
  const box = makeTv("section", "wallpage-c");
  const bar = $(".filter-toolbar", page);
  if (bar) box.append(bar);
  if (ids.length) hangWall(box, ids, "home", { first: getRecentGames()[0]?.id });
  else box.append($(".empty-state", page) || "");
  page.append(box);
  if (ids.length) buildWall();
}

function layoutLists() {
  const page = $(".canvas-page", els.mainCanvas);
  const grid = page && $(".games-grid", page);
  if (!page || $(".wallpage-c", page)) return;
  page.classList.add("lists-c");
  const box = makeTv("section", "wallpage-c");
  const bar = makeTv("div", "filter-toolbar");
  const keys = makeTv("div", "list-keys-c");
  const none = $("#empty-create-list-btn", page); // the empty page already has its own button
  keys.append(...[$("#edit-active-list-btn", page), $("#delete-active-list-btn", page), none ? null : $("#create-new-list-btn", page)].filter(Boolean));
  bar.append($(".lists-tabs-bar", page) || "", keys);
  box.append(bar);
  page.append(box);
  if (!grid) {
    box.append($(".empty-state", page) || "");
    return say("00", "Minhas listas", "Nenhum canal nesta lista ainda");
  }
  const ids = [...grid.querySelectorAll(".game-card[data-open-game]")].map((el) => el.dataset.openGame);
  hangWall(box, ids, `list:${state.activeListId}`, { removeFrom: state.activeListId });
  buildWall();
}

// The wall is measured on screen, so it is only built once its box is in the page
let hanging = null;
function hangWall(box, ids, key, options) {
  const el = makeTv("div", "wall-c");
  box.append(el);
  hanging = [el, ids, key, options];
}
function buildWall() {
  layoutWallTv(...hanging);
}

const plural = (n, one, more) => `${n} ${n === 1 ? one : more}`;
function sayPage() {
  const consoles = state.library.consoles || [];
  const games = state.library.games || [];
  if (state.mainTab === "emulators") {
    const waiting = consoles.filter((c) => c.needsEmulator).length;
    const missing = consoles.filter((c) => !c.needsEmulator && c.bios && c.bios.status !== "ok").length;
    const news = [waiting ? `${waiting} para instalar` : "", missing ? `${missing} com arquivos faltando` : ""].filter(Boolean);
    say(String(consoles.length).padStart(2, "0"), "Emuladores", news.join(", ") || "Tudo pronto para jogar");
  } else if (state.mainTab === "manage") {
    say(String(games.length).padStart(2, "0"), "Gerenciar biblioteca", `${plural(games.length, "jogo", "jogos")} em ${plural(consoles.length, "console", "consoles")}`);
  } else if (!games.length) say("--", "Nenhum canal", "Adicione jogos na aba Gerenciar");
}

/** What fills the space between the top line and the panel; the CSS sizes the page by it. */
const kindOfView = () => (state.mainTab !== "library" ? state.mainTab : state.libraryView);

let mounted = false;
let clockTimer = 0;
let arranged = null; // the page already rearranged
let last = null; // { kind, gameId, completed } of the page before
let source = null; // the set that was clicked: the next page comes out of it
let moving = 0;
let roulette = null;
let zapLine = []; // the channels of the last wall: the zap goes through them

function mount() {
  if (!isOn()) {
    if (mounted) unmount();
    return;
  }
  if (!mounted) {
    mounted = true;
    buildShell();
    clockTimer = setInterval(tick, 2000);
    tick();
    awake();
  }
  // Set on every page: a theme that is leaving clears them
  window.MonolithPad.intercept = takeInput;
  nav.transition = transition;
  if (!state.library) return say("--", "Procurando canais", "Carregando a biblioteca");

  const rendered = els.mainCanvas.firstElementChild;
  if (rendered === arranged) return;
  arranged = rendered;
  const kind = kindOfView();
  const game = kind === "game" ? getGameById(state.selectedGameId) : null;
  const before = last;
  last = { kind, gameId: game?.id, completed: Boolean(game?.completed), tab: state.mainTab };
  root.dataset.viewC = game ? "game" : kind;
  if (before && (before.kind !== kind || before.gameId !== game?.id)) openGuide(false);
  dropWallTv();
  dropPagesTv();

  if (game) return mountGame(game, before);
  if (kind === "home" || kind === "game") layoutHome();
  else if (kind === "lists") layoutLists();
  else if (kind === "hof" || (kind === "stats" && state.statsSubTab === "hof")) layoutHallTv($(".stats-page", els.mainCanvas), openFrom);
  else if (kind === "stats") layoutForecastTv();
  sayPage();
  if (wallTv()) zapLine = wallTv().ids;
  if (channelNowTv()) backToSet(before);
}

function backToSet(before) {
  if (before?.kind !== "game") return resetChannelTv();
  const id = before.gameId;
  let to = null;
  if (findOnWallTv(id, { settled: true, quiet: true })) to = litTileTv();
  else if ($(".rack-c", els.mainCanvas)) to = showSetTv(id);
  const track = $(".track-c", els.mainCanvas);
  if (track) {
    // The set must already be in its place when the picture lands on it
    track.style.transition = "none";
    void track.offsetWidth;
  }
  shrinkChannelTv(to);
  if (track) setTimeout(() => (track.style.transition = ""), 50);
}

function mountGame(game, before) {
  const same = before?.gameId === game.id;
  if (!same) state.runningGameIds.has(game.id) || awake();
  if (!same && before?.kind !== "game") setOriginTv(before ? (before.kind === "hof" ? "hof" : before.kind) : "home");
  if (!zapLine.includes(game.id)) zapLine = lineupTv().map((g) => g.id);
  layoutChannelTv(game, same ? "same" : before?.kind === "game" && !roulette ? "zap" : "open", zap);
  sayGame(game);
  if (same && !before.completed && game.completed) celebrateTv();
  if (roulette?.chosen.id === game.id) {
    const { picks, chosen, announce } = roulette;
    roulette = null;
    rollChannelsTv(picks, chosen, announce);
  }
}

function unmount() {
  mounted = false;
  last = source = roulette = arranged = null;
  moving++;
  clearInterval(clockTimer);
  dropWallTv();
  dropPagesTv();
  resetChannelTv();
  dropShell();
  delete root.dataset.viewC;
  if (window.MonolithPad.intercept === takeInput) window.MonolithPad.intercept = null;
  if (nav.transition === transition) nav.transition = null;
  nav.renderAll();
}

// ==================== MOVING BETWEEN PAGES ====================
function openFrom(el) {
  const picture = el.querySelector(".cov-c img") || el.closest(".set-c")?.querySelector(".cov-c img");
  const cover = picture?.naturalWidth ? picture.getBoundingClientRect() : null;
  source = { id: el.dataset.openGame || el.closest("[data-set]")?.dataset.set, rect: el.getBoundingClientRect(), cover };
}

/** The clicked set takes the whole screen first; only then the page changes, behind it. */
async function transition(change) {
  const mine = ++moving;
  const from = source;
  source = null;
  const game = from && getGameById(from.id);
  if (!game) return change();
  if ((await growChannelTv(game, from.rect, from.cover)) && mine === moving) change();
}

function zap(by) {
  const at = zapLine.indexOf(state.selectedGameId);
  const next = zapLine[(at + by + zapLine.length) % zapLine.length];
  if (next && next !== state.selectedGameId) nav.openGamePage(next);
}

function startRoulette(pool, chosen, announce) {
  if (!isOn() || calmTv.matches || pool.length < 2) return "";
  const picks = [];
  for (let i = 0; i < 9; i++) {
    const options = pool.filter((g) => g.id !== picks[picks.length - 1]?.id && g.id !== chosen.id);
    if (options.length) picks.push(options[Math.floor(Math.random() * options.length)]);
  }
  roulette = { picks, chosen, announce };
  return "page";
}

// ==================== KEYBOARD AND CONTROLLER ====================
const overlay = () => $(".modal-backdrop:not(.hidden), .gp-drawer.open, .lightbox-backdrop:not(.hidden)");
const typing = (el = document.activeElement) => Boolean(el?.matches?.("input:not([type='checkbox']), textarea, select"));

/** The arrows and the controller: true when the screen used the key itself. */
function takeInput(action) {
  awake();
  if (overlay() || isGuideOpen()) return false;
  const pad = window.MonolithPad;
  const current = pad.current();
  if (root.dataset.viewC === "game") {
    const onKeys = !current || current.matches("#gp-play-btn, #gp-hof-btn, .gp-fs-check, .back-c, .btn-play-lg");
    if (!onKeys || (action !== "left" && action !== "right")) return false;
    zap(action === "left" ? -1 : 1);
    return true;
  }
  const lit = $(".tv-c.is-lit, .set-c.is-lit", els.mainCanvas);
  if (action === "ok" && !current && lit) {
    lit.click(); // the set that is on is already the choice
    return true;
  }
  if (!["up", "down", "left", "right"].includes(action)) return false;
  // The line on top belongs to the side menu, which the app expects to find on the left
  if (current && els.sidebar.contains(current)) {
    if (action !== "down") return false;
    pad.blur();
    pad.focus($(".pad-first", els.mainCanvas) || $(".filter-pill, .list-tab-card, .btn", els.mainCanvas));
    return true;
  }
  const onTile = wallGameTv() && (!current || current.matches(".tv-c"));
  if (onTile && moveOnWallTv(action)) {
    pad.focus(litTileTv());
    return true;
  }
  if (onTile) pad.focus(litTileTv());
  const from = onTile ? litTileTv() : current;
  if (action !== "up" || !from || !els.mainCanvas.contains(from) || els.sidebar.classList.contains("hidden")) return false;
  const nothingAbove = onTile ? !$(".wallpage-c .filter-pill, .wallpage-c .list-tab-card", els.mainCanvas) : from.getBoundingClientRect().top - els.mainCanvas.getBoundingClientRect().top + els.mainCanvas.scrollTop < 150;
  if (!nothingAbove) return false;
  pad.focus(els.sidebarHomeBtn);
  return true;
}

let typed = "";
let typedTimer = 0;
/** Typing a number tunes the channel, as on a remote control. */
function typeDigit(d) {
  typed = `${typed}${d}`.slice(-4);
  say(typed, "Sintonizando", "Digite o número do canal");
  clearTimeout(typedTimer);
  typedTimer = setTimeout(() => {
    const game = lineupTv()[Number(typed) - 1];
    const number = typed.padStart(2, "0");
    typed = "";
    if (!game) {
      sfxTv("nosignal");
      say(number, "Canal vazio", `A programação vai até o ${lineupTv().length}`);
    } else if (root.dataset.viewC === "game") nav.openGamePage(game.id);
    else if (!findOnWallTv(game.id)) nav.openGamePage(game.id);
  }, 900);
}

function onKey(e) {
  if (!isOn() || !state.library || e.ctrlKey || e.altKey || e.metaKey) return;
  const inGame = root.dataset.viewC === "game";
  if (e.key === "Escape" && isGuideOpen()) {
    openGuide(false);
    document.activeElement?.blur?.();
    return e.stopImmediatePropagation();
  }
  if (typing(e.target)) {
    if (e.target === els.sidebarSearchInput && e.key === "Enter") $(".sidebar-game-row", guide)?.click();
    return;
  }
  if (overlay()) return;
  if (/^\d$/.test(e.key) && (inGame || wallTv())) typeDigit(e.key);
  else if (e.key === "PageDown" || e.key === "PageUp") {
    const by = e.key === "PageDown" ? 1 : -1;
    if (inGame) zap(by);
    else if (wallTv()) turnWallTv(by);
    else return;
    e.preventDefault();
  } else if (inGame && (e.key === "Escape" || e.key === "Backspace")) {
    e.preventDefault();
    e.stopImmediatePropagation();
    leaveChannelTv();
  }
}

// ==================== LEFT ALONE ====================
let lastUse = 0;
const awake = () => (lastUse = performance.now());

function checkIdle() {
  if (state.runningGameIds.size || window.MonolithBoot?.covers()) return awake();
  if (performance.now() - lastUse < IDLE_MS || state.library?.settings?.bootIntro === false) return;
  if (overlay() || typing()) return;
  window.MonolithPad?.blur();
  window.MonolithBoot?.play({ idle: true });
}

function onEnter() {
  awake();
  if (!isOn() || calmTv.matches || root.dataset.viewC === "game") return;
  switchOnTv();
  $("#topbar").animate([{ transform: "translateY(100%)" }, { transform: "none" }], { duration: 480, easing: "cubic-bezier(.2, 1.1, .4, 1)" });
  sfxTv("open");
}

let resizeTimer = 0;
function onResize() {
  clearTimeout(resizeTimer);
  if (wallTv()) resizeTimer = setTimeout(() => isOn() && wallTv() && nav.renderAll(), 140);
}

function onAppearanceChange(changes) {
  if (changes.some((c) => c.attributeName === "data-theme")) {
    if (isOn() && !mounted && state.library) return nav.renderAll(); // on clean nodes: the page may still have the marks of another theme
    return mount();
  }
  if (isOn() && wallTv() && changes.some((c) => c.attributeName === "data-card-size")) nav.renderAll();
}

export function initThemeTv() {
  new MutationObserver(mount).observe(els.mainCanvas, { childList: true });
  new MutationObserver(onAppearanceChange).observe(root, { attributes: true, attributeFilter: ["data-theme", "data-card-size"] });
  wireWallTv({ select: sayGame, open: openFrom });
  wirePagesTv(say);
  document.addEventListener("keydown", onKey, true);
  wireArrowKeys(isOn);
  const used = () => isOn() && awake();
  for (const type of ["pointermove", "pointerdown", "wheel", "keydown", "monolith:input"]) document.addEventListener(type, used, { capture: true, passive: true });
  document.addEventListener("monolith:enter", onEnter);
  document.addEventListener("monolith:focus", (e) => isOn() && e.target.matches(".tv-c") && findOnWallTv(e.target.dataset.openGame));
  document.addEventListener("pointerdown", (e) => {
    if (isOn() && isGuideOpen() && !e.target.closest(".guide-c, .guide-btn-c, .sidebar-search")) openGuide(false);
  });
  for (const type of ["focus", "input"]) els.sidebarSearchInput.addEventListener(type, () => isOn() && openGuide(true));
  window.addEventListener("resize", onResize);
  nav.launchEffects.push((game) => isOn() && announceLaunchTv(game));
  nav.rouletteEffects.push(startRoulette);
  if (isOn()) mount(); // the panel is there before the library arrives
}
