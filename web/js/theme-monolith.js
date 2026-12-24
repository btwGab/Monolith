/* Monolith theme: the hall of slabs. Every game is a black slab standing on a mirrored floor, and
   the chosen one is lit by the colors of its cover. The 3D is in hall-monolith.js and the look in
   css/09-theme-monolith.css.
   This module only acts while the theme is on: it watches the main canvas and rearranges each page
   after it is rendered, moving the app's own nodes so every button keeps working. Without WebGL2
   the pages stay as the app draws them. */
import { state, els, nav } from "./state.js";
import {
  escapeHtml, formatDateTime, formatHoursDetailed, formatIsoDateBr, formatRelativeTime, getCoverUrl, getGameById, getRecentGames,
} from "./api.js";
import { renderContinueHero, wireHeroPlay } from "./home.js";
import { pickRandomGame } from "./stats.js";
import { wireArrowKeys } from "./arrow-keys.js";
import { SlabHall } from "./hall-monolith.js";

const root = document.documentElement;
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const isOn = () => root.dataset.theme === "monolith";
const isRunning = (g) => Boolean(g && (g.isRunning || state.runningGameIds.has(g.id)));
const sfx = (kind) => window.MonolithAudio?.play(kind);
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const nextFrame = () => Promise.race([new Promise(requestAnimationFrame), wait(60)]); // a hidden window has no frames
const el = (html) => {
  const t = document.createElement("template");
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
};

let mounted = false;
let hall = null;
let canvas = null;
let failures = 0; // how many times the 3D was lost; it is given up after a few
let view = ""; // home | game | hof | stats | play | "" (a page without the hall)
let busy = ""; // "play" or "luck" while one of the long animations runs
let lastPage = "";

// ==================== LIGHT OF EACH COVER ====================
const GOLD = [1, 0.72, 0.26];
const FROST = [0.62, 0.66, 0.78];
const lights = new Map(); // cover key -> color of the light
const css = (c, a = 1) => `rgba(${c.map((v) => Math.round(v * 255)).join(",")},${a})`;
const coverKey = (g) => `${g.id}:${state.coverVersions[g.id] || g.coverVersion || 0}`;

function hueColor(h, s, l) {
  const f = (n) => {
    const k = (n + h * 12) % 12;
    return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [f(0), f(8), f(4)];
}
function hueOf(r, g, b) {
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (!d) return 0;
  const h = max === r ? (g - b) / d : max === g ? 2 + (b - r) / d : 4 + (r - g) / d;
  return ((h / 6) % 1 + 1) % 1;
}

/** The light a cover gives off: its most vivid hue, brightened. Gray covers give white light. */
function readLight(img) {
  const cv = Object.assign(document.createElement("canvas"), { width: 40, height: 40 });
  const ctx = cv.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, 40, 40);
  const px = ctx.getImageData(0, 0, 40, 40).data;
  const bins = new Array(24).fill(0);
  let total = 0;
  for (let i = 0; i < px.length; i += 4) {
    const [r, g, b] = [px[i] / 255, px[i + 1] / 255, px[i + 2] / 255];
    const v = Math.max(r, g, b);
    const s = v ? 1 - Math.min(r, g, b) / v : 0;
    if (s <= 0.25 || v <= 0.2) continue;
    bins[Math.floor(hueOf(r, g, b) * 24) % 24] += s * s * v;
    total += s * s * v;
  }
  const near = bins.map((n, i) => n + 0.5 * (bins.at(i - 1) + bins[(i + 1) % 24]));
  const best = near.indexOf(Math.max(...near));
  return hueColor((best + 0.5) / 24, 0.2 + 0.6 * Math.min(1, total / 180), 0.62);
}

/** Before the cover arrives, the light has the color of the console. */
function lightOf(game) {
  const known = lights.get(coverKey(game));
  if (known) return known;
  const n = parseInt(String(game.accent || "#9ca0ab").slice(1), 16);
  return hueColor(hueOf((n >> 16) & 255, (n >> 8) & 255, n & 255), 0.45, 0.62);
}

/** Front of the slab of a game that has no cover: its name, engraved. */
function engraved(game) {
  const cv = Object.assign(document.createElement("canvas"), { width: 420, height: 610 });
  const c = cv.getContext("2d");
  c.fillStyle = "#0b0b0e";
  c.fillRect(0, 0, 420, 610);
  const glow = c.createRadialGradient(60, 610, 0, 60, 610, 620);
  glow.addColorStop(0, css(lightOf(game), 0.42));
  glow.addColorStop(1, "transparent");
  c.fillStyle = glow;
  c.fillRect(0, 0, 420, 610);
  c.fillStyle = "#f4f4f8";
  c.font = '300 50px "Segoe UI Variable Display", "Segoe UI", sans-serif';
  const lines = [""];
  for (const word of game.title.split(/\s+/)) {
    const longer = `${lines.at(-1)} ${word}`.trim();
    if (c.measureText(longer).width > 340 && lines.at(-1)) lines.push(word);
    else lines[lines.length - 1] = longer;
  }
  lines.slice(0, 7).forEach((line, i) => c.fillText(line, 40, 88 + i * 58, 340));
  c.font = '400 25px "Segoe UI", sans-serif';
  c.fillStyle = "#a5a5af";
  c.fillText(game.consoleShortName, 40, 566, 340);
  return cv;
}

