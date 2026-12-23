/* Monolith "Cartucho 16-bit" theme: the console with a running world, cartridge swaps, the game
   sheet, page wipes, the raffle ring and the title screen. The look lives in
   css/07-theme-16bit.css, the drawings in scene-16bit.js, shared pieces in stage-16bit.js and the
   map, results and treasure room in pages-16bit.js.
   This module only acts while the theme is on: it watches the main canvas and rearranges each
   page after it is rendered. The app's own nodes are moved, not copied, so every button works. */
import { state, els, nav } from "./state.js";
import { formatHoursDetailed, formatDateTime, formatIsoDateBr, formatRelativeTime, escapeHtml, getGameById, getRecentGames } from "./api.js";
import { renderContinueHero, wireHeroPlay } from "./home.js";
import { pickRandomGame } from "./stats.js";
import { wireArrowKeys } from "./arrow-keys.js";
import { GROUND_Y, SCENERY_NAMES, ditherAt, drawChest, drawCrystal, drawMascot, sceneryOf } from "./scene-16bit.js";
import {
  WorldStrip, air16, artOf, calm16, cartHtml, clearWipe16, diamondWipe, finishTyping16, forgetColors16, glintCart, goldBurst16,
  irisWipe, isOn16, loadArt, pageScroll16, paintCart, paintCarts, pause16, puff16, setScenery, sfx16, typeText16, watchSize16,
  wipe16, worldOf,
} from "./stage-16bit.js";
import { factsHtml, gameFacts, layoutResults16, layoutTreasure16, renderMap16 } from "./pages-16bit.js";

const root = document.documentElement;
const IDLE_MS = 3 * 60 * 1000; // the title screen comes back after this long without input
const CARD_LABEL = { sm: 48, md: 64, lg: 80 }; // label side of the shelf cartridges, by card size
const isRunning = (g) => Boolean(g && (g.isRunning || state.runningGameIds.has(g.id)));

let mounted = false;
let current = null; // id of the game in the console, on the map and on the title screen
let slotted = null; // id of the cartridge drawn in the slot right now
let busy = false; // a swap, launch or raffle is playing
let swapRun = 0;
let scene = null;
let lastView = "";
let lastCompleted = null; // { id, completed } of the game page, to celebrate the first time it is finished
let origin = null; // where the clicked cartridge was on screen

const el = (html) => {
  const t = document.createElement("template");
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
};

// ==================== THE CONSOLE ====================
// Kept between renders, so a page refresh never cuts an animation short
const consoleBack = el(`<div class="console-back16"><canvas class="world16"></canvas><div class="dock16"></div></div>`);
const consoleFront = el(`
  <div class="console-front16">
    <div class="collar16"></div>
    <div class="lamp16"><i></i><span role="status"></span></div>
    <button type="button" class="scenery16" title="Troca o mundo que aparece atrás deste jogo"></button>
  </div>`);
const dock = consoleBack.querySelector(".dock16");
const lamp = consoleFront.querySelector(".lamp16");
const sceneryBtn = consoleFront.querySelector(".scenery16");
const strip = new WorldStrip(consoleBack.querySelector(".world16"));
const dockLabel = () => (innerWidth <= 1240 ? 64 : 100);

function setLamp(mode, text) {
  lamp.dataset.mode = mode;
  lamp.lastElementChild.textContent = text;
}
function restLamp() {
  if (isRunning(getGameById(slotted))) setLamp("playing", "Jogando");
  else setLamp("on", "Cartucho pronto");
}

function insert(game) {
  slotted = game.id;
  dock.innerHTML = cartHtml(game, dockLabel());
  dock.title = state.libraryView === "home" ? "Abrir página do jogo" : "";
  paintCart(dock.firstElementChild);
  return dock.firstElementChild;
}

async function showWorldOf(game) {
  const art = artOf(game);
  await loadArt(art);
  if (current !== game.id || !mounted) return;
  const world = worldOf(art);
  strip.fit();
  strip.show(world);
  sceneryBtn.textContent = `Cenário: ${world.kind === "banner" ? "Seu banner" : SCENERY_NAMES[world.kind]}`;
}

function nextScenery() {
  const game = getGameById(current);
  if (!game || busy) return;
  const art = artOf(game);
  const names = [...(art.bannerUrl ? ["banner"] : []), ...Object.keys(SCENERY_NAMES)];
  const now = worldOf(art).kind;
  setScenery(game, names[(names.indexOf(now) + 1) % names.length]);
  sfx16("move");
  showWorldOf(game);
}

