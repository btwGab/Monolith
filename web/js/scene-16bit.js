/* Pixel art drawn by code: one parallax world per game, the mascot, cartridges and props.
   Everything is drawn into small buffers and scaled up by CSS (3x worlds, 2x cartridges). */
const WORLD_W = 640; // world loop
export const WORLD_H = 128;
export const GROUND_Y = WORLD_H - 24;
const BAY = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
export const ditherAt = (x, y) => BAY[(y & 3) * 4 + (x & 3)];
export const hashText = (s) => {
  let h = 2166136261;
  for (const c of s)
    h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
};
export const seededRandom = (a) => () => {
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const hsl = (h, s, l) => {
  s /= 100;
  l /= 100;
  const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l), f = (n) => 255 * (l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1))));
  h = ((h % 360) + 360) % 360;
  return [f(0), f(8), f(4)];
};
export const hueColor = (h, s, l) => hsl(((h % 360) + 360) % 360, s, l);
export const mixColor = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const u32 = (c) => (255 << 24) | (Math.round(c[2] / 8.226) * 8.226 << 16) | (Math.round(c[1] / 8.226) * 8.226 << 8) | (Math.round(c[0] / 8.226) * 8.226); // 15-bit color
export const cssColor = (c) => `rgb(${c.map((v) => Math.round(v)).join(" ")})`;

/* Light of the day: the darker app colors bring dusk and night, so the screen never glares */
export const DAYTIMES = {
  day: { f: (c) => c },
  dusk: { f: (c) => mixColor(c.map((v) => v * 0.66), [120, 52, 84], 0.2), lit: true },
  night: { f: (c) => mixColor(c.map((v) => v * 0.48), [22, 30, 92], 0.3), lit: true, stars: true },
  blue: { f: (c) => mixColor(c.map((v) => v * 0.5), [14, 54, 104], 0.34), lit: true, stars: true },
  arcade: { f: (c) => mixColor(c.map((v) => v * 0.52), [128, 24, 116], 0.34), lit: true, stars: true },
};

export class PixelLayer {
  constructor(speed, time, w = WORLD_W, h = WORLD_H) {
    this.speed = speed;
    this.w = w;
    this.h = h;
    this.b = new Uint32Array(w * h);
    this.f = time.f;
    this.memo = new Map();
  }
  c(col, raw) {
    if (typeof col === "number")
      return col;
    const k = col.join() + (raw || "");
    let v = this.memo.get(k);
    if (v === undefined)
      this.memo.set(k, (v = u32(raw ? col : this.f(col)) >>> 0));
    return v;
  }
  p(x, y, col, raw) {
    x = ((Math.round(x) % this.w) + this.w) % this.w;
    y = Math.round(y);
    if (y >= 0 && y < this.h)
      this.b[y * this.w + x] = this.c(col, raw);
  }
  r(x, y, w, h, col, raw) {
    const v = this.c(col, raw);
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++)
        this.p(x + i, y + j, v);
  }
  disc(cx, cy, r, fn, raw) {
    for (let y = -r; y <= r; y++)
      for (let x = -r; x <= r; x++) {
        const d = Math.hypot(x, y);
        if (d <= r + 0.2) {
          const c = fn(x / r, y / r, d / r, x, y);
          if (c)
            this.p(cx + x, cy + y, c, raw);
        }
      }
  }
  done() {
    const cv = document.createElement("canvas");
    cv.width = this.w;
    cv.height = this.h;
    cv.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(this.b.buffer), this.w, this.h), 0, 0);
    this.cv = cv;
    this.b = null;
    return this;
  }
}
/** Picks a shade from dark to light with ordered dithering. */
export const shadeOf = (ramp, v, x, y) => ramp[Math.max(0, Math.min(ramp.length - 1, Math.floor(v * (ramp.length - 1) + ditherAt(x, y))))];

