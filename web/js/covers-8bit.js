/* 8-bit theme, the covers: each one is reduced to 4 tones on a small <canvas> over the original
   image, and dissolves into its real colors while it is the chosen item. Medals are made here too. */
import { els } from "./state.js";
import { getCoverUrl, getGameById } from "./api.js";
import { BAYER, CLEAR, palette } from "./art-8bit.js";

const root = document.documentElement;
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const COVER_RES = { sm: 64, md: 80, lg: 100 }; // longest side of a card cover, in theme pixels
const FULL = 16; // color level: 0 = only tones, 16 = every pixel in color
const allColored = () => document.body.dataset.pixelCovers === "color";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ==================== PIXEL PICTURES ====================
// A picture is { w, h, tone: 0..3 per pixel (CLEAR = transparent), rgb: RGBA bytes }
const SHARPEN = 1.5; // titles and faces survive the reduction
const DITHER = 0.45;
export const pictures = new Map();

export function toPixels(img, res) {
  const scale = res / Math.max(img.naturalWidth, img.naturalHeight);
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, w, h);
  const rgb = ctx.getImageData(0, 0, w, h).data;
  const n = w * h;
  const luma = new Float32Array(n);
  for (let i = 0; i < n; i++) luma[i] = (rgb[i * 4] * 0.3 + rgb[i * 4 + 1] * 0.59 + rgb[i * 4 + 2] * 0.11) / 255;

  const sharp = new Float32Array(n);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0;
      let count = 0;
      for (let j = Math.max(0, y - 1); j <= Math.min(h - 1, y + 1); j++) {
        for (let i = Math.max(0, x - 1); i <= Math.min(w - 1, x + 1); i++) {
          sum += luma[j * w + i];
          count++;
        }
      }
      const at = y * w + x;
      sharp[at] = luma[at] + (luma[at] - sum / count) * SHARPEN;
    }
  }
  const sorted = Float32Array.from(sharp).sort();
  const lo = sorted[Math.floor(n * 0.03)];
  const range = sorted[Math.floor(n * 0.97)] - lo || 1;
  const tone = new Uint8Array(n);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const level = Math.max(0, Math.min(1, (sharp[y * w + x] - lo) / range)) * 3;
      const threshold = (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16 - 0.5;
      tone[y * w + x] = Math.max(0, Math.min(3, Math.round(level + threshold * DITHER)));
    }
  }
  return { w, h, tone, rgb };
}

function blankPicture(w, h) {
  const pic = { w, h, tone: new Uint8Array(w * h).fill(CLEAR), rgb: new Uint8ClampedArray(w * h * 4) };
  pic.put = (x, y, tone, r, g, b) => {
    pic.tone[y * w + x] = tone;
    pic.rgb.set([r, g, b, 255], (y * w + x) * 4);
  };
  return pic;
}

const MEDAL = { w: 60, h: 80, cx: 29.5, cy: 51.5 };

/** A ribbon and a gold rim with the middle of the cover struck inside. */
export function toMedal(img) {
  const { w, h, cx, cy } = MEDAL;
  const pic = blankPicture(w, h);
  const long = Math.max(img.naturalWidth, img.naturalHeight);
  const cover = toPixels(img, Math.round((44 * long) / Math.min(img.naturalWidth, img.naturalHeight)));
  for (let y = 0; y < 30; y++) {
    for (let i = 0; i < 16; i++) {
      const edge = i < 3 || i > 12;
      for (const x of [6 + (y >> 1) + i, 53 - (y >> 1) - i]) {
        if (edge) pic.put(x, y, 3, 240, 236, 224);
        else pic.put(x, y, 1, 178, 38, 46);
      }
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const d = Math.hypot(dx, dy);
      if (d > 27.6) continue;
      if (d > 26) pic.put(x, y, 0, 92, 58, 10);
      else if (d > 21.6 && dx + dy < 0) pic.put(x, y, 3, 255, 226, 120);
      else if (d > 21.6) pic.put(x, y, 2, 214, 150, 30);
      else if (d > 20.2) pic.put(x, y, 0, 110, 70, 12);
      else {
        const at = Math.floor(dy + cover.h / 2) * cover.w + Math.floor(dx + cover.w / 2);
        pic.put(x, y, cover.tone[at], cover.rgb[at * 4], cover.rgb[at * 4 + 1], cover.rgb[at * 4 + 2]);
      }
    }
  }
  return pic;
}

