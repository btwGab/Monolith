/* 16-bit theme, the start screen: the logo comes spinning from far away over a field of stars, lands
   with a flash and the world of one of the games opens behind it. Then it travels through the
   sceneries of the library. boot.js decides when it is shown and which key leaves it. */
import { state } from "./state.js";
import { escapeHtml, getRecentGames } from "./api.js";
import { SCENERY_NAMES, ditherAt, sceneryOf } from "./scene-16bit.js";
import {
  WorldStrip, artOf, calm16, cartHtml, clearWipe16, diamondWipe, irisWipe, loadArt, paintCarts, pause16, sfx16, watchSize16, worldOf,
} from "./stage-16bit.js";

// Times in 60ths of a second
const FLIGHT = 58;
const FLASH = 12;
const ENTERS = 46; // the mascot runs in from the side
const WORLD_TIME = 540;
const RUNNER = 0.5; // where the mascot runs, as a part of the width

const page = document.documentElement;
const intro = document.getElementById("boot-intro");
const root = document.createElement("div");
root.className = "start16";
root.innerHTML = `
  <canvas></canvas>
  <p class="start16-press outline16">Aperte qualquer tecla</p>
  <div class="start16-game outline16"></div>
  <p class="start16-data outline16"></p>`;
const canvas = root.querySelector("canvas");
const press = root.querySelector(".start16-press");
const caption = root.querySelector(".start16-game");
const data = root.querySelector(".start16-data");

// ==================== THE LOGO ====================
const TALL = 28;
const STEM = 7;
/** Each letter: [width, whether the point is inside]. The I is drawn apart: it is the monolith. */
const LETTERS = {
  M: [31, (x, y) => x < STEM || x >= 24 || (y < 21 && Math.abs(Math.abs(x - 15) - (15 - y * 0.85)) < 5)],
  O: [26, (x, y) => {
    const round = (cut, inset) => x >= inset && x < 26 - inset && y >= inset && y < TALL - inset
      && Math.min(x, 25 - x) + Math.min(y, TALL - 1 - y) >= cut + inset * 2;
    return round(6, 0) && !round(1, STEM);
  }],
  N: [27, (x, y) => x < STEM || x >= 20 || Math.abs(x - 13 - (y - 13.5) * 0.62) < 5],
  L: [21, (x, y) => x < STEM || y >= TALL - STEM],
  T: [25, (x, y) => y < STEM || (x >= 9 && x < 16)],
  H: [26, (x, y) => x < STEM || x >= 19 || (y >= 11 && y < 18)],
};
const PRISM = { w: 17, above: 10, below: 3 };
const GAP = 3;
const DEEP = 5; // thickness of the letters
const EDGE = 2;
// Sky, horizon and ground, as in the metal logos of the time
const METAL = [[0, "#ffffff"], [0.2, "#e6defc"], [0.4, "#b3a1f2"], [0.52, "#6d58cc"], [0.6, "#38297e"], [0.68, "#8d79e0"], [0.84, "#cfc2fb"], [1, "#f6f2ff"]];

const blankCanvas = (w, h) => Object.assign(document.createElement("canvas"), { width: w, height: h });