function sky(time, ramp, hor = GROUND_Y) {
  const L = new PixelLayer(0, time);
  for (let y = 0; y < WORLD_H; y++)
    for (let x = 0; x < WORLD_W; x++)
      L.p(x, y, shadeOf(ramp, Math.min(1, y / hor) ** 1.15, x, y));
  return L;
}
function stars(L, R, n, max = 80) {
  for (let i = 0; i < n; i++) {
    const x = R() * WORLD_W, y = R() * max, big = R() > 0.86, c = [[255, 255, 255], [196, 214, 255], [255, 232, 186]][(R() * 3) | 0];
    L.p(x, y, c, 1);
    if (big)
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([a, b]) => L.p(x + a, y + b, mixColor(c, [70, 80, 140], 0.6), 1));
  }
}
function moon(L, x, y, r, c1, c2) {
  L.disc(x, y, r, (u, v, d, a, b) => shadeOf([c2, c1], 0.75 - u * 0.35 - v * 0.3, a, b), 1);
  [[-0.3, -0.2, 0.22], [0.35, 0.25, 0.16], [-0.05, 0.5, 0.13], [0.3, -0.45, 0.1]].forEach(([a, b, s]) => L.disc(Math.round(x + a * r), Math.round(y + b * r), Math.max(1, Math.round(s * r)), () => mixColor(c2, c1, 0.25), 1));
}
function clouds(time, R, top, col, dark, n = 7) {
  const L = new PixelLayer(0.12, time);
  for (let i = 0; i < n; i++) {
    const cx = (i + R() * 0.7) * (WORLD_W / n), cy = top + R() * 26, k = 3 + ((R() * 4) | 0);
    const puffs = [...Array(k)].map((_, j) => [cx + (j - k / 2) * 9, cy - Math.sin((j + 0.5) / k * 3.14) * 5, 5 + R() * 5 + Math.sin((j + 0.5) / k * 3.14) * 4]);
    for (let pass = 0; pass < 2; pass++)
      for (const [x, y, r] of puffs)
        L.disc(Math.round(x), Math.round(y + (pass ? -1 : 1)), Math.round(r - pass), (u, v, d, a, b) => (y + b > cy + 5 ? null : pass ? shadeOf([dark, col, [255, 255, 255]], 0.72 - v * 0.55 - u * 0.15, a, b) : dark));
  }
  return L;
}
function ridge(time, R, sp, base, hi, n, light, dark, snow) {
  const L = new PixelLayer(sp, time), pk = [...Array(n)].map((_, i) => ({ x: (i + R() * 0.8) * (WORLD_W / n), h: hi * (0.55 + R() * 0.45), s: 0.7 + R() * 0.45 }));
  for (let x = 0; x < WORLD_W; x++) {
    let best = null, bh = -99;
    for (const p of pk)
      for (const o of [-WORLD_W, 0, WORLD_W]) {
        const dx = x - p.x - o, h = p.h - Math.abs(dx) * p.s + Math.sin(x * 0.9 + p.x) * 0.8;
        if (h > bh) {
          bh = h;
          best = [p, dx];
        }
      }
    for (let y = Math.round(base - bh); y < WORLD_H; y++) {
      const [p, dx] = best, dn = p.h - (base - y), side = dx + Math.sin(dn * 0.7) * 2.4 + Math.sin(dn * 0.23 + p.x) * 3;
      const cap = snow && dn < p.h * 0.34 + Math.sin(x * 1.3) * 2.4 + Math.sin(x * 0.5) * 2;
      const v = side < 0 ? 0.95 - dn / (hi * 2.4) : 0.3 - dn / (hi * 3);
      L.p(x, y, cap ? (side < 0 ? snow : mixColor(snow, dark, 0.38)) : shadeOf([dark, mixColor(dark, light, 0.5), light], Math.max(0, v), x, y));
    }
  }
  return L;
}
function dome(L, cx, w, h, base, ramp, line, deco) {
  for (let dx = -w; dx <= w; dx++) {
    const top = h * Math.sqrt(Math.max(0, 1 - (dx / w) ** 2)), y0 = Math.round(base - top);
    for (let y = y0; y < L.h; y++) {
      const u = dx / w, v = (base - y) / h, x = Math.round(cx + dx);
      let c = shadeOf(ramp, 0.42 + v * 0.42 - u * 0.36, x, y);
      if (deco && deco(dx, y - (base - h), u, v))
        c = mixColor(ramp[ramp.length - 1], ramp[ramp.length - 2], 0.35);
      L.p(x, y, y - y0 < 1 || (Math.abs(dx) === w && y < base) ? line : c);
    }
  }
}
function hills(time, R, sp, base, n, hi, h, s, l, spots) {
  const L = new PixelLayer(sp, time), list = [...Array(n)].map((_, i) => ({ x: (i + R() * 0.7) * (WORLD_W / n), w: 26 + R() * 30, h: hi * (0.5 + R() * 0.5), k: (R() * 3) | 0 })).sort((a, b) => b.h - a.h);
  const ramp = [hueColor(h + 18, s, l * 0.5), hueColor(h + 8, s, l * 0.76), hueColor(h, s, l), hueColor(h - 14, s, Math.min(92, l * 1.24))], line = hueColor(h + 26, s, l * 0.28);
  for (const d of list)
    dome(L, d.x, Math.round(d.w), d.h, base, ramp, line, spots && ((dx, dy, u, v) => d.k === 0 ? ((dx + 200) % 11 < 4 && Math.abs(u) < 0.8 && v > 0.1 && v < 0.86 && ((dy + dx * 0.4) | 0) % 14 < 9) : d.k === 1 ? Math.hypot(((dx + 200) % 14) - 7, ((dy + ((dx + 200) / 14 | 0) * 6) % 13) - 6) < 2.6 && dy > 5 : false));
  return L;
}
export function drawPine(L, x, base, h, ramp, line) {
  L.r(x - 1, base - 3, 3, 3, line);
  const seg = Math.max(5, Math.round(h / 3.4));
  for (let y = 0; y < h - 2; y++) {
    const w = Math.round((y / h) * h * 0.2 + ((y % seg) / seg) * h * 0.16 + 0.6);
    for (let i = -w; i <= w; i++)
      L.p(x + i, base - h + y, Math.abs(i) === w || y % seg === seg - 1 ? line : shadeOf(ramp, 0.62 - i / (w + 1) * 0.42 - (y % seg) / seg * 0.25, x + i, y));
  }
}
export function drawTree(L, x, base, r, ramp, line) {
  L.r(x - 1, base - r - 2, 3, r + 2, line);
  L.r(x, base - r - 2, 1, r + 2, [150, 98, 58]);
  [[0, -r * 1.6, r], [-r * 0.75, -r * 1.15, r * 0.72], [r * 0.75, -r * 1.1, r * 0.72]].forEach(([a, b, q]) => L.disc(Math.round(x + a), Math.round(base + b), Math.round(q), (u, v, d, i, j) => (d > 0.93 ? line : shadeOf(ramp, 0.55 - u * 0.3 - v * 0.42, i, j))));
}
function bare(L, x, base, h, c, R) {
  const br = (x0, y0, a, len, w) => {
    for (let i = 0; i < len; i++) {
      const px = x0 + Math.cos(a) * i, py = y0 + Math.sin(a) * i;
      L.r(px, py, w, w, c);
    }
    if (len > 5) {
      const ex = x0 + Math.cos(a) * len, ey = y0 + Math.sin(a) * len;
      br(ex, ey, a - 0.5 - R() * 0.4, len * 0.62, Math.max(1, w - 1));
      br(ex, ey, a + 0.4 + R() * 0.5, len * 0.58, Math.max(1, w - 1));
    }
  };
  br(x, base, -1.57 + (R() - 0.5) * 0.2, h * 0.45, 3);
}
function castle(L, x, base, k, wall, dark, roof, win) {
  const tower = (tx, w, h, cone) => {
    for (let i = 0; i < w; i++)
      for (let y = 0; y < h; y++)
        L.p(tx + i, base - y, shadeOf([dark, mixColor(dark, wall, 0.55), wall], 0.95 - i / w * 0.9, i, y));
    for (let y = 6; y < h - 4; y += 7)
      for (let i = (y / 7 | 0) % 2 ? 2 : 5; i < w - 2; i += 7)
        L.p(tx + i, base - y, dark);
    if (cone)
      for (let y = 0; y < cone; y++) {
        const q = Math.round((1 - y / cone) * (w / 2 + 1));
        for (let i = -q; i <= q; i++)
          L.p(tx + w / 2 + i, base - h - y, shadeOf([mixColor(roof, [0, 0, 0], 0.5), roof, mixColor(roof, [255, 255, 255], 0.35)], 0.5 - i / (q + 1) * 0.45, i, y));
      }
    else
      for (let i = 0; i < w; i += 4)
        L.r(tx + i, base - h - 2, 2, 3, i < w / 2 ? wall : mixColor(dark, wall, 0.5));
    if (win) {
      L.r(tx + w / 2 - 1, base - h * 0.72, 2, 4, win, 1);
      if (h > 40)
        L.r(tx + w / 2 - 1, base - h * 0.42, 2, 4, win, 1);
    }
  };
  const s = (v) => Math.round(v * k);
  tower(x - s(26), s(52), s(20), 0);
  tower(x - s(14), s(28), s(34), 0);
  tower(x - s(34), s(11), s(34), s(14));
  tower(x + s(23), s(11), s(38), s(15));
  tower(x - s(16), s(10), s(50), s(16));
  tower(x + s(2), s(13), s(62), s(20));
  L.disc(x, base, s(5), () => mixColor(dark, [0, 0, 0], 0.6));
  L.r(x + s(8), base - s(62) - s(20) - 5, 1, 6, dark);
  L.r(x + s(8) + 1, base - s(62) - s(20) - 5, 6, 3, roof);
}
function city(time, R, sp, base, min, max, body, dark, lit, neon) {
  const L = new PixelLayer(sp, time);
  for (let x = 0; x < WORLD_W - 6;) {
    const w = 12 + ((R() * 20) | 0), h = min + ((R() * (max - min)) | 0), t = R(), nc = hueColor(neon != null ? neon + R() * 120 : 0, 90, 64);
    for (let i = 0; i < w; i++)
      for (let y = 0; y < h; y++)
        L.p(x + i, base - y, i < 2 ? mixColor(body, [255, 255, 255], 0.2) : i > w - 4 ? dark : body);
    if (t > 0.6) {
      L.r(x + w / 2, base - h - 8, 1, 8, dark);
      L.p(x + w / 2, base - h - 9, [255, 80, 80], 1);
    }
    else if (t > 0.3)
      L.r(x + 3, base - h - 3, w - 6, 3, dark);
    for (let y = 5; y < h - 3; y += 5)
      for (let i = 3; i < w - 4; i += 4)
        if (R() > 0.42)
          L.r(x + i, base - h + y, 2, 2, time.lit ? (R() > 0.3 ? lit : mixColor(lit, dark, 0.6)) : mixColor(body, [205, 235, 255], 0.55), time.lit ? 1 : 0);
    if (neon != null && R() > 0.45) {
      const nh = Math.min(h - 6, 10 + R() * 22);
      L.r(x + w - 3, base - h + 4, 2, nh, nc, 1);
      L.r(x + w - 4, base - h + 4, 1, nh, mixColor(nc, dark, 0.6), 1);
    }
    x += w + ((R() * 3) | 0);
  }
  return L;
}
function palm(L, x, base, h, R) {
  for (let i = 0; i < h; i++) {
    const o = Math.sin(i / h * 1.4) * 4;
    L.r(x + o, base - i, 2, 1, i % 4 ? [146, 98, 62] : [92, 56, 40]);
  }
  const tx = x + Math.sin(1.4) * 4, ty = base - h;
  for (const a of [-2.9, -2.3, -1.5, -0.8, -0.2, 0.25, 2.9])
    for (let i = 0; i < 13; i++) {
      const px = tx + Math.cos(a) * i, py = ty + Math.sin(a) * i * 0.7 + i * i * 0.055;
      L.r(px, py, 1, 2, i % 3 ? [34, 128, 74] : [92, 184, 86]);
      L.p(px, py + 2, [14, 66, 52]);
    }
}

