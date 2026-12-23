/* Monolith "Cartucho 16-bit" theme: the console dock, cartridge swaps and label colors.
   The look lives in css/07-theme-16bit.css. This module only acts while that theme is on:
   it watches the main canvas and plugs a persistent dock into the home and game heroes,
   so page re-renders never cut an animation short. */
import { state, els, nav } from "./state.js";
import { escapeHtml, getCoverUrl, getGameById, getRecentGames } from "./api.js";

const THEME = "16bit";
const EJECT = 330; // px: far enough to leave the dock
const SEATED = 24; // px: how deep the cartridge sits while the game runs
const calm = matchMedia("(prefers-reduced-motion: reduce)");

const bay = document.createElement("div");
bay.className = "dock-bay";
bay.innerHTML = `<div class="dock-slot"></div><div class="dock-plug"></div>`;
const front = document.createElement("div");
front.className = "dock-front";
front.innerHTML = `<div class="dock-collar"></div><div class="dock-lamp"><i class="dock-led"></i><span role="status"></span></div>`;
const plug = bay.querySelector(".dock-plug");
const collar = front.querySelector(".dock-collar");
const lampText = front.querySelector(".dock-lamp span");

let slotGame = null; // game whose cartridge is in the slot
let slotSignature = "";
let origin = null; // where the clicked cartridge was on screen
let run = 0; // bumped whenever an animation is started or cut
let live = [];
let roulette = null;

const isOn = () => document.documentElement.dataset.theme === THEME;
const isRunning = (g) => Boolean(g && (g.isRunning || state.runningGameIds.has(g.id)));
const sound = (kind) => window.MonolithAudio?.cartridge?.(kind);

// ==================== CARTRIDGE MARKUP & LABEL COLOR ====================
function cartridgeHtml(game) {
  const failed = state.coverLoadFailed.has(`${game.id}:${state.coverVersions[game.id] || game.coverVersion || 0}`);
  return `
    <div class="cart16 ${game.completed ? "is-completed" : ""}" data-console="${escapeHtml(game.consoleShortName)}">
      <div class="cart16-label">
        <span>${escapeHtml(game.title)}</span>
        ${failed ? "" : `<img src="${getCoverUrl(game)}" alt="" onerror="this.remove()" />`}
      </div>
    </div>`;
}

const labelColors = new Map();

/** Dominant color of the cover's edge, so the square label continues the artwork. */
function edgeColor(img) {
  const size = 24;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, size, size);
  const px = ctx.getImageData(0, 0, size, size).data;
  const wide = img.naturalWidth >= img.naturalHeight;
  const buckets = new Map();
  for (let i = 0; i < size; i++) {
    for (const j of [0, size - 1]) {
      const at = (wide ? j * size + i : i * size + j) * 4;
      if (px[at + 3] < 128) continue;
      const key = `${px[at] >> 5},${px[at + 1] >> 5},${px[at + 2] >> 5}`;
      const b = buckets.get(key) || [0, 0, 0, 0];
      b[0] += px[at];
      b[1] += px[at + 1];
      b[2] += px[at + 2];
      b[3] += 1;
      buckets.set(key, b);
    }
  }
  const best = [...buckets.values()].sort((a, b) => b[3] - a[3])[0];
  return best ? `rgb(${best.slice(0, 3).map((v) => Math.round(v / best[3])).join(" ")})` : "";
}

function paintLabels(root) {
  root.querySelectorAll(".card-cover-img, .hof-poster img, .top-game-thumb img, .cart16 img").forEach((img) => {
    const holder = img.closest(".card-cover-wrap, .mgr-game-cover, .hof-poster, .top-game-thumb, .cart16");
    if (!holder) return;
    const paint = () => {
      if (!labelColors.has(img.src)) {
        try {
          labelColors.set(img.src, edgeColor(img));
        } catch (_) {
          labelColors.set(img.src, "");
        }
      }
      const color = labelColors.get(img.src);
      if (color) holder.style.setProperty("--label-bg", color);
    };
    if (img.complete && img.naturalWidth > 0) paint();
    else img.addEventListener("load", paint, { once: true });
  });
}

function setPlug(game) {
  slotGame = game;
  slotSignature = signatureOf(game);
  plug.innerHTML = cartridgeHtml(game);
  paintLabels(plug);
}

const signatureOf = (g) =>
  [g.id, state.coverVersions[g.id] || g.coverVersion || 0, g.completed, g.title, g.consoleShortName].join("|");

// ==================== ANIMATION HELPERS ====================
const pose = (y, x = 0, rot = 0) => ({ transform: `translate(${x}px, ${y}px) rotate(${rot}deg)` });

function animate(el, frames, ms, steps) {
  const a = el.animate(frames, { duration: ms, easing: `steps(${steps})`, fill: "both" });
  live.push(a);
  // The animation clock stops while the window is hidden; never leave a swap half done
  setTimeout(() => {
    if (a.playState === "running") a.finish();
  }, ms + 200);
  return a.finished.catch(() => {});
}

