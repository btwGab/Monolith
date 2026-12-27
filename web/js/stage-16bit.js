/* Building blocks of the "Cartucho 16-bit" theme: cover art, animated worlds, cartridges and
   screen effects. The drawings themselves are in scene-16bit.js; the pages in theme-16bit.js. */
import { state, els } from "./state.js";
import { escapeHtml, getCoverUrl, getGameById } from "./api.js";
import {
  GROUND_Y, WORLD_H, buildWorld, cartSize, cssColor, drawCartridge, drawCrystal, mixColor, paintWorld,
} from "./scene-16bit.js";
import { drawMascot } from "./mascot-16bit.js";

const root = document.documentElement;
export const calm16 = matchMedia("(prefers-reduced-motion: reduce)");
export const isOn16 = () => root.dataset.theme === "16bit";
export const sfx16 = (kind) => window.MonolithAudio?.play(kind);
/** Waits, or goes straight on when the person asked for less motion. */
export const pause16 = (ms) => new Promise((done) => setTimeout(done, calm16.matches ? 0 : ms));

// ==================== COVER ART ====================
// What the drawings need to know about each game. The colors come from the cover itself.
const arts = new Map();
const SCENES_KEY = "monolith.scenes16"; // scenery picked by hand, by game id

function readScenes() {
  try {
    return JSON.parse(localStorage.getItem(SCENES_KEY) || "{}") || {};
  } catch (_) {
    return {};
  }
}
const scenes = readScenes();

export function setScenery(game, kind) {
  scenes[game.id] = kind;
  try {
    localStorage.setItem(SCENES_KEY, JSON.stringify(scenes));
  } catch (_) {}
}