function ground(time, R, kind) {
  const L = new PixelLayer(1, time);
  const set = { grass: [[116, 206, 72], [58, 150, 60], [28, 92, 56], [196, 132, 78], [150, 92, 56], [104, 60, 44]], snow: [[255, 255, 255], [196, 222, 244], [124, 164, 212], [142, 138, 176], [104, 98, 142], [72, 66, 108]], sand: [[252, 228, 150], [232, 190, 100], [190, 138, 66], [222, 172, 98], [186, 130, 70], [140, 90, 54]], stone: [[150, 146, 176], [108, 102, 140], [66, 60, 98], [94, 88, 122], [70, 64, 96], [46, 40, 70]], moon: [[214, 206, 226], [164, 152, 190], [112, 98, 146], [140, 126, 168], [104, 90, 134], [70, 58, 100]] }[kind];
  for (let x = 0; x < WORLD_W; x++) {
    for (let y = GROUND_Y; y < WORLD_H; y++) {
      const d = y - GROUND_Y, tx = x % 16, ty = d % 12, row = (d / 12) | 0, bx = (x + row * 8) % 16;
      let c = d < 2 ? set[0] : d < 5 + ((x * 7) % 11 < 4 ? 2 : 0) + (tx % 5 === 0 ? 1 : 0) ? set[1] : d < 8 + (tx % 3) ? set[2] : bx === 0 || ty === 11 ? set[5] : bx === 1 || ty === 0 ? mixColor(set[3], [255, 255, 255], 0.14) : (x * 13 + d * 29) % 37 < 3 ? set[4] : set[3];
      L.p(x, y, c);
    }
  }
  for (let i = 0; i < 46; i++) {
    const x = R() * WORLD_W;
    if (kind === "grass") {
      if (R() > 0.45) {
        [-2, 0, 2].forEach((o, j) => L.r(x + o, GROUND_Y - 2 - (j === 1 ? 2 : 0), 1, 3 + (j === 1 ? 2 : 0), set[j === 0 ? 0 : 1]));
      }
      else {
        const c = [[255, 96, 110], [255, 214, 84], [255, 255, 255]][(R() * 3) | 0];
        L.r(x, GROUND_Y - 3, 1, 3, set[2]);
        L.r(x - 1, GROUND_Y - 5, 3, 1, c);
        L.r(x, GROUND_Y - 6, 1, 3, c);
        L.p(x, GROUND_Y - 5, [255, 240, 150]);
      }
    }
    else if (kind === "sand" && i < 9) {
      const h = 9 + R() * 9, g = [70, 158, 78], k = [30, 92, 60];
      L.r(x, GROUND_Y - h, 4, h, g);
      L.r(x + 3, GROUND_Y - h, 1, h, k);
      L.r(x - 5, GROUND_Y - h * 0.7, 2, 5, g);
      L.r(x - 5, GROUND_Y - h * 0.7 + 4, 5, 2, g);
      L.r(x + 7, GROUND_Y - h * 0.85, 2, 6, k);
      L.r(x + 4, GROUND_Y - h * 0.85 + 5, 5, 2, k);
    }
    else if (kind === "stone" && i < 14) {
      if (R() > 0.5) {
        L.r(x, GROUND_Y - 9, 7, 9, set[1]);
        L.r(x + 1, GROUND_Y - 10, 5, 1, set[0]);
        L.r(x + 5, GROUND_Y - 9, 2, 9, set[2]);
        L.r(x + 2, GROUND_Y - 7, 2, 1, set[2]);
        L.r(x + 2.4, GROUND_Y - 8, 1, 4, set[2]);
      }
      else {
        L.r(x + 1, GROUND_Y - 10, 2, 10, set[1]);
        L.r(x - 1, GROUND_Y - 7, 6, 2, set[1]);
        L.r(x + 2, GROUND_Y - 10, 1, 10, set[2]);
      }
    }
    else if (kind === "moon" && i < 16) {
      const r = 3 + R() * 6;
      for (let a = -r; a <= r; a++) {
        L.p(x + a, GROUND_Y + 1, set[2]);
        L.p(x + a, GROUND_Y, a < 0 ? set[1] : set[2]);
      }
      L.p(x - r - 1, GROUND_Y - 1, set[0]);
      L.p(x + r + 1, GROUND_Y - 1, set[0]);
    }
    else if (kind === "snow" && i < 10)
      L.disc(Math.round(x), GROUND_Y + 1, 3 + ((R() * 3) | 0), (u, v) => (v > 0 ? null : shadeOf([set[1], set[0]], 0.6 - v * 0.5, u * 5 | 0, v * 5 | 0)));
  }
  return L;
}

/** Chooses the kind of world from what the library knows about the game. */
export function sceneryOf(g) {
  const t = g.title.toLowerCase(), gen = (g.genres || []).join(" ").toLowerCase(), h = hashText(g.id);
  if (/corrida|kart|racing/.test(gen + t))
    return "race";
  if (/esporte|futebol|sport/.test(gen))
    return "stadium";
  if (/metroidvania|terror|horror|castle|vampir/.test(gen + t))
    return "gothic";
  if (/galaxy|space|\bstar\b|metroid|cosm/.test(t))
    return "space";
  if (/tiro|crime|auto\b|city|street/.test(gen + t))
    return "city";
  if (/^ação$|luta|ficção|robot|mega/.test(gen + t))
    return "neon";
  if (/aventura|rpg|estratégia/.test(gen))
    return ["realm", "ruins", "realm"][h % 3];
  return ["hills", "snow", "desert", "hills", "islands"][h % 5];
}
export const SCENERY_NAMES = { race: "Pista", stadium: "Estádio", gothic: "Castelo", space: "Espaço", city: "Cidade", neon: "Neon", realm: "Reino", ruins: "Ruínas", hills: "Colinas", snow: "Neve", desert: "Deserto", islands: "Ilhas" };

