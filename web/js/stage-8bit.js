/* 8-bit theme, the living screens: the stage of the home, the portrait and the feats of a game, the
   garden of days, the medal case, the banners of the other pages and the full-screen effects.
   They use the nodes the app has already drawn, so every button keeps working. */
import { state, els, nav } from "./state.js";
import { escapeHtml, formatHoursDetailed, formatIsoDateBr, formatRelativeTime, getGameById, getRecentGames } from "./api.js";
import { renderContinueHero, wireHeroPlay } from "./home.js";
import { pickRandomGame } from "./stats.js";
import { sceneryOf } from "./scene-16bit.js";
import { Board, drawGarden, drawPlinth, drawScene, featIcon, noise8, palette, showBoard } from "./art-8bit.js";
import { drawFace, drawHero } from "./mascot-8bit.js";
import { draw8, loadPicture, newCanvas, paintCovers, pictures, tint8, whenNear } from "./covers-8bit.js";

export const ZOOM8 = 4; // screen pixels per pixel of the scenery
export const calm8 = matchMedia("(prefers-reduced-motion: reduce)");
export const wait8 = (ms) => new Promise((done) => setTimeout(done, ms));
export const sfx8 = (kind) => window.MonolithAudio?.play(kind);
const el = (html) => {
  const t = document.createElement("template");
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
};
const page = (selector) => els.mainCanvas.querySelector(selector);
const isRunning = (g) => Boolean(g && (g.isRunning || state.runningGameIds.has(g.id)));

// ==================== CLOCK: EVERYTHING MOVES IN THE SAME SLOW STEPS ====================
const TICK_MS = 110;
const live = new Map(); // canvas -> what draws it at each step
let tick = 0;
let clock = 0;

export function animate8(canvas, paint) {
  live.set(canvas, paint);
  paint(tick);
}
export function repaint8() {
  for (const [canvas, paint] of live) if (canvas.isConnected) paint(tick);
}
// The clock may be standing still when the window changes size
let resizing = 0;
addEventListener("resize", () => {
  cancelAnimationFrame(resizing);
  resizing = requestAnimationFrame(repaint8);
});
/** onTick runs at every step, even with nothing on screen. */
export function startClock8(onTick) {
  if (clock) return;
  clock = setInterval(() => {
    if (document.hidden) return;
    onTick();
    if (calm8.matches || (state.runningGameIds.size && !document.hasFocus())) return; // someone is playing: leave the computer alone
    tick++;
    for (const [canvas, paint] of live) {
      if (!canvas.isConnected) live.delete(canvas);
      else {
        const r = canvas.getBoundingClientRect();
        if (r.bottom > 0 && r.top < innerHeight) paint(tick);
      }
    }
  }, TICK_MS);
}
export function stopClock8() {
  clearInterval(clock);
  clock = 0;
  live.clear();
}

/** A window into a scene, behind the content of a box. The canvas always has whole pixels. */
function addView(box, paint) {
  const view = el(`<div class="view8" aria-hidden="true"><canvas></canvas></div>`);
  box.prepend(view);
  const canvas = view.firstChild;
  animate8(canvas, (t) => {
    const w = Math.ceil(view.clientWidth / ZOOM8);
    const h = Math.ceil(view.clientHeight / ZOOM8);
    if (w < 8 || h < 8) return;
    canvas.style.width = `${w * ZOOM8}px`;
    showBoard(canvas, paint(w, h, t));
  });
  return canvas;
}

// ==================== LEVELS ====================
/** Every game, and the player, has a level that grows with the time played: 6 min, 24 min, 54 min, 1h36... */
export function levelOf(seconds) {
  const minutes = (seconds || 0) / 60;
  const level = Math.min(99, 1 + Math.floor(Math.sqrt(minutes / 6)));
  const from = 6 * (level - 1) ** 2;
  const to = 6 * level ** 2;
  return { level, pct: level === 99 ? 100 : Math.round(((minutes - from) / (to - from)) * 100), missing: Math.ceil((to - minutes) * 60) };
}
const lastPct = new Map(); // where each bar was, so it can be seen growing
function levelRow(id, seconds) {
  const { level, pct, missing } = levelOf(seconds);
  const before = lastPct.get(id) ?? pct;
  lastPct.set(id, pct);
  const row = el(`
    <div class="level8">
      <b>Nível ${level}</b>
      <span class="xp8"><i style="width:${before}%"></i></span>
      <small>${level === 99 ? "Nível máximo" : `Próximo em ${escapeHtml(formatHoursDetailed(Math.max(60, missing)))}`}</small>
    </div>`);
  if (before !== pct) setTimeout(() => (row.querySelector("i").style.width = `${pct}%`), 500);
  return row;
}