// ==================== WHAT STANDS IN THE HALL ====================
const SLAB = { w: 1.42, h: 2, d: 0.34 };
const slabOf = (g, more) => {
  const light = lightOf(g);
  const key = coverKey(g);
  return {
    key: g.id, coverKey: key, src: state.coverLoadFailed.has(key) ? "" : getCoverUrl(g), label: () => engraved(g), ...SLAB,
    color: light, edge: g.completed ? GOLD : light, trim: g.completed ? 1 : 0, rise: 1, ...more,
  };
};

const CAMERAS = {
  // text on the left, the chosen slab right after it, the others going away to the right
  home: (a) => ({ x: -0.75, y: 1.0, z: 4.7, f: 2.6, ox: a > 2.2 ? -0.1 : 0.06, oy: 0.12 }),
  game: () => ({ x: -0.6, y: 1.06, z: 4.0, f: 2.62, ox: 0.26, oy: 0.12 }),
  play: () => ({ x: 0, y: 1.05, z: 4.6, f: 2.3, ox: 0, oy: 0.02 }),
  hof: () => ({ x: 0, y: 1.0, z: 5.6, f: 2.1, ox: 0, oy: 0.2 }),
  stats: () => ({ x: 0, y: 0.95, z: 6.2, f: 2.35, ox: 0, oy: -0.28 }),
};

let queue = []; // ids of the games standing in the home, the chosen one at queue[head]
let head = 0;
let recentKey = "";
let offsets = new Map();
const current = () => getGameById(queue[head]);

/** The line is made of the recent games. A game opened from elsewhere joins it. */
function refreshQueue() {
  if (busy) return;
  const recent = getRecentGames().slice(0, 8);
  const games = [...recent];
  for (const g of state.library.games) {
    if (games.length >= 6) break;
    if (!games.includes(g)) games.push(g);
  }
  const key = games.map((g) => g.id).join("|");
  if (key === recentKey && queue.every(getGameById)) return;
  const chosen = recentKey ? queue[head] : "";
  recentKey = key;
  queue = games.map((g) => g.id);
  head = 0;
  if (chosen && getGameById(chosen)) choose(chosen);
}

/** Puts a game at the front of the line, right after the current one if it was not there. */
function choose(id) {
  if (!queue.includes(id)) {
    queue.splice(head + 1, 0, id);
    if (queue.length > 9) queue.splice((head + queue.length - 1) % queue.length, 1);
  }
  head = queue.indexOf(id);
}

function placeQueue(fast) {
  const n = queue.length;
  const next = new Map();
  const speed = fast ? { rate: 15, riseRate: 24 } : {};
  const alone = view === "game" || view === "play";
  const list = [];
  queue.forEach((id, i) => {
    const g = getGameById(id);
    if (!g) return;
    const o = (((i - head) % n) + n) % n;
    const before = offsets.get(id);
    next.set(id, o);
    const seat = o === 0 ? { x: 0, z: 0, rot: 0.34 } : { x: 1.95 + (o - 1) * 1.3, z: -1.25 - (o - 1) * 1.02, rot: 0.06 };
    const wrapped = before !== undefined && Math.abs(o - before) > n / 2 && n > 2;
    list.push(
      slabOf(g, {
        ...seat,
        ...speed,
        rise: o > 7 || (alone && o > 0) ? 0 : 1,
        lit: o === 0 ? 1 : 0,
        seam: o === 0 ? 1 : 0.5 / (1 + o * 0.25),
        via: wrapped ? (o > before ? { x: fast ? -0.7 : -1.3, z: fast ? -0.6 : 0.5 } : {}) : null,
      })
    );
  });
  offsets = next;
  hall.place(list);
}

let standing = ""; // whose slabs are in the hall: the home and the game page share theirs
function setScene() {
  if (!hall || !canvas.isConnected || !view) return;
  hall.fit();
  hall.goal = CAMERAS[view](canvas.clientWidth / Math.max(1, canvas.clientHeight));
  const scene = view === "hof" || view === "stats" ? view : "games";
  if (scene !== standing) {
    standing = scene;
    offsets = new Map();
    hall.clear();
  }
  hall.setWall(view === "game" ? getGameById(state.selectedGameId)?.bannerUrl || "" : "");
  if (view === "stats") placeDays();
  else if (view === "hof") placeHof();
  else placeQueue();
  awake();
}

function readColors() {
  const style = getComputedStyle(root);
  const num = (name) => style.getPropertyValue(name).trim().split(/\s+/).map(Number);
  if (hall) hall.look = { ground: num("--hall-ground"), haze: num("--hall-haze"), base: num("--hall-stone") };
}

function startHall() {
  if (hall || failures > 2) return;
  canvas = el(`<canvas class="hall-m" aria-hidden="true"></canvas>`);
  try {
    hall = new SlabHall(canvas);
    standing = "";
  } catch (err) {
    console.warn(`Monolith: sem o salão em 3D (${err.message})`);
    failures = 9;
    return;
  }
  hall.onCover = (key, img) => {
    if (key && !lights.has(key)) lights.set(key, readLight(img));
    if (!busy) setScene();
    awake();
  };
  const mine = hall;
  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    if (hall !== mine) return;
    failures++;
    hall = null;
    setTimeout(() => mounted && nav.renderMainCanvas(), 600); // builds another one, or shows the plain pages
  });
  readColors();
}

function dropHall() {
  const old = hall;
  hall = null;
  canvas?.remove();
  old?.gl.getExtension("WEBGL_lose_context")?.loseContext();
}

let frameId = 0;
let lastFrame = 0;
let touched = 0;
const awake = () => (touched = performance.now());
const bootPlaying = () => Boolean(window.MonolithBoot?.covers());

// ==================== START SCREEN (boot.js) ====================
const IDLE_MS = 3 * 60 * 1000; // it comes back after this long without input
let lastInput = performance.now();
let warm = false;

