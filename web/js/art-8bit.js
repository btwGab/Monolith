/* 8-bit theme, the drawings: everything made by code in 4 tones.
   A Board holds one tone per pixel as a ROLE: 0 is the background of the theme and 3 its ink, no
   matter which one is darker, so the same art works on dark and on light screens. Pictures made
   from covers are different: their tones are brightness (see theme-8bit.js). */
export const CLEAR = 9;
export const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

export const palette = { roles: [], tones: [], light: false, fade: 0 };

/** Reads the 4 colors of the theme. `tones` goes from the darkest to the lightest. */
export function readPalette() {
  const css = getComputedStyle(document.documentElement);
  palette.roles = [0, 1, 2, 3].map((i) => {
    const hex = css.getPropertyValue(`--c${i}`).trim();
    return [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) || 0);
  });
  const light = ([r, g, b]) => r * 0.3 + g * 0.59 + b * 0.11;
  palette.light = light(palette.roles[0]) > light(palette.roles[3]);
  palette.tones = palette.light ? [...palette.roles].reverse() : palette.roles;
}

/** A value between two tones becomes a pattern of both. */
const mix = (v, x, y) => Math.max(0, Math.min(3, Math.floor(v + (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16)));
/** Always the same "random" number, from 0 to 1, for the same n. */
export const noise8 = (n) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

export class Board {
  constructor(w, h, fill = CLEAR) {
    this.w = w;
    this.h = h;
    this.px = new Uint8Array(w * h).fill(fill);
  }
  p(x, y, c) {
    x |= 0;
    y |= 0;
    if (c === CLEAR || x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    this.px[y * this.w + x] = c > 3 || c % 1 ? mix(c, x, y) : c;
  }
  rect(x, y, w, h, c) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.p(x + i, y + j, typeof c === "function" ? c(i, j) : c);
  }
  frame(x, y, w, h, c) {
    this.rect(x, y, w, 1, c);
    this.rect(x, y + h - 1, w, 1, c);
    this.rect(x, y, 1, h, c);
    this.rect(x + w - 1, y, 1, h, c);
  }
  oval(cx, cy, rx, ry, c) {
    for (let y = -Math.ceil(ry); y <= ry; y++) {
      for (let x = -Math.ceil(rx); x <= rx; x++) {
        const d = Math.hypot(x / rx, y / ry);
        if (d <= 1.02) this.p(cx + x, cy + y, typeof c === "function" ? c(x, y, d) : c);
      }
    }
  }
  line(x0, y0, x1, y1, c) {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let i = 0; i <= n; i++) this.p(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), c);
  }
  /** Fills from a height down to the bottom, column by column. */
  land(heightAt, c, rim = null, bottom = this.h) {
    for (let x = 0; x < this.w; x++) {
      const top = Math.round(heightAt(x));
      for (let y = Math.max(0, top); y < bottom; y++) this.p(x, y, rim !== null && y === top ? rim : typeof c === "function" ? c(x, y, y - top) : c);
    }
  }
  /** rows: strings with 0-3, or "." for nothing. */
  art(rows, x, y, flip = false) {
    rows.forEach((row, j) => [...row].forEach((ch, i) => ch !== "." && this.p(x + (flip ? row.length - 1 - i : i), y + j, Number(ch))));
  }
  blit(other, x = 0, y = 0) {
    for (let j = 0; j < other.h; j++) for (let i = 0; i < other.w; i++) this.p(x + i, y + j, other.px[j * other.w + i]);
  }
}

/** Puts a board on a canvas, in the colors of the theme. */
export function showBoard(canvas, board, fade = palette.fade) {
  if (canvas.width !== board.w || canvas.height !== board.h) {
    canvas.width = board.w;
    canvas.height = board.h;
  }
  const ctx = canvas.getContext("2d");
  const out = ctx.createImageData(board.w, board.h);
  const words = new Uint32Array(out.data.buffer);
  const table = [0, 1, 2, 3].map((role) => {
    const [r, g, b] = palette.roles[Math.max(0, role - fade)];
    return ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
  });
  for (let i = 0; i < words.length; i++) if (board.px[i] !== CLEAR) words[i] = table[board.px[i]];
  ctx.putImageData(out, 0, 0);
}

// ==================== THE MASCOT: A LITTLE PRISM WITH A SCARF ====================
const HERO_W = 16;
const LEGS = {
  stand: ["..33....33..", "..33....33..", ".333....333."],
  a: ["..33....33..", ".33......33.", "333......333"],
  b: ["....3333....", "....3333....", "...33.333..."],
  up: ["..33....33..", "..333..333..", "............"],
};
const POCKET = ["333333333", "300000003", "302222203", "302112203", "302222203", "300000003", "333333333"];
const CAN = ["....33..", "...3..3.", "3.333333", "33322223", ".3322223", "..322223", "..333333"];

