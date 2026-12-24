/* Canais theme, the wall: each game is a set showing its own channel. Only the page on screen and
   its neighbors exist in the document, so a library of thousands costs the same as a small one. */
import { state, els, nav } from "./state.js";
import { escapeHtml, getCoverUrl, getGameById, toggleGameInList } from "./api.js";
import { paintNoiseTv, paintSceneTv } from "./scene-canais.js";
import { calmTv, channelTv, fitTv, iconsTv, lightOfTv, makeTv, nowTv, paintingTv, phaseTv, prismTv, sealTv, sfxTv } from "./stage-canais.js";

const REST_MS = 90; // the pointer has to stay this long before the set changes channel
const BURST = 0.34; // seconds of static
const COVER_AT = 0.14; // when the cover comes back, still inside the static

let wall = null; // { root, track, prev, next, ids, cols, per, w, h, gap, page, key }
let lit = null; // { el, canvas, cover, game, at } the set that is on
let restTimer = 0;
const places = new Map(); // which game was on in each wall (library, each list)
let onSelect = () => {};
let openFrom = () => {};
/** select(game): a set was turned on. open(tile): it is about to become the whole screen. */
export function wireWallTv({ select, open }) {
  onSelect = select;
  openFrom = open;
}

export const wallTv = () => wall;
export const wallGameTv = () => (wall && lit?.el.isConnected ? lit.game : null);
export const litTileTv = () => (lit?.el.isConnected ? lit.el : null);
const reveal = (cover) => cover && (cover.style.opacity = "");

function paintStill(canvas, game) {
  const ctx = fitTv(canvas, 420);
  paintSceneTv(ctx, canvas.width, canvas.height, phaseTv(game), game);
}

/** Turns a set off. Whatever it was showing, static included, gives way to its still picture. */
function putOut() {
  clearTimeout(restTimer);
  if (!lit) return;
  const { el, canvas, cover, game } = lit;
  lit = null;
  el.classList.remove("is-lit", "pad-first");
  reveal(cover);
  if (el.isConnected) paintStill(canvas, game);
}

function tile(game, removable) {
  const failed = state.coverLoadFailed.has(`${game.id}:${state.coverVersions[game.id] || game.coverVersion || 0}`);
  const el = makeTv("div", `tv-c${game.completed ? " is-gold" : ""}`);
  el.dataset.openGame = game.id;
  el.style.setProperty("--light", lightOfTv(game));
  el.setAttribute("role", "button");
  el.tabIndex = -1;
  el.setAttribute("aria-label", `Canal ${channelTv(game)}, ${game.title}${game.completed ? ", zerado" : ""}`);
  el.innerHTML = `<div class="spill-c"></div><div class="ring-c crt-c"></div><div class="bez-c crt-c"></div><div class="hole-c crt-c"></div>
    <div class="scr-c crt-c"><canvas></canvas><div class="cov-c">${failed ? "" : `<img src="${getCoverUrl(game)}" alt="" />`}<span>${escapeHtml(game.title)}</span></div><div class="haze-c"></div><div class="gloss-c"></div></div>
    ${game.completed ? sealTv : ""}${game.isRunning || state.runningGameIds.has(game.id) ? '<i class="live-c" title="Em execução"></i>' : ""}
    ${removable ? '<button type="button" class="drop-c" title="Tirar desta lista" aria-label="Tirar desta lista">✕</button>' : ""}`;
  const img = el.querySelector("img");
  if (!img) el.classList.add("no-cover");
  img?.addEventListener("error", () => el.classList.add("no-cover"), { once: true });
  return el;
}

const EMPTY = `<div class="bez-c crt-c"></div><div class="hole-c crt-c"></div><div class="scr-c crt-c">${prismTv}</div>`;