export function buildWorld(g, timeName) {
  const time = DAYTIMES[timeName], kind = g.biome || sceneryOf(g), R = seededRandom(hashText(g.id)), layers = [], h0 = g.hue, night = time.stars;
  const red = h0 > 325 || h0 < 15, sk = red ? [208, 262, 194][g.id.charCodeAt(1) % 3] : h0 > 60 && h0 < 170 ? 188 : h0 >= 15 && h0 <= 60 ? 205 : h0; // reds, greens and yellows make poor skies
  const day = (a = sk, b = sk === 262 ? 336 : sk + 24) => [hueColor(a + 14, 72, 34), hueColor(a + 6, 74, 46), hueColor(a, 76, 58), hueColor((a + b) / 2, 78, 70), hueColor(b, 82, 82), hueColor(b + 14, 88, 92)];
  const add = (...l) => {
    layers.push(...l.map((x) => x.done()));
  };
  let fx = "petal", floor = null;
  const S = (ramp, moonAt) => {
    const L = sky(time, ramp);
    if (night) {
      stars(L, R, 110);
      moon(L, moonAt || 420, 24, 12, [255, 250, 226], [186, 190, 220]);
    }
    else if (moonAt !== 0) {
      const c = [255, 246, 190];
      L.disc(400, 24, 11, (u, v, d) => (d > 0.82 ? [255, 226, 130] : c));
    }
    return L;
  };
  if (kind === "hills" || kind === "islands") {
    add(S(day()), clouds(time, R, 26, [255, 255, 255], hueColor(sk + 10, 52, 78)), ridge(time, R, 0.16, GROUND_Y + 4, 52, 8, hueColor(sk + 14, 44, 74), hueColor(sk + 6, 44, 58)), hills(time, R, 0.3, GROUND_Y + 6, 9, 50, 150, 40, 62, false));
    if (kind === "islands") {
      const L = new PixelLayer(0.42, time);
      for (let i = 0; i < 6; i++) {
        const x = (i + R() * 0.6) * 107, y = 38 + R() * 26, w = 20 + R() * 16;
        for (let a = -w; a <= w; a++) {
          const q = Math.sqrt(1 - (a / w) ** 2) * 15 + Math.sin(a * 0.8) * 2.4;
          for (let b = 0; b < q + 4; b++)
            L.p(x + a, y + b, b < 2 ? [150, 226, 96] : b < 5 ? [66, 158, 70] : shadeOf([[84, 52, 58], [142, 92, 70], [196, 142, 92]], 0.8 - a / w * 0.4 - b / 30, a + 99, b));
        }
        if (i % 2)
          drawTree(L, Math.round(x - 6), y, 7, [[24, 92, 62], [50, 146, 72], [120, 204, 84]], [16, 56, 48]);
        else
          for (let b = 0; b < 60; b++)
            L.r(x + 8, y + 2 + b, 4, 1, b % 5 < 2 ? [255, 255, 255] : [140, 212, 250]);
      }
      add(L);
    }
    add(hills(time, R, 0.58, GROUND_Y + 8, 8, 40, 108, 58, 48, true));
    const T = new PixelLayer(0.8, time);
    for (let i = 0; i < 9; i++)
      drawTree(T, Math.round((i + R() * 0.8) * 71), GROUND_Y + 1, 6 + ((R() * 4) | 0), [[22, 96, 58], [44, 150, 64], [128, 212, 80]], [14, 58, 46]);
    add(T, ground(time, R, "grass"));
  }
  else if (kind === "snow") {
    fx = "snow";
    add(S(day(208, 200)), clouds(time, R, 24, [255, 255, 255], [172, 200, 232]), ridge(time, R, 0.16, GROUND_Y + 4, 74, 7, [148, 176, 222], [84, 108, 172], [255, 255, 255]), hills(time, R, 0.34, GROUND_Y + 6, 8, 38, 212, 46, 78, false));
    for (const [sp, n, hh, dim] of [[0.55, 22, 24, 0.35], [0.8, 15, 34, 0]]) {
      const L = new PixelLayer(sp, time);
      for (let i = 0; i < n; i++)
        drawPine(L, Math.round((i + R() * 0.8) * (WORLD_W / n)), GROUND_Y + 2, Math.round(hh * (0.7 + R() * 0.5)), [[24, 70, 96], [44, 116, 126], [232, 246, 255]].map((c) => mixColor(c, [160, 190, 228], dim)), mixColor([14, 40, 72], [120, 150, 204], dim));
      add(L);
    }
    add(ground(time, R, "snow"));
  }
  else if (kind === "desert") {
    fx = "dust";
    add(S([[74, 82, 178], [138, 106, 190], [222, 128, 156], [250, 168, 116], [255, 208, 124], [255, 238, 176]]), clouds(time, R, 22, [255, 232, 206], [236, 164, 150], 5));
    const M = new PixelLayer(0.2, time);
    for (let i = 0; i < 6; i++) {
      const x = (i + R() * 0.6) * 107, w = 22 + R() * 22, hh = 34 + R() * 28;
      for (let a = -w; a < w; a++)
        for (let y = 0; y < hh; y++)
          if (Math.abs(a) < w - (hh - y > hh * 0.7 ? 0 : 0) + (hh - y) * -0.0 + Math.sin(y * 0.8) * 1.5 - (y < hh * 0.45 ? 0 : 5))
            L0(M, x + a, GROUND_Y + 2 - y, a, w, y);
    }
    function L0(L, x, y, a, w, q) {
      L.p(x, y, mixColor(shadeOf([[132, 60, 82], [198, 96, 84], [240, 150, 100]], 0.72 - a / w * 0.5, Math.round(x), y), [255, 210, 150], q % 9 < 2 ? 0.26 : 0));
    }
    add(M, hills(time, R, 0.5, GROUND_Y + 8, 7, 30, 34, 76, 62, false), ground(time, R, "sand"));
  }
  else if (kind === "realm" || kind === "ruins") {
    fx = kind === "realm" ? "petal" : "leaf";
    const warm = kind === "ruins";
    add(S(warm ? [[86, 104, 140], [128, 140, 160], [172, 172, 168], [212, 200, 170], [238, 222, 180], [250, 240, 206]] : day()), clouds(time, R, 24, [255, 255, 255], warm ? [206, 196, 180] : hueColor(sk + 10, 50, 78)), ridge(time, R, 0.14, GROUND_Y + 4, 80, 6, warm ? [178, 172, 160] : hueColor(sk + 20, 36, 68), warm ? [116, 114, 120] : hueColor(sk + 12, 38, 46), warm ? null : [255, 255, 255]));
    const C = new PixelLayer(0.26, time);
    if (warm)
      for (let i = 0; i < 9; i++) {
        const x = (i + R() * 0.5) * 71, hh = 26 + R() * 34;
        for (let a = 0; a < 9; a++)
          for (let y = 0; y < hh - (a % 4); y++)
            C.p(x + a, GROUND_Y + 4 - y, shadeOf([[98, 96, 98], [150, 146, 136], [204, 198, 176]], 0.95 - a / 9 * 0.9 - (a % 3 === 2 ? 0.2 : 0), a, y));
        C.r(x - 2, GROUND_Y + 1 - hh * 0.98, 13, 4, [188, 182, 162]);
        if (i % 3 === 0)
          C.r(x, GROUND_Y - hh, 71 * 0.8, 6, [168, 162, 146]);
      }
    else {
      castle(C, 330, GROUND_Y - 6, 0.95, [226, 222, 236], [120, 116, 160], hueColor(h0, 66, 46), time.lit ? [255, 226, 120] : null);
      dome(C, 330, 60, 14, GROUND_Y + 4, [[40, 104, 82], [66, 144, 92], [104, 180, 104]], [28, 78, 70]);
      castle(C, 40, GROUND_Y - 2, 0.5, [206, 206, 226], [120, 120, 164], hueColor(h0 + 40, 56, 46), null);
    }
    add(C, hills(time, R, 0.4, GROUND_Y + 6, 8, 28, warm ? 74 : 140, warm ? 26 : 42, warm ? 52 : 50, false));
    const F = new PixelLayer(0.72, time);
    for (let i = 0; i < 18; i++)
      ((k) => k)(R() > 0.4 ? (...a) => drawPine(a[0], a[1], a[2], 18 + ((a[1] * 7) % 12), a[3], a[4]) : (...a) => drawTree(a[0], a[1], a[2], 6 + (a[1] % 4), a[3], a[4]))(F, Math.round((i + R() * 0.8) * 35.5), GROUND_Y + 2, warm ? [[62, 74, 44], [106, 116, 58], [176, 172, 92]] : [[18, 76, 66], [36, 124, 78], [98, 184, 96]], [16, 48, 46]);
    add(F, ground(time, R, "grass"));
  }
  else if (kind === "gothic") {
    fx = "bat";
    const N = { ...time, f: time.stars ? time.f : (c) => c };
    const Sk = sky(N, [[20, 14, 52], [44, 22, 84], [84, 30, 108], [140, 44, 116], [200, 76, 108], [240, 140, 110]]);
    stars(Sk, R, 70, 60);
    moon(Sk, 330, 40, 27, [255, 240, 196], [226, 176, 150]);
    add(Sk, clouds(N, R, 30, [118, 58, 128], [66, 30, 96], 6), ridge(N, R, 0.14, GROUND_Y + 4, 50, 8, [74, 38, 104], [40, 20, 72]));
    const C = new PixelLayer(0.24, N);
    castle(C, 150, GROUND_Y + 2, 1.35, [92, 72, 132], [30, 20, 58], [70, 26, 76], [255, 206, 92]);
    castle(C, 470, GROUND_Y + 2, 0.8, [82, 62, 122], [30, 20, 58], [70, 26, 76], [255, 206, 92]);
    add(C);
    const T = new PixelLayer(0.62, N);
    for (let i = 0; i < 9; i++)
      bare(T, (i + R() * 0.7) * 71, GROUND_Y + 2, 30 + R() * 16, [24, 14, 44], R);
    add(T, ground(N, R, "stone"));
  }
  else if (kind === "space") {
    fx = "star";
    const N = { ...time, f: (c) => c, lit: true };
    const Sk = sky(N, [[8, 8, 34], [20, 16, 62], [42, 24, 96], [72, 36, 128], [104, 56, 150], hueColor(h0, 60, 62)]);
    stars(Sk, R, 210, GROUND_Y);
    add(Sk);
    const P = new PixelLayer(0.1, N);
    const pl = (x, y, r, a, ring) => {
      const ramp = [hueColor(a + 30, 60, 20), hueColor(a + 14, 62, 38), hueColor(a, 70, 56), hueColor(a - 16, 86, 76)];
      P.disc(x, y, r, (u, v, d, i, j) => shadeOf(ramp, 0.62 - u * 0.5 - v * 0.42 + Math.sin((j + Math.sin(i * 0.25) * 2) * 0.62) * 0.1, i + 99, j + 99));
      if (ring)
        for (let k = -r * 1.9; k < r * 1.9; k++)
          for (const q of [0, 1, 3]) {
            const yy = Math.round(k * 0.22) + q;
            if (Math.hypot(k, yy * 1.4) > r + 1 || q + k * 0.22 > r * 0.12 && Math.abs(k) < r)
              P.p(x + k, y + yy, q === 3 ? [140, 120, 190] : [240, 220, 190]);
          }
    };
    pl(420, 42, 25, h0, true);
    pl(170, 30, 13, h0 + 130);
    pl(590, 66, 9, h0 + 210);
    pl(270, 62, 6, h0 + 50);
    add(P);
    add(ridge(N, R, 0.34, GROUND_Y + 4, 38, 10, [138, 112, 184], [74, 54, 122]), hills(N, R, 0.62, GROUND_Y + 8, 9, 22, 262, 26, 52, true), ground(N, R, "moon"));
  }
  else if (kind === "city" || kind === "neon") {
    fx = kind === "city" ? "bird" : "rain";
    const n = kind === "neon", N = n ? { ...time, f: time.stars ? time.f : (c) => c, lit: true } : time;
    const Sk = sky(N, n ? [[10, 12, 44], [18, 26, 78], [30, 48, 116], [52, 82, 152], [96, 120, 184], [160, 160, 206]] : [[66, 52, 134], [138, 62, 146], [218, 84, 124], [250, 134, 92], [255, 190, 100], [255, 232, 158]]);
    if (n) {
      stars(Sk, R, 60, 50);
      moon(Sk, 410, 30, 15, [214, 240, 255], [120, 160, 220]);
    }
    else
      Sk.disc(400, 58, 26, (u, v, d, i, j) => (j > 2 && j % 5 < 1 + j / 8 ? null : shadeOf([[255, 120, 96], [255, 214, 110]], 0.6 - v * 0.6, i, j + 50)));
    add(Sk, clouds(N, R, 20, n ? [70, 96, 160] : [255, 176, 150], n ? [38, 54, 112] : [196, 88, 130], 5));
    add(city(N, R, 0.18, GROUND_Y + 2, 30, 74, n ? [44, 60, 124] : [150, 78, 140], n ? [26, 36, 88] : [106, 50, 116], [255, 220, 130]), city(N, R, 0.42, GROUND_Y + 2, 16, 52, n ? [26, 32, 78] : [82, 44, 98], n ? [12, 16, 48] : [48, 24, 72], n ? [120, 240, 255] : [255, 214, 110], n ? h0 : null));
    const T = new PixelLayer(0.8, N);
    if (!n)
      for (let i = 0; i < 9; i++)
        palm(T, Math.round((i + R() * 0.5) * 71), GROUND_Y + 1, 26 + ((R() * 14) | 0), R);
    else
      for (let i = 0; i < 8; i++) {
        const x = i * 80 + 10;
        T.r(x, GROUND_Y - 26, 2, 27, [20, 22, 54]);
        T.r(x, GROUND_Y - 27, 12, 2, [20, 22, 54]);
        T.r(x + 9, GROUND_Y - 25, 4, 2, [190, 250, 255], 1);
      }
    add(T);
    const Gd = new PixelLayer(1, N);
    for (let x = 0; x < WORLD_W; x++)
      for (let y = GROUND_Y; y < WORLD_H; y++) {
        const d = y - GROUND_Y;
        Gd.p(x, y, d < 2 ? [206, 200, 214] : d < 6 ? (x % 20 < 1 ? [98, 94, 122] : [152, 146, 170]) : d === 6 ? [70, 66, 92] : d === 15 || d === 16 ? (x % 32 < 18 ? [250, 210, 90] : [66, 62, 84]) : (x * 7 + d * 13) % 41 < 2 ? [84, 80, 104] : [66, 62, 84]);
      }
    add(Gd);
  }
  else if (kind === "stadium") {
    fx = "confetti";
    const Sk = S(day(214, 230));
    add(Sk, clouds(time, R, 14, [255, 255, 255], [170, 194, 232], 5));
    const C = new PixelLayer(0.3, time);
    for (let x = 0; x < WORLD_W; x++)
      for (let y = 44; y < GROUND_Y + 4; y++) {
        const row = (y - 44) / 5 | 0, inn = (y - 44) % 5;
        const sway = Math.sin(x * 0.02) * 4;
        if (y < 50 + sway)
          continue;
        C.p(x, y, inn === 4 ? [52, 48, 92] : inn > 0 && x % 4 !== 0 ? [[232, 72, 84], [250, 214, 92], [86, 140, 236], [250, 250, 250], hueColor(h0, 70, 56), [40, 36, 74]][((x / 4 | 0) * 7 + row * 11 + ((x / 4 | 0) * row * 3)) % 6] : inn === 0 && x % 4 !== 0 ? [246, 200, 160] : [74, 68, 122]);
      }
    for (let i = 0; i < 4; i++) {
      const x = i * 160 + 60;
      C.r(x, 8, 3, 60, [120, 124, 156]);
      C.r(x - 12, 4, 27, 11, [70, 74, 108]);
      for (let a = 0; a < 5; a++)
        for (let b = 0; b < 2; b++)
          C.r(x - 10 + a * 5, 5 + b * 5, 3, 3, [255, 250, 206], 1);
    }
    add(C);
    const B = new PixelLayer(0.8, time);
    for (let i = 0; i < 8; i++) {
      const c = hueColor(h0 + i * 47, 66, 46);
      B.r(i * 80, GROUND_Y - 12, 78, 13, c);
      B.r(i * 80, GROUND_Y - 12, 78, 2, mixColor(c, [255, 255, 255], 0.5));
      for (let k = 0; k < 6; k++)
        B.r(i * 80 + 12 + k * 9, GROUND_Y - 7, 5, 4, [255, 255, 255]);
    }
    add(B);
    const Gd = new PixelLayer(1, time);
    for (let x = 0; x < WORLD_W; x++)
      for (let y = GROUND_Y; y < WORLD_H; y++) {
        const d = y - GROUND_Y;
        Gd.p(x, y, d < 1 ? [255, 255, 255] : (((x + d) / 32) | 0) % 2 ? shadeOf([[42, 134, 62], [84, 184, 76]], 0.8 - d / 40, x, y) : shadeOf([[34, 112, 58], [58, 154, 68]], 0.7 - d / 40, x, y));
      }
    add(Gd);
  }
  else if (kind === "race") {
    fx = "none";
    add(S(day()), clouds(time, R, 20, [255, 255, 255], hueColor(sk + 10, 52, 78)), ridge(time, R, 0.1, 70, 34, 9, hueColor(sk + 14, 40, 70), hueColor(sk + 6, 40, 52), [255, 255, 255]), hills(time, R, 0.2, 72, 11, 16, 128, 46, 50, false));
    floor = { y: 62, grass: [[108, 200, 76], [82, 176, 66]], road: [[120, 118, 138], [108, 106, 126]], curb: [[250, 250, 250], [224, 60, 66]] };
    for (const k of ["grass", "road", "curb"])
      floor[k] = floor[k].map((c) => cssColor(time.f(c)));
    floor.line = cssColor(time.f([255, 255, 255]));
  }
  return { kind, layers, fx, floor, seed: hashText(g.id) };
}