// ==================== SWAPPING CARTRIDGES ====================
/** Element animation that always ends, even when the window is hidden and its clock stops. */
function move(target, frames, duration, steps, fill = "none") {
  const a = target.animate(frames, { duration, easing: `steps(${steps})`, fill });
  const limit = setTimeout(() => a.playState === "running" && a.finish(), duration + 200);
  return a.finished.catch(() => {}).then(() => clearTimeout(limit));
}
const lifted = (y) => ({ transform: `translateY(${y}px)` });

function settle() {
  swapRun++;
  air16.replaceChildren();
  dock.getAnimations({ subtree: true }).forEach((a) => a.cancel());
}

const shelfCart = (id) => els.mainCanvas.querySelector(`.shelf-scroll .game-card[data-open-game="${CSS.escape(id)}"] .cart16`);

/** The old cartridge goes back to the shelf while the chosen one flies into the console. */
async function swapTo(game, from) {
  settle();
  const me = swapRun;
  const stale = () => me !== swapRun;
  const old = getGameById(slotted);
  current = game.id;
  showWorldOf(game);
  if (!old || old.id === game.id || calm16.matches) {
    busy = false;
    insert(game);
    restLamp();
    if (old && old.id !== game.id) sfx16("plug");
    return;
  }
  busy = true;
  setLamp("busy", "Trocando");
  sfx16("eject");
  const outgoing = dock.firstElementChild;
  slotted = game.id;
  await move(outgoing, [lifted(0), lifted(-72)], 170, 6, "forwards");
  if (stale()) return;

  const slot = dock.getBoundingClientRect();
  const width = outgoing.offsetWidth;
  const height = outgoing.offsetHeight;
  const x0 = slot.left;
  const y0 = slot.bottom - height + pageScroll16(); // where the slot is once the page is back at the top
  outgoing.style.visibility = "hidden";
  air16.innerHTML = cartHtml(old, dockLabel()) + cartHtml(game, dockLabel());
  paintCarts(air16, { now: true });
  const [out, incoming] = air16.children;
  const shelf = state.libraryView === "home" ? shelfCart(old.id)?.getBoundingClientRect() : null;
  const away =
    shelf && shelf.left < innerWidth
      ? `translate(${shelf.left}px, ${shelf.top + pageScroll16()}px) scale(${shelf.width / width})`
      : `translate(${-width - 40}px, ${y0 - 60}px)`;
  const leave = [
    { transform: `translate(${x0}px, ${y0 - 72}px)` },
    { transform: `translate(${x0 + 40}px, ${y0 - 150}px) rotate(-6deg)`, offset: 0.3 },
    { transform: away },
  ];
  move(out, leave, 430, 14, "forwards").then(() => out.remove());
  const start = from || { left: innerWidth * 0.6, top: -height, width: width * 0.7 };
  await move(
    incoming,
    [
      { transform: `translate(${start.left}px, ${start.top}px) scale(${start.width / width})` },
      { transform: `translate(${x0 + 30}px, ${y0 - 200}px) rotate(5deg)`, offset: 0.72 },
      { transform: `translate(${x0}px, ${y0 - 90}px)` },
    ],
    500,
    16,
    "forwards"
  );
  if (stale()) return;
  incoming.remove();
  await plugIn(insert(game));
  if (stale()) return;
  restLamp();
  if (game.completed) glintCart(dock.firstElementChild);
  busy = false;
}

/** The last part of every swap: it drops, clicks and raises dust. */
async function plugIn(cart, height = 90) {
  await move(cart, [lifted(-height), { ...lifted(0), offset: 0.6 }, { ...lifted(-6), offset: 0.8 }, lifted(0)], 230, 8);
  sfx16("plug");
  const box = dock.getBoundingClientRect();
  puff16(box.left + box.width / 2, box.bottom - 18, box.width * 0.44);
}

/** Home: a click on a cartridge puts it in the console, a second one opens its page. */
function plugFromShelf(game, cart) {
  const from = cart?.getBoundingClientRect();
  if (pageScroll16() > 60) els.mainCanvas.scrollTo({ top: 0, behavior: calm16.matches ? "auto" : "smooth" });
  current = game.id;
  const hero = els.mainCanvas.querySelector(".home-hero");
  const fresh = el(renderContinueHero(game));
  hero.querySelector(".hero-actions")?.remove();
  hero.querySelector(".home-hero-info").replaceWith(fresh.querySelector(".home-hero-info"));
  layoutHomeHero(hero, game);
  nav.wireCommonActions(hero);
  wireHeroPlay(hero);
  markSeated();
  swapTo(game, from);
}

function markSeated() {
  els.mainCanvas.querySelectorAll(".home-page .game-card").forEach((card) => card.classList.toggle("is-seated16", card.dataset.openGame === current));
}