function buildLogo() {
  const word = [..."MONOLITH"];
  const wide = word.reduce((n, c) => n + (c === "I" ? PRISM.w : LETTERS[c][0]) + GAP, -GAP);
  const w = wide + EDGE * 2 + DEEP;
  const h = PRISM.above + TALL + PRISM.below + EDGE * 2 + DEEP;
  const face = blankCanvas(w, h);
  const ctx = face.getContext("2d");
  const dot = (c, x, y, ww = 1, hh = 1) => {
    ctx.fillStyle = c;
    ctx.fillRect(x, y, ww, hh);
  };
  const top = EDGE + PRISM.above;
  let x0 = EDGE;
  for (const c of word) {
    if (c === "I") {
      drawMonolith(dot, x0, EDGE, PRISM.w, PRISM.above + TALL + PRISM.below);
      x0 += PRISM.w + GAP;
      continue;
    }
    const [lw, shape] = LETTERS[c];
    const inside = (x, y) => x >= 0 && y >= 0 && x < lw && y < TALL && shape(x, y);
    for (let y = 0; y < TALL; y++) {
      const at = y / (TALL - 1);
      const next = METAL.findIndex(([stop]) => stop >= at) || 1;
      const [from, a] = METAL[next - 1];
      const [to, b] = METAL[next];
      for (let x = 0; x < lw; x++) {
        if (!inside(x, y)) continue;
        const lit = !inside(x, y - 1) || !inside(x - 1, y);
        const dark = !inside(x, y + 1) || !inside(x + 1, y);
        dot(lit ? "#ffffff" : dark ? "#4a3a9c" : (at - from) / (to - from) > ditherAt(x, y) ? b : a, x0 + x, top + y);
      }
    }
    x0 += lw + GAP;
  }

  // The same shape in one color, for the thickness, the outline and the shine
  const shapeIn = (color) => {
    const cv = blankCanvas(w, h);
    const c = cv.getContext("2d");
    c.drawImage(face, 0, 0);
    c.globalCompositeOperation = "source-in";
    c.fillStyle = color;
    c.fillRect(0, 0, w, h);
    return cv;
  };
  const black = shapeIn("#07050f");
  const full = blankCanvas(w, h);
  const out = full.getContext("2d");
  for (let d = 0; d <= DEEP; d++) {
    for (let y = -EDGE; y <= EDGE; y++) for (let x = -EDGE; x <= EDGE; x++) if (Math.abs(x) + Math.abs(y) <= EDGE + 1) out.drawImage(black, x + (d >> 1), y + d);
  }
  const sides = ["#5a48b4", "#4a3a9c", "#3b2d84", "#2d216a", "#211752"];
  for (let d = DEEP; d > 0; d--) out.drawImage(shapeIn(sides[d - 1]), d >> 1, d);
  out.drawImage(face, 0, 0);
  return { full, white: shapeIn("#ffffff"), w, h, shineCv: blankCanvas(w, h) };
}

/** The letter I: a dark prism with the line of light on its front edge. */
function drawMonolith(dot, x0, y0, w, h) {
  const mid = w >> 1;
  const slope = (x) => Math.round(Math.abs(x - mid) * 0.55);
  const roof = slope(0);
  for (let x = 0; x < w; x++) {
    const drop = roof - slope(x);
    const left = x < mid;
    const end = h - slope(x);
    for (let y = slope(x); y < end; y++) {
      const onTop = y < roof + drop;
      const k = (y / h) * 0.8;
      const c = onTop ? (y === slope(x) ? "#ffffff" : "#a79bd6") : left ? (k > ditherAt(x, y) ? "#2a2440" : "#4f4775") : k > ditherAt(x, y) ? "#120e20" : "#231d38";
      dot(c, x0 + x, y0 + y);
    }
  }
  for (let y = roof * 2 + 1; y < h; y++) {
    dot("#ffffff", x0 + mid - 1, y0 + y, 3);
    dot(y % 2 ? "#cdbfff" : "#8f7be6", x0 + mid - 2, y0 + y);
    dot(y % 2 ? "#8f7be6" : "#cdbfff", x0 + mid + 2, y0 + y);
  }
}

let logo = null;

/** at: center. size 1 = every pixel of the logo is one pixel of the screen. */
function drawLogo(ctx, cx, cy, size, turn, shine, white) {
  const { full, w, h, shineCv } = logo;
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.translate(Math.round(cx), Math.round(cy));
  ctx.rotate(turn);
  ctx.scale(size, size);
  const x = -(w >> 1);
  const y = -(h >> 1);
  ctx.drawImage(full, x, y);
  if (white > 0) {
    ctx.globalAlpha = white;
    ctx.drawImage(logo.white, x, y);
  } else if (shine > -30 && shine < w + 30) {
    // A slanted band of light, only over the letters
    const s = shineCv.getContext("2d");
    s.globalCompositeOperation = "copy";
    s.drawImage(logo.white, 0, 0);
    s.globalCompositeOperation = "destination-in";
    s.beginPath();
    for (const [from, wide] of [[0, 9], [13, 3]]) {
      s.moveTo(shine + from, 0);
      s.lineTo(shine + from + wide, 0);
      s.lineTo(shine + from + wide - h * 0.5, h);
      s.lineTo(shine + from - h * 0.5, h);
      s.closePath();
    }
    s.fill();
    ctx.globalAlpha = 0.75;
    ctx.drawImage(shineCv, x, y);
  }
  ctx.restore();
}