function restWhenIdle(now) {
  if (state.runningGameIds.size || busy) lastInput = now; // the count starts when the game ends
  if (now - lastInput < IDLE_MS || overlayOpen() || state.library?.settings?.bootIntro === false) return;
  if (document.activeElement?.matches("input:not([type='checkbox']), textarea, select")) return;
  window.MonolithPad?.blur();
  window.MonolithBoot?.play({ idle: true });
}

/** The door opens: the slabs of the page rise behind it. */
function onEnter() {
  lastInput = performance.now();
  if (!mounted) return;
  standing = "";
  setScene();
  reveal([...(els.mainCanvas.querySelector(".stage-m :is(.home-hero-info, .gp-hero-info)")?.children || [])]);
}

function loop(now) {
  frameId = requestAnimationFrame(loop);
  if (bootPlaying()) {
    lastInput = lastFrame = now;
    if (!warm && hall && now > 2600) warm = hall.render() || true; // the first drawing is slow: it happens while nobody sees it
    return;
  }
  restWhenIdle(now);
  const still = now - touched;
  if (still > 2500 && now - lastFrame < 30) return; // nothing changing: half the frames are enough
  if (still > 1200 && calm.matches) return;
  const dt = Math.min(0.05, Math.max(0, (now - lastFrame) / 1000)); // the first frame may carry an older time
  lastFrame = now;
  if (!hall || !canvas.isConnected) return;
  if (els.mainCanvas.scrollTop > canvas.clientHeight) return;
  if (!busy && still > 2500 && state.runningGameIds.size && !document.hasFocus()) return; // someone is playing: leave the computer alone
  hall.step(dt, calm.matches);
  hall.render();
  if (view === "stats") placeDayLabels();
}

// ==================== PIECES ====================
const facts = (list) => list.filter(Boolean).map((t) => `<span>${escapeHtml(t)}</span>`).join("");
const played = (g) => (g.playtimeSeconds > 0 ? `${formatHoursDetailed(g.playtimeSeconds)} de jogo` : g.lastPlayed || g.completed ? "" : "Ainda não jogado");
const scrollUp = () => els.mainCanvas.scrollTo({ top: 0, behavior: calm.matches ? "auto" : "smooth" });

/** The words are uncovered from left to right, one line after another. */
function reveal(items) {
  if (calm.matches) return;
  items.forEach((item, i) =>
    item.animate(
      [{ opacity: 0, clipPath: "inset(0 100% 0 0)" }, { opacity: 1, clipPath: "inset(-20% -5% -30% -5%)" }],
      { duration: 460, delay: 60 + i * 45, easing: "cubic-bezier(.2,.8,.2,1)", fill: "backwards" }
    )
  );
}

// ==================== HOME ====================
const homeHero = () => els.mainCanvas.querySelector(".home-hero");

function layoutHome(entering) {
  let hero = homeHero();
  if (!hero || hero.querySelector(".hero-poster").dataset.openGame !== queue[head]) {
    // The app drew the page before knowing which game stands in front
    const right = el(renderContinueHero(current()));
    if (hero) hero.replaceWith(right);
    else els.mainCanvas.querySelector(".home-page").prepend(right);
    hero = right;
    nav.wireCommonActions(hero);
    wireHeroPlay(hero);
  }
  hero.classList.add("stage-m");
  hero.prepend(canvas);
  layoutHeroInfo(hero, current(), entering);
  return "home";
}

function layoutHeroInfo(hero, game, animate) {
  const info = hero.querySelector(".home-hero-info");
  hero.querySelector(".hero-meta").innerHTML = facts([game.consoleName, played(game), game.lastPlayed && `Jogado ${formatRelativeTime(game.lastPlayed).toLowerCase()}`]);
  const luck = el(`<button type="button" class="btn btn-secondary" title="Escolhe um jogo que você ainda não zerou">Sortear jogo</button>`);
  luck.addEventListener("click", () => pickRandomGame(true));
  const deck = hero.querySelector(".hero-actions");
  deck.append(luck);
  deck.firstElementChild.classList.add("pad-first");
  const ticks = el(`<div class="ticks-m" role="group" aria-label="Jogos no salão"></div>`);
  queue.forEach((id, i) => {
    const g = getGameById(id);
    const tick = el(`<button type="button" tabindex="-1" class="${i === head ? "on" : ""}" title="${escapeHtml(g.title)}" aria-label="${escapeHtml(g.title)}" style="--lit:${css(lightOf(g))}"></button>`);
    tick.addEventListener("click", () => seat(i));
    ticks.append(tick);
  });
  info.append(ticks);
  if (animate) reveal([...info.children]);
}

/** Changes the game in the hero without rebuilding the shelves below it. */
function showHero(game, animate) {
  const hero = homeHero();
  if (!hero || !game) return;
  const padWasHere = hero.contains(window.MonolithPad?.current());
  const fresh = el(renderContinueHero(game));
  hero.querySelector(".home-hero-info").replaceWith(fresh.querySelector(".home-hero-info"));
  layoutHeroInfo(hero, game, animate);
  nav.wireCommonActions(hero.querySelector(".home-hero-info"));
  wireHeroPlay(hero);
  if (padWasHere) window.MonolithPad.focusFirst();
}

/** Brings one slab of the line to the front. */
function seat(i) {
  if (busy || view !== "home") return;
  head = (i + queue.length) % queue.length;
  sfx("step");
  setScene();
  showHero(current(), true);
}

// ==================== GAME PAGE ====================
let lastCompleted = null; // to notice the moment a game is marked as finished
let fresh = ""; // game finished just now, still to be uncovered in the hall of fame