/** A medal still to be won: a dark ring with the cover inside it, too coarse to be recognized.
    Its tones are roles of the theme, not brightness. */
export function toVeil(img) {
  const { w, h, cx, cy } = MEDAL;
  const pic = Object.assign(blankPicture(w, h), { roles: true });
  const long = img ? Math.max(img.naturalWidth, img.naturalHeight) : 1;
  const cover = img && toPixels(img, Math.round((9 * long) / Math.min(img.naturalWidth, img.naturalHeight)));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const d = Math.hypot(dx, dy);
      if (d > 27.6) continue;
      if (d > 25) pic.put(x, y, 1, 0, 0, 0);
      else if (cover && d < 22.5) {
        const at = Math.floor((dy + 22.5) / 5) * cover.w + Math.floor((dx + 22.5) / 5) + Math.max(0, (cover.w - 9) >> 1);
        if (cover.tone[at] > 1) pic.put(x, y, 1, 0, 0, 0);
      }
    }
  }
  return pic;
}
const EMPTY_MEDAL = toVeil(null);

/** Small medal on the corner of completed covers. */
const BADGE = (() => {
  const rows = [
    "000.....000", "0310...0130", "03110.01130", ".031101130.", "..0311130..", ".003333300.", "03322222110",
    "03222222210", "03223332210", "03223332210", "03222222110", "01222221110", ".001111100.", "...00000...",
  ];
  const ribbon = [[50, 30, 6], [190, 40, 48], [190, 40, 48], [240, 236, 224]];
  const metal = [[50, 30, 6], [176, 112, 20], [232, 170, 40], [255, 236, 140]];
  const pic = blankPicture(11, rows.length);
  rows.forEach((row, y) => {
    [...row].forEach((c, x) => {
      if (c !== ".") pic.put(x, y, y < 5 && c !== "0" ? 3 : Number(c), ...(y < 5 ? ribbon : metal)[c]);
    });
  });
  return pic;
})();

function pictureOf(canvas) {
  if (canvas.dataset.kind === "badge") return BADGE;
  if (canvas.dataset.kind === "empty") return pictures.get(canvas.dataset.key) || EMPTY_MEDAL;
  return pictures.get(canvas.dataset.key);
}

/** turn: angle of a medal spinning on its ribbon, in radians. */
export function draw8(canvas, turn = 0) {
  const pic = pictureOf(canvas);
  if (!pic) return;
  const level = palette.fade || pic.roles ? 0 : allColored() ? FULL : canvas.colorLevel || 0;
  if (canvas.width !== pic.w) canvas.width = pic.w;
  if (canvas.height !== pic.h) canvas.height = pic.h;
  canvas.style.width = `${pic.w * Number(canvas.dataset.zoom || 2)}px`;
  const ctx = canvas.getContext("2d");
  const out = ctx.createImageData(pic.w, pic.h);
  const wide = Math.cos(turn);
  for (let y = 0; y < pic.h; y++) {
    for (let x = 0; x < pic.w; x++) {
      let i = y * pic.w + x;
      if (turn && y > MEDAL.cy - 28) {
        // The disc gets narrower and shows its edge; the ribbon above it stays still
        const dx = x - MEDAL.cx;
        const rim = Math.sqrt(Math.max(0, 27.6 ** 2 - (y - MEDAL.cy) ** 2));
        const half = rim * Math.abs(wide);
        const thick = Math.min(rim, half + 2.5);
        if (Math.abs(dx) > thick) {
          if (y > MEDAL.cy - 22) continue;
        } else i = Math.abs(dx) > half || half < 1 ? y * pic.w + Math.round(MEDAL.cx - rim + 1) : y * pic.w + Math.round(MEDAL.cx + dx / wide);
      }
      const tone = pic.tone[i];
      if (tone === CLEAR) continue;
      const at = (y * pic.w + x) * 4;
      if (BAYER[(y & 3) * 4 + (x & 3)] < level) {
        out.data[at] = pic.rgb[i * 4];
        out.data[at + 1] = pic.rgb[i * 4 + 1];
        out.data[at + 2] = pic.rgb[i * 4 + 2];
      } else {
        const c = pic.roles ? palette.roles[Math.max(0, tone - palette.fade)] : palette.tones[palette.light ? Math.min(3, tone + palette.fade) : Math.max(0, tone - palette.fade)];
        out.data[at] = c[0];
        out.data[at + 1] = c[1];
        out.data[at + 2] = c[2];
      }
      out.data[at + 3] = 255;
    }
  }
  ctx.putImageData(out, 0, 0);
}