// ==================== THE SCREEN ====================
let strip = null;
let stars = [];
let t = 0; // since it was turned on
let flying = false; // the logo is still coming
let landed = 0; // when it landed
let opened = -1; // when the world appeared behind it
let since = 0; // time in this world
let showcase = [];
let shown = 0;
let loading = false;
let frameId = 0;
let lastFrame = 0;
let onScreen = false;

/** One game of each scenery, beginning with the last one played. */
function pickShowcase() {
  const games = [...getRecentGames(), ...(state.library?.games || [])];
  const byScenery = new Map();
  for (const g of games) {
    const kind = sceneryOf({ ...g, genres: g.genres || [] });
    if (!byScenery.has(kind)) byScenery.set(kind, g);
  }
  return [...byScenery.values()];
}

async function nextWorld() {
  if (loading) return;
  if (shown >= showcase.length) {
    showcase = pickShowcase();
    shown = 0;
  }
  const game = showcase[shown];
  if (!game) return; // the library has not arrived yet, or is empty
  loading = true;
  shown++;
  const mine = strip;
  const art = artOf(game);
  await loadArt(art);
  loading = false;
  if (!onScreen || strip !== mine) return;
  const world = worldOf(art);
  since = 0;
  if (opened < 0) {
    opened = t;
    if (!calm16.matches) strip.runner = -0.08;
  }
  const first = !strip.world;
  strip.show(world);
  if (first && !calm16.matches && landed >= 0) strip.mosaic = 14; // comes out of big blocks
  const place = world.kind === "banner" ? "Seu banner" : SCENERY_NAMES[world.kind];
  setTimeout(() => {
    if (strip !== mine) return;
    caption.innerHTML = `${cartHtml(game, 32)}<span><strong>${escapeHtml(game.title)}</strong>${escapeHtml(place)}</span>`;
    paintCarts(caption, { now: true });
  }, first ? 0 : 250); // in the middle of the mosaic
}

function dataLine() {
  const games = state.library?.games;
  if (!games?.length) return;
  const gold = games.filter((g) => g.completed).length;
  const text = [`${games.length} ${games.length === 1 ? "jogo" : "jogos"}`];
  if (gold) text.push(`${gold} ${gold === 1 ? "cartucho dourado" : "cartuchos dourados"}`);
  data.textContent = text.join(", ");
}

function drawStars(ctx, w, h, d, pull) {
  ctx.fillStyle = "#05030c";
  ctx.fillRect(0, 0, w, h);
  for (const s of stars) {
    s.far -= d * 0.012 * pull;
    if (s.far <= 0.06) s.far += 1;
    const x = w / 2 + (Math.cos(s.a) * s.r * w * 0.12) / s.far;
    const y = h * 0.4 + (Math.sin(s.a) * s.r * w * 0.12) / s.far;
    const near = s.far < 0.3;
    ctx.fillStyle = near ? "#ffffff" : s.far < 0.6 ? "#a99be0" : "#4d4288";
    ctx.fillRect(Math.round(x), Math.round(y), near ? 2 : 1, near ? 2 : 1);
  }
}

function paint(d) {
  const { ctx } = strip;
  const w = canvas.width;
  const h = canvas.height;
  const restY = Math.round(h * 0.29);
  const fits = Math.min(1, (w - 12) / logo.w);
  if (strip.world) strip.draw(d);
  else drawStars(ctx, w, h, d, flying ? 1.6 : 0.4);

  if (flying) {
    // From a dot far away, turning twice and slowing down
    const k = Math.min(1, t / FLIGHT);
    const left = (1 - k) ** 2;
    const size = fits * Math.max(0.02, k ** 2.2);
    drawLogo(ctx, w / 2, restY + left * h * 0.25, size, -left * Math.PI * 4, -99, 0);
    return;
  }
  const after = t - landed;
  const shake = after < 16 ? Math.round(Math.sin(after * 1.9) * (1 - after / 16) * 5) : 0;
  const bump = after < 10 ? 1 + Math.sin((after / 10) * Math.PI) * 0.09 : 1;
  drawLogo(ctx, w / 2, restY + shake, fits * bump, 0, calm16.matches ? -99 : ((after - 30) % 260) * 2.4, after < FLASH ? 1 - after / FLASH : 0);
  if (after < FLASH) {
    ctx.fillStyle = `rgba(255, 255, 255, ${(Math.ceil((1 - after / FLASH) * 4) / 4) * 0.9})`;
    ctx.fillRect(0, 0, w, h);
  }
}