function onShelfClick(e) {
  if (!isOn16() || (e.type === "keydown" && e.key !== "Enter")) return;
  const card = e.target.closest?.(".home-page .game-card");
  if (card && !e.target.closest("button")) {
    const game = getGameById(card.dataset.openGame);
    if (busy || (game && game.id !== current)) {
      e.preventDefault();
      e.stopPropagation();
      if (!busy) plugFromShelf(game, card.querySelector(".cart16"));
      return;
    }
  }
  rememberOrigin(e);
}

/** Remember where the clicked cover is, so its cartridge can fly from there to the slot. */
function rememberOrigin(e) {
  const opener = e.target.closest?.("[data-open-game], [data-sidebar-game]");
  if (!opener) return;
  const box = (opener.querySelector(".cart16") || opener.closest(".mgr-game-tile")?.querySelector(".cart16") || opener).getBoundingClientRect();
  if (!box.width) return;
  const row = opener.matches("[data-sidebar-game]");
  origin = { at: performance.now(), rect: { left: box.left + (row ? 20 : 0), top: box.top, width: row ? 40 : box.width } };
}

// ==================== PRESSING PLAY ====================
/** Pull the cartridge, blow, push it in and close a circle on the runner while the emulator opens. */
async function launch(game) {
  if (!isOn16() || busy) return;
  if (calm16.matches || !consoleBack.isConnected || slotted !== game.id) {
    sfx16("start");
    return;
  }
  settle();
  busy = true;
  els.mainCanvas.scrollTo({ top: 0 });
  const cart = dock.firstElementChild;
  setLamp("busy", "Ligando");
  sfx16("eject");
  await move(cart, [lifted(0), lifted(-54)], 150, 5, "forwards");
  sfx16("blow");
  const box = dock.getBoundingClientRect();
  puff16(box.left + box.width / 2, box.bottom - 60, box.width * 0.44);
  await pause16(400);
  await move(cart, [lifted(-54), lifted(0)], 120, 4);
  dock.getAnimations({ subtree: true }).forEach((a) => a.cancel());
  sfx16("plug");
  await pause16(180);
  sfx16("start");
  strip.gem = 9999;
  strip.jump();
  for (let i = 0; i < 16; i++) {
    strip.pace = 1 + i * 0.32;
    await pause16(30);
  }
  // The server only says it is running when the emulator really opened
  if (isRunning(getGameById(game.id)) && consoleBack.isConnected) {
    const w = strip.canvas.getBoundingClientRect();
    const spot = [w.left + w.width * strip.runner, w.top + (GROUND_Y - 8) * 3];
    await irisWipe(1, 0.2, 420, ...spot);
    await pause16(300);
    await irisWipe(0.2, 0, 180, ...spot);
    await pause16(700);
    await irisWipe(0, 1, 420, ...spot);
    clearWipe16();
  }
  strip.pace = 1;
  strip.gem = 260;
  busy = false;
  restLamp();
}

// ==================== GAME PAGE ====================
const panel = (title, ...children) => {
  const section = el(`<section class="gp-sect win16"></section>`);
  if (title) section.append(el(`<div class="gp-sect-head"><h3 class="gp-sect-title">${escapeHtml(title)}</h3></div>`));
  section.append(...children.filter(Boolean));
  return section;
};

function statusPanel(game, sessions, page) {
  const list = el(`<dl class="status16"></dl>`);
  const row = (label, value) => {
    if (!value) return;
    const dt = document.createElement("dt");
    const dd = document.createElement("dd");
    dt.textContent = label;
    dd.append(value);
    list.append(dt, dd);
  };
  row("Tempo de jogo", game.playtimeSeconds > 0 ? formatHoursDetailed(game.playtimeSeconds) : "Ainda não jogado");
  row("Última vez", game.lastPlayed ? formatRelativeTime(game.lastPlayed) : "");
  row("Partidas", sessions.length ? String(sessions.length) : "");
  row("Console", game.consoleName);
  row("Emulador", game.emulatorName);
  row("Ano", String(game.releaseYear || ""));
  row("Gênero", (game.genres || []).join(", "));
  row("Listas", page.querySelector(".gp-list-pills"));
  row("Sua nota", page.querySelector(".star-rating"));
  return panel("Status", list);
}

function savesPanel(sessions) {
  const rows = sessions.slice(0, 4).map((s, i) =>
    el(`<div class="save16"><b>Arquivo ${i + 1}</b><span>${escapeHtml(formatDateTime(s.startedAt || s.endedAt))}</span><span>${escapeHtml(formatHoursDetailed(s.durationSec))}</span></div>`)
  );
  if (!rows.length) rows.push(el(`<p class="mute16">Nenhuma partida gravada ainda. A próxima vez que você jogar aparece aqui.</p>`));
  return panel("Partidas salvas", ...rows);
}