/** Perspective floor, one scan line at a time. */
function paintFloor(ctx, f, t, w, top, h) {
  const y0 = top + f.y;
  for (let y = y0; y < h; y++) {
    const q = y - y0 + 1.5, z = 900 / q, s = (z + t * 1.4) % 36 < 18 ? 0 : 1, rw = q * 3.1, cx = w * 0.56 + Math.sin(t * 0.004) * 1100 / (q + 9) * 0.9;
    ctx.fillStyle = f.grass[s];
    ctx.fillRect(0, y, w, 1);
    ctx.fillStyle = f.curb[s];
    ctx.fillRect(Math.round(cx - rw * 1.12), y, Math.round(rw * 2.24), 1);
    ctx.fillStyle = f.road[s];
    ctx.fillRect(Math.round(cx - rw), y, Math.round(rw * 2), 1);
    if (s) {
      ctx.fillStyle = f.line;
      ctx.fillRect(Math.round(cx - rw * 0.03), y, Math.max(1, Math.round(rw * 0.06)), 1);
    }
  }
}
function paintFx(ctx, k, t, w, h, seed) {
  const R = seededRandom(seed + 9), n = { petal: 12, snow: 46, dust: 16, leaf: 14, bat: 6, star: 9, bird: 4, rain: 44, confetti: 40, none: 0 }[k];
  for (let i = 0; i < n; i++) {
    const a = R(), b = R(), c = R(), wrap = (v, m) => ((v % m) + m) % m;
    const P = (x, y, ww, hh, col) => {
      ctx.fillStyle = col;
      ctx.fillRect(Math.round(x), Math.round(y), ww, hh);
    };
    if (k === "snow")
      P(wrap(a * w - t * (0.3 + c * 0.5) + Math.sin(t * 0.03 + i) * 4, w), wrap(b * h + t * (0.3 + c * 0.4), h), c > 0.7 ? 2 : 1, c > 0.7 ? 2 : 1, "#fff");
    else if (k === "petal" || k === "leaf") {
      const fl = Math.sin(t * 0.1 + i) > 0;
      P(wrap(a * w - t * (0.5 + c * 0.4), w), wrap(b * h + t * 0.24 + Math.sin(t * 0.04 + i) * 5, h), fl ? 2 : 1, fl ? 1 : 2, k === "leaf" ? ["#e08a3c", "#c85a34", "#e8c04c"][i % 3] : ["#ffd6e6", "#fff", "#ffb0cc"][i % 3]);
    }
    else if (k === "dust")
      P(wrap(a * w - t * (1 + c), w), h * 0.5 + b * h * 0.45, 3 + c * 4, 1, "rgba(255,226,170,.6)");
    else if (k === "rain")
      P(wrap(a * w - t * 0.6, w), wrap(b * h + t * (3 + c), h), 1, 4, "rgba(170,214,255,.45)");
    else if (k === "confetti")
      P(wrap(a * w + Math.sin(t * 0.05 + i) * 5, w), wrap(b * h + t * (0.3 + c * 0.3), h), Math.sin(t * 0.14 + i) > 0 ? 2 : 1, 2, ["#ff5964", "#ffd84a", "#5aa0ff", "#fff", "#5fe08a"][i % 5]);
    else if (k === "star") {
      const q = wrap(t * (2 + c * 2) + a * 1600, 1600);
      if (q < 130)
        for (let j = 0; j < 9; j++)
          P(w * (0.3 + b * 0.7) - q + j * 2, 6 + c * 30 + q * 0.42 - j * 0.84, 1, 1, `rgba(255,255,255,${1 - j / 9})`);
    }
    else if (k === "bat" || k === "bird") {
      const x = wrap(a * w + t * (k === "bat" ? -0.7 - c * 0.5 : 0.3 + c * 0.2), w + 20) - 10, y = 14 + b * 42 + Math.sin(t * 0.06 + i * 2) * 5, up = Math.sin(t * 0.32 + i) > 0, col = k === "bat" ? "#160a2c" : "#4a2a5c";
      P(x, y, 2, 2, col);
      P(x - 3, y + (up ? -2 : 1), 3, 1, col);
      P(x + 2, y + (up ? -2 : 1), 3, 1, col);
      if (k === "bat") {
        P(x - 4, y + (up ? -3 : 2), 2, 1, col);
        P(x + 4, y + (up ? -3 : 2), 2, 1, col);
      }
    }
  }
}
/** The most common color of the first row, so that a star there does not become a line. */
function topColor(cv) {
  const row = cv.getContext("2d").getImageData(0, 0, cv.width, 1).data;
  const count = new Map();
  for (let i = 0; i < row.length; i += 4) {
    const c = `rgb(${row[i]} ${row[i + 1]} ${row[i + 2]} / ${row[i + 3] / 255})`;
    count.set(c, (count.get(c) || 0) + 1);
  }
  return [...count].sort((a, b) => b[1] - a[1])[0][0];
}
export function paintWorld(ctx, world, t, w, h) {
  const top = h - WORLD_H;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, w, h);
  if (world.banner) {
    // The person's own picture: fills the screen and moves a little
    const s = Math.max((w + 24) / world.banner.naturalWidth, h / world.banner.naturalHeight), bw = world.banner.naturalWidth * s, bh = world.banner.naturalHeight * s;
    ctx.drawImage(world.banner, Math.round((w - bw) / 2 + Math.sin(t * 0.004) * 12), Math.round((h - bh) / 3), bw, bh);
  }
  for (const l of world.layers) {
    const o = Math.floor(t * l.speed) % WORLD_W;
    if (!l.speed && top > 0) {
      ctx.fillStyle = l.above ||= topColor(l.cv); // the sky goes on above the drawing
      ctx.fillRect(0, 0, w, top);
    }
    for (let x = -o; x < w; x += WORLD_W)
      ctx.drawImage(l.cv, x, top);
  }
  if (world.floor)
    paintFloor(ctx, world.floor, t, w, top, h);
  paintFx(ctx, world.fx, t, w, h, world.seed);
}