/** Cuts any animation and leaves the cartridge in its resting place. */
function settle() {
  run++;
  live.forEach((a) => a.cancel());
  live = [];
  document.querySelectorAll(".cart16-fly").forEach((e) => e.remove());
  bay.querySelectorAll(".dock-plug.out, .dock-dust").forEach((e) => e.remove());
  front.classList.remove("is-busy");
  plug.style.visibility = "";
  syncPower();
}

function syncPower() {
  const on = isRunning(slotGame);
  bay.classList.toggle("is-playing", on);
  front.classList.toggle("is-playing", on);
  if (!front.classList.contains("is-busy")) lampText.textContent = on ? "Jogando" : "Cartucho pronto";
}

function busy(text) {
  front.classList.add("is-busy");
  lampText.textContent = text;
}

function bump(rest = 0) {
  sound("in");
  animate(collar, [pose(0), pose(6), pose(0)], 140, 3);
  return animate(plug, [pose(rest), pose(rest + 9), pose(rest)], 140, 3);
}

function ejected(game) {
  const old = document.createElement("div");
  old.className = "dock-plug out";
  old.innerHTML = cartridgeHtml(game);
  paintLabels(old);
  plug.before(old);
  sound("out");
  return old;
}

// ==================== SWAPS ====================
/** The old cartridge pops out and the picked one travels from the shelf to the slot. */
async function swapFromShelf(game, from) {
  const old = slotGame;
  settle();
  setPlug(game);
  syncPower();
  if (!old || old.id === game.id || calm.matches) return;
  const me = run;
  busy("Trocando cartucho");
  const out = ejected(old);
  plug.style.visibility = "hidden";
  animate(out, [pose(0), pose(-24), pose(-EJECT)], 240, 8);

  const to = plug.getBoundingClientRect();
  const lift = 110;
  const fly = document.createElement("div");
  fly.className = "cart16-fly";
  fly.style.cssText = `left:${to.left}px; top:${to.top - lift}px; width:${to.width}px;`;
  fly.innerHTML = cartridgeHtml(game);
  paintLabels(fly);
  document.body.append(fly);
  const start = from || { left: to.left, top: -to.height, width: to.width };
  const scale = start.width / to.width;
  const dx = start.left - to.left;
  const dy = start.top - to.top + lift;
  const at = (q, arc) => ({
    transform: `translate(${dx * (1 - q)}px, ${dy * (1 - q) - arc}px) scale(${scale + (1 - scale) * q})`,
  });
  await animate(fly, [at(0, 0), at(0.12, 34), at(0.6, 40), at(1, 0)], 440, 16);
  if (me !== run) return;
  fly.remove();
  plug.style.visibility = "";
  await animate(plug, [pose(-lift), pose(0)], 130, 5);
  if (me !== run) return;
  await bump();
  if (me === run) settle();
}

/** One goes out through the top, the other drops in. Returns false when interrupted. */
async function swapQuick(game, fast = false) {
  const old = slotGame;
  settle();
  setPlug(game);
  const me = run;
  busy(roulette ? "Sorteando jogo" : "Trocando cartucho");
  const out = ejected(old);
  if (fast) {
    animate(out, [pose(0), pose(-EJECT)], 90, 3);
    await animate(plug, [pose(-EJECT), pose(0)], 110, 3);
    if (me !== run) return false;
    out.remove();
    return true;
  }
  plug.style.visibility = "hidden";
  await animate(out, [pose(0), pose(-24), pose(-24), pose(-EJECT)], 240, 8);
  if (me !== run) return false;
  plug.style.visibility = "";
  await animate(plug, [pose(-EJECT), pose(0)], 200, 7);
  if (me !== run) return false;
  await bump();
  return me === run;
}

function puff() {
  sound("blow");
  for (let i = 0; i < 9; i++) {
    const d = document.createElement("div");
    d.className = "dock-dust";
    d.style.left = `${plug.offsetLeft + plug.offsetWidth * (0.24 + i * 0.056)}px`;
    d.style.top = `${plug.offsetTop + plug.offsetHeight - 66}px`;
    bay.append(d);
    const x = (i - 4) * 15 + (Math.random() * 24 - 12);
    animate(
      d,
      [
        { transform: "none", opacity: 1 },
        { transform: `translate(${x}px, ${18 + Math.random() * 30}px)`, opacity: 1 },
        { transform: `translate(${x * 1.6}px, ${36 + Math.random() * 24}px) scale(0.34)`, opacity: 0 },
      ],
      330,
      6
    ).then(() => d.remove());
  }
}