/** One prism: top face, two sides and the light seam on the edge between them. */
export function drawPrism(b, x, y, w, h, { seam = 3, left = 1, right = 0, top = 2, seamW = 2 } = {}) {
  const mid = (w - 1) / 2;
  const slope = Math.floor((w - 1) / 4) + 1;
  const drop = (d) => Math.floor(d / 2); // the classic 2:1 slant
  for (let i = 0; i < w; i++) {
    const d = Math.abs(i - mid);
    const roof = drop(d);
    const eave = 2 * slope - 1 - drop(d);
    const base = h - 1 - drop(d);
    for (let j = roof; j <= base; j++) {
      const rim = j === roof || j === base || i === 0 || i === w - 1 || (j === eave && j > roof);
      const c = d < seamW / 2 && j >= eave ? seam : rim ? 3 : j < eave ? top : i < mid ? left : right;
      b.p(x + i, y + j, typeof c === "function" ? c(i, j) : c);
    }
  }
}

/** x, y: the feet, at the middle. pose: idle, run, jump, cheer, play, water, sleep. */
export function drawHero(b, x, y, t, pose = "idle", flip = false) {
  const step = Math.floor(t / 2) % 4;
  const legs = pose === "run" ? [LEGS.a, LEGS.b, LEGS.a, LEGS.b][step] : pose === "jump" || pose === "cheer" ? LEGS.up : LEGS.stand;
  const breath = pose === "idle" || pose === "sleep" ? Math.floor(t / 5) % 2 : pose === "run" ? step % 2 : 0;
  const s = new Board(38, 30);
  const x0 = 11;
  const y0 = 4 + breath;
  // Scarf, blown backwards
  const wind = pose === "run" || pose === "jump" ? 0 : 1;
  for (let i = 0; i < 9; i++) {
    const yy = y0 + 13 + Math.round(Math.sin(t * 0.9 - i * 0.8) * i * 0.18 + wind * i * 0.45);
    s.rect(x0 + 1 - i, yy, 1, 3, 2);
    s.p(x0 + 1 - i, yy - 1, 3);
    s.p(x0 + 1 - i, yy + 3, 3);
  }
  s.art(legs, x0 + 2, 27 - 1);
  drawPrism(s, x0, y0, HERO_W, 23);
  s.rect(x0, y0 + 13, HERO_W, 3, (i, j) => (i === 0 || i === HERO_W - 1 ? 3 : j === 1 ? 2 : 3));
  // Eyes
  const shut = pose === "sleep" || (t % 34 < 2 && pose === "idle");
  const look = pose === "play" || pose === "water" ? 1 : 0;
  for (const ex of [4, 10]) {
    if (shut) s.rect(x0 + ex, y0 + 11, 2, 1, 3);
    else s.rect(x0 + ex, y0 + 9 + look, 2, 3, 3);
  }
  if (pose === "cheer") {
    s.line(x0 - 1, y0 + 12, x0 - 4, y0 + 6, 3);
    s.line(x0 - 2, y0 + 12, x0 - 5, y0 + 6, 3);
    s.line(x0 + 16, y0 + 12, x0 + 19, y0 + 6, 3);
    s.line(x0 + 17, y0 + 12, x0 + 20, y0 + 6, 3);
  } else if (pose === "play") {
    s.art(POCKET, x0 + 4, y0 + 15 + (Math.floor(t / 3) % 2));
    if (t % 8 < 4) s.p(x0 + 8, y0 + 18 + (Math.floor(t / 3) % 2), 3);
  } else if (pose === "water") {
    s.art(CAN, x0 + 15, y0 + 10, true);
    for (let i = 0; i < 4; i++) s.p(x0 + 24 + (i % 2), y0 + 13 + ((t * 2 + i * 3) % 12), 2);
  } else if (pose === "sleep") {
    const z = Math.floor(t / 4) % 4;
    s.art(["333", ".3.", "333"], x0 + 17 + z, 6 - z);
  }
  if (flip) {
    const f = new Board(s.w, s.h);
    for (let j = 0; j < s.h; j++) for (let i = 0; i < s.w; i++) f.px[j * s.w + (s.w - 1 - i)] = s.px[j * s.w + i];
    b.blit(f, Math.round(x) - (38 - 19), Math.round(y) - 29);
  } else b.blit(s, Math.round(x) - 19, Math.round(y) - 29);
}