/* ==================== MASCOT: the Monolith itself, with a scarf ==================== */
const PAL = { k: "#0b0a12", d: "#221f2e", m: "#3b374b", l: "#77718f", w: "#f4fbff", W: "#ffffff", e: "#0b0a12", r: "#e8404a", R: "#a3222f", y: "#ffc83c", Y: "#b87a16", b: "#ff9d8c" };
const BODY = [
  "......kkk.......", ".....klwdk......", "....klmwddk.....", "...klmmwdddk....", "..klmmmwddddk...", "..klmWWwWWddk...", "..klmWewWeddk...", "..klmWewWeddk...",
  "..klbmmwddbdk...", "..krrrrrrrrrk...", "..kRrrrrrrrRk...", "..klmmmwddddk...", "..klmmmwddddk...", "...kkkkkkkkk....",
];
const LEGS = { stand: ["....kyk.kyk.....", "....kyyykyyyk..."], a: ["...kyk....kyk...", "..kyyk....kyyyk."], b: [".....kykyk......", "....kyykyyyk...."], jump: ["...kyk...kyk....", "...kyyk..kyyk..."] };
const sprite = (ctx, rows, x, y, pal = PAL) => rows.forEach((r, j) => {
  for (let i = 0; i < r.length; i++)
    if (r[i] !== ".") {
      ctx.fillStyle = pal[r[i]];
      ctx.fillRect(x + i, y + j, 1, 1);
    }
});
/** x, y = feet. pose: run, idle, jump, cheer */
export function drawMascot(ctx, x, y, t, pose = "idle", dir = 1) {
  x = Math.round(x);
  y = Math.round(y);
  ctx.save();
  if (dir < 0) {
    ctx.translate(x * 2, 0);
    ctx.scale(-1, 1);
  }
  const f = Math.floor(t / 5) % 4, legs = pose === "run" ? [LEGS.a, LEGS.b, LEGS.a, LEGS.b][f] : pose === "jump" ? LEGS.jump : LEGS.stand;
  const bob = pose === "run" ? (f % 2 ? 0 : 1) : pose === "idle" ? (Math.floor(t / 22) % 2 ? 0 : 1) * -0 : 0, top = y - 16 - bob, x0 = x - 8;
  ctx.fillStyle = "rgba(0,0,0,.28)";
  ctx.fillRect(x - 6, y, 13, 1);
  const wind = pose === "run" ? 1 : 0.35; // scarf
  for (let i = 0; i < 8; i++) {
    const yy = top + 10 + Math.round(Math.sin(t * 0.22 - i * 0.7) * i * 0.32 + (1 - wind) * i * 0.7);
    ctx.fillStyle = i % 3 === 2 ? PAL.R : PAL.r;
    ctx.fillRect(x0 + 1 - i, yy, 1, 2);
    ctx.fillStyle = PAL.k;
    ctx.fillRect(x0 + 1 - i, yy + 2, 1, 1);
  }
  sprite(ctx, legs, x0, y - 2);
  sprite(ctx, BODY, x0, top);
  if (pose !== "run" && t % 150 < 7) {
    ctx.fillStyle = PAL.m;
    ctx.fillRect(x0 + 5, top + 5, 2, 2);
    ctx.fillStyle = PAL.d;
    ctx.fillRect(x0 + 8, top + 5, 2, 2);
    ctx.fillStyle = PAL.k;
    ctx.fillRect(x0 + 5, top + 7, 2, 1);
    ctx.fillRect(x0 + 8, top + 7, 2, 1);
  }
  ctx.restore();
}