// ==================== HOME: THE STAGE ====================
let queue = []; // ids of the games that take turns on the stage, the one there at queue[head]
let head = 0;
let queueKey = "";
let swapping = false;
let mood = { pose: "", until: 0 }; // a short reaction of the mascot
let puffs = [];
export const stageGame = () => getGameById(queue[head]);
export const react8 = (pose, ticks) => (mood = { pose, until: tick + ticks });

function refreshQueue() {
  const recent = getRecentGames().slice(0, 8);
  const games = [...recent];
  for (const g of state.library.games) {
    if (games.length >= 6) break;
    if (!games.includes(g)) games.push(g);
  }
  const key = games.map((g) => g.id).join("|");
  if (key === queueKey) return;
  const fresh = queueKey && games[0]?.id !== queue[0]; // something was just played: it takes the stage
  const chosen = fresh ? "" : queue[head];
  queueKey = key;
  queue = games.map((g) => g.id);
  head = Math.max(0, queue.indexOf(chosen));
}

/** Returns the game on the stage, or null when the library is empty. */
export function layoutHome8() {
  refreshQueue();
  const game = stageGame();
  if (!game || !page(".home-page")) return null;
  let hero = page(".home-hero");
  if (!hero || hero.querySelector(".hero-poster").dataset.openGame !== game.id) {
    const right = el(renderContinueHero(game));
    if (hero) hero.replaceWith(right);
    else page(".home-page").prepend(right);
    hero = right;
    nav.wireCommonActions(hero);
    wireHeroPlay(hero);
  }
  if (!hero.classList.contains("stage8")) {
    hero.classList.add("stage8");
    dressInfo(hero, game);
    addView(hero, (w, h, t) => paintStage(hero, w, h, t));
  }
  return game;
}

function dressInfo(hero, game) {
  const info = hero.querySelector(".home-hero-info");
  if (!game.lastPlayed) hero.querySelector(".hero-eyebrow").textContent = "Que tal este?";
  const facts = [
    game.consoleName,
    game.playtimeSeconds >= 60 ? `${formatHoursDetailed(game.playtimeSeconds)} de jogo` : "",
    game.lastPlayed ? `Jogado ${formatRelativeTime(game.lastPlayed).toLowerCase()}` : "Ainda não jogado",
  ];
  hero.querySelector(".hero-meta").innerHTML = facts.filter(Boolean).map((f) => `<span>${escapeHtml(f)}</span>`).join("");
  const card = el(`<div class="card8"></div>`);
  const pips = el(`<div class="pips8" role="group" aria-label="Jogos no palco"></div>`);
  queue.forEach((id, i) => {
    const g = getGameById(id);
    const pip = el(`<button type="button" tabindex="-1" class="${i === head ? "on" : ""}" aria-label="${escapeHtml(g.title)}" data-say="${escapeHtml(g.title)}|Chama este jogo para o palco"></button>`);
    pip.addEventListener("click", () => swapStage8(i));
    pips.append(pip);
  });
  card.append(hero.querySelector(".home-hero-title"), hero.querySelector(".hero-meta"), levelRow(game.id, game.playtimeSeconds), pips);
  info.prepend(card);
  const menu = hero.querySelector(".hero-actions");
  const about = menu.querySelector("[data-open-game]");
  if (about) about.dataset.say = "Ver página do jogo|Ficha, façanhas, anotações e prints";
  const command = (label, hint, run) => {
    const b = el(`<button type="button" class="btn" data-say="${label}|${hint}">${label}</button>`);
    b.addEventListener("click", run);
    menu.append(b);
  };
  if (queue.length > 1) command("Trocar jogo", "Chama o próximo jogo para o palco", () => swapStage8(head + 1));
  command("Sortear", "Escolhe um jogo que você ainda não zerou", () => pickRandomGame(true));
  menu.firstElementChild.classList.add("pad-first");
}