/** Builds the sets of the pages around the current one and lets go of the far ones. */
function furnish() {
  [...wall.track.children].forEach((sheet, p) => {
    const near = Math.abs(p - wall.page) <= 1;
    if (!near) return void sheet.replaceChildren();
    if (sheet.childElementCount) return;
    const made = [];
    for (let i = p * wall.per; i < (p + 1) * wall.per; i++) {
      const game = getGameById(wall.ids[i]);
      if (!game) {
        sheet.append(makeTv("div", "tv-c is-empty", EMPTY));
        continue;
      }
      const el = tile(game, wall.removeFrom);
      sheet.append(el);
      made.push([el, game]);
    }
    for (const [el, game] of made) paintStill(el.querySelector("canvas"), game);
  });
}

function measure() {
  const W = wall.root.clientWidth;
  const H = wall.root.clientHeight;
  const size = document.documentElement.dataset.cardSize;
  const wide = { sm: 5, lg: 3 }[size] || 4;
  const cols = Math.max(2, W < 1000 ? wide - 1 : wide);
  const rows = Math.max(1, (size === "sm" ? 4 : size === "lg" ? 2 : 3) - (H < 400 ? 1 : 0));
  const gap = Math.max(14, Math.min(34, H * 0.045));
  const h = Math.max(60, Math.floor(Math.min((H - 40 - gap * (rows - 1)) / rows, (W - 170 - gap * (cols - 1)) / cols / 1.58)));
  Object.assign(wall, { cols, rows, per: cols * rows, w: Math.floor(h * 1.58), h, gap });
}

/** ids: what to show, in order. key: remembers the place of each wall. */
export function layoutWallTv(root, ids, key, { removeFrom = null, first = "" } = {}) {
  putOut();
  const track = makeTv("div", "track-c");
  const prev = makeTv("button", "turn-c is-prev", iconsTv.left);
  const next = makeTv("button", "turn-c is-next", iconsTv.right);
  prev.setAttribute("aria-label", "Página anterior");
  next.setAttribute("aria-label", "Próxima página");
  root.append(track, prev, next);
  wall = { root, track, prev, next, ids, key, page: 0, removeFrom };
  measure();
  const pages = Math.max(1, Math.ceil(ids.length / wall.per));
  root.style.cssText = `--cols:${wall.cols}; --tw:${wall.w}px; --th:${wall.h}px; --gap:${wall.gap}px;`;
  for (let p = 0; p < pages; p++) track.append(makeTv("div", "sheet-c"));
  prev.addEventListener("click", () => turnWallTv(-1));
  next.addEventListener("click", () => turnWallTv(1));
  root.addEventListener("mousemove", onPoint);
  root.addEventListener("click", onClick);
  root.addEventListener("wheel", onWheel, { passive: true });
  paintingTv("wall", paint);
  const kept = ids.indexOf(places.get(key) || first);
  selectTileTv(Math.max(0, kept), { quiet: true, settled: true });
}

export function dropWallTv() {
  putOut();
  wall = null;
  paintingTv("wall", null);
}

/** rest: only change channel if the pointer is still there in a moment. settled: no static. */
export function selectTileTv(i, { quiet = false, rest = false, settled = false } = {}) {
  if (!wall) return;
  const id = wall.ids[i];
  const page = Math.floor(Math.max(0, i) / wall.per);
  const turned = page !== wall.page;
  wall.page = page;
  wall.track.style.transform = `translateX(${-page * 100}%)`;
  wall.prev.hidden = page === 0;
  wall.next.hidden = (page + 1) * wall.per >= wall.ids.length;
  furnish();
  if (!id) return;
  const el = wall.track.children[page].children[i % wall.per];
  if (lit?.el === el) return;
  putOut();
  const game = getGameById(id);
  places.set(wall.key, id);
  lit = { el, canvas: el.querySelector("canvas"), cover: el.querySelector(".cov-c"), game, at: Infinity };
  el.classList.add("is-lit", "pad-first");
  const turnOn = () => {
    if (lit?.el !== el) return;
    lit.at = nowTv();
    if (!quiet) sfxTv(turned ? "page" : "move");
  };
  if (settled) lit.at = nowTv() - 1;
  else if (rest) restTimer = setTimeout(turnOn, REST_MS);
  else turnOn();
  onSelect(game);
}