/* ==================== CARTRIDGE ==================== */
const labels = new Map();
/** A game without a cover: the console color with the name written on it. */
function plainLabel(g, L, k) {
  const cv = document.createElement("canvas"), x = cv.getContext("2d");
  cv.width = cv.height = L;
  x.fillStyle = g.failed ? g.accent : "#1c1a23";
  x.fillRect(0, 0, L, L);
  if (!g.failed)
    return cv; // still loading
  x.fillStyle = "rgba(10, 8, 18, .72)";
  for (let y = 0; y < L; y++)
    for (let i = 0; i < L; i++)
      if (ditherAt(i, y) < 0.35 + y / L)
        x.fillRect(i, y, 1, 1);
  if (L >= 48) {
    x.font = "8px \"Monolith Pixel\"";
    x.textAlign = "center";
    x.fillStyle = "#fff";
    const lines = [""];
    for (const word of g.title.split(/\s+/)) {
      const longer = `${lines[lines.length - 1]} ${word}`.trim();
      if (x.measureText(longer).width <= L - 6 || !lines[lines.length - 1])
        lines[lines.length - 1] = longer;
      else
        lines.push(word);
    }
    const shown = lines.slice(0, Math.floor(L / 11));
    shown.forEach((text, i) => x.fillText(text, L >> 1, Math.round(L / 2 + (i - shown.length / 2) * 10 + 8), L - 4));
  }
  labels.set(k, cv);
  return cv;
}
/** The cover as a square 15-bit label, padded with its own edge color. */
function labelOf(g, L) {
  const k = `${g.key}|${L}|${g.img ? "" : g.title}`;
  if (labels.has(k))
    return labels.get(k);
  if (!g.img)
    return plainLabel(g, L, k);
  if (labels.size > 600)
    labels.clear();
  const cv = document.createElement("canvas");
  cv.width = cv.height = L;
  const x = cv.getContext("2d", { willReadFrequently: true }), s = L / Math.max(g.w, g.h), w = Math.round(g.w * s), h = Math.round(g.h * s);
  x.fillStyle = g.color;
  x.fillRect(0, 0, L, L);
  x.imageSmoothingQuality = "high";
  x.filter = "contrast(1.1) saturate(1.16)";
  x.drawImage(g.img, (L - w) >> 1, (L - h) >> 1, w, h);
  const d = x.getImageData(0, 0, L, L), a = d.data;
  const src = a.slice();
  for (let j = 0; j < L; j++)
    for (let i = 0; i < L; i++)
      for (let c = 0; c < 3; c++) {
        const at = (j * L + i) * 4 + c;
        let n = 0, q = 0;
        for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]])
          if (i + u >= 0 && i + u < L && j + v >= 0 && j + v < L) {
            n++;
            q += src[((j + v) * L + i + u) * 4 + c];
          }
        const val = src[at] + (src[at] - q / n) * 0.7 + (ditherAt(i, j) - 0.5) * 8;
        a[at] = Math.round(Math.max(0, Math.min(255, val)) / 8.226) * 8.226;
      }
  x.putImageData(d, 0, 0);
  labels.set(k, cv);
  return cv;
}
export const cartSize = (L) => ({ w: L + 26, h: L + 32 });
const GOLD = { hi: "#fff3b8", c: "#f0c040", lo: "#a8701a", dk: "#5c360a", mid: "#d49a28" };
/** glint: 0..1 moves a shine across the plastic, -1 = none */
export function drawCartridge(cv, g, L, pal, gold, glint = -1) {
  const { w, h } = cartSize(L), x = cv.getContext("2d"), p = gold ? GOLD : pal, B = 11;
  if (cv.width !== w) {
    cv.width = w;
    cv.height = h;
  }
  else
    x.clearRect(0, 0, w, h);
  const R = (a, b, c, d, col) => {
    x.fillStyle = col;
    x.fillRect(a, b, c, d);
  };
  R(2, 0, w - 4, h - B, p.dk);
  R(0, 2, w, h - B - 4, p.dk);
  R(1, 1, w - 2, h - B - 2, p.dk);
  R(6, h - B - 1, w - 12, B + 1, p.dk); // outline
  R(2, 1, w - 4, h - B - 2, p.c);
  R(1, 2, w - 2, h - B - 4, p.c);
  R(7, h - B - 2, w - 14, B + 1, p.c);
  R(2, 1, w - 4, 1, p.hi);
  R(1, 2, 1, h - B - 5, p.hi);
  R(w - 2, 3, 1, h - B - 5, p.lo);
  R(w - 3, 3, 1, h - B - 5, p.mid);
  R(2, h - B - 3, 5, 2, p.lo);
  R(w - 7, h - B - 3, 5, 2, p.lo);
  R(7, h - 3, w - 14, 2, p.lo);
  R(7, h - B, 1, B - 3, p.hi);
  R(w - 8, h - B, 1, B - 1, p.lo);
  for (let y = 9; y < h - B - 12; y += 4)
    for (const a of [3, w - 9]) {
      R(a, y, 6, 1, p.lo);
      R(a, y + 1, 6, 1, p.dk);
      R(a, y + 2, 6, 1, p.hi);
    }
  R(11, 4, L + 4, L + 4, p.lo);
  R(12, 5, L + 2, L + 2, "#0c0a12");
  R(11, 7 + L, L + 4, 1, p.hi);
  x.drawImage(labelOf(g, L), 13, 6);
  for (const [a, b] of [[13, 6], [12 + L, 6], [13, 5 + L], [12 + L, 5 + L]])
    R(a, b, 1, 1, "#0c0a12");
  R(13, L + 10, L, 11, p.mid);
  R(13, L + 10, L, 1, p.lo);
  R(13, L + 20, L, 1, p.hi);
  R(13, L + 11, 3, 9, g.accent);
  R(10 + L, L + 11, 3, 9, g.accent); // plate for the console name
  if (glint >= 0) {
    x.globalCompositeOperation = "source-atop";
    const o = Math.floor(glint * (w + h + 40)) - 20;
    for (let y = 0; y < h; y++) {
      x.fillStyle = "rgba(255,255,255,.62)";
      x.fillRect(o - y, y, 7, 1);
      x.fillStyle = "rgba(255,255,255,.35)";
      x.fillRect(o - y + 9, y, 3, 1);
    }
    x.globalCompositeOperation = "source-over";
  }
}