/** The face beside the text. mood: calm, talk, happy, wow, sleep, busy. */
export function drawFace(t, mood = "calm", talking = false) {
  const b = new Board(22, 22, 0);
  drawPrism(b, 0, -8, 22, 46, { seam: (i, j) => (j < 15 ? 3 : 1), seamW: 2 });
  b.rect(0, 19, 22, 3, (i, j) => (j === 0 ? 3 : 2));
  const blink = t % 30 < 2;
  for (const x of [4, 14]) { // 4 wide each, the same distance from the middle
    if (mood === "sleep" || blink) b.rect(x, 13, 4, 1, 3);
    else if (mood === "happy") b.art([".33.", "3..3"], x, 11);
    else if (mood === "wow") {
      b.rect(x, 9, 4, 5, 3);
      b.rect(x + 1, 11, 2, 2, 0);
    } else b.rect(x + (mood === "busy" ? (Math.floor(t / 4) % 3) - 1 : 0), 8, 4, 5, (i, j) => (i === 1 && j === 1 ? 0 : 3));
  }
  const mouth = talking && t % 4 < 2;
  if (mouth || mood === "wow") b.rect(9, 15, 4, 3, (i, j) => (j === 1 && i > 0 && i < 3 ? 0 : 3));
  else if (mood === "happy") b.art(["3....3", ".3333."], 8, 15);
  else b.rect(9, 16, 4, 1, 3);
  return b;
}

// ==================== PIECES OF SCENERY ====================
const CLOUD = ["......3333......", "....332222333...", "..3322222222233.", ".322222222222223", "3222222222222223", ".33333333333333."];
const PINE = ["....3....", "...323...", "...323...", "..32223..", "...323...", "..32223..", ".3222223.", "..32223..", ".3222223.", "322222223", "333333333", "...323...", "...333..."];
const TREE = ["...33333...", "..3222223..", ".322222223.", "32222222223", "32222221223", "32212222223", ".322222123.", "..3333333..", "....323....", "....323....", "....333...."];
const PALM = [".333...333.", "32223.32223", "3..32323..3", ".333232333.", "322.323.223", "33..323..33", "...323.....", "...323.....", "..323......", "..323......", "..3233....."];
const CACTUS = ["...333...", "...323...", ".3.323...", "323323.3.", "323323323", "322223323", ".33322223", "...32333.", "...323...", "...323...", "...333..."];
const BAT = ["3..3..3", "3333333", ".3.3.3."];

function sky(b, horizon, from = 0, to = 0.8) {
  b.rect(0, 0, b.w, horizon, 0);
  for (let y = 0; y < horizon; y++) for (let x = 0; x < b.w; x++) b.p(x, y, from + (to - from) * (y / horizon) ** 2.2 + 0.001);
}
function starfield(b, horizon, n) {
  for (let i = 0; i < n; i++) b.p(noise8(i) * b.w, noise8(i + 99) * horizon * 0.8, noise8(i + 7) > 0.7 ? 3 : 2);
}
function grass(b, y, n = 0.1) {
  for (let i = 0; i < b.w * n; i++) {
    const x = noise8(i + 40) * b.w;
    const yy = y + 3 + noise8(i + 77) * (b.h - y - 4);
    b.art(["3.3", ".3."], x, yy);
  }
}
const roll = (base, high, len, at = 0) => (x) => base - (Math.sin((x + at) / len) * 0.5 + 0.5) * high - (Math.sin((x + at) / (len * 0.43) + 2) * 0.5 + 0.5) * high * 0.35;
function peaks(b, base, high, gap, seed, snow) {
  for (let i = -1; i * gap < b.w + gap; i++) {
    const cx = i * gap + noise8(i + seed) * gap * 0.6;
    const h = high * (0.6 + noise8(i + seed + 20) * 0.4);
    for (let y = 0; y < h; y++) {
      const half = y * 0.95;
      for (let x = -half; x <= half; x++) {
        const edge = Math.abs(x) > half - 1.2;
        const cap = snow && y < h * 0.36 + Math.sin(x * 1.7) * 1.8;
        b.p(cx + x, base - h + y, edge ? 3 : cap ? (x < 0 ? 3 : 2) : x < half * 0.1 ? 1.45 : 0.5);
      }
    }
  }
}
function tower(b, x, base, w, h, roof) {
  b.rect(x, base - h, w, h, (i, j) => (i === 0 || i === w - 1 ? 3 : i > w * 0.6 ? 0 : (j % 4 === 3 ? 0 : 1)));
  if (roof) for (let j = 0; j < w; j++) b.rect(x - 1 + j / 2, base - h - j, w + 2 - j, 1, (i) => (i === 0 || i === Math.floor(w + 1 - j) ? 3 : 2));
  else for (let i = -1; i <= w; i += 3) b.rect(x + i, base - h - 2, 2, 3, 3);
  if (h > 12) b.rect(x + (w >> 1) - 1, base - h + 5, 2, 4, 3);
}