const chestCanvas = el(`<canvas class="chest16" width="58" height="50" aria-hidden="true"></canvas>`);
const chest = { open: false, shaking: false, t: 0 };

function drawChestScene(d) {
  const ctx = chestCanvas.getContext("2d");
  chest.t += d;
  ctx.clearRect(0, 0, 58, 50);
  if (!chest.open) {
    drawChest(ctx, 5, 12 + (chest.shaking ? ((chest.t / 2) | 0) % 2 : 0), false);
    return;
  }
  for (let i = 0; i < 7; i++) {
    const a = -2.7 + i * 0.38 + Math.sin(chest.t * 0.02) * 0.08;
    ctx.fillStyle = i % 2 ? "#ffe98a" : "#fff6c8";
    for (let r = 6; r < 30; r++) {
      const x = Math.round(29 + Math.cos(a) * r);
      const y = Math.round(26 + Math.sin(a) * r);
      for (let w = 0; w < r * 0.16; w++) if (ditherAt(x + w, y & 3) > r / 34) ctx.fillRect(x + w, y, 1, 1);
    }
  }
  drawChest(ctx, 5, 12, true);
  const beat = (chest.t / 22) | 0;
  if (((chest.t / 9) | 0) % 5 < 3) {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(12 + (beat % 4) * 11, 6 + (beat % 3) * 4, 1, 5);
    ctx.fillRect(10 + (beat % 4) * 11, 8 + (beat % 3) * 4, 5, 1);
  }
}

function chestPanel(game, button) {
  const text = el(`<div class="chest-text16"></div>`);
  if (game.completed) {
    const times = game.completions > 1 ? `, ${game.completions} vezes` : "";
    text.innerHTML = `
      <h3>Jogo zerado</h3>
      <p class="mute16">${game.completedAt ? `Em ${escapeHtml(formatIsoDateBr(game.completedAt))}${times}` : `Zerado${times}`}</p>
      ${game.verdict ? `<p>“${escapeHtml(game.verdict)}”</p>` : ""}`;
    button.textContent = "Editar registro";
  } else {
    text.innerHTML = `<h3>Baú fechado</h3><p class="mute16">Zerou? Abra o baú e o cartucho vira dourado.</p>`;
    button.textContent = "Zerei, abrir o baú";
  }
  text.append(button);
  const section = panel("", chestCanvas, text);
  section.classList.add("chest-panel16");
  return section;
}

/** The first time a game is finished: the chest shakes, opens, and the cartridge turns gold. */
async function celebrate(game) {
  const cart = dock.firstElementChild;
  if (calm16.matches || !cart || slotted !== game.id) {
    sfx16("chest");
    return;
  }
  busy = true;
  cart.dataset.plain = "1";
  paintCart(cart);
  chest.open = false;
  chest.shaking = true;
  sfx16("chest");
  await pause16(760);
  chest.shaking = false;
  chest.open = true;
  els.mainCanvas.scrollTo({ top: 0, behavior: "smooth" });
  delete cart.dataset.plain;
  paintCart(cart);
  glintCart(cart);
  const box = cart.getBoundingClientRect();
  goldBurst16(box.left + box.width / 2, box.top + box.height / 2 + pageScroll16());
  const title = els.mainCanvas.querySelector(".gp-title");
  if (title) title.textContent = "Jogo zerado!";
  strip.jump();
  await pause16(1700);
  if (title) title.textContent = game.title;
  busy = false;
}