function layoutGame(game, entering) {
  const page = els.mainCanvas.querySelector(".game-page");
  const hero = page?.querySelector(".gp-hero");
  const info = page?.querySelector(".gp-hero-info");
  const sections = [...(page?.querySelectorAll(".gp-body > .gp-sect") || [])];
  if (!hero || !info || sections.length < 3) return ""; // still arranged by another theme
  if (queue[head] !== game.id) choose(game.id);
  hero.classList.add("stage-m");
  hero.prepend(canvas);
  const back = el(`<button type="button" class="btn back-m">Voltar</button>`);
  back.addEventListener("click", () => nav.openLibraryHome());
  info.prepend(back);
  page.querySelector("#gp-play-btn")?.classList.add("pad-first");

  const [about, notes, prints] = sections;
  const runs = (state.library.sessions || []).filter((s) => s.gameId === game.id);
  const row = (label, value) => (value ? `<div><dt>${label}</dt><dd>${escapeHtml(value)}</dd></div>` : "");
  const sheet = el(`
    <dl class="gp-sect sheet-m">
      ${row("Tempo jogado", game.playtimeSeconds > 0 ? formatHoursDetailed(game.playtimeSeconds) : "Ainda não jogado")}
      ${row("Última sessão", game.lastPlayed ? formatRelativeTime(game.lastPlayed) : "")}
      ${row("Emulador", game.emulatorName)}
      ${row("Zerado em", game.completed ? formatIsoDateBr(game.completedAt) : "")}
      ${row("Vezes zerado", game.completions > 1 ? `${game.completions}` : "")}
    </dl>`);
  const longest = Math.max(1, ...runs.slice(0, 5).map((s) => s.durationSec));
  const history = el(`
    <div class="gp-sect">
      <div class="gp-sect-head"><h3 class="gp-sect-title">Últimas sessões</h3></div>
      ${
        runs.length
          ? `<ol class="runs-m">${runs.slice(0, 5).map((s) => `<li><span>${escapeHtml(formatDateTime(s.startedAt || s.endedAt))}</span><i style="--k:${(s.durationSec / longest).toFixed(3)}"></i><span>${escapeHtml(formatHoursDetailed(s.durationSec))}</span></li>`).join("")}</ol>`
          : `<p class="gp-synopsis-text gp-synopsis-empty">Nenhuma ainda. A próxima vez que você jogar aparece aqui.</p>`
      }
    </div>`);
  about.after(sheet);
  notes.after(history);
  if (game.completed && game.verdict) prints.before(el(`<blockquote class="verdict-m">${escapeHtml(game.verdict)}</blockquote>`));
  hero.classList.add("has-sheet");
  if (entering) reveal([...info.children]);

  const justFinished = lastCompleted?.id === game.id && !lastCompleted.completed && game.completed;
  lastCompleted = { id: game.id, completed: Boolean(game.completed) };
  if (justFinished) celebrate(game);
  else if (!game.completed && fresh === game.id) fresh = "";
  return "game";
}

/** Gold light climbs both sides of the slab (the hall eases it) while it crosses the title. */
function celebrate(game) {
  fresh = game.id;
  sfx("gold");
  scrollUp();
  const title = els.mainCanvas.querySelector(".gp-title");
  if (!title || calm.matches) return;
  title.classList.add("gilded-m");
  setTimeout(() => title.classList.remove("gilded-m"), 3600);
}

// ==================== HALL OF FAME ====================
let hofId = "";
const PLACES = 60; // marks shown at a time below the chosen slab

/** Every game has its place: console by console, then by name. Finished ones end up spread among the rest. */
function hofList() {
  const order = new Map(state.library.consoles.map((c, i) => [c.id, i]));
  return [...state.library.games].sort((a, b) => order.get(a.consoleId) - order.get(b.consoleId) || a.title.localeCompare(b.title, "pt-BR"));
}
const uncovered = (g) => Boolean(g.completed && fresh !== g.id);
const hofLight = (g, chosen) => (chosen ? (uncovered(g) ? 1 : 0.5) : uncovered(g) ? 0.14 : 0);

function placeHof() {
  const games = hofList();
  const at = games.findIndex((g) => g.id === hofId);
  const list = [];
  for (let i = Math.max(0, at - 5); i <= Math.min(games.length - 1, at + 5); i++) {
    const g = games[i];
    const o = i - at;
    const open = uncovered(g);
    list.push(
      slabOf(g, {
        key: `hof-${g.id}`, x: o * 1.72 + Math.sign(o) * 0.28, z: o ? -0.75 - Math.abs(o) * 0.42 : 0, rot: o ? 0.02 : 0.26,
        lit: hofLight(g, !o), seam: open ? (o ? 0.5 : 1) : o ? 0.14 : 0.6,
        open: open ? 1 : 0, trim: open ? 1 : 0, edge: open ? GOLD : FROST, color: open ? (o ? GOLD : lightOf(g)) : FROST,
      })
    );
  }
  hall.place(list);
}

function layoutHof(entering) {
  const page = els.mainCanvas.querySelector(".stats-page");
  const games = hofList();
  if (!page || !games.length) return "";
  if (entering || !getGameById(hofId)) {
    // It opens on the last finished game. One finished just now is uncovered in front of the person
    const last = games.filter((g) => g.completed).sort((a, b) => (b.completedAt || "").localeCompare(a.completedAt || ""))[0];
    hofId = getGameById(fresh)?.id || last?.id || games[0].id;
  }
  const stage = el(`<section class="stage-m hof-m"><div class="hof-copy-m"></div></section>`);
  stage.prepend(canvas);
  stage.append(page.querySelector(".stats-hero"));
  page.replaceChildren(stage);
  page.classList.add("is-stage");
  hofCopy(entering);
  if (!fresh || !entering) return "hof";
  const id = fresh;
  setTimeout(() => {
    if (fresh !== id || view !== "hof") return;
    fresh = "";
    sfx("gold");
    setScene();
    hofCopy();
  }, calm.matches ? 0 : 1500);
  return "hof";
}