// Each scenery: the still part, and what moves in front of it
const SCENES = {
  hills: {
    paint(b, g) {
      sky(b, g, 0, 0.5);
      b.art(CLOUD, b.w * 0.2, g * 0.16);
      b.art(CLOUD, b.w * 0.78, g * 0.34);
      b.land(roll(g - 5, 16, 34), 0.55, 3);
      b.land(roll(g + 1, 11, 19, 60), (x, y, d) => (d < 2 ? 2 : 1), 3);
      for (let i = 0; i < b.w / 46; i++) b.art(TREE, i * 46 + noise8(i) * 30, g - 10);
      b.rect(0, g, b.w, b.h - g, (x, y) => (y < 1 ? 3 : 1));
      grass(b, g);
    },
  },
  snow: {
    paint(b, g) {
      sky(b, g, 0, 0.35);
      peaks(b, g, 34, 46, 3, true);
      for (let i = 0; i < b.w / 21; i++) b.art(PINE, i * 21 + noise8(i + 5) * 14, g - 12);
      b.rect(0, g, b.w, b.h - g, (x, y) => (y < 1 ? 3 : 2.2 - y / 14));
    },
    move(b, g, t) {
      for (let i = 0; i < b.w / 7; i++) b.p((noise8(i) * b.w + Math.sin(t / 6 + i) * 4 + b.w) % b.w, (noise8(i + 50) * b.h + t * (0.5 + noise8(i + 9) * 0.6)) % b.h, 3);
    },
  },
  desert: {
    paint(b, g) {
      sky(b, g, 0.05, 1);
      b.oval(b.w * 0.4, g - 14, 15, 15, (x, y) => (y > 0 && y % 4 === 3 ? CLEAR : 2));
      b.land(roll(g - 1, 14, 42, 20), (x, y, d) => (d < 1 ? 3 : 1.4 - d / 14), 3);
      for (let i = 0; i < b.w / 70; i++) b.art(CACTUS, i * 70 + noise8(i + 3) * 46, g - 9);
      b.rect(0, g, b.w, b.h - g, (x, y) => (y < 1 ? 3 : (x + y * 7) % 23 < 7 && y % 5 === 2 ? 2 : 1));
    },
  },
  islands: {
    paint(b, g) {
      sky(b, g, 0, 0.6);
      b.art(CLOUD, b.w * 0.12, g * 0.2);
      b.art(CLOUD, b.w * 0.6, g * 0.12);
      b.rect(0, g - 9, b.w, 9, (x, y) => (y < 1 ? 2 : 1));
      for (let i = 0; i < b.w / 90; i++) {
        const x = i * 90 + noise8(i + 11) * 40;
        b.oval(x + 6, g - 8, 15, 3, 2);
        b.art(PALM, x, g - 21);
      }
      b.rect(0, g, b.w, b.h - g, (x, y) => (y < 1 ? 3 : (x * 3 + y * 5) % 17 === 0 ? 2 : 1));
    },
    move(b, g, t) {
      for (let i = 0; i < b.w / 11; i++) b.rect((i * 11 + Math.floor(t / 3) + (i % 3) * 4) % b.w, g - 7 + (i % 3) * 2, 4, 1, 2);
    },
  },
  realm: {
    paint(b, g) {
      sky(b, g, 0, 0.55);
      b.art(CLOUD, b.w * 0.3, g * 0.12);
      b.land(roll(g - 6, 12, 40, 10), 0.55, 2);
      const x = Math.round(b.w * 0.42);
      tower(b, x, g - 2, 40, 14);
      tower(b, x - 5, g - 2, 9, 24, true);
      tower(b, x + 36, g - 2, 9, 24, true);
      tower(b, x + 15, g - 2, 11, 30, true);
      b.oval(x + 20, g - 2, 4, 6, 3);
      for (let i = 0; i < b.w / 34; i++) if (Math.abs(i * 34 - x - 20) > 34) b.art(TREE, i * 34 + noise8(i) * 20, g - 10);
      b.rect(0, g, b.w, b.h - g, (i, y) => (y < 1 ? 3 : 1));
      grass(b, g, 0.07);
    },
    move(b, g, t) {
      const x = Math.round(b.w * 0.42) + 20;
      for (let i = 0; i < 7; i++) b.rect(x + 1 + i, g - 47 + Math.round(Math.sin(t / 2 - i)), 1, 4, 3);
      b.rect(x, g - 48, 1, 10, 3);
    },
  },
  ruins: {
    paint(b, g) {
      sky(b, g, 0.05, 0.9);
      b.land(roll(g - 3, 10, 26, 8), 0.6, 2);
      for (let i = 0; i < b.w / 30; i++) {
        const x = i * 30 + 6;
        const h = [26, 14, 30, 9][Math.floor(noise8(i + 4) * 4)];
        b.rect(x, g - h, 8, h, (p, q) => (p === 0 || p === 7 ? 3 : p % 2 ? 1 : 2));
        b.rect(x - 2, g - 3, 12, 3, 3);
        if (h > 20) b.rect(x - 2, g - h - 2, 12, 3, 3);
        if (h === 30) b.rect(x - 2, g - h - 5, 34, 3, (p) => (p % 9 === 8 ? 0 : 3));
      }
      b.rect(0, g, b.w, b.h - g, (x, y) => (y < 1 || (y % 8 === 7) || (x + (y >> 3) * 9) % 18 === 0 ? 2 : 1));
    },
  },
  gothic: {
    paint(b, g) {
      sky(b, g, 0, 1);
      const m = b.w * 0.42;
      b.oval(m, g * 0.42, 19, 19, (x, y, d) => (d > 0.94 ? 3 : Math.hypot(x + 6, y + 3) < 4 || Math.hypot(x - 7, y - 6) < 3 ? 2 : 2.75));
      peaks(b, g, 13, 26, 8, false);
      tower(b, m + 24, g, 9, 26, true);
      tower(b, m + 31, g, 22, 14);
      tower(b, m + 50, g, 8, 34, true);
      for (let i = 0; i < b.w / 28; i++) {
        const x = i * 28 + noise8(i) * 16;
        b.art([".333.", "33333", "32223", "32323", "32223", "33333"], x, g - 6);
      }
      b.rect(0, g, b.w, b.h - g, (x, y) => (y < 1 ? 3 : (x * 5 + y * 3) % 29 < 2 ? 2 : 0.6));
    },
    move(b, g, t) {
      for (let i = 0; i < 4; i++) {
        const x = (noise8(i) * b.w + t * (0.8 + i * 0.2)) % (b.w + 10);
        b.art(t % 4 < 2 ? BAT : BAT.slice(1), x - 8, g * 0.2 + i * 6 + Math.sin(t / 5 + i * 2) * 3);
      }
    },
  },
  space: {
    paint(b, g) {
      b.rect(0, 0, b.w, g, 0);
      starfield(b, g * 1.2, b.w / 5);
      const m = b.w * 0.4;
      b.oval(m, g * 0.4, 14, 14, (x, y, d) => (d > 0.93 ? 3 : 2.2 - (x + y) / 14));
      for (let i = -24; i <= 24; i++) {
        const y = Math.round(Math.sqrt(Math.max(0, 1 - (i / 24) ** 2)) * 5);
        b.p(m + i, g * 0.4 + y - i / 6, 3);
        if (Math.abs(i) > 13) b.p(m + i, g * 0.4 - y - i / 6, 3);
      }
      b.land(roll(g, 5, 23, 5), 1, 3);
      b.rect(0, g, b.w, b.h - g, 1);
      for (let i = 0; i < b.w / 26; i++) b.oval(i * 26 + noise8(i) * 20, g + 5 + noise8(i + 2) * (b.h - g - 8), 6, 2, (x, y) => (y < 0 ? 3 : 0));
    },
    move(b, g, t) {
      for (let i = 0; i < 12; i++) if ((Math.floor(t / 4) + i) % 6 === 0) b.art([".3.", "333", ".3."], noise8(i) * b.w, noise8(i + 99) * g * 0.75);
    },
  },
  city: {
    paint(b, g) {
      sky(b, g, 0, 0.7);
      for (let layer = 0; layer < 2; layer++) {
        for (let x = -4, i = layer * 50; x < b.w; i++) {
          const w = 12 + Math.floor(noise8(i) * 12);
          const h = (layer ? 12 : 24) + noise8(i + 31) * (layer ? 18 : 20);
          b.rect(x, g - h, w, h, (p, q) => (p === 0 || q === 0 ? (layer ? 3 : 2) : layer && p % 4 === 2 && q % 5 > 2 ? (noise8(i * 9 + p * 3 + (q / 5 | 0)) > 0.45 ? 3 : 1) : layer ? 0 : 1));
          x += w + (layer ? 3 : 0);
        }
      }
      b.rect(0, g, b.w, b.h - g, (x, y) => (y < 2 ? 3 : y === Math.floor((b.h - g) / 2) + 2 && x % 18 < 10 ? 3 : 1));
    },
    move(b, g, t) {
      const x = (t * 2) % (b.w + 40);
      b.art(["...3333....", "..322233...", "33333333333", "32333332333", ".33....33.."], x - 20, g - 5);
    },
  },
  neon: {
    paint(b, g) {
      sky(b, g, 0, 0.9);
      const m = b.w * 0.42;
      b.oval(m, g - 7, 21, 21, (x, y) => (y > -8 && (y + 40) % 5 < Math.floor((y + 10) / 7) ? CLEAR : 3));
      peaks(b, g, 12, 24, 2, false);
      b.rect(0, g, b.w, b.h - g, 0);
      for (let i = -40; i <= 40; i++) b.line(m + i * 7, g, m + i * 26, b.h, 2);
      b.rect(0, g, b.w, 1, 3);
    },
    move(b, g, t) {
      for (let i = 0; i < 6; i++) {
        const k = ((i + (t % 8) / 8) / 6) ** 2;
        b.rect(0, g + k * (b.h - g), b.w, 1, 2);
      }
    },
  },
  race: {
    paint(b, g) {
      sky(b, g, 0, 0.5);
      b.art(CLOUD, b.w * 0.66, g * 0.14);
      b.land(roll(g - 6, 10, 30, 40), 0.6, 2);
      const x = Math.round(b.w * 0.36);
      b.rect(x, g - 27, 3, 27, 3);
      b.rect(x + 57, g - 27, 3, 27, 3);
      b.rect(x, g - 30, 60, 9, (i, j) => (j === 0 || j === 8 || i === 0 || i === 59 ? 3 : (i >> 2) + (j >> 2) & 1 ? 3 : 0));
      for (let i = 0; i < b.w; i += 6) b.oval(i, g - 1, 4, 4, (p, q, d) => (d > 0.7 ? 3 : 1));
      b.rect(0, g, b.w, b.h - g, (i, y) => (y < 4 ? (Math.floor(i / 7) % 2 ? 3 : 0) : y === 4 ? 3 : 1));
    },
    move(b, g, t) {
      for (let i = 0; i < b.w / 34 + 1; i++) b.rect(b.w + 20 - ((t * 5 + i * 34) % (b.w + 34)), g + 6 + Math.floor((b.h - g - 6) / 2), 16, 2, 3);
    },
  },
  stadium: {
    paint(b, g) {
      sky(b, g, 0, 0.4);
      b.rect(0, g - 26, b.w, 26, (x, y) => (y < 1 || y % 9 === 8 ? 3 : (x * 7 + y * 11) % 5 < 2 ? 2 : 0));
      for (let i = 0; i < b.w / 80 + 1; i++) {
        const x = i * 80 + 14;
        b.rect(x, 4, 2, g - 28, 3);
        b.rect(x - 9, 2, 20, 8, (p, q) => (p === 0 || q === 0 || p === 19 || q === 7 || (p % 4 < 2 && q % 3 < 2) ? 3 : 0));
      }
      b.rect(0, g, b.w, b.h - g, (x, y) => (y < 1 ? 3 : Math.floor((x + y) / 14) % 2 ? 1 : 1.6));
    },
    move(b, g, t) {
      for (let i = 0; i < b.w / 14; i++) if ((Math.floor(t / 2) + i * 5) % 7 === 0) b.art([".3.", "333", ".3."], noise8(i + 3) * b.w, g - 23 + noise8(i + 60) * 18);
    },
  },
  // ---- Not games: the pages of the app ----
  workshop: {
    paint(b, g) {
      b.rect(0, 0, b.w, g, (x, y) => (x % 16 === 0 || y % 10 === 0 ? 1 : 0));
      for (let i = 0; i < b.w / 70; i++) {
        const x = i * 70 + 8;
        b.rect(x, g - 12, 34, 2, 3);
        b.rect(x + 2, g - 10, 2, 10, 3);
        b.rect(x + 30, g - 10, 2, 10, 3);
        b.rect(x + 6, g - 21, 13, 9, (p, q) => (p === 0 || q === 0 || p === 12 || q === 8 ? 3 : q < 6 ? 1 : 2));
        b.rect(x + 23, g - 16, 7, 4, (p, q) => (q === 0 || p === 0 || p === 6 ? 3 : 2));
        b.rect(x + 40, g - 26, 20, 2, 3);
        for (let k = 0; k < 4; k++) b.rect(x + 42 + k * 5, g - 24, 2, 5 + ((k * 3) % 5), 2);
      }
      b.rect(0, g, b.w, b.h - g, (x, y) => (y < 1 ? 3 : 1));
    },
    move(b, g, t) {
      for (let i = 0; i < b.w / 70; i++) {
        const a = t / 8;
        const x = i * 70 + 54;
        b.oval(x, g - 7, 6, 6, (p, q, d) => (d < 0.35 ? 0 : 2));
        for (let k = 0; k < 6; k++) b.rect(x - 1 + Math.cos(a + (k * Math.PI) / 3) * 7, g - 8 + Math.sin(a + (k * Math.PI) / 3) * 7, 3, 3, 2);
      }
    },
  },
  storage: {
    paint(b, g) {
      b.rect(0, 0, b.w, g, (x, y) => (y % 12 === 0 ? 1 : 0));
      for (let i = 0; i < b.w / 19; i++) {
        const tall = 1 + Math.floor(noise8(i + 6) * 3);
        for (let k = 0; k < tall; k++) b.rect(i * 19 + (k % 2) * 2, g - 11 * (k + 1), 15, 11, (p, q) => (p === 0 || q === 0 || p === 14 || q === 10 ? 3 : p === q + 2 || p === 12 - q ? 2 : 1));
      }
      b.rect(0, g, b.w, b.h - g, (x, y) => (y < 1 ? 3 : 1));
    },
  },
  archive: {
    paint(b, g) {
      b.rect(0, 0, b.w, g, 0);
      for (let x = 0; x < b.w; x += 44) {
        b.frame(x, 1, 40, g - 1, 3);
        for (let s = 0; s < 3; s++) {
          const y = Math.round((g / 3) * (s + 1)) - 2;
          b.rect(x, y, 40, 1, 3);
          for (let i = x + 2, n = x + s * 17; i < x + 36; n++) {
            const w = 2 + Math.floor(noise8(n) * 3);
            const h = 5 + Math.floor(noise8(n + 5) * 4);
            if (noise8(n + 8) > 0.12) b.rect(i, y - h, w, h, (p) => (p === 0 ? 3 : 1 + Math.floor(noise8(n + 2) * 2)));
            i += w + 1;
          }
        }
      }
      b.rect(0, g, b.w, b.h - g, (x, y) => (y < 1 ? 3 : 1));
    },
  },
};