function layoutGamePage(game, entering) {
  const page = els.mainCanvas.querySelector(".game-page");
  if (!page || page.querySelector(".sheet16")) return;
  const take = (s) => page.querySelector(s);
  const hero = take(".gp-hero");
  const info = take(".gp-hero-info");
  const deck = take(".gp-action-bar");
  const hofBtn = take("#gp-hof-btn");
  const sections = [...page.querySelectorAll(".gp-sect")];
  if (!hero || !info || !deck || !hofBtn || sections.length < 3) return; // still arranged by another theme
  const sessions = (state.library?.sessions || []).filter((s) => s.gameId === game.id);

  const facts = el(`<p class="facts16">${factsHtml(gameFacts(game))}</p>`);
  const alerts = el(`<div class="alerts16"></div>`);
  alerts.append(...page.querySelectorAll(".gp-tag-warn, .gp-tag-live"));
  info.append(facts, alerts);
  hero.append(info, deck);
  const back = el(`<button type="button" class="btn btn-secondary back16">Voltar à estante</button>`);
  back.addEventListener("click", () => nav.openLibraryHome());
  deck.append(back);
  take("#gp-play-btn")?.classList.add("pad-first");

  const [about, notes, prints] = sections;
  about.querySelector(".gp-sect-title").textContent = "História";
  sections.forEach((s) => s.classList.add("win16"));
  const left = el(`<div class="stack16"></div>`);
  const right = el(`<div class="stack16"></div>`);
  left.append(about, notes, savesPanel(sessions));
  right.append(statusPanel(game, sessions, page), chestPanel(game, hofBtn));
  const sheet = el(`<div class="sheet16"></div>`);
  sheet.append(left, right, prints);
  take(".gp-body").replaceWith(sheet);
  chest.open = Boolean(game.completed);
  chest.shaking = false;
  if (entering) typeText16(about.querySelector(".gp-synopsis-text:not(.gp-synopsis-empty)"));
}

// ==================== HOME AND OTHER PAGES ====================
function layoutHomeHero(hero, game) {
  const info = hero.querySelector(".home-hero-info");
  const deck = hero.querySelector(".hero-actions");
  if (!info || !deck) return;
  const meta = hero.querySelector(".hero-meta");
  meta.classList.add("facts16");
  meta.innerHTML = factsHtml(gameFacts(game));
  const luck = el(`<button type="button" class="btn btn-secondary" title="Escolhe um jogo que você ainda não zerou">Sortear jogo</button>`);
  luck.addEventListener("click", () => pickRandomGame(true));
  deck.append(luck);
  deck.querySelector(".btn-play")?.classList.add("pad-first");
  hero.append(deck);
}

/** Covers become cartridges. The app keeps drawing its own markup underneath. */
function layoutCartridges() {
  const add = (holder, game, size, zoom) => {
    if (!holder || !game || holder.querySelector(".cart16")) return;
    holder.prepend(el(cartHtml(game, size, zoom)));
  };
  const size = CARD_LABEL[root.dataset.cardSize] || CARD_LABEL.md;
  els.mainCanvas.querySelectorAll(".game-card").forEach((card) => add(card.querySelector(".card-cover-wrap"), getGameById(card.dataset.openGame), size));
  els.mainCanvas.querySelectorAll(".mgr-game-cover").forEach((cover) => add(cover, getGameById(cover.dataset.openGame), 48));
  els.mainCanvas.querySelectorAll(".top-game-row").forEach((row) => add(row.querySelector(".top-game-thumb"), getGameById(row.dataset.openGame), 26, 1));
  paintCarts(els.mainCanvas);
}

// Listas, Emuladores and Gerenciar have a smaller strip behind the title
const PLACES = {
  lists: { id: "place-lists", title: "", genres: [], hue: 200, biome: "islands" },
  emulators: { id: "place-emulators", title: "", genres: [], hue: 300, biome: "neon" },
  manage: { id: "place-manage", title: "", genres: [], hue: 30, biome: "realm" },
};
const bandCanvas = el(`<canvas class="band16"></canvas>`);
const band = new WorldStrip(bandCanvas, { runner: 0.54 });

function layoutHeader() {
  const header = els.mainCanvas.querySelector(".page-header");
  const place = PLACES[state.mainTab === "library" ? state.libraryView : state.mainTab];
  if (!header || !place) return null;
  header.prepend(bandCanvas);
  watchSize16(bandCanvas, () => band.fit());
  band.fit();
  band.world = null; // another place: no mosaic
  band.show(worldOf(place));
  return { draw: (d) => pageScroll16() < 200 && band.draw(d) };
}

// ==================== THE RAFFLE: CARTRIDGES ON A TURNING RING ====================
const ring = el(`<div class="ring16" hidden><h2 class="outline16" role="status"></h2></div>`);

function startRaffle(pool, chosen, announce) {
  if (!isOn16()) return "";
  if (busy) return "own";
  runRaffle(pool, chosen, announce);
  return "own";
}