/** The mascot and the cover share the room left between the card and the menu. */
function paintStage(hero, w, h, t) {
  const box = hero.querySelector(".view8").getBoundingClientRect();
  const card = hero.querySelector(".card8").getBoundingClientRect();
  const menu = hero.querySelector(".hero-actions").getBoundingClientRect();
  const from = (card.right - box.left) / ZOOM8;
  const to = (menu.top >= box.bottom ? box.width : menu.left - box.left) / ZOOM8; // in small windows the menu is under the stage
  const room = to - from;
  const floor = h - 14;
  const alone = room < 92;
  const coverX = Math.round(alone ? from + room / 2 : from + room * 0.68);
  const heroX = Math.round(from + room * 0.2);
  const poster = hero.querySelector(".hero-poster");
  poster.style.left = `${coverX * ZOOM8 + 8}px`;
  poster.style.bottom = `${hero.getBoundingClientRect().bottom - box.top - floor * ZOOM8 - 12}px`; // 12px of padding around the cover
  const game = stageGame();
  const b = drawScene(game ? sceneryOf({ ...game, genres: game.genres || [] }) : "hills", w, h, h - 27, t);
  drawPlinth(b, coverX, floor, Math.min(32, room / 3));
  if (!alone) {
    drawPlinth(b, heroX, floor, 15);
    const pose = t < mood.until ? mood.pose : isRunning(game) ? "play" : idle8() > 45000 ? "sleep" : "idle";
    const hop = pose === "jump" ? Math.round(Math.abs(Math.sin((mood.until - t) * 0.8)) * 7) : pose === "cheer" ? (t % 4 < 2 ? 4 : 0) : 0;
    drawHero(b, heroX, floor - hop, t, pose, false, game?.completed);
  }
  puffs = puffs.filter((p) => p.life-- > 0);
  for (const p of puffs) {
    p.x += p.dx;
    b.rect(coverX + p.x, floor - (5 - p.life) * 0.8, 1 + Math.ceil(p.life / 2), 1 + Math.ceil(p.life / 2), 3);
  }
  return b;
}

let whenSwapped = () => {};
export const onSwap8 = (fn) => (whenSwapped = fn);

/** One game leaves the stage and another one drops in. */
export async function swapStage8(index) {
  const hero = page(".stage8");
  if (!hero || swapping || queue.length < 2) return;
  const next = (index + queue.length) % queue.length;
  if (next === head) return;
  swapping = true;
  const padWasHere = hero.contains(window.MonolithPad?.current());
  const wasMenu = document.querySelector(".gp-focus")?.dataset.say || "";
  sfx8("swap");
  react8("jump", 5);
  if (!calm8.matches) {
    await play8(hero.querySelector(".hero-poster"), [{ translate: "-50% 0" }, { translate: "-50% 340px" }], 230, 6);
  }
  head = next;
  const game = stageGame();
  if (!hero.isConnected || !game) return void (swapping = false);
  const right = el(renderContinueHero(game));
  hero.querySelector(".hero-poster").replaceWith(right.querySelector(".hero-poster"));
  hero.querySelector(".home-hero-info").replaceWith(right.querySelector(".home-hero-info"));
  dressInfo(hero, game);
  nav.wireCommonActions(hero);
  wireHeroPlay(hero);
  paintCovers();
  const poster = hero.querySelector(".hero-poster");
  repaint8();
  if (padWasHere) window.MonolithPad.focus([...hero.querySelectorAll(".hero-actions .btn")].find((b) => wasMenu && b.dataset.say === wasMenu) || hero.querySelector(".pad-first"));
  whenSwapped(game);
  if (!calm8.matches) {
    await play8(poster, [{ translate: "-50% -320px" }, { translate: "-50% 0" }], 240, 7);
    sfx8("land");
    puffs = [-1, 1].flatMap((side) => [0, 1, 2, 3].map((i) => ({ x: side * (18 + i * 2), dx: side * (1 + i * 0.7), life: 5 })));
  }
  poster.querySelectorAll("canvas.px8").forEach((c) => tint8(c, true));
  swapping = false;
}

/** An animation in steps that also ends when the window is hidden. */
export async function play8(node, frames, ms, steps) {
  const move = node.animate(frames, { duration: ms, easing: `steps(${steps})`, fill: "forwards" });
  await Promise.race([move.finished.catch(() => {}), wait8(ms + 120)]);
  move.cancel();
}