const painted = new Map();
/** The whole scene at a moment: still part, then the moving pieces. ground: y of the floor. */
export function drawScene(kind, w, h, ground, t = 0) {
  const key = [kind, w, h, ground].join("|");
  let still = painted.get(key);
  if (!still) {
    still = new Board(w, h, 0);
    SCENES[kind].paint(still, ground);
    if (painted.size > 14) painted.delete(painted.keys().next().value);
    painted.set(key, still);
  }
  const b = new Board(w, h);
  b.px.set(still.px);
  SCENES[kind].move?.(b, ground, t);
  return b;
}

/** What the mascot and the cover stand on. */
export function drawPlinth(b, x, y, r) {
  b.oval(x, y + 2, r, 5, 3);
  b.oval(x, y + 1, r - 1, 4, 0);
  b.oval(x, y, r - 1, 4, (i, j, d) => (d > 0.86 ? 3 : j < 0 ? 2 : 1.5));
}

// ==================== THE GARDEN OF DAYS ====================
const BLOOMS = [
  ["..3..", ".323.", "32223", ".323.", "..3.."],
  [".3.3.", "32323", ".323.", "32323", ".3.3."],
  [".333.", "32223", "32023", "32223", ".333."],
];
const BIG_BLOOMS = [
  ["...3333...", "..322223..", "3332222333", "3223333223", "3223003223", "3223333223", "3332222333", "..322223..", "...3333..."],
  ["....33....", ".333223333", "3222332223", ".32300323.", "3223003223", ".32300323.", "3222332223", "3333223333", "....33...."],
  ["..........", ".33.33.33.", ".323223323", ".322222223", ".322222223", ".322222223", ".322222223", "..3222223.", "...33333.."],
];
const LEAF = 4; // height of one leaf, which stands for one block of time