/** Hue (0 to 360) and brightness of an accent color, used until the cover is loaded. */
function hueOf([r, g, b]) {
  const max = Math.max(r, g, b);
  const span = max - Math.min(r, g, b);
  if (!span) return 260;
  const h = max === r ? ((g - b) / span) % 6 : max === g ? (b - r) / span + 2 : (r - g) / span + 4;
  return (h * 60 + 360) % 360;
}
const hexColor = (s) => (/^#[0-9a-f]{6}$/i.test(s || "") ? [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)) : [82, 85, 95]);

export function artOf(game) {
  const version = state.coverVersions[game.id] || game.coverVersion || 0;
  const key = `${game.id}:${version}`;
  let art = arts.get(game.id);
  const retry = art?.failed && !state.coverLoadFailed.has(key);
  if (!art || art.key !== key || retry) {
    art = { id: game.id, key, img: null, failed: false, loading: null, color: "#1c1a23", hue: hueOf(hexColor(game.accent)) };
    arts.set(game.id, art);
  }
  art.title = game.title;
  art.genres = game.genres;
  art.accent = game.accent || "#52555f";
  art.gold = Boolean(game.completed);
  art.bannerUrl = game.bannerUrl || "";
  return art;
}

/** Strongest vivid hue of the picture, and the most common color along its edge. */
function readColors(art) {
  const size = 48;
  const cv = document.createElement("canvas");
  cv.width = cv.height = size;
  const ctx = cv.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(art.img, 0, 0, size, size);
  const px = ctx.getImageData(0, 0, size, size).data;
  const bins = new Array(24).fill(0);
  for (let i = 0; i < px.length; i += 4) {
    const c = [px[i], px[i + 1], px[i + 2]];
    const v = Math.max(...c) / 255;
    const s = v ? 1 - Math.min(...c) / 255 / v : 0;
    if (s > 0.3 && v > 0.25) bins[Math.floor(hueOf(c) / 15) % 24] += s * s * v;
  }
  const best = bins.indexOf(Math.max(...bins));
  if (bins[best] > 0) art.hue = best * 15 + 7;

  const wide = art.w >= art.h;
  const edge = new Map();
  for (let i = 0; i < size; i++) {
    for (const j of [0, size - 1]) {
      const at = (wide ? j * size + i : i * size + j) * 4;
      if (px[at + 3] < 128) continue;
      const k = `${px[at] >> 5},${px[at + 1] >> 5},${px[at + 2] >> 5}`;
      const sum = edge.get(k) || [0, 0, 0, 0];
      edge.set(k, [sum[0] + px[at], sum[1] + px[at + 1], sum[2] + px[at + 2], sum[3] + 1]);
    }
  }
  const top = [...edge.values()].sort((a, b) => b[3] - a[3])[0];
  if (top) art.color = cssColor(top.slice(0, 3).map((v) => v / top[3]));
}

export function loadArt(art) {
  art.loading ||= (async () => {
    if (state.coverLoadFailed.has(art.key)) {
      art.failed = true;
      return;
    }
    const img = new Image();
    img.src = getCoverUrl(getGameById(art.id) || { id: art.id });
    try {
      await img.decode();
      Object.assign(art, { img, w: img.naturalWidth, h: img.naturalHeight });
      readColors(art);
    } catch (_) {
      art.img = null;
      art.failed = true;
      state.coverLoadFailed.add(art.key);
    }
  })();
  return art.loading;
}

// ==================== WORLDS ====================
const DAY_OF_COLOR = { classic: "day", graphite: "dusk", oled: "night", steam: "blue", retro: "arcade" };
export const daytime16 = () => DAY_OF_COLOR[root.dataset.color] || "day";
const worlds = new Map();

/** The world of a game. art.biome may name a scenery; "banner" is the person's own picture. */
export function worldOf(art) {
  const kind = art.biome || scenes[art.id] || (art.bannerUrl ? "banner" : "");
  const banner = kind === "banner" && art.bannerUrl;
  const biome = kind === "banner" ? (banner ? "hills" : "") : kind;
  const key = [art.id, daytime16(), biome, art.hue, banner || ""].join("|");
  if (!worlds.has(key)) {
    if (worlds.size > 11) worlds.delete(worlds.keys().next().value);
    let world = buildWorld({ ...art, biome, genres: art.genres || [] }, daytime16());
    if (banner) {
      const img = new Image();
      img.src = banner;
      world = { ...world, kind: "banner", fx: "none", banner: img, layers: world.layers.slice(-1) };
    }
    world.art = art; // the mascot takes its color, and its gold
    worlds.set(key, world);
  }
  return worlds.get(key);
}

const SPARKS = 8;

/** One animated strip: a world, the runner, floating crystals and the mosaic used when the world changes. */
export class WorldStrip {
  constructor(canvas, { runner = 0.62, zoom = 3 } = {}) {
    Object.assign(this, { canvas, zoom, runner, ctx: canvas.getContext("2d"), t: 200, pace: 1 });
    Object.assign(this, { world: null, next: null, y: 0, speed: 0, gem: 200, sparks: [], mosaic: 0 });
    Object.assign(this, { landing: 0, party: 0 }); // time left in a pose
  }

  fit() {
    const w = Math.max(100, Math.ceil(this.canvas.clientWidth / this.zoom));
    const h = Math.max(24, Math.ceil(this.canvas.clientHeight / this.zoom));
    if (this.canvas.width === w && this.canvas.height === h) return;
    this.canvas.width = w;
    this.canvas.height = h;
    if (this.world) this.draw(0);
  }

  show(world) {
    if (world === this.world && !this.next) return;
    if (!this.world || calm16.matches) {
      if (!this.world) this.t = world.seed % 500;
      this.world = world;
      this.next = null;
      this.mosaic = 0;
      this.draw(0);
    } else {
      this.next = world;
      if (!this.mosaic || this.mosaic >= 14) this.mosaic = 1;
    }
  }

  jump() {
    if (this.y || this.world?.floor) return false;
    this.speed = 3.1;
    return true;
  }

  /** Jumps for joy, and goes on celebrating for a moment */
  cheer() {
    this.party = 150;
    return this.jump();
  }

  pose() {
    if (this.party > 0) return "cheer";
    if (this.y > 0) return this.speed > -0.6 ? "jump" : "fall";
    if (this.landing > 0) return "land";
    return calm16.matches ? "idle" : "run";
  }

  /** d = time since the last frame, in 60ths of a second */
  draw(d) {
    const { ctx, world } = this;
    if (!world) return;
    const w = this.canvas.width;
    const h = this.canvas.height;
    const ground = h - WORLD_H + GROUND_Y;
    const x = Math.round(w * this.runner);
    const step = d * 0.62 * this.pace;
    this.t += step;
    paintWorld(ctx, world, this.t, w, h);

    this.gem -= step;
    const gemY = ground - 44;
    if (this.gem < 26 && this.gem > 20) this.jump();
    if (this.gem < 5 && this.y > 8) {
      this.sparks.push({ x, y: gemY + 4, age: 0 });
      this.gem = 260 + Math.random() * 260;
    } else if (this.gem < -x - 20) this.gem = 300;
    if (this.gem < w - x + 12 && gemY > 0 && !world.floor) {
      drawCrystal(ctx, Math.round(x + this.gem), gemY + Math.round(Math.sin(this.t * 0.1) * 2), (this.t / 7) | 0);
    }
    if (this.speed || this.y) {
      this.y += this.speed * d;
      this.speed -= 0.17 * d;
      if (this.y <= 0) {
        this.y = this.speed = 0;
        this.landing = 7;
      }
    }
    this.landing -= d;
    this.party -= d;
    const feet = ground + 1 - this.y;
    if (world.floor) {
      drawMascot(ctx, x - 2, feet - 1, this.t, "sit", 1, world.art);
      drawKart(ctx, x, feet, this.t);
    } else {
      drawMascot(ctx, x, feet, this.t * 1.3, this.pose(), 1, world.art);
    }
    this.sparks = this.sparks.filter((s) => (s.age += d) < 26);
    for (const s of this.sparks) {
      const size = s.age < 14 ? 2 : 1;
      for (let i = 0; i < SPARKS; i++) {
        const a = (i / SPARKS) * Math.PI * 2;
        ctx.fillStyle = i % 2 ? "#fff6c8" : "#ffd23c";
        ctx.fillRect(Math.round(s.x + Math.cos(a) * s.age * 0.6), Math.round(s.y + Math.sin(a) * s.age * 0.6), size, size);
      }
    }
    if (this.mosaic) this.drawMosaic(d);
  }

  drawMosaic(d) {
    this.mosaic += Math.max(d, 0.2) * 0.9;
    const m = this.mosaic;
    if (m >= 14 && this.next) {
      this.world = this.next;
      this.next = null;
    }
    if (m >= 28) this.mosaic = 0;
    else pixelate(this.canvas, this.ctx, Math.max(1, Math.round((m < 14 ? m : 28 - m) * 1.3)));
  }
}

const tiny = document.createElement("canvas");
function pixelate(canvas, ctx, n) {
  if (n < 2) return;
  const w = (tiny.width = Math.ceil(canvas.width / n));
  const h = (tiny.height = Math.ceil(canvas.height / n));
  const small = tiny.getContext("2d");
  small.imageSmoothingEnabled = false;
  small.drawImage(canvas, 0, 0, w * n, h * n, 0, 0, w, h);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(tiny, 0, 0, w, h, 0, 0, w * n, h * n);
  ctx.restore();
}

function drawKart(ctx, x, y, t) {
  const f = Math.floor(t / 3) % 2;
  const box = (a, b, w, h, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(x + a, Math.round(y) + b, w, h);
  };
  box(-13, -8, 27, 7, "#0b0a12");
  box(-12, -7, 25, 5, "#e8404a");
  box(-12, -7, 25, 1, "#ff8c86");
  box(6, -10, 7, 3, "#0b0a12");
  box(7, -9, 5, 2, "#ffc83c");
  for (const a of [-13, 6]) {
    box(a, -6, 7, 7, "#0b0a12");
    box(a + 2, -4, 3, 3, f ? "#cfcad8" : "#8a84a0");
  }
  box(-17 - f * 2, -6, 3, 2, "#dddddd");
}

// ==================== CARTRIDGES ====================
let plastic = null;
/** The plastic colors of the current app color. */
function plasticColors() {
  if (plastic) return plastic;
  const style = getComputedStyle(root);
  const read = (name) => {
    let value = style.getPropertyValue(name).trim();
    while (value.startsWith("var(")) value = style.getPropertyValue(value.slice(4, -1)).trim();
    return hexColor(value);
  };
  const [base, hi, lo] = ["--cart", "--cart-hi", "--cart-lo"].map(read);
  plastic = {
    hi: cssColor(hi),
    c: cssColor(base),
    lo: cssColor(lo),
    mid: cssColor(mixColor(base, lo, 0.4)),
    dk: cssColor(mixColor(lo, [8, 6, 14], 0.72)),
  };
  return plastic;
}

/** The app color changed: forget everything drawn with the old one. */
export function forgetColors16() {
  plastic = null;
  worlds.clear();
}

/** size = side of the label in cartridge pixels; zoom = screen pixels per cartridge pixel */
export function cartHtml(game, size, zoom = 2) {
  const { w, h } = cartSize(size);
  const box = `width:${w * zoom}px;height:${h * zoom}px`;
  const plate = `top:${(size + 11) * zoom}px;line-height:${9 * zoom}px`;
  const name = size * zoom >= 90 ? `<span class="cart16-name" style="${plate}">${escapeHtml(game.consoleShortName)}</span>` : "";
  const gold = game.completed ? " is-gold" : "";
  return `<span class="cart16${gold}" data-cart16="${escapeHtml(game.id)}" data-size="${size}" style="${box}"><canvas style="${box}"></canvas>${name}</span>`;
}

export function paintCart(el, shine = -1) {
  const game = getGameById(el.dataset.cart16);
  if (!game) return;
  const art = artOf(game);
  const gold = art.gold && !el.dataset.plain; // plain: about to turn gold
  el.classList.toggle("is-gold", gold);
  drawCartridge(el.firstElementChild, art, Number(el.dataset.size), plasticColors(), gold, shine);
  if (!art.img && !art.failed) loadArt(art).then(() => el.isConnected && paintCart(el));
}

// Covers are only loaded and drawn when they come near the screen
const nearScreen = new IntersectionObserver(
  (entries) => {
    for (const { isIntersecting, target } of entries) {
      if (!isIntersecting) continue;
      nearScreen.unobserve(target);
      paintCart(target);
    }
  },
  { rootMargin: "400px" }
);

export function paintCarts(scope, { now = false } = {}) {
  scope.querySelectorAll(".cart16").forEach((el) => (now ? paintCart(el) : nearScreen.observe(el)));
}

/** A band of light crosses the plastic. */
export function glintCart(el) {
  if (!el || calm16.matches || el.shining) return;
  el.shining = true;
  const start = performance.now();
  const frame = (now) => {
    const k = (now - start) / 520;
    const done = k >= 1 || !el.isConnected;
    if (el.isConnected) paintCart(el, done ? -1 : k);
    if (done) el.shining = false;
    else requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

// ==================== SCREEN WIPES ====================
const DARK = "#08060f";
export const wipe16 = document.createElement("canvas");
wipe16.className = "wipe16";
const wipeCtx = wipe16.getContext("2d");
let wipeRun = 0;

/** Runs draw(k) from 0 to 1. A newer wipe takes over. The clock stops in a hidden window, so it has a limit. */
function runWipe(ms, draw) {
  const me = ++wipeRun;
  wipe16.width = Math.ceil(innerWidth / 3);
  wipe16.height = Math.ceil(innerHeight / 3);
  draw(0);
  return new Promise((done) => {
    const start = performance.now();
    const frame = (now) => {
      if (me !== wipeRun) return done(false);
      const k = Math.min(1, Math.max(0, (now - start) / ms));
      draw(k);
      if (k < 1) requestAnimationFrame(frame);
      else done(true);
    };
    requestAnimationFrame(frame);
    setTimeout(() => done(me === wipeRun), ms + 400);
  });
}

export function clearWipe16() {
  wipeRun++;
  wipe16.width = 1;
}

const TILE = 16;
/** Diamonds that grow until they cover the screen (cover = true) or shrink back. */
export function diamondWipe(cover, ms) {
  return runWipe(ms, (k) => {
    const { width, height } = wipe16;
    wipeCtx.clearRect(0, 0, width, height);
    wipeCtx.fillStyle = DARK;
    for (let y = 0; y <= height + TILE; y += TILE) {
      for (let x = 0; x <= width + TILE; x += TILE) {
        const along = x / width;
        const p = cover ? k * 1.8 - along * 0.8 : (1 - k) * 1.8 - (1 - along) * 0.8;
        const r = Math.round(Math.max(0, Math.min(1, p)) * TILE);
        for (let j = -r; j < r; j++) wipeCtx.fillRect(x - r + Math.abs(j), y + j, (r - Math.abs(j)) * 2, 1);
      }
    }
  });
}

/** A circle around (x, y) that closes or opens. from and to are fractions of the screen. */
export function irisWipe(from, to, ms, x, y) {
  return runWipe(ms, (k) => {
    const { width, height } = wipe16;
    const r = Math.round((from + (to - from) * k) ** 1.6 * Math.hypot(width, height));
    wipeCtx.fillStyle = DARK;
    wipeCtx.fillRect(0, 0, width, height);
    for (let j = -r; j <= r; j++) {
      const half = Math.round(Math.sqrt(r * r - j * j));
      wipeCtx.clearRect(Math.round(x / 3) - half, Math.round(y / 3) + j, half * 2, 1);
    }
  });
}

// ==================== SMALL EFFECTS ====================
export const air16 = document.createElement("div"); // things flying over the page
air16.className = "air16";

function throwBit(size, color, frames, ms, steps) {
  const bit = document.createElement("i");
  bit.style.cssText = `width:${size}px;height:${size}px;background:${color}`;
  air16.append(bit);
  bit.animate(frames, { duration: ms, easing: `steps(${steps})`, fill: "both" });
  setTimeout(() => bit.remove(), ms);
}

/** Dust on both sides of the slot. */
export function puff16(x, y, reach) {
  if (calm16.matches) return;
  for (let i = 0; i < 10; i++) {
    const a = Math.PI + (i / 9) * Math.PI;
    const from = { transform: `translate(${x + Math.cos(a) * reach}px, ${y}px)` };
    const to = { transform: `translate(${x + Math.cos(a) * (reach + 80)}px, ${y + Math.sin(a) * 46}px) scale(0.35)` };
    throwBit(i % 3 ? 9 : 15, i % 2 ? "#ffffff" : "#d8d2e6", [from, to], 330, 7);
  }
}

export function goldBurst16(x, y) {
  if (calm16.matches) return;
  for (let i = 0; i < 26; i++) {
    const a = Math.random() * Math.PI * 2;
    const far = 130 + Math.random() * 150;
    const from = { transform: `translate(${x}px, ${y}px)` };
    const to = { transform: `translate(${x + Math.cos(a) * far}px, ${y + Math.sin(a) * far}px) scale(0.3)` };
    throwBit(i % 3 ? 6 : 12, ["#ffd23c", "#fff6c8", "#ffffff"][i % 3], [from, to], 620, 14);
  }
}

let typing = 0;
export const finishTyping16 = () => typing++;
/** Writes a text letter by letter without moving the layout around it. */
export async function typeText16(el, perStep = 2) {
  const me = ++typing;
  if (!el || calm16.matches) return;
  const text = el.textContent;
  el.classList.add("typing16");
  for (let i = 0; i < text.length && i < 1600; i += perStep) {
    if (me !== typing || !el.isConnected) break;
    el.innerHTML = `<span>${escapeHtml(text.slice(0, i))}</span><i class="untyped16">${escapeHtml(text.slice(i))}</i>`;
    if (perStep === 1 && i % 6 === 0) sfx16("tick");
    await new Promise((next) => setTimeout(next, 16));
  }
  el.textContent = text;
  el.classList.remove("typing16");
}

/** Calls fn when the element changes size, and stops by itself when it leaves the page. */
const sizeWatch = new ResizeObserver((entries) => {
  for (const { target } of entries) {
    if (target.isConnected) target.onSize16?.();
    else sizeWatch.unobserve(target);
  }
});
export function watchSize16(el, fn) {
  el.onSize16 = fn;
  sizeWatch.observe(el);
}

export const pageScroll16 = () => els.mainCanvas.scrollTop;