function hofCopy(animate) {
  const copy = els.mainCanvas.querySelector(".hof-copy-m");
  const games = hofList();
  const at = games.findIndex((g) => g.id === hofId);
  const g = games[at];
  if (!copy || !g) return;
  const open = uncovered(g);
  const when = open && g.completedAt ? `Zerado em ${formatIsoDateBr(g.completedAt)}` : "";
  const from = Math.max(0, Math.min(games.length - PLACES, at - PLACES / 2));
  const padWasHere = copy.contains(window.MonolithPad?.current());
  copy.innerHTML = `
    <h1 class="${open ? "" : "is-veiled"}">${escapeHtml(g.title)}</h1>
    <p class="hero-meta">${facts([g.consoleName, when, played(g), open && g.completions > 1 ? `${g.completions} vezes` : ""])}</p>
    <p class="hof-says ${open ? "" : "is-veiled"}">${open ? (g.verdict ? `“${escapeHtml(g.verdict)}”` : "") : "Zere este jogo para revelar a capa"}</p>
    <button type="button" class="btn btn-secondary pad-first">Ver página do jogo</button>
    <div class="places-m">${games.slice(from, from + PLACES).map((x) => `<button type="button" tabindex="-1" data-place="${escapeHtml(x.id)}" class="${uncovered(x) ? "won" : ""} ${x === g ? "on" : ""}" title="${escapeHtml(x.title)}"></button>`).join("")}</div>
    <p class="hof-count-m"><b>${games.filter((x) => x.completed).length}</b> de ${games.length} jogos zerados</p>`;
  copy.querySelector(".btn").addEventListener("click", () => nav.openGamePage(hofId));
  copy.querySelectorAll("[data-place]").forEach((b) => b.addEventListener("click", () => pickHof(b.dataset.place)));
  if (padWasHere) window.MonolithPad.focusFirst();
  if (animate) reveal([...copy.children].slice(0, 4));
}

function pickHof(id) {
  if (!id || id === hofId || view !== "hof") return;
  hofId = id;
  sfx("step");
  setScene();
  hofCopy(true);
}
function stepHof(dir) {
  const games = hofList();
  pickHof(games[games.findIndex((g) => g.id === hofId) + dir]?.id);
}

// ==================== STATISTICS ====================
let dayAt = -1; // chosen day, counted from today backwards
const DAY = { weekday: "long", day: "numeric", month: "long" };

function days() {
  const now = new Date();
  const byDay = new Map();
  for (const s of state.library.sessions || []) {
    const key = new Date((s.endedAt || s.startedAt || 0) * 1000).toDateString();
    if (!byDay.has(key)) byDay.set(key, []);
    byDay.get(key).push(s);
  }
  const range = state.activityRangeDays || 14;
  return Array.from({ length: range }, (_, i) => {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (range - 1 - i));
    const runs = byDay.get(date.toDateString()) || [];
    return { date, sec: runs.reduce((n, s) => n + (s.durationSec || 0), 0), titles: [...new Set(runs.map((s) => getGameById(s.gameId)?.title).filter(Boolean))] };
  });
}

function placeDays() {
  const list = days();
  const most = Math.max(1, ...list.map((d) => d.sec));
  const { z, f } = CAMERAS.stats();
  const wide = list.length <= 14;
  const gap = ((2 * z * canvas.clientWidth) / Math.max(1, canvas.clientHeight) / f) * (0.86 / list.length);
  hall.place(
    list.map((d, i) => {
      const on = list.length - 1 - i === dayAt;
      return {
        key: `day${list.length}-${i}`, pillar: true, w: wide ? 0.2 : 0.12, d: 0.12, x: (i - (list.length - 1) / 2) * gap, z: 0, rot: 0.3,
        h: d.sec ? 0.22 + 1.5 * (d.sec / most) : 0.025, lit: 0, color: [0.93, 0.95, 1], rise: 1, riseRate: 3.2,
        seam: d.sec ? (on ? 1.15 : 0.62) : on ? 0.55 : 0.2, glow: d.sec ? (on ? 0.5 : 0.26) : 0,
      };
    })
  );
}

function placeDayLabels() {
  const list = els.mainCanvas.querySelectorAll(".day-m");
  list.forEach((b, i) => {
    const s = hall.slabs.get(`day${list.length}-${i}`);
    if (s) b.style.left = `${hall.project(s.x, 0, s.z).x}px`;
  });
}