/** Left and right change the game while the menu of the stage is in use. */
export function stageInput8(action) {
  if (action !== "left" && action !== "right") return false;
  const stage = page(".stage8");
  if (!stage || document.querySelector(".modal-backdrop:not(.hidden)")) return false;
  const focus = window.MonolithPad.current();
  if (focus ? !stage.contains(focus) : els.mainCanvas.scrollTop > 120) return false;
  swapStage8(head + (action === "left" ? -1 : 1));
  return true;
}

// ==================== GAME PAGE: PORTRAIT, LEVEL AND FEATS ====================
export function layoutPortrait8(panel, game) {
  panel.classList.add("portrait8");
  const kind = sceneryOf({ ...game, genres: game.genres || [] });
  addView(panel, (w, h, t) => {
    const b = drawScene(kind, w, h, h - 16, t);
    drawPlinth(b, w >> 1, h - 8, Math.min(46, (w >> 1) - 4));
    return b;
  });
  panel.after(levelRow(game.id, game.playtimeSeconds));
}

const FEATS = [
  ["start", "Primeira partida", "Jogue uma vez", (g) => g.playtimeSeconds > 0 || g.lastPlayed],
  ["hour", "Uma hora", "Chegue a 1 hora de jogo", (g) => g.playtimeSeconds >= 3600],
  ["long", "Dez horas", "Chegue a 10 horas de jogo", (g) => g.playtimeSeconds >= 36000],
  ["runs", "Sempre de volta", "Jogue em 5 dias diferentes", (g, days) => days >= 5],
  ["star", "Crítico", "Dê uma nota ao jogo", (g) => g.rating > 0],
  ["photo", "Cartão-postal", "Escolha um print como banner", (g) => g.bannerUrl],
  ["medal", "Zerado", "Termine o jogo", (g) => g.completed],
  ["again", "Mais uma vez", "Termine o jogo 2 vezes", (g) => g.completions >= 2],
];

/** Small stamps for what has been done in this game. All of them come from what is already saved. */
export function featsOf(game) {
  const days = new Set((state.library.sessions || []).filter((s) => s.gameId === game.id).map((s) => new Date((s.endedAt || s.startedAt) * 1000).toDateString())).size;
  const list = el(`<div class="feats8"></div>`);
  let won = 0;
  for (const [icon, name, how, test] of FEATS) {
    const done = Boolean(test(game, days));
    won += done;
    const b = el(`<button type="button" class="feat8 ${done ? "won" : ""}" data-say="${name}|${done ? "Façanha conquistada" : how}" aria-label="${name}: ${done ? "conquistada" : how}"></button>`);
    const canvas = newCanvas("feat", 3);
    canvas.style.width = "48px";
    animate8(canvas, () => showBoard(canvas, featIcon(icon, done)));
    b.append(canvas);
    list.append(b);
  }
  return { list, title: `Façanhas ${won}/${FEATS.length}` };
}

// ==================== STATISTICS: THE PLAYER AND THE GARDEN ====================
let gardener = 0; // where the mascot is, kept between redraws
export function layoutStats8(entering) {
  const kpi = page(".stats-kpi-grid");
  const rows = els.mainCanvas.querySelectorAll(".stats-two-col");
  if (!kpi || rows.length < 2 || page(".player8")) return;
  const total = state.library.games.reduce((n, g) => n + (g.playtimeSeconds || 0), 0);
  const player = el(`<div class="player8"><canvas class="px8"></canvas></div>`);
  player.append(levelRow("player", total));
  const face = player.firstChild;
  animate8(face, (t) => showBoard(face, drawFace(t, "happy")));
  kpi.prepend(player);

  const [activity, week] = rows[0].children;
  const top = el(`<section class="stats-two-col"></section>`);
  rows[0].before(top);
  top.append(kpi, week);
  rows[0].classList.add("garden-row8");
  activity.querySelector(".stats-panel-title").textContent = "Horta dos dias";
  const key = activity.querySelector(".stats-key");
  if (key) key.textContent = key.textContent.replace("Cada bloco", "Cada folha");

  const cols = [...activity.querySelectorAll(".activity-bar-col")];
  const days = cols.map((c) => ({ blocks: Number(c.querySelector(".activity-bar-fill").style.getPropertyValue("--blocks")) || 0 }));
  const born = tick;
  let watering = 0;
  addView(activity.querySelector(".activity-chart-stage"), (w, h, t) => {
    const chosen = cols.findIndex((c) => c.classList.contains("is-picked8"));
    const b = new Board(w, h, 0);
    const soil = drawGarden(b, days, chosen, entering && !calm8.matches ? (t - born) / 12 : 1, t);
    const cell = w / days.length;
    const plant = Math.floor((chosen < 0 ? days.length - 1 : chosen) * cell + cell / 2);
    const mirrored = plant < 40;
    const goal = plant + (mirrored ? 27 : -27); // the water falls on the plant
    if (!gardener || calm8.matches) gardener = goal;
    const gap = goal - gardener;
    const walking = Math.abs(gap) > 2;
    if (walking) {
      gardener += Math.sign(gap) * Math.min(Math.abs(gap), Math.max(7, Math.abs(gap) / 6));
      watering = t + 22;
    } else gardener = goal;
    drawHero(b, gardener, soil - 1, t, walking ? "run" : chosen >= 0 && t < watering ? "water" : "idle", walking ? gap < 0 : mirrored);
    return b;
  });
}