/** days: [{ blocks, today }]. grow: 0..1, how much of each plant has come out. Returns the floor line. */
export function drawGarden(b, days, chosen, grow, t) {
  const soil = b.h - 11;
  for (let y = 0; y < soil; y++) for (let x = 0; x < b.w; x++) b.p(x, y, 0.55 * (y / soil) ** 3 + 0.001);
  b.oval(b.w - 26, 14, 8, 8, (x, y, d) => (d > 0.86 ? 3 : 2));
  b.art(CLOUD, ((b.w * 0.15 + t / 9) % (b.w + 20)) - 18, 5);
  b.art(CLOUD, ((b.w * 0.55 + t / 14) % (b.w + 20)) - 18, 14);
  for (let x = 1; x < b.w; x += 8) {
    b.rect(x, soil - 9, 3, 9, 1);
    b.p(x + 1, soil - 10, 1);
  }
  b.rect(0, soil - 7, b.w, 1, 1);
  b.rect(0, soil - 3, b.w, 1, 1);
  b.rect(0, soil, b.w, 11, (x, y) => (y === 0 ? 3 : y % 3 === 2 ? 0 : 1));
  const cell = b.w / days.length;
  days.forEach((day, i) => {
    const x = Math.floor(i * cell + cell / 2);
    if (i === chosen) b.rect(Math.floor(i * cell) + 1, soil + 1, Math.floor(cell) - 2, 2, 3);
    b.rect(x - 2, soil - 1, 5, 1, 2);
    if (!day.blocks) return;
    const k = Math.min(1, Math.max(0, grow * 1.6 - (i / days.length) * 0.6));
    const tall = Math.max(1, Math.round(day.blocks * LEAF * k));
    const lean = i === chosen ? Math.round(Math.sin(t / 3)) : 0;
    for (let j = 0; j < tall; j++) {
      const xx = x + (j > tall * 0.6 ? lean : 0);
      b.p(xx, soil - 1 - j, 3);
      if (cell >= 16) b.p(xx - 1, soil - 1 - j, 2);
      if (j % LEAF !== LEAF - 2 || cell < 8) continue;
      const other = Math.floor(j / LEAF) % 2;
      if (cell < 16) b.art(other ? ["332.", "..33"] : [".233", "33.."], other ? xx - 4 : xx + 1, soil - 2 - j);
      else b.art(other ? [".333...", "32223..", ".332233", "...333."] : ["...333.", "..32223", "332233.", ".333..."], other ? xx - 8 : xx + 1, soil - 4 - j);
    }
    if (k < 1) return;
    if (cell < 16) b.art(BLOOMS[i % 3], x - 2 + lean, soil - tall - 5);
    else b.art(BIG_BLOOMS[i % 3], x - 5 + lean, soil - tall - 9);
  });
  return soil;
}