function layoutStats(entering) {
  const page = els.mainCanvas.querySelector(".stats-page");
  const kpis = page?.querySelectorAll(".stats-kpi-card");
  const panels = page?.querySelectorAll(".stats-panel");
  if (!page || kpis?.length < 4 || panels?.length < 5) return "";
  const list = days();
  // It opens on the last day with something to show
  if (entering || dayAt < 0 || dayAt >= list.length) dayAt = Math.max(0, [...list].reverse().findIndex((d) => d.sec));
  const total = state.library.games.reduce((n, g) => n + (g.playtimeSeconds || 0), 0);
  const begun = state.library.games.filter((g) => g.playtimeSeconds > 0 || g.lastPlayed).length;
  const [diary, week, top, consoles, sessions] = panels;
  const stage = el(`
    <section class="stage-m days-stage-m">
      <div class="total-m"><h1>${escapeHtml(formatHoursDetailed(total))}</h1><p class="hero-meta">${facts(["em toda a biblioteca", `${begun} de ${state.library.games.length} jogos iniciados`])}</p></div>
      <div class="day-now-m" aria-live="polite"></div>
      <div class="days-m ${list.length > 14 ? "many" : ""}"></div>
    </section>`);
  stage.prepend(canvas);
  stage.append(page.querySelector(".stats-hero"));
  const range = diary.querySelector(".stats-subtabs");
  range.classList.add("range-m");
  stage.append(range);
  const holder = stage.querySelector(".days-m");
  list.forEach((d, i) => {
    const back = list.length - 1 - i;
    const b = el(`<button type="button" class="day-m" aria-label="${d.date.toLocaleDateString("pt-BR", DAY)}: ${d.sec ? formatHoursDetailed(d.sec) : "sem jogo"}"><span>${list.length <= 14 || back % 3 === 0 ? d.date.getDate() : ""}</span></button>`);
    for (const type of ["mouseenter", "focus", "click", "monolith:focus"]) b.addEventListener(type, () => pickDay(back));
    holder.append(b);
  });
  const figures = page.querySelector(".stats-kpi-grid");
  kpis[0].remove(); // the total is the title now
  const body = el(`<div class="stats-body-m"><div class="stack-m"></div><div class="stack-m"></div></div>`);
  body.prepend(figures);
  body.children[1].append(top);
  body.children[2].append(consoles, week);
  body.append(sessions);
  page.replaceChildren(stage, body);
  page.classList.add("is-stage");
  dayCopy(list);
  if (entering) reveal([...stage.querySelector(".total-m").children]);
  return "stats";
}

function dayCopy(list = days()) {
  const box = els.mainCanvas.querySelector(".day-now-m");
  const d = list[list.length - 1 - dayAt];
  if (!box || !d) return;
  const names = d.titles.slice(0, 3).join(", ") + (d.titles.length > 3 ? ` e mais ${d.titles.length - 3}` : "");
  box.innerHTML = `<b>${d.sec ? escapeHtml(formatHoursDetailed(d.sec)) : "Sem jogo"}</b><span>${d.date.toLocaleDateString("pt-BR", DAY)}</span><span>${escapeHtml(names)}</span>`;
  els.mainCanvas.querySelectorAll(".day-m").forEach((b, i, all) => b.classList.toggle("on", all.length - 1 - i === dayAt));
}

function pickDay(back) {
  if (back === dayAt || view !== "stats") return;
  dayAt = back;
  sfx("move");
  dayCopy();
  setScene();
}

// ==================== PRESSING PLAY ====================
const slit = el(`<div class="slit-m" hidden><div></div><p></p></div>`);

/** The slab turns its edge to you, light runs down it and the edge opens like a door. */
async function launch(game) {
  if (!isOn() || busy) return;
  sfx("door");
  const s = hall?.slabs.get(game.id);
  if (calm.matches || !s || !canvas.isConnected || queue[head] !== game.id) return;
  busy = "play";
  scrollUp();
  root.classList.add("launching-m");
  view = "play";
  setScene();
  Object.assign(s.goal, { rot: Math.PI / 4, lit: 0, seam: 0, trim: 0, rate: 4 });
  await wait(620);
  s.goal.seam = s.seam = 1.7;
  for (const t0 = performance.now(); performance.now() - t0 < 520; await nextFrame()) {
    s.goal.draw = ((performance.now() - t0) / 520) ** 1.6;
    awake();
  }
  s.goal.draw = 1;
  // The server only says it is running when the emulator really opened
  for (let i = 0; i < 20 && !isRunning(getGameById(game.id)); i++) await wait(80);
  if (hall && canvas.isConnected && isRunning(getGameById(game.id))) await openDoor(game, s);
  view = canvas?.isConnected ? pageKind() : "";
  busy = "";
  root.classList.remove("launching-m");
  setScene();
  if (slit.hidden) return;
  if (hall && canvas.isConnected) {
    hall.step(0, true);
    hall.render(); // the loop rests while the game is being played
  }
  await Promise.race([slit.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 700, easing: "ease-in" }).finished, wait(1000)]);
  slit.hidden = true;
  slit.classList.remove("open");
  slit.getAnimations({ subtree: true }).forEach((a) => a.cancel());
}

async function openDoor(game, s) {
  const box = canvas.getBoundingClientRect();
  const c = Math.cos(s.rot);
  const n = Math.sin(s.rot);
  const at = hall.project(s.x + (-s.w / 2 + 0.02) * c + 0.15 * n, 1, s.z + (s.w / 2) * n + 0.15 * c);
  slit.style.setProperty("--x", `${box.left + at.x}px`);
  slit.style.setProperty("--lit", css(lightOf(game)));
  slit.lastElementChild.textContent = game.title;
  slit.hidden = false;
  const door = slit.firstElementChild.animate(
    [{ transform: "scaleX(.004)", opacity: 0 }, { transform: "scaleX(.006)", opacity: 1, offset: 0.25 }, { transform: "scaleX(1)", opacity: 1 }],
    { duration: 620, easing: "cubic-bezier(.7,0,.25,1)", fill: "forwards" }
  );
  await Promise.race([door.finished, wait(900)]);
  slit.classList.add("open");
  await wait(1700);
}