// ==================== HALL OF FAME: THE MEDAL CASE ====================
let shown = "";
let spinUntil = 0;

/** Every game has its place, console by console and then by name, so the finished ones end up spread. */
export function layoutCase8() {
  const hall = page(".hof-banner");
  if (!hall || page(".show8")) return null;
  const consoles = state.library.consoles.map((c) => c.id);
  const games = [...state.library.games].sort(
    (a, b) => consoles.indexOf(a.consoleId) - consoles.indexOf(b.consoleId) || a.title.localeCompare(b.title, "pt-BR")
  );
  let grid = page(".hof-grid");
  const cards = new Map([...(grid?.children || [])].map((c) => [c.dataset.openGame, c]));
  if (!grid) {
    grid = el(`<div class="hof-grid"></div>`);
    page(".stats-page").append(grid);
  }
  const done = games.filter((g) => g.completed).length;
  grid.style.setProperty("--title8", `"Medalhas ${done}/${games.length}"`);
  for (const g of games) grid.append(cards.get(g.id) || emptyPlace(g));

  const showcase = el(`
    <section class="show8">
      <canvas class="px8"></canvas>
      <div class="show8-text"><h2></h2><p></p><blockquote></blockquote></div>
    </section>`);
  showcase.querySelector(".show8-text").append(page(".hof-banner-stats"));
  hall.replaceWith(showcase);
  if (!getGameById(shown)?.completed) shown = games.filter((g) => g.completed).sort((a, b) => (b.completedAt || "").localeCompare(a.completedAt || ""))[0]?.id || games[0]?.id || "";
  const medal = showcase.querySelector("canvas");
  medal.dataset.zoom = 3;
  addView(showcase, (w, h, t) => paintSpot(w, h, t, medal));
  animate8(medal, (t) => {
    if (!pictures.has(medal.dataset.key)) return;
    medal.colorLevel = 16;
    const left = spinUntil - t;
    draw8(medal, left > 0 ? (left / 14) * Math.PI * 2 : 0);
  });
  showcaseGame(shown, true);
  return shown;
}

function emptyPlace(g) {
  const slot = el(`<button type="button" class="empty8" data-open-game="${escapeHtml(g.id)}" aria-label="Sem medalha: ${escapeHtml(g.title)}"><span>?</span></button>`);
  const ring = newCanvas("empty", 2);
  slot.prepend(ring);
  slot.addEventListener("click", () => nav.openGamePage(g.id));
  draw8(ring);
  whenNear(slot, () =>
    loadPicture(g, "veil", (key) => {
      ring.dataset.key = key;
      draw8(ring);
    })
  );
  return slot;
}

function paintSpot(w, h, t, medal) {
  const b = new Board(w, h, 0);
  const x = Math.round((medal.offsetLeft - 8 + medal.offsetWidth / 2) / ZOOM8);
  const floor = h - 9;
  const won = getGameById(shown)?.completed;
  for (let i = 0; i < w; i += 9) b.rect(i, 0, 1, floor, 0.4);
  if (won) {
    // Rays turning behind the medal
    for (let y = 0; y < floor; y++) {
      for (let i = Math.max(0, x - 62); i < Math.min(w, x + 62); i++) {
        const a = Math.atan2(y - h * 0.5, i - x) + t / 40;
        const far = Math.hypot(i - x, y - h * 0.5) / 62;
        if (Math.floor((a / Math.PI) * 8 + 64) % 2 === 0) b.p(i, y, Math.max(0, 1.5 - far * 1.5) + 0.001);
      }
    }
    for (let i = 0; i < 5; i++) if ((t + i * 7) % 30 < 4) b.art([".3.", "333", ".3."], x - 24 + ((i * 37) % 48), 6 + ((i * 23) % (floor - 16)));
  }
  b.rect(0, floor, w, h - floor, (i, y) => (y < 1 ? 3 : 1));
  const cheer = won && tick < spinUntil + 10;
  drawHero(b, x + 38, floor + 4, t, cheer ? "cheer" : won ? "idle" : "sleep", true, won);
  return b;
}