/* ==================== PROPS ==================== */
/** Spinning prism used as the menu cursor. */
export function drawCrystal(ctx, x, y, f, c = ["#fff6c8", "#ffd23c", "#c4780e", "#5a3206"]) {
  const wd = [4, 4, 3, 3, 4, 4][f % 6], sp = [-3, -1, 1, 2, 3, -4][f % 6];
  for (let j = 0; j < 13; j++) {
    const q = Math.round((j < 4 ? (j + 0.6) / 4 : (13 - j) / 9.5) * wd);
    for (let i = -q; i <= q; i++) {
      ctx.fillStyle = Math.abs(i) === q || j === 0 || j === 12 ? c[3] : i < sp * (j < 4 ? j / 4 : 1) ? c[0] : i < sp + 2 ? c[1] : c[2];
      ctx.fillRect(x + i, y + j, 1, 1);
    }
  }
}
export function drawChest(ctx, x, y, open) {
  const R = (a, b, c, d, col) => {
    ctx.fillStyle = col;
    ctx.fillRect(x + a, y + b, c, d);
  };
  R(0, 14, 48, 22, "#2a1208");
  R(1, 15, 46, 20, "#9a5426");
  for (let i = 1; i < 47; i += 9)
    R(i, 15, 1, 20, "#6b3414");
  R(1, 15, 46, 2, "#c87c3c");
  R(1, 32, 46, 3, "#6b3414");
  for (const a of [4, 40]) {
    R(a, 14, 4, 22, "#ffd23c");
    R(a + 3, 14, 1, 22, "#b8780e");
    R(a, 14, 1, 22, "#fff3b8");
  }
  if (open) {
    R(0, -6, 48, 13, "#2a1208");
    R(1, -5, 46, 11, "#7a3c18");
    R(3, -3, 42, 9, "#40200e");
    R(0, 7, 48, 8, "#1a0a04");
    R(3, 9, 42, 6, "#ffe98a");
    R(6, 11, 36, 4, "#fffbe0");
    for (const a of [4, 40])
      R(a, -6, 4, 12, "#d49a28");
  }
  else {
    R(0, 3, 48, 12, "#2a1208");
    R(2, 1, 44, 4, "#2a1208");
    R(1, 4, 46, 10, "#b0642e");
    R(3, 2, 42, 3, "#d08a48");
    for (const a of [4, 40]) {
      R(a, 1, 4, 13, "#ffd23c");
      R(a + 3, 1, 1, 13, "#b8780e");
    }
    R(0, 13, 48, 1, "#2a1208");
  }
  R(20, open ? 15 : 11, 8, 9, "#2a1208");
  R(21, open ? 16 : 12, 6, 7, "#ffd23c");
  R(23, open ? 18 : 14, 2, 3, "#2a1208");
}
export function drawFlame(ctx, x, y, t) {
  for (let j = 0; j < 12; j++) {
    const q = Math.max(0, Math.round(Math.sin(((j + 2) / 14) * 3.1) * 4 * (0.7 + 0.3 * Math.sin(t * 0.3 + j)))), o = Math.round(Math.sin(t * 0.25 - j * 0.6) * (12 - j) * 0.13);
    for (let i = -q; i <= q; i++) {
      ctx.fillStyle = Math.abs(i) >= q - 0.5 ? "#e0402a" : Math.abs(i) > q * 0.45 || j < 4 ? "#ff9a2c" : "#fff0a0";
      ctx.fillRect(x + i + o, y - 12 + j, 1, 1);
    }
  }
}