// ==================== THE RAFFLE ====================
function startRaffle(pool, chosen, announce) {
  if (!isOn() || !hall) return "";
  if (!busy) runRaffle(pool, chosen, announce);
  return "own";
}

/** The slabs run past, each one lighting up for a moment, slower and slower, until the chosen one. */
async function runRaffle(pool, chosen, announce) {
  if (view !== "home") {
    nav.openLibraryHome();
    await null; // the page is arranged right after it is drawn
  }
  if (view !== "home") {
    announce();
    return nav.openGamePage(chosen.id);
  }
  busy = "luck";
  scrollUp();
  const others = pool.filter((g) => g.id !== chosen.id && g.id !== queue[head]).sort(() => Math.random() - 0.5).slice(0, 12);
  others.splice(Math.floor(Math.random() * (others.length + 1)), 0, chosen);
  const first = queue[head];
  queue = [first, ...others.map((g) => g.id).filter((id) => id !== first)];
  offsets = new Map();
  head = 0;
  const place = queue.indexOf(chosen.id);
  const steps = calm.matches ? place : place + (place < 9 ? queue.length : 0);
  root.classList.add("drawing-m");
  if (!calm.matches) {
    placeQueue(true);
    await wait(350); // time for the covers to arrive
  }
  for (let i = 1; i <= steps && view === "home"; i++) {
    head = i % queue.length;
    if (calm.matches) continue;
    sfx("move");
    awake();
    if (hall) placeQueue(true);
    const title = homeHero()?.querySelector(".home-hero-title");
    if (title) title.textContent = current()?.title || "";
    await wait(70 + 330 * (i / steps) ** 3);
  }
  await wait(calm.matches ? 0 : 260);
  busy = "";
  root.classList.remove("drawing-m");
  if (!mounted) return;
  sfx("rise");
  announce();
  // The recent games come back behind the chosen one
  queue = [chosen.id];
  head = 0;
  recentKey = "raffle";
  offsets = new Map();
  refreshQueue();
  if (view === "game") choose(state.selectedGameId);
  setScene();
  showHero(getGameById(chosen.id), true); // only when still in the home
}

// ==================== COVERS ON THE SHELVES ====================
const ratios = new Map(); // game id -> width / height, so a page drawn again does not jump
function fitCover(img) {
  const wrap = img.closest(".card-cover-wrap, .mgr-game-cover");
  if (!wrap || !img.naturalWidth) return;
  const ratio = (img.naturalWidth / img.naturalHeight).toFixed(4);
  ratios.set(img.dataset.gameId, ratio);
  wrap.style.setProperty("--ratio", ratio);
}
function fitCovers() {
  els.mainCanvas.querySelectorAll(".card-cover-img").forEach((img) => {
    const known = ratios.get(img.dataset.gameId);
    if (known) img.closest(".card-cover-wrap, .mgr-game-cover")?.style.setProperty("--ratio", known);
    if (img.complete) fitCover(img);
  });
}

/** The other covers of the shelf go dark around the one being looked at. A :has() for this takes seconds in a big library. */
let litShelf = null;
function lightShelf(e) {
  const card = mounted && e.type !== "pointerleave" ? e.target.closest?.(".game-card") : null;
  const shelf = card && (e.type === "pointerover" || card.matches(":focus-visible, .gp-focus")) ? card.closest(".games-grid, .shelf-scroll") : null;
  if (shelf === litShelf) return;
  litShelf?.classList.remove("lit-shelf-m");
  shelf?.classList.add("lit-shelf-m");
  litShelf = shelf;
}

// ==================== MARKS OF LIGHT THAT GLIDE ====================
const beam = el(`<i class="beam-m" aria-hidden="true"></i>`);
const seam = el(`<i class="seam-m" aria-hidden="true"></i>`);

function placeMarks() {
  const tab = document.querySelector(".main-tab.active");
  if (tab) Object.assign(beam.style, { left: `${tab.offsetLeft}px`, width: `${tab.offsetWidth}px` });
  const place = els.sidebar.querySelector(".sidebar-nav-btn.active");
  seam.style.opacity = place ? 1 : 0;
  if (place) Object.assign(seam.style, { top: `${place.offsetTop}px`, height: `${place.offsetHeight}px` });
}

// ==================== INPUT ====================
const stageOf = (target) => target.closest?.(".stage-m");
function slabUnder(e) {
  if (!hall || busy || e.target !== canvas || (view !== "home" && view !== "hof")) return null;
  const box = canvas.getBoundingClientRect();
  return hall.at(e.clientX - box.left, e.clientY - box.top);
}

function onPointer(e) {
  if (!mounted || !hall || !stageOf(e.target)) return;
  awake();
  const box = canvas.getBoundingClientRect();
  hall.sway.tx = ((e.clientX - box.left) / box.width) * 2 - 1;
  hall.sway.ty = 1 - ((e.clientY - box.top) / box.height) * 2;
  if (busy) return;
  const under = slabUnder(e);
  canvas.style.cursor = under ? "pointer" : "";
  for (const [key, s] of hall.slabs) {
    if (s.pillar || s.goal.gone || key === queue[head] || key === `hof-${hofId}`) continue;
    const game = view === "hof" && getGameById(key.slice(4));
    s.goal.lit = key === under ? 0.42 : game ? hofLight(game) : 0;
  }
}

function onStageClick(e) {
  const key = mounted && slabUnder(e);
  if (!key) return;
  if (view === "hof") {
    const id = key.slice(4);
    if (id === hofId) nav.openGamePage(id);
    else pickHof(id);
  } else if (key === queue[head]) nav.openGamePage(key);
  else if (queue.includes(key)) seat(queue.indexOf(key));
}