/** Shows a game that may be on another page. Returns false when it is not on this wall. */
export function findOnWallTv(id, options) {
  const i = wall ? wall.ids.indexOf(id) : -1;
  if (i < 0) return false;
  selectTileTv(i, options);
  return true;
}

const indexNow = () => (lit ? wall.ids.indexOf(lit.game.id) : 0);

export function turnWallTv(by) {
  if (!wall) return;
  const to = wall.page + by;
  if (to < 0 || to * wall.per >= wall.ids.length) return;
  selectTileTv(Math.min(wall.ids.length - 1, Math.max(0, indexNow() + by * wall.per)));
}

/** Arrows and controller. False when the selection leaves the wall upwards or downwards. */
export function moveOnWallTv(dir) {
  if (!wall || !lit) return false;
  const i = indexNow();
  const rows = wall.rows;
  let page = wall.page;
  let col = i % wall.cols;
  let row = Math.floor((i % wall.per) / wall.cols);
  if (dir === "up" || dir === "down") {
    row += dir === "up" ? -1 : 1;
    if (row < 0 || row >= rows) return false;
  } else {
    col += dir === "left" ? -1 : 1;
    if (col < 0) {
      if (!page) return true;
      page--;
      col = wall.cols - 1;
    }
    if (col >= wall.cols) {
      if ((page + 1) * wall.per >= wall.ids.length) return true;
      page++;
      col = 0;
    }
  }
  let to = page * wall.per + row * wall.cols + col;
  if (to >= wall.ids.length) {
    if (page === wall.page) return dir !== "down";
    to = wall.ids.length - 1;
  }
  selectTileTv(to);
  return true;
}

let mouseX = -1;
let mouseY = -1;
function onPoint(e) {
  if (e.clientX === mouseX && e.clientY === mouseY) return; // the page moved, not the mouse
  mouseX = e.clientX;
  mouseY = e.clientY;
  const el = e.target.closest(".tv-c[data-open-game]");
  if (!wall || !el || el === lit?.el || el.parentElement !== wall.track.children[wall.page]) return;
  selectTileTv(wall.ids.indexOf(el.dataset.openGame), { rest: true });
}

function onClick(e) {
  const el = e.target.closest(".tv-c[data-open-game]");
  if (!el) return;
  const id = el.dataset.openGame;
  if (e.target.closest(".drop-c")) return void toggleGameInList(wall.removeFrom, id, false);
  selectTileTv(wall.ids.indexOf(id), { quiet: true });
  openFrom(el);
  nav.openGamePage(id);
}

let wheelAt = 0;
function onWheel(e) {
  if (nowTv() - wheelAt < 0.45 || Math.abs(e.deltaY) < 8) return;
  wheelAt = nowTv();
  turnWallTv(e.deltaY > 0 ? 1 : -1);
}

function paint(t) {
  if (!lit || calmTv.matches || !els.mainCanvas.contains(lit.el)) return;
  const { canvas, cover, game } = lit;
  const age = t - lit.at;
  if (age < 0) return;
  const ctx = canvas.getContext("2d");
  paintSceneTv(ctx, canvas.width, canvas.height, phaseTv(game) + Math.max(0, age - 0.1), game);
  if (age < BURST) paintNoiseTv(ctx, canvas.width, canvas.height, t, 1 - Math.max(0, age - COVER_AT) / (BURST - COVER_AT));
  cover.style.opacity = age < COVER_AT ? 0 : "";
}

/** The sets of the page in sight turn on one by one, from the middle (after the start screen). */
export function switchOnTv() {
  if (!wall || calmTv.matches) return;
  [...wall.track.children[wall.page].children].forEach((el, i) => {
    const dx = (i % wall.cols) - (wall.cols - 1) / 2;
    const dy = Math.floor(i / wall.cols) - (wall.rows - 1) / 2;
    el.animate([{ opacity: 0, transform: "scale(1, 0.02)" }, { opacity: 1, transform: "scale(1, 0.02)", offset: 0.3 }, {}], {
      duration: 380,
      delay: Math.hypot(dx, dy) * 95,
      fill: "backwards",
      easing: "ease-out",
    });
  });
}