async function runRaffle(pool, chosen, announce) {
  busy = true;
  hideCursor();
  const others = pool.filter((g) => g.id !== chosen.id).sort(() => Math.random() - 0.5);
  const all = [chosen, ...others.slice(0, 8)];
  const label = ring.querySelector("h2");
  ring.querySelectorAll(".cart16").forEach((c) => c.remove());
  all.forEach((g) => ring.append(el(cartHtml(g, 100))));
  label.textContent = "Sorteando";
  ring.hidden = false;
  const carts = [...ring.querySelectorAll(".cart16")];
  await Promise.all(all.map((g) => loadArt(artOf(g))));
  paintCarts(ring, { now: true });
  const reach = Math.min(innerWidth * 0.36, 560);
  const place = (angle) =>
    carts.forEach((cart, i) => {
      const a = angle + (i / carts.length) * Math.PI * 2;
      const near = (Math.cos(a) + 1) / 2;
      const scale = 0.46 + near * 0.72;
      cart.style.transform = `translate(${Math.round(Math.sin(a) * reach - 126 * scale)}px, ${Math.round(Math.cos(a) * 78 - 132 * scale)}px) scale(${scale.toFixed(3)})`;
      cart.style.zIndex = Math.round(near * 100);
      cart.style.filter = `brightness(${(0.45 + near * 0.56).toFixed(2)})`;
    });
  if (!calm16.matches && carts.length > 1) await spinRing(place, carts.length);
  place(0);
  sfx16("gem");
  label.textContent = chosen.title;
  glintCart(carts[0]);
  await new Promise((done) => setTimeout(done, 1000));
  const box = carts[0].getBoundingClientRect();
  ring.hidden = true;
  carts.forEach((c) => c.remove());
  busy = false;
  if (!mounted) return;
  announce();
  const onHome = state.mainTab === "library" && state.libraryView === "home";
  const seat = () => {
    const card = els.mainCanvas.querySelector(".home-hero");
    if (card && chosen.id !== current) plugFromShelf(getGameById(chosen.id), { getBoundingClientRect: () => box });
  };
  if (onHome) seat();
  else {
    // From another page the chosen game opens on its own page, in the console
    origin = { at: performance.now(), rect: box };
    nav.openGamePage(chosen.id);
  }
}

function spinRing(place, count) {
  const turn = Math.PI * 6;
  const ms = 2700;
  return new Promise((done) => {
    const start = performance.now();
    let last = -1;
    const frame = (now) => {
      const k = Math.min(1, Math.max(0, (now - start) / ms));
      const angle = turn * (1 - k) ** 3;
      place(angle);
      const at = Math.floor((angle / (Math.PI * 2)) * count);
      if (at !== last) sfx16("move");
      last = at;
      if (k < 1) requestAnimationFrame(frame);
      else done();
    };
    requestAnimationFrame(frame);
    setTimeout(done, ms + 500);
  });
}

// ==================== TITLE SCREEN ====================
const titleScreen = el(`
  <button type="button" class="title16" aria-label="Entrar no Monolith" hidden>
    <canvas></canvas>
    <span class="title-text16"><strong><span>MONOLITH</span></strong><em class="outline16">Aperte qualquer tecla</em></span>
  </button>`);
let title = null;
let lastInput = performance.now();

const overlayOpen = () => Boolean(document.querySelector(".modal-backdrop:not(.hidden), .gp-drawer.open, #shot-lightbox:not(.hidden)"));

async function showTitle() {
  const game = getGameById(current) || state.library?.games[0];
  if (title || !game || state.library.settings?.titleScreen === false || state.runningGameIds.size) return;
  hideCursor();
  window.MonolithPad?.blur();
  const show = new WorldStrip(titleScreen.querySelector("canvas"), { runner: 0.5, zoom: Math.max(3, Math.round(innerHeight / 180)) });
  // One game of each scenery, for the showcase
  const showcase = [...new Map(state.library.games.map((g) => [sceneryOf({ ...g, genres: g.genres || [] }), g])).values()];
  let t = 0;
  let next = 0;
  title = {
    draw(d) {
      t += d;
      show.draw(d);
      if (t < 540 || !showcase.length) return;
      t = 0;
      const art = artOf(showcase[next++ % showcase.length]);
      loadArt(art).then(() => title && show.show(worldOf(art)));
    },
  };
  titleScreen.hidden = false;
  watchSize16(show.canvas, () => show.fit());
  const art = artOf(game);
  await loadArt(art);
  show.fit();
  show.show(worldOf(art));
}

async function closeTitle() {
  if (!title || title.closing) return;
  title.closing = true;
  sfx16("start");
  if (!calm16.matches) await diamondWipe(true, 300);
  title = null;
  titleScreen.hidden = true;
  lastInput = performance.now();
  if (!calm16.matches) await diamondWipe(false, 300);
  clearWipe16();
}

const bootPlaying = () => document.getElementById("boot-intro")?.classList.contains("boot-hidden") === false;

// ==================== CURSOR: A SPINNING PRISM ABOVE THE CHOSEN CARTRIDGE ====================
const cursor = el(`<canvas class="cursor16" width="11" height="15" hidden></canvas>`);
let pointed = null;