export const allCanvases = () => els.mainCanvas.querySelectorAll("canvas.px8");
export function redrawVisible() {
  allCanvases().forEach((c) => {
    const r = c.getBoundingClientRect();
    if (r.bottom > 0 && r.top < innerHeight) draw8(c);
  });
}

/** Dissolves a picture into its real colors, or back to the tones. */
export async function tint8(canvas, on, instant = false) {
  const me = (canvas.tintRun = (canvas.tintRun || 0) + 1);
  const target = on ? FULL : 0;
  if (instant || calm.matches || allColored()) {
    canvas.colorLevel = target;
    draw8(canvas);
    return;
  }
  while ((canvas.colorLevel || 0) !== target) {
    canvas.colorLevel = (canvas.colorLevel || 0) + (on ? 4 : -4);
    if (!palette.fade) draw8(canvas);
    await wait(45);
    if (canvas.tintRun !== me) return;
  }
}

// ==================== COVERS ON THE PAGE ====================
const HOLDERS = [
  [".hero-poster", () => 96],
  [".gp-cover-frame", () => 124],
  [".mgr-game-cover", () => 64],
  [".hof-poster", () => 0], // 0 = medal
  [".card-cover-wrap", () => COVER_RES[root.dataset.cardSize] || COVER_RES.md],
];

export function newCanvas(kind, zoom) {
  const canvas = document.createElement("canvas");
  canvas.className = "px8";
  canvas.width = canvas.height = 1;
  canvas.setAttribute("aria-hidden", "true");
  if (kind) canvas.dataset.kind = kind;
  canvas.dataset.zoom = zoom;
  return canvas;
}

function addBadge(holder, game) {
  if (!game?.completed || holder.querySelector(".badge8")) return;
  const badge = newCanvas("badge", 3);
  badge.classList.add("badge8");
  holder.append(badge);
  draw8(badge);
}

// A cover is only turned into pixels when it is about to be seen: big libraries open at once
const jobs = new WeakMap();
const near = new IntersectionObserver(
  (entries) => {
    for (const { isIntersecting, target } of entries) {
      if (!isIntersecting) continue;
      near.unobserve(target);
      jobs.get(target)?.();
    }
  },
  { rootMargin: "400px" }
);
export function whenNear(el, job) {
  jobs.set(el, job);
  near.observe(el);
}

export function paintCovers() {
  for (const [selector, resolution] of HOLDERS) {
    els.mainCanvas.querySelectorAll(selector).forEach((holder) => {
      const img = holder.querySelector("img");
      if (!img) return;
      const game = getGameById(img.dataset.gameId);
      const res = resolution();
      const key = `${img.src}|${res}`;
      let canvas = holder.querySelector("canvas.px8:not(.badge8)");
      if (canvas?.dataset.key === key) return;
      if (!canvas) {
        canvas = newCanvas("", 2);
        img.after(canvas);
      }
      canvas.dataset.key = key;
      const convert = () => {
        if (!pictures.has(key)) {
          try {
            pictures.set(key, res ? toPixels(img, res) : toMedal(img));
          } catch (_) {
            return; // the plain title stays in place of the cover
          }
        }
        draw8(canvas);
        holder.classList.add("has-px8");
        if (res) addBadge(holder, game);
      };
      if (pictures.has(key)) convert();
      else whenNear(holder, () => (img.complete && img.naturalWidth > 0 ? convert() : img.addEventListener("load", convert, { once: true })));
    });
  }
}

/** Reads the cover of a game that may not be on the page. Returns its key in `pictures`. */
export function loadPicture(game, res, ready = () => {}) {
  const key = `${new URL(getCoverUrl(game), location.href).href}|${res}`;
  if (pictures.has(key)) {
    ready(key);
    return key;
  }
  const img = new Image();
  img.addEventListener("load", () => {
    pictures.set(key, res === "veil" ? toVeil(img) : res ? toPixels(img, res) : toMedal(img));
    ready(key);
  }, { once: true });
  img.src = getCoverUrl(game);
  return key;
}