/** Pressing Play: pull the cartridge, blow on it twice, push it in. Runs while the emulator opens. */
async function blowAndPlay(game) {
  if (!isOn() || !bay.isConnected || slotGame?.id !== game.id || calm.matches) return;
  settle();
  const me = run;
  busy("Soprando cartucho");
  sound("out");
  const from = bay.classList.contains("is-playing") ? SEATED : 0;
  await animate(plug, [pose(from), pose(-60, 0, -7)], 170, 5);
  for (let k = 0; k < 2; k++) {
    if (me !== run) return;
    puff();
    await animate(plug, [pose(-60, 0, -7), pose(-60, 9, -4), pose(-60, 0, -7)], 260, 4);
  }
  if (me !== run) return;
  const rest = isRunning(getGameById(game.id)) ? SEATED : 0;
  await animate(plug, [pose(-60, 0, -7), pose(-60), pose(rest)], 170, 6);
  if (me !== run) return;
  await bump(rest);
  if (me === run) settle();
}

// ==================== ROULETTE ("SORTEAR JOGO") ====================
function startRoulette(pool, chosen, announce) {
  if (!isOn() || calm.matches || pool.length < 2) return false;
  const picks = [];
  for (let i = 0; i < 9; i++) {
    const options = pool.filter((g) => g.id !== picks[picks.length - 1]?.id && g.id !== chosen.id);
    if (!options.length) break;
    picks.push(options[Math.floor(Math.random() * options.length)]);
  }
  picks.forEach((g) => {
    new Image().src = getCoverUrl(g);
  });
  roulette = { chosen, picks, announce, started: false };
  return true;
}

async function runRoulette() {
  const r = roulette;
  r.started = true;
  const setTitle = (text) => {
    const h = els.mainCanvas.querySelector(".gp-title");
    if (h) h.textContent = text;
  };
  if (!slotGame) setPlug(r.picks[0] || r.chosen);
  for (const g of r.picks) {
    if (roulette !== r) return;
    if (g.id === slotGame.id) continue;
    setTitle(g.title);
    if (!(await swapQuick(g, true))) break;
  }
  if (roulette !== r) return;
  setTitle(r.chosen.title);
  if (slotGame.id !== r.chosen.id) await swapQuick(r.chosen);
  endRoulette(r);
}

function endRoulette(r) {
  if (roulette !== r) return;
  roulette = null;
  settle();
  r.announce();
}

// ==================== MOUNTING ====================
function dockGame() {
  if (state.mainTab !== "library") return null;
  if (state.libraryView === "game") return getGameById(state.selectedGameId);
  if (state.libraryView === "home") return getRecentGames()[0] || null;
  return null;
}

function mount() {
  if (!isOn()) {
    if (bay.isConnected || slotGame) {
      settle();
      bay.remove();
      front.remove();
      slotGame = null;
    }
    return;
  }
  paintLabels(els.mainCanvas);

  const from = origin && performance.now() - origin.at < 800 ? origin.rect : null;
  origin = null;
  const host = els.mainCanvas.querySelector(".gp-hero, .home-hero");
  const game = host ? dockGame() : null;
  if (roulette?.started && game?.id !== roulette.chosen.id) endRoulette(roulette);
  if (!game) {
    settle();
    return;
  }

  host.prepend(bay);
  host.append(front);
  plug.title = state.libraryView === "home" ? "Abrir página do jogo" : "";

  if (roulette && game.id === roulette.chosen.id) {
    if (!roulette.started) runRoulette();
    return;
  }
  if (slotGame?.id !== game.id) {
    swapFromShelf(game, from);
    return;
  }
  // Same cartridge: refresh it only if something on it changed (cover, title, gold)
  const turnedGold = game.completed && !slotGame.completed;
  if (signatureOf(game) !== slotSignature) setPlug(game);
  slotGame = { ...game };
  if (turnedGold && !calm.matches) {
    const cart = plug.querySelector(".cart16");
    cart.classList.add("turned-gold");
    sound("in");
  }
  syncPower();
}

/** Remember where the clicked cover is, so its cartridge can fly from there to the slot. */
function rememberOrigin(e) {
  if (!isOn() || (e.type === "keydown" && e.key !== "Enter")) return;
  const opener = e.target.closest?.("[data-open-game], [data-sidebar-game]");
  if (!opener) return;
  const covers = ".card-cover-wrap, .mgr-game-cover, .hof-poster, .top-game-thumb";
  const cover = opener.matches(covers) ? opener : opener.querySelector(covers);
  const r = (cover || opener).getBoundingClientRect();
  if (!r.width) return;
  origin = {
    at: performance.now(),
    rect: { left: cover ? r.left : r.left + 20, top: r.top, width: cover ? r.width : 30 },
  };
}

export function initTheme16() {
  new MutationObserver(mount).observe(els.mainCanvas, { childList: true });
  new MutationObserver(mount).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  document.addEventListener("click", rememberOrigin, true);
  document.addEventListener("keydown", rememberOrigin, true);
  plug.addEventListener("click", () => {
    if (state.libraryView === "home" && slotGame) nav.openGamePage(slotGame.id);
  });
  nav.launchEffects.push(blowAndPlay);
  nav.rouletteEffects.push(startRoulette);
}