/** Shows a place of the case in the big display. */
export function showcaseGame(id, quiet = false) {
  const box = page(".show8");
  const game = getGameById(id);
  if (!box || !game) return;
  const again = shown === id && !quiet;
  shown = id;
  if (again) return;
  const medal = box.querySelector("canvas.px8");
  box.classList.toggle("is-empty", !game.completed);
  const facts = game.completed
    ? [game.consoleName, `zerado em ${formatIsoDateBr(game.completedAt) || "data não anotada"}`, game.completions > 1 ? `${game.completions} vezes` : "", game.playtimeSeconds >= 60 ? formatHoursDetailed(game.playtimeSeconds) : ""]
    : [game.consoleName, "Zere este jogo para ganhar a medalha"];
  box.querySelector("h2").textContent = game.title;
  box.querySelector("p").textContent = facts.filter(Boolean).join(", ");
  box.querySelector("blockquote").textContent = game.completed && game.verdict ? `“${game.verdict}”` : "";
  medal.dataset.kind = game.completed ? "medal" : "empty";
  loadPicture(game, game.completed ? 0 : "veil", (key) => {
    if (shown !== id) return;
    medal.dataset.key = key;
    medal.colorLevel = 16;
    draw8(medal);
  });
  if (game.completed && !calm8.matches) spinUntil = tick + 14;
}

// ==================== OTHER PAGES: A BANNER WITH THE MASCOT AT WORK ====================
export function layoutBanner8(kind) {
  const header = page(".page-header");
  if (!header || header.classList.contains("banner8")) return;
  const plate = header.firstElementChild;
  const tools = header.lastElementChild;
  header.classList.add("banner8");
  plate.classList.add("plate8");
  addView(header, (w, h, t) => {
    const floor = h - 5;
    const b = drawScene(kind, w, h, floor, t);
    const below = tools.offsetTop >= plate.offsetTop + plate.offsetHeight;
    const right = (node) => node.offsetLeft + node.offsetWidth;
    const from = Math.max(right(plate), below ? right(tools) : 0) / ZOOM8 + 22;
    const to = Math.max(from + 1, below ? w - 20 : (tools.offsetLeft - 8) / ZOOM8 - 20);
    // Walks from one side to the other, resting at each end
    const way = Math.max(1, to - from);
    const lap = Math.ceil(way / 2) + 30;
    const at = t % (lap * 2);
    const going = at < lap;
    const step = Math.min(way, (at % lap) * 2);
    drawHero(b, going ? from + step : to - step, floor + 2, t, step < way ? "run" : "idle", !going);
    return b;
  });
}

// ==================== FULL-SCREEN EFFECTS ====================
const wipe = document.createElement("canvas"); // one pixel for each block of the screen
wipe.className = "wipe8 hidden";
wipe.setAttribute("aria-hidden", "true");
const curtain = el(`<div class="curtain8 hidden" aria-hidden="true"><canvas></canvas><p></p></div>`);
export const overlays8 = [curtain, wipe];

/** Order of the blocks: a spiral that closes, or a circle that opens from the middle. */
function blockOrder(cols, rows, spiral) {
  const cells = [];
  if (!spiral) {
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) cells.push([x, y, Math.hypot(x - cols / 2, (y - rows / 2) * 1.3)]);
    return cells.sort((a, b) => a[2] - b[2]);
  }
  let [x0, y0, x1, y1] = [0, 0, cols - 1, rows - 1];
  while (x0 <= x1 && y0 <= y1) {
    for (let x = x0; x <= x1; x++) cells.push([x, y0]);
    for (let y = y0 + 1; y <= y1; y++) cells.push([x1, y]);
    if (y1 > y0) for (let x = x1 - 1; x >= x0; x--) cells.push([x, y1]);
    if (x1 > x0) for (let y = y1 - 1; y > y0; y--) cells.push([x0, y]);
    x0++, y0++, x1--, y1--;
  }
  return cells;
}