// ==================== LETTERS OF THE TITLE ====================
const LETTERS = {
  M: ["11000011", "11100111", "11111111", "11011011", "11000011", "11000011", "11000011"],
  O: ["0111110", "1100011", "1100011", "1100011", "1100011", "1100011", "0111110"],
  N: ["1100011", "1110011", "1111011", "1101111", "1100111", "1100011", "1100011"],
  L: ["110000", "110000", "110000", "110000", "110000", "110000", "111111"],
  I: ["1111", "0110", "0110", "0110", "0110", "0110", "1111"],
  T: ["111111", "001100", "001100", "001100", "001100", "001100", "001100"],
  H: ["1100011", "1100011", "1100011", "1111111", "1100011", "1100011", "1100011"],
};
export const titleWidth = (scale) => [..."MONOLITH"].reduce((n, c) => n + (LETTERS[c][0].length + 1) * scale, -scale);

/** Big letters with a shine that passes over them. shine: x of the shine, in pixels. */
export function drawTitle(b, x, y, scale, { plain = false, shine = -99 } = {}) {
  let at = x;
  for (const ch of "MONOLITH") {
    const rows = LETTERS[ch];
    const each = (fn) => rows.forEach((row, j) => [...row].forEach((on, i) => on === "1" && fn(at + i * scale, y + j * scale, j)));
    if (!plain) {
      each((px, py) => b.rect(px - 1, py - 1, scale + 2, scale + 2, 0));
      each((px, py) => b.rect(px + 1, py + 1, scale + 1, scale + 2, 0));
      for (let d = Math.max(1, scale >> 1); d > 0; d--) each((px, py) => b.rect(px + d, py + d, scale, scale, 1));
    }
    each((px, py, j) => b.rect(px, py, scale, scale, (i, k) => (plain ? 3 : Math.abs(px + i - shine + (py + k - y)) < 5 ? 3 : 3.2 - ((j * scale + k) / (7 * scale)) * 1.5)));
    at += (rows[0].length + 1) * scale;
  }
}