const overlayOpen = () => Boolean(document.querySelector(".modal-backdrop:not(.hidden), .gp-drawer.open, #shot-lightbox:not(.hidden)"));

/** With the main button focused, left and right walk through the hall. */
function takeInput(action) {
  if (busy) return true;
  if (!hall || overlayOpen() || (view !== "home" && view !== "hof")) return false;
  const focus = window.MonolithPad.current();
  const atTop = els.mainCanvas.scrollTop < canvas.clientHeight / 2;
  const onMain = focus ? focus.matches(".stage-m .pad-first") : atTop;
  if (!onMain) return false;
  if (action === "ok" && !focus && document.activeElement === document.body) {
    nav.openGamePage(view === "home" ? queue[head] : hofId);
    return true;
  }
  if (action === "left" || action === "right") {
    const dir = action === "left" ? -1 : 1;
    if (view === "home") seat(head + dir);
    else stepHof(dir);
    return true;
  }
  if (action === "down" && focus && view === "home") {
    window.MonolithPad.focus(focus.nextElementSibling);
    return true;
  }
  return false;
}

// ==================== MOUNTING ====================
function pageKind() {
  const page = state.mainTab === "library" ? state.libraryView : state.mainTab;
  if (page === "stats" && state.statsSubTab === "hof") return "hof";
  if (page === "game" && !getGameById(state.selectedGameId)) return "";
  if (page === "home" && !current()) return "";
  return ["home", "game", "hof", "stats"].includes(page) ? page : "";
}

/** Arranges the page around the hall. Returns its name, or "" when the hall is not part of it. */
function layoutPage(entering) {
  const kind = pageKind();
  if (kind === "home") return layoutHome(entering);
  if (kind === "game") return layoutGame(getGameById(state.selectedGameId), entering);
  if (kind === "hof") return layoutHof(entering);
  return kind === "stats" ? layoutStats(entering) : "";
}

/** The game in front of the hall is also the one in the home. */
function heroGame() {
  if (state.library) refreshQueue();
  return current() || null;
}

function mount() {
  if (!isOn()) {
    if (mounted) unmount();
    return;
  }
  if (!mounted) start();
  // Set on every page: a theme that is leaving clears them
  nav.heroGame = heroGame;
  window.MonolithPad.intercept = takeInput;
  if (!state.library) return;
  startHall();
  root.classList.toggle("no-hall", !hall);
  refreshQueue();
  const page = [state.mainTab, state.libraryView, state.selectedGameId, state.statsSubTab].join("|");
  const entering = page !== lastPage;
  lastPage = page;
  fitCovers();
  placeMarks();
  if (!hall) {
    view = "";
    return;
  }
  if (els.mainCanvas.contains(canvas)) return; // this page is already arranged
  const next = layoutPage(entering && !busy);
  if (busy === "play" && next) return; // the page was drawn again under the animation
  const came = view;
  view = next;
  if (busy) return;
  setScene();
  if (view === "game" && came && came !== "game") sfx("rise");
}

function start() {
  mounted = true;
  document.body.append(slit);
  document.querySelector(".main-nav").append(beam);
  els.sidebar.querySelector(".sidebar-top-nav").append(seam);
  lastFrame = performance.now();
  frameId = requestAnimationFrame(loop);
}

function unmount() {
  mounted = false;
  cancelAnimationFrame(frameId);
  dropHall();
  [slit, beam, seam].forEach((o) => o.remove());
  slit.hidden = true;
  root.classList.remove("launching-m", "drawing-m", "no-hall");
  view = busy = lastPage = recentKey = fresh = "";
  queue = [];
  head = 0;
  offsets = new Map();
  lastCompleted = null;
  // Another theme may already be using these
  if (window.MonolithPad.intercept === takeInput) window.MonolithPad.intercept = null;
  if (nav.heroGame === heroGame) nav.heroGame = null;
  if (state.library) nav.renderAll(); // puts the rearranged pages back
}

let lastLook = "";
function onLookChange() {
  const look = [root.dataset.theme, root.dataset.color].join("|");
  if (look === lastLook) return;
  lastLook = look;
  if (mounted && isOn()) readColors(), awake();
  else mount();
}

// Created on import, so it runs before the other themes notice the change: they must find the plain pages
new MutationObserver(() => mounted && !isOn() && unmount()).observe(root, { attributes: true, attributeFilter: ["data-theme"] });

export function initThemeMonolith() {
  new MutationObserver(mount).observe(els.mainCanvas, { childList: true });
  new MutationObserver(onLookChange).observe(root, { attributes: true, attributeFilter: ["data-theme", "data-color"] });
  els.mainCanvas.addEventListener("pointermove", onPointer, { passive: true });
  els.mainCanvas.addEventListener("click", onStageClick);
  for (const type of ["pointerover", "pointerleave", "focusin"]) els.mainCanvas.addEventListener(type, lightShelf);
  document.addEventListener("monolith:focus", lightShelf);
  els.mainCanvas.addEventListener("load", (e) => mounted && e.target.matches?.(".card-cover-img") && fitCover(e.target), true);
  new ResizeObserver(() => {
    if (!mounted) return;
    placeMarks();
    if (!busy) setScene();
  }).observe(els.mainCanvas);
  wireArrowKeys(isOn);
  const used = () => (lastInput = performance.now());
  for (const type of ["pointermove", "pointerdown", "wheel", "keydown", "monolith:input"]) document.addEventListener(type, used, { capture: true, passive: true });
  document.addEventListener("monolith:enter", onEnter);
  nav.launchEffects.push(launch);
  nav.rouletteEffects.push(startRaffle);
}