/** Closes the screen block by block, or opens it again. role: the tone of the blocks. */
export async function blocks8(closing, ms, role = palette.light ? 3 : 0) {
  wipe.classList.remove("hidden");
  const cols = Math.ceil(wipe.clientWidth / 48);
  const rows = Math.ceil(wipe.clientHeight / 48);
  wipe.width = cols;
  wipe.height = rows;
  const ctx = wipe.getContext("2d");
  ctx.fillStyle = `rgb(${palette.roles[role]})`;
  if (!closing) ctx.fillRect(0, 0, cols, rows);
  const cells = blockOrder(cols, rows, closing);
  const start = performance.now();
  for (let done = 0; done < cells.length; ) {
    const upTo = Math.ceil(Math.min(1, (performance.now() - start) / ms) * cells.length);
    for (; done < upTo; done++) closing ? ctx.fillRect(cells[done][0], cells[done][1], 1, 1) : ctx.clearRect(cells[done][0], cells[done][1], 1, 1);
    if (done < cells.length) await wait8(16);
  }
  if (!closing) wipe.classList.add("hidden");
}
export function clearEffects8() {
  wipe.classList.add("hidden");
  curtain.classList.add("hidden");
}

/** The dark screen between the app and the game: the mascot runs while the emulator opens. */
export function curtain8(text) {
  curtain.classList.toggle("hidden", !text);
  if (!text) return;
  curtain.lastChild.textContent = text;
  const canvas = curtain.firstChild;
  const night = palette.light ? 3 : 0; // always the dark end
  animate8(canvas, (t) => {
    const b = new Board(120, 40);
    drawHero(b, 60, 33, t, "run");
    for (let i = 0; i < 6; i++) b.rect(119 - ((t * 4 + i * 24) % 130), 35 + (i % 2) * 2, 10, 1, 2);
    if (night) for (let i = 0; i < b.px.length; i++) if (b.px[i] < 4) b.px[i] = 3 - b.px[i];
    showBoard(canvas, b, 0);
  });
}

/** A medal won: it falls spinning in front of everything. A key, a click or 4 seconds end it. */
export async function award8(game) {
  const box = el(`<div class="award8" role="status"><canvas class="rays8"></canvas><canvas class="px8"></canvas><h2>Medalha conquistada!</h2><p></p></div>`);
  box.querySelector("p").textContent = game.title;
  const [rays, medal] = box.querySelectorAll("canvas");
  medal.dataset.zoom = 4;
  document.body.append(box);
  const born = tick;
  animate8(rays, (t) => {
    const w = Math.ceil(box.clientWidth / 8);
    const h = Math.ceil(box.clientHeight / 8);
    const b = new Board(w, h, 0);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const a = Math.atan2(y - h * 0.42, x - w / 2) + t / 30;
        b.p(x, y, Math.floor((a / Math.PI) * 9 + 90) % 2 ? 1 : 0);
      }
    }
    for (let i = 0; i < 70; i++) b.rect(noise8(i) * w + Math.sin(t / 3 + i) * 2, noise8(i + 50) * h - h * 0.6 + (t - born) * (1.6 + noise8(i + 90)), 1 + (i % 2), 1, 2 + (i % 2));
    showBoard(rays, b);
  });
  loadPicture(game, 0, (key) => {
    medal.dataset.key = key;
    medal.colorLevel = 16;
    draw8(medal);
    animate8(medal, (t) => {
      const left = born + 24 - t;
      draw8(medal, left > 0 ? (left / 8) * Math.PI * 2 : 0);
    });
  });
  let end;
  const closed = new Promise((done) => (end = done));
  const onKey = (e) => {
    e.preventDefault();
    e.stopImmediatePropagation();
    end();
  };
  setTimeout(() => {
    box.addEventListener("click", end);
    window.addEventListener("keydown", onKey, true);
  }, 500); // the key that saved the window must not close it
  award8.close = end;
  await Promise.race([closed, wait8(4200)]);
  award8.close = null;
  window.removeEventListener("keydown", onKey, true);
  if (!calm8.matches) await play8(box, [{ clipPath: "inset(0)" }, { clipPath: "inset(50% 0)" }], 220, 6);
  box.remove();
}
award8.close = null;

// ==================== TIME WITHOUT USE ====================
let lastInput = performance.now();
export const idle8 = () => performance.now() - lastInput;
export const awake8 = () => (lastInput = performance.now());