// ==================== SMALL ICONS: FEATS AND MARKS ====================
export const FEAT_ICONS = {
  start: ["................", "....33..........", "....3333........", "....322333......", "....32222333....", "....3222222333..", "....322222222333", "....3222222333..", "....32222333....", "....322333......", "....3333........", "....33..........", "................"],
  hour: ["..333333333333..", "...3........3...", "...3........3...", "....322222233...", ".....3222233....", "......32233.....", ".......33.......", "......3..3......", ".....3.22.3.....", "....3..22..33...", "...3.222222.3...", "...3222222223...", "..333333333333.."],
  long: ["....33333333....", "..332222222233..", ".32222223222223.", ".32222223222223.", "3222222232222223", "3222222232222223", "3222222233333223", "3222222222222223", "3222222222222223", ".32222222222223.", ".32222222222223.", "..332222222233..", "....33333333...."],
  runs: ["................", "...333....333...", "..32223..32223..", ".3222223322223..", ".32222222222223.", ".32222222222223.", ".32222222222223.", "..322222222223..", "...3222222223...", "....32222223....", ".....322223.....", "......3223......", ".......33......."],
  star: [".......33.......", "......3223......", "......3223......", ".....322223.....", "3333332222333333", ".32222222222223.", "..322222222223..", "...3222222223...", "...3222222223...", "..322223322223..", "..32233..33223..", ".333........333.", "................"],
  medal: ["..333......333..", "..3223....3223..", "...3223..3223...", "....32233223....", ".....333333.....", "....32222223....", "...3223322223...", "...3222322223...", "...3222322223...", "...3223332223...", "....32222223....", ".....333333.....", "................"],
  again: ["................", ".....333333.33..", "...3322222333...", "..322333322223..", ".3223....32223..", ".323....333333..", "................", "..333333....323.", "..32223....3223.", "..322223333223..", "...3332222233...", "..33.333333.....", "................"],
  photo: ["................", ".....333333.....", "....32222223....", "3333333333333333", "3222222222222323", "3222223333222223", "3222232222322223", "3222322332232223", "3222322332232223", "3222232222322223", "3222223333222223", "3333333333333333", "................"],
};
export function featIcon(name, won) {
  const b = new Board(16, 13);
  FEAT_ICONS[name].forEach((row, j) => [...row].forEach((ch, i) => ch !== "." && b.p(i, j, won ? Number(ch) : ch === "3" ? 1 : CLEAR)));
  return b;
}