function hideCursor() {
  pointed = null;
  cursor.hidden = true;
}
function onPoint(e) {
  if (!isOn16() || title) return;
  const card = e.target.closest?.(".game-card");
  if (!card || card.classList.contains("is-seated16")) return hideCursor();
  if (card === pointed) return;
  pointed = card;
  if (e.type === "mouseover" && !busy) sfx16("move");
  if (card.classList.contains("is-completed")) glintCart(card.querySelector(".cart16"));
}
function placeCursor(now) {
  const cart = pointed?.isConnected && !busy && !overlayOpen() ? pointed.querySelector(".cart16") : null;
  const box = cart?.getBoundingClientRect();
  const page = els.mainCanvas.getBoundingClientRect();
  cursor.hidden = !box || box.top < page.top + 30 || box.top > page.bottom || box.left < page.left;
  if (cursor.hidden) return;
  cursor.style.transform = `translate(${Math.round(box.left + box.width / 2 - 16)}px, ${Math.round(box.top - 51 + Math.round(Math.sin(now / 160)) * 3)}px)`;
  const ctx = cursor.getContext("2d");
  ctx.clearRect(0, 0, 11, 15);
  drawCrystal(ctx, 5, 1, calm16.matches ? 0 : (now / 110) | 0);
}

// ==================== PAGE CHANGES ====================
let pendingChange = null;
/** The screen closes, the page changes behind it, and it opens again. */
async function transition(change) {
  if (calm16.matches || document.hidden || busy) return change();
  if (pendingChange) {
    pendingChange = change;
    return;
  }
  pendingChange = change;
  hideCursor();
  await diamondWipe(true, 180);
  const run = pendingChange;
  pendingChange = null;
  const hadFocus = Boolean(window.MonolithPad?.current());
  run();
  if (hadFocus && !scene?.takes) window.MonolithPad.focusFirst();
  if (await diamondWipe(false, 240)) clearWipe16();
}

// ==================== MOUNTING ====================
const overlays = [air16, ring, cursor, titleScreen, wipe16];
const mark = el(`<canvas class="mark16" width="18" height="20" aria-hidden="true"></canvas>`);
const mapBtn = document.getElementById("sidebar-map-btn");
let frameId = 0;
let lastFrame = 0;

function loop(now) {
  frameId = requestAnimationFrame(loop);
  const d = Math.max(0, Math.min(3, (now - lastFrame) / 16.667)); // the first frame may carry an older time
  lastFrame = now;
  if (state.runningGameIds.size && !document.hasFocus()) return; // someone is playing: leave the computer alone
  placeCursor(now);
  if (calm16.matches) return;
  if (title) title.draw(d);
  else scene?.draw(d);
  if (now - lastInput > IDLE_MS && !busy && !title && !overlayOpen() && !document.activeElement?.matches("input, textarea, select")) showTitle();
}

function start() {
  mounted = true;
  document.body.append(...overlays);
  els.brandBtn.prepend(mark);
  drawMascot(mark.getContext("2d"), 9, 19, 30, "idle");
  nav.transition = transition;
  nav.heroGame = () => getGameById(current) || getRecentGames()[0] || state.library?.games[0] || null;
  nav.renderMap = () => {
    scene = renderMap16(current, (id) => {
      current = id;
    });
  };
  window.MonolithPad.intercept = (action) => {
    if (title) {
      if (!bootPlaying()) closeTitle();
      return true;
    }
    return Boolean(state.libraryView === "map" && !overlayOpen() && scene?.takes?.(action));
  };
  lastFrame = lastInput = performance.now();
  frameId = requestAnimationFrame(loop);
}

/** The game whose cartridge belongs in the console on this page. */
function pageGame() {
  if (state.mainTab !== "library") return null;
  if (state.libraryView === "game") return getGameById(state.selectedGameId);
  return state.libraryView === "home" ? nav.heroGame() : null;
}

function mountConsole(game) {
  const host = els.mainCanvas.querySelector(".gp-hero, .home-hero");
  if (!host) return null;
  host.prepend(consoleBack);
  host.append(consoleFront);
  watchSize16(strip.canvas, () => {
    strip.fit();
    const cart = dock.firstElementChild;
    if (cart && !busy && Number(cart.dataset.size) !== dockLabel()) insert(getGameById(slotted) || game);
  });
  sceneryBtn.hidden = state.libraryView !== "game";
  const from = origin && performance.now() - origin.at < 900 ? origin.rect : null;
  origin = null;
  if (slotted !== game.id) swapTo(game, from);
  else {
    current = game.id;
    if (!busy) {
      insert(game); // the cover, name or gold may have changed
      restLamp();
    }
    showWorldOf(game);
  }
  return {
    draw(d) {
      if (pageScroll16() < 400) strip.draw(d);
      if (chestCanvas.isConnected) drawChestScene(d);
    },
  };
}