function land() {
  flying = false;
  landed = t;
  sfx16("land");
  nextWorld();
}

function frame(now) {
  frameId = requestAnimationFrame(frame);
  const d = Math.max(0, Math.min(3, (now - lastFrame) / 16.667));
  lastFrame = now;
  t += d;
  since += d;
  if (flying && t >= FLIGHT) land();
  if (!flying && (opened < 0 || since > WORLD_TIME) && !strip.leaving) nextWorld();
  if (opened >= 0 && strip.runner < RUNNER) {
    const k = Math.min(1, (t - opened) / ENTERS);
    strip.runner = RUNNER - (1 - k) ** 2 * (RUNNER + 0.08);
  }
  if (!flying && t - landed > 34) root.classList.add("is-ready");
  if (!data.textContent) dataLine();
  paint(d);
}

function stop() {
  cancelAnimationFrame(frameId);
  onScreen = false;
}

/** idle: it came back by itself. The page is already behind the wipe, and there is no opening. */
function start(idle) {
  stop();
  logo ||= buildLogo();
  const still = calm16.matches;
  onScreen = true;
  t = since = 0;
  opened = -1;
  loading = false;
  flying = !idle && !still;
  landed = flying ? 0 : -100; // long ago: no flash, no shaking
  stars = Array.from({ length: 90 }, () => ({ a: Math.random() * Math.PI * 2, r: 0.2 + Math.random(), far: Math.random() }));
  showcase = pickShowcase();
  shown = 0;
  root.className = "start16";
  caption.innerHTML = data.textContent = "";
  dataLine();
  intro.append(root);
  page.dataset.start16 = "";
  strip = new WorldStrip(canvas, { runner: RUNNER, zoom: Math.max(3, Math.round(innerHeight / 180)) });
  const fit = () => {
    strip.zoom = Math.max(3, Math.round(innerHeight / 180));
    strip.fit();
    paint(0);
  };
  watchSize16(canvas, fit);
  fit();
  lastFrame = performance.now();
  if (!still) {
    if (!idle) sfx16("flight");
    frameId = requestAnimationFrame(frame);
  } else showStill();
}

/** Less motion: one drawing, repainted when its world is ready. */
async function showStill() {
  root.classList.add("is-ready");
  const mine = strip;
  while (onScreen && strip === mine && opened < 0) {
    await nextWorld();
    dataLine();
    paint(0);
    if (opened < 0) await new Promise((next) => setTimeout(next, 200));
  }
}

/** The mascot jumps and the screen closes around it. done() takes the screen away. */
async function leave(done) {
  const mine = strip;
  sfx16("start");
  const finish = () => {
    stop();
    done();
    root.remove();
  };
  if (calm16.matches || !mine) {
    finish();
    delete page.dataset.start16;
    return;
  }
  mine.leaving = true;
  root.classList.add("is-leaving");
  if (flying) await diamondWipe(true, 260); // still flying: straight in
  else {
    mine.jump();
    await pause16(330);
    const middle = { x: innerWidth * Math.max(0, mine.runner), y: innerHeight - 37 * mine.zoom };
    await irisWipe(0.8, 0.05, 420, middle.x, middle.y);
    await pause16(130);
    await irisWipe(0.05, 0, 120, middle.x, middle.y);
  }
  finish();
  // It opens again around the cartridge going into the console, when there is one
  const slot = document.querySelector(".dock16")?.getBoundingClientRect();
  const opens = slot?.width ? irisWipe(0, 1, 620, slot.left + slot.width / 2, slot.top + slot.height / 2) : diamondWipe(false, 300);
  if (await opens) clearWipe16();
  delete page.dataset.start16;
}

window.MonolithBoot?.use("16bit", { start, leave });