function layoutPage(entering) {
  const view = state.mainTab === "library" ? state.libraryView : state.mainTab;
  const game = pageGame();
  if (view === "map") return scene; // the page made its own
  if (view === "hof" || (view === "stats" && state.statsSubTab === "hof")) return layoutTreasure16({ entering });
  if (view === "stats") return layoutResults16({ entering });
  if (!game) return layoutHeader();
  if (view === "game") {
    layoutGamePage(game, entering);
    const console = mountConsole(game);
    const justFinished = lastCompleted?.id === game.id && !lastCompleted.completed && game.completed;
    lastCompleted = { id: game.id, completed: Boolean(game.completed) };
    if (justFinished) celebrate(game);
    return console;
  }
  layoutHomeHero(els.mainCanvas.querySelector(".home-hero"), game);
  current = game.id;
  markSeated();
  return mountConsole(game);
}

function mount() {
  if (!isOn16()) {
    if (mounted) unmount();
    return;
  }
  const first = !mounted;
  if (first) start();
  if (!state.library) return;
  const view = [state.mainTab, state.libraryView, state.selectedGameId, state.statsSubTab].join("|");
  const entering = view !== lastView;
  const firstPage = !lastView;
  lastView = view;
  if (entering) finishTyping16();
  mapBtn?.classList.toggle("active", state.mainTab === "library" && state.libraryView === "map");
  scene = layoutPage(entering);
  layoutCartridges();
  if (!consoleBack.isConnected && busy && ring.hidden) {
    settle();
    busy = false;
  }
  scene?.draw(0);
  if (firstPage && !openedOnce) {
    openedOnce = true;
    showTitle();
  }
}
let openedOnce = false;

function unmount() {
  mounted = false;
  cancelAnimationFrame(frameId);
  settle();
  clearWipe16();
  hideCursor();
  overlays.forEach((o) => o.remove());
  [consoleBack, consoleFront, mark].forEach((o) => o.remove());
  title = scene = lastCompleted = origin = slotted = pendingChange = null;
  titleScreen.hidden = ring.hidden = true;
  busy = false;
  lastView = "";
  nav.transition = nav.heroGame = nav.renderMap = null;
  window.MonolithPad.intercept = null;
  if (state.libraryView === "map") state.libraryView = "home";
  if (state.library) nav.renderAll(); // puts the rearranged pages back
}

let lastLook = "";
function onLookChange() {
  const look = [root.dataset.theme, root.dataset.color, root.dataset.cardSize].join("|");
  if (look === lastLook) return;
  lastLook = look;
  const wasOn = mounted;
  if (isOn16()) forgetColors16();
  if (wasOn && isOn16()) nav.renderMainCanvas(); // everything is drawn with the new colors
  else mount();
}

export function initTheme16() {
  new MutationObserver(mount).observe(els.mainCanvas, { childList: true });
  new MutationObserver(onLookChange).observe(root, { attributes: true, attributeFilter: ["data-theme", "data-color", "data-card-size"] });
  document.addEventListener("click", onShelfClick, true);
  document.addEventListener("keydown", onShelfClick, true);
  document.addEventListener("mouseover", onPoint);
  document.addEventListener("focusin", onPoint);
  document.addEventListener("monolith:focus", onPoint);
  const awake = () => {
    lastInput = performance.now();
  };
  for (const type of ["pointermove", "pointerdown", "wheel", "keydown", "monolith:input"]) document.addEventListener(type, awake, { capture: true, passive: true });

  titleScreen.addEventListener("click", closeTitle);
  document.addEventListener(
    "keydown",
    (e) => {
      if (!title || bootPlaying() || ["Tab", "Shift", "Control", "Alt", "Meta", "F11"].includes(e.key)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      closeTitle();
    },
    true
  );
  wireArrowKeys(isOn16);

  dock.addEventListener("click", () => {
    if (state.libraryView === "home" && slotted && !busy) nav.openGamePage(slotted);
  });
  strip.canvas.addEventListener("click", () => strip.jump() && sfx16("jump"));
  bandCanvas.addEventListener("click", () => band.jump() && sfx16("jump"));
  sceneryBtn.addEventListener("click", nextScenery);
  els.mainCanvas.addEventListener("click", finishTyping16);
  mapBtn?.addEventListener("click", () => nav.openLibraryView("map"));
  nav.launchEffects.push(launch);
  nav.rouletteEffects.push(startRaffle);
}
