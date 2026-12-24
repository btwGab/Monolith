/* Canais theme, the drawings: the moving scenery of each game's channel, the static and the sky of
   the forecast. All by code, no images. The height of a scenery is always 100 units. */
import { hashText, sceneryOf } from "./scene-16bit.js";

export const chanceTv = (a, b = 0) => { let t = (a * 374761393 + b * 668265263) | 0; t = Math.imul(t ^ (t >>> 13), 1274126177); return ((t ^ (t >>> 16)) >>> 0) / 4294967296; };
const TAU = Math.PI * 2;
const SKIES = {
  dawn: ["#7fb4e0", "#ffd7c2", "#fff1dc"], day: ["#3fa9e8", "#a5defa", "#effbff"], dusk: ["#4b4a9c", "#f0868f", "#ffd09a"], night: ["#0c1540", "#27367c", "#5c6bb8"],
};
const scenes = new Map();
/** The world of a game: the same one it has in the 16-bit theme. */
function worldOf(g) {
  const key = `${g.id}|${g.title}|${(g.genres || []).join()}`;
  if (!scenes.has(key)) {
    const h = hashText(g.id);
    const kind = sceneryOf(g);
    const night = ["gothic", "neon", "stadium", "space"].includes(kind);
    scenes.set(key, { kind, time: night ? "night" : kind === "city" ? "dusk" : ["day", "dawn", "dusk", "day"][(h >>> 5) % 4], seed: h % 997 });
  }
  return scenes.get(key);
}
export const shadeTv = (hex, k, to = k > 0 ? 255 : 0) => { const n = parseInt(hex.slice(1), 16), a = Math.abs(k); return "#" + [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(v + (to - v) * a).toString(16).padStart(2, "0")).join(""); };
export const blendTv = (a, b, k) => { const x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16); return "#" + [16, 8, 0].map((s) => Math.round(((x >> s) & 255) * (1 - k) + ((y >> s) & 255) * k).toString(16).padStart(2, "0")).join(""); };

export function paintSceneTv(ctx, w, h, t, g) {
  const s = worldOf(g), k = h / 100, W = w / k, sky = SKIES[s.time];
  ctx.save(); ctx.scale(k, k);
  const lin = (y0, y1, ...c) => { const G = ctx.createLinearGradient(0, y0, 0, y1); c.forEach((v, i) => G.addColorStop(i / (c.length - 1), v)); return G; };
  const disc = (x, y, r, f) => { ctx.fillStyle = f; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); };
  const ball = (x, y, r, c) => { const G = ctx.createRadialGradient(x - r * .35, y - r * .4, r * .1, x, y, r); G.addColorStop(0, shadeTv(c, .5)); G.addColorStop(.55, c); G.addColorStop(1, shadeTv(c, -.28)); disc(x, y, r, G); };
  const rr = (x, y, a, b, r, f) => { ctx.fillStyle = f; ctx.beginPath(); ctx.roundRect(x, y, a, b, r); ctx.fill(); };
  const halo = (x, y, r, c, a = .8) => { const G = ctx.createRadialGradient(x, y, 0, x, y, r); G.addColorStop(0, c); G.addColorStop(1, c + "00"); ctx.globalAlpha = a; disc(x, y, r, G); ctx.globalAlpha = 1; };
  const fillSky = () => { ctx.fillStyle = lin(0, 80, ...sky); ctx.fillRect(0, 0, W, 100); };
  const stars = (n, y = 70) => { ctx.fillStyle = "#fff"; for (let i = 0; i < n; i++) { ctx.globalAlpha = .35 + .5 * Math.abs(Math.sin(t * (.5 + chanceTv(i, 3)) + i)); const r = .2 + chanceTv(i, 4) * .45; ctx.beginPath(); ctx.arc(chanceTv(i, s.seed) * W, chanceTv(i, s.seed + 1) * y, r, 0, TAU); ctx.fill(); } ctx.globalAlpha = 1; };
  const sun = () => { const night = s.time === "night", x = W * (.24 + .52 * chanceTv(s.seed, 9)), y = s.time === "day" ? 20 : s.time === "night" ? 24 : 44, c = night ? "#f4f1ff" : s.time === "day" ? "#fff6cf" : "#ffe9b0"; halo(x, y, night ? 26 : 46, c, night ? .45 : .85); disc(x, y, night ? 7 : 9, c); };
  const cloud = (x, y, r, a) => { ctx.globalAlpha = a; ctx.fillStyle = "#fff"; ctx.beginPath(); for (const [u, v, q] of [[-1.5, .15, .62], [-.7, -.3, .85], [.3, -.45, 1], [1.25, 0, .72]]) { ctx.moveTo(x + u * r + q * r, y + v * r); ctx.arc(x + u * r, y + v * r, q * r, 0, TAU); } ctx.roundRect(x - 2.1 * r, y - .1 * r, 4.05 * r, .87 * r, .43 * r); ctx.fill(); ctx.globalAlpha = 1; };
  const clouds = (n = 5, a = .8) => { for (let i = 0; i < n; i++) { const span = W + 50, x = (((chanceTv(i, s.seed + 5) * span + t * (1 + chanceTv(i, 6) * 1.5)) % span) + span) % span - 25; cloud(x, 8 + chanceTv(i, s.seed + 7) * 32, 3 + chanceTv(i, 8) * 4, a * (.6 + .4 * chanceTv(i, 2))); } };
  /* One parallax layer: rolling ground plus things standing on it, repeating for ever. */
  const land = (base, amp, len, speed, c, deco, step) => {
    const off = t * speed + s.seed, f = (x) => base + amp * (Math.sin((x + s.seed) / len) + .45 * Math.sin((x + s.seed * 3) / len * 2.3));
    if (deco) for (let i = Math.floor(off / step) - 2; i * step < off + W + step * 2; i++) { const wx = i * step + chanceTv(i, s.seed + step) * step * .6; deco(wx - off, f(wx) + 1.2, i); }
    ctx.fillStyle = lin(base - amp * 1.4, base + 40, shadeTv(c, .2), c, shadeTv(c, -.2)); ctx.beginPath(); ctx.moveTo(-2, 102);
    for (let x = -2; x <= W + 3; x += 3) ctx.lineTo(x, f(x + off)); ctx.lineTo(W + 3, 102); ctx.fill();
  };
  const tree = (c, r0 = 4) => (x, y, i) => { const r = r0 * (.7 + chanceTv(i, 31) * .6); rr(x - r * .14, y - r * 1.6, r * .28, r * 1.7, .3, "#8a5a3c"); ball(x, y - r * 2.1, r, blendTv(c, "#ffe08a", chanceTv(i, 12) * .3)); };
  const pine = (c, r0 = 5) => (x, y, i) => { const r = r0 * (.7 + chanceTv(i, 31) * .6); rr(x - r * .1, y - r * .5, r * .2, r * .6, .2, "#6c4a3a"); for (let j = 0; j < 3; j++) { ctx.fillStyle = shadeTv(c, .12 * j); ctx.beginPath(); ctx.moveTo(x, y - r * (1.5 + j * .62)); ctx.quadraticCurveTo(x + r * .3, y - r * (.75 + j * .55), x + r * (.72 - j * .16), y - r * (.4 + j * .55)); ctx.quadraticCurveTo(x, y - r * (.2 + j * .55), x - r * (.72 - j * .16), y - r * (.4 + j * .55)); ctx.quadraticCurveTo(x - r * .3, y - r * (.75 + j * .55), x, y - r * (1.5 + j * .62)); ctx.fill(); } };
  const floaters = (c) => { for (let i = 0; i < 4; i++) { const span = W + 60, x = span - ((t * 5 + i * span / 4 + s.seed) % span) - 30, y = 38 + 9 * Math.sin(i * 2.1 + s.seed) + 1.5 * Math.sin(t * 1.4 + i); rr(x - 8, y, 16, 4.6, 2.3, lin(y, y + 5, shadeTv(c, .35), c)); rr(x - 6.6, y + 3.2, 13.2, 3.4, 1.7, "#c98b5e"); for (let j = -1; j < 2; j++) { ctx.save(); ctx.translate(x + j * 4.6, y - 4.4 + Math.sin(t * 3 + j) * .5); ctx.scale(Math.abs(Math.cos(t * 2.4 + j * .5)) * .9 + .1, 1); ball(0, 0, 1.6, "#ffc93c"); ctx.restore(); } } };
  const K = s.kind;
  if (K === "hills") { fillSky(); sun(); clouds(); land(62, 7, 26, 2, "#8fd0b4", tree("#63b894", 3), 11); land(72, 5, 19, 5, "#6cc35f", tree("#3f9f52", 4.6), 19); floaters("#58c456"); land(87, 3, 23, 11, "#4aa84a", tree("#2f8a45", 5), 31); }
  else if (K === "snow") { fillSky(); sun(); clouds(4, .7); land(60, 10, 21, 2, "#b9d3ee", null); land(72, 5, 22, 5, "#d6e8f7", pine("#4f8f9a", 6), 13); floaters("#cfeaff"); land(88, 3, 25, 11, "#f1f8fd", pine("#2f7383", 9), 27); ctx.fillStyle = "#fff"; for (let i = 0; i < 46; i++) { const y = (chanceTv(i, 4) * 110 + t * (6 + chanceTv(i, 5) * 7)) % 110 - 5; ctx.globalAlpha = .85; ctx.beginPath(); ctx.arc((chanceTv(i, 6) * W + Math.sin(t + i) * 3 + W) % W, y, .3 + chanceTv(i, 7) * .6, 0, TAU); ctx.fill(); } ctx.globalAlpha = 1; }
  else if (K === "desert") { fillSky(); sun(); clouds(3, .6); const cactus = (x, y, i) => { const z = 3 + chanceTv(i, 3) * 3, c = "#4fa070"; rr(x - z * .28, y - z * 2.3, z * .56, z * 2.4, z * .28, c); rr(x - z, y - z * 1.7, z * .42, z, z * .21, c); rr(x - z, y - z * 1.1, z, z * .42, z * .21, c); rr(x + z * .58, y - z * 2, z * .42, z, z * .21, c); rr(x, y - z * 1.4, z, z * .42, z * .21, c); }; const mesa = (x, y, i) => { const a = 9 + chanceTv(i, 5) * 9, b = 12 + chanceTv(i, 6) * 12; rr(x, y - b, a, b + 4, 2.4, lin(y - b, y, "#e79a72", "#cf7a5c")); rr(x - 1, y - b, a + 2, 3, 1.5, "#f2b38b"); }; land(66, 3, 30, 2, "#eeb27c", mesa, 38); land(75, 5, 27, 5, "#f3c583", cactus, 24); floaters("#f0a44a"); land(89, 3, 30, 11, "#f7d79b", cactus, 47); }
  else if (K === "islands") {
    fillSky(); sun(); clouds(5, .85); ctx.fillStyle = lin(58, 100, "#5fd0dd", "#1d8fc0"); ctx.fillRect(0, 58, W, 42);
    const isle = (y, z, sp, n) => { for (let i = 0; i < n; i++) { const span = W + 60, x = span - ((t * sp + i * span / n + s.seed * (n + 1)) % span) - 30; ctx.save(); ctx.translate(x, y); ctx.scale(z, z); ctx.fillStyle = "#f8e2ab"; ctx.beginPath(); ctx.ellipse(0, 0, 12, 2.6, 0, 0, TAU); ctx.fill(); ctx.fillStyle = "#62c46a"; ctx.beginPath(); ctx.ellipse(0, -.8, 8, 3.4, 0, Math.PI, 0); ctx.fill(); ctx.strokeStyle = "#a8734a"; ctx.lineWidth = 1; ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(0, -2); ctx.quadraticCurveTo(1, -7, 4, -11); ctx.stroke(); ctx.strokeStyle = "#3da35a"; ctx.lineWidth = 1.5; for (let a = 0; a < 6; a++) { const q = Math.PI + a * .62 + Math.sin(t * 1.3 + i) * .06; ctx.beginPath(); ctx.moveTo(4, -11); ctx.quadraticCurveTo(4 + Math.cos(q) * 4, -14 + Math.sin(q) * 2, 4 + Math.cos(q) * 7, -10 + Math.sin(q) * 2.4); ctx.stroke(); } ctx.restore(); } };
    isle(61, .6, 2, 3); floaters("#4fc3a1"); isle(74, 1.3, 6, 3);
    for (let j = 0; j < 4; j++) { ctx.fillStyle = `rgb(255 255 255 / ${.1 + j * .05})`; ctx.beginPath(); const y = 66 + j * 9; ctx.moveTo(-2, y + 3); for (let x = -2; x < W + 4; x += 4) ctx.lineTo(x, y + Math.sin(x / (6 + j * 2) + t * (1 + j * .3) + j) * (.5 + j * .3)); for (let x = W + 4; x > -4; x -= 4) ctx.lineTo(x, y + 1 + j * .4 + Math.sin(x / (6 + j * 2) + t * (1 + j * .3) + j + .4) * (.5 + j * .3)); ctx.fill(); }
  }
  else if (K === "realm") {
    fillSky(); if (s.time !== "day") stars(30, 40); sun(); clouds(4, .7);
    const peak = (x, y, i) => { const a = 15 + chanceTv(i, 3) * 11, b = 18 + chanceTv(i, 4) * 20; ctx.fillStyle = lin(y - b, y, "#a7b5dc", "#8fa8cf"); ctx.beginPath(); ctx.moveTo(x - a, y + 6); ctx.quadraticCurveTo(x - a * .25, y - b * .8, x, y - b); ctx.quadraticCurveTo(x + a * .3, y - b * .7, x + a, y + 6); ctx.fill(); ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.moveTo(x - a * .24, y - b * .72); ctx.quadraticCurveTo(x - a * .06, y - b * 1.02, x, y - b); ctx.quadraticCurveTo(x + a * .1, y - b * .92, x + a * .25, y - b * .68); ctx.quadraticCurveTo(x + a * .05, y - b * .8, x - a * .02, y - b * .66); ctx.quadraticCurveTo(x - a * .1, y - b * .78, x - a * .24, y - b * .72); ctx.fill(); };
    const keep = (x, y, i) => { if (chanceTv(i, 8) < .45) return tree("#4aa06a", 4)(x, y, i); const c = "#e9e4f2"; rr(x - 7, y - 11, 14, 13, 1, c); for (const q of [-8, 8]) { rr(x + q - 2.4, y - 17, 4.8, 19, 1, shadeTv(c, -.07)); ctx.fillStyle = "#e0646b"; ctx.beginPath(); ctx.moveTo(x + q - 3.4, y - 16.6); ctx.lineTo(x + q, y - 25); ctx.lineTo(x + q + 3.4, y - 16.6); ctx.fill(); } rr(x - 2, y - 6, 4, 8, 2, "#8d6f86"); };
    land(63, 3, 30, 1.6, "#9fc3c9", peak, 23); land(74, 5, 24, 4.5, "#77bf83", keep, 34); land(89, 3, 25, 11, "#4d9f61", tree("#2f8054", 6), 26);
  }
  else if (K === "ruins") {
    fillSky(); sun(); clouds(4, .55); const pillar = (z) => (x, y, i) => { const a = 3.2 * z, b = (9 + chanceTv(i, 3) * 16) * z, c = "#e8dfcf"; rr(x, y - b, a, b + 3, .8, c); rr(x + a * .62, y - b, a * .38, b + 3, .8, "#cbbfae"); rr(x - a * .25, y - b - 1, a * 1.5, 1.9 * z, .7, "#f5eee0"); if (chanceTv(i, 5) > .55) { rr(x + 11 * z, y - b, a, b + 3, .8, c); rr(x - a * .4, y - b - 3 * z, 11 * z + a * 1.8, 2.8 * z, .9, "#f0e7d8"); } };
    land(64, 6, 34, 2, "#b9c6b2", pillar(.8), 33); land(76, 4, 28, 5, "#c2cd92", pillar(1.25), 45); land(90, 3, 27, 11, "#9db26c", tree("#7a9a55", 4), 34);
  }
  else if (K === "race") {
    fillSky(); sun(); clouds(4, .8); land(50, 4, 24, 3, "#8fcbb0", tree("#66b08e", 2.4), 9); const hz = 52, bend = Math.sin(t * .35) * 34;
    const y0 = (z) => hz + 48 / z, cx = (z) => W / 2 + bend * (1 / 1 - 1 / 1) + bend * Math.pow(1 - 1 / z, 2) * 1, pos = t * 7;
    for (let i = 26; i >= 0; i--) { const z1 = 1 + i * .55 - (pos % 1) * .55, z2 = z1 + .56, a = Math.max(1, z1), n = (i + Math.floor(pos)) & 1; if (z2 <= 1) continue; const ya = y0(a), yb = y0(z2), xa = cx(a), xb = cx(z2); ctx.fillStyle = n ? "#63bf62" : "#72cc6c"; ctx.fillRect(0, yb, W, ya - yb + .3); const quad = (p, q, c) => { ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(xa + p / a, ya + .2); ctx.lineTo(xa + q / a, ya + .2); ctx.lineTo(xb + q / z2, yb); ctx.lineTo(xb + p / z2, yb); ctx.fill(); }; quad(-66, 66, n ? "#fff" : "#f0645c"); quad(-58, 58, n ? "#6d7784" : "#747e8b"); if (n) quad(-2, 2, "#fff"); }
    for (let i = 7; i >= 0; i--) { const z = 1.05 + ((i * 1.6 - pos * .55) % 12.8 + 12.8) % 12.8, q = 1 / z, sd = i & 1 ? 1 : -1; tree("#3f9f52", 11 * q)(cx(z) + sd * 92 * q, y0(z), 5); }
  }
  else if (K === "stadium") {
    ctx.fillStyle = lin(0, 60, "#0f1d52", "#3c5cae"); ctx.fillRect(0, 0, W, 100); ctx.fillStyle = lin(24, 56, "#26346b", "#46589a"); ctx.beginPath(); ctx.moveTo(0, 26); ctx.quadraticCurveTo(W / 2, 40, W, 26); ctx.lineTo(W, 60); ctx.lineTo(0, 60); ctx.fill();
    for (let r = 0; r < 6; r++) for (let i = 0; i < W / 2.6; i++) { const x = i * 2.6 + (r & 1) * 1.3, u = x / W * 2 - 1, y = 38 - 7 * u * u + r * 3 - Math.max(0, Math.sin(t * 2.2 - x * .09)) * 1.3; disc(x, y, .95, ["#ff8a7a", "#ffd66b", "#7fd3ff", "#fff", "#9be7a5"][(chanceTv(i, r) * 5) | 0]); }
    for (let i = 0; i < 9; i++) { ctx.fillStyle = i & 1 ? "#4db85d" : "#5bc76a"; const p = (u, y) => W / 2 + (u - .5) * W * (y > 80 ? 2.4 : 1.15); ctx.beginPath(); ctx.moveTo(p(i / 9, 56), 56); ctx.lineTo(p((i + 1) / 9, 56), 56); ctx.lineTo(p((i + 1) / 9, 100), 100); ctx.lineTo(p(i / 9, 100), 100); ctx.fill(); }
    ctx.strokeStyle = "rgb(255 255 255 / .8)"; ctx.lineWidth = .7; ctx.beginPath(); ctx.ellipse(W / 2, 78, 30, 9, 0, 0, TAU); ctx.moveTo(0, 78); ctx.lineTo(W, 78); ctx.stroke();
    for (const x of [W * .1, W * .9]) { rr(x - .6, 10, 1.2, 40, .5, "#8b98cc"); for (let i = 0; i < 3; i++) disc(x - 3 + i * 3, 9, 1.3, "#fff"); halo(x, 9, 26, "#e8f1ff", .75); }
    const q = (t * .55) % 2, dir = q < 1 ? q : 2 - q, bx = W * (.2 + .6 * dir), by = 84 - Math.abs(Math.sin(t * 3.45)) * 34; ctx.fillStyle = "rgb(20 60 40 / .3)"; ctx.beginPath(); ctx.ellipse(bx, 87, 4, 1.1, 0, 0, TAU); ctx.fill(); ball(bx, by, 4, "#f2f4f8"); ctx.fillStyle = "#3b4460"; for (let i = 0; i < 5; i++) { const a = t * 4 + i * TAU / 5; disc(bx + Math.cos(a) * 2.4, by + Math.sin(a) * 2.4, .75, "#3b4460"); }
  }
  else if (K === "space") {
    ctx.fillStyle = lin(0, 100, "#0b1038", "#31267a", "#8a4b9e"); ctx.fillRect(0, 0, W, 100); halo(W * .75, 60, 60, "#ff8fc0", .35); halo(W * .2, 20, 50, "#5cc7ff", .3); stars(90, 100);
    const c = (t * .23 + chanceTv(s.seed)) % 1; if (c < .3) { const x = W * (1 - c * 4), y = 5 + c * 120; ctx.strokeStyle = "#fff"; ctx.globalAlpha = .8; ctx.lineWidth = .6; ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 14, y - 5); ctx.stroke(); ctx.globalAlpha = 1; }
    const pl = [["#f7b955", 13], ["#5fc7a8", 9], ["#7fa8ff", 16], ["#ff8f9c", 7]]; for (let i = 0; i < 5; i++) { const span = W + 70, x = span - ((t * (2.4 + i * .5) + i * span / 5 + s.seed) % span) - 35, y = 26 + chanceTv(i, s.seed) * 52 + Math.sin(t * .7 + i) * 2, [col, r] = pl[(i + s.seed) % 4]; if (i % 2) { ctx.strokeStyle = "rgb(255 240 210 / .75)"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(x, y, r * 1.75, r * .45, -.3, Math.PI, TAU); ctx.stroke(); } ball(x, y, r, col); if (i % 2) { ctx.beginPath(); ctx.ellipse(x, y, r * 1.75, r * .45, -.3, 0, Math.PI); ctx.stroke(); } else for (let j = 0; j < 5; j++) { const a = t * .3 + j * TAU / 5 + i; ctx.save(); ctx.translate(x + Math.cos(a) * r, y + Math.sin(a) * r); ctx.rotate(a + Math.PI / 2); tree("#4fb46a", 2)(0, .3, j); ctx.restore(); } }
  }
  else if (K === "gothic") {
    ctx.fillStyle = lin(0, 90, "#150d33", "#4a2562", "#b04a6a"); ctx.fillRect(0, 0, W, 100); stars(50, 50); halo(W * .64, 32, 48, "#ffd9c4", .6); ball(W * .64, 32, 15, "#ffe9d2");
    const tower = (c, z) => (x, y, i) => { const a = (3 + chanceTv(i, 2) * 3) * z, b = (13 + chanceTv(i, 3) * 20) * z; ctx.fillStyle = c; ctx.fillRect(x - a / 2, y - b, a, b + 5); ctx.beginPath(); ctx.moveTo(x - a * .75, y - b); ctx.lineTo(x, y - b - a * 2.1); ctx.lineTo(x + a * .75, y - b); ctx.fill(); ctx.fillRect(x - a * 1.4, y - b * .45, a * 2.8, b * .5 + 5); ctx.globalAlpha = .7 + .3 * Math.sin(t * 5 + i * 3); rr(x - a * .13, y - b * .84, a * .26, a * .6, a * .13, "#ffc46b"); if (chanceTv(i, 6) > .4) rr(x + a * .7, y - b * .3, a * .22, a * .5, a * .11, "#ffc46b"); ctx.globalAlpha = 1; };
    land(70, 5, 30, 1.6, "#4b2c63", tower("#4b2c63", 1), 17); land(80, 4, 26, 4.4, "#2f1b49", tower("#2f1b49", 1.25), 31); land(93, 2, 20, 11, "#1b1033", pine("#1b1033", 8), 21);
    ctx.fillStyle = "#1d1038"; for (let i = 0; i < 7; i++) { const x = ((chanceTv(i, 2) * W + t * (8 + i)) % (W + 20)) - 10, y = 18 + chanceTv(i, 3) * 28 + Math.sin(t * 2 + i) * 3, f = Math.sin(t * 11 + i * 2) * 1.6; ctx.beginPath(); ctx.moveTo(x, y + 1); ctx.quadraticCurveTo(x - 1.6, y - 1.4 - f, x - 4, y - f); ctx.quadraticCurveTo(x - 2, y + .4, x, y + 1.6); ctx.quadraticCurveTo(x + 2, y + .4, x + 4, y - f); ctx.quadraticCurveTo(x + 1.6, y - 1.4 - f, x, y + 1); ctx.fill(); }
  }
  else if (K === "city") {
    fillSky(); halo(W * .42, 52, 60, "#ffe2a6", .9); ball(W * .42, 50, 14, "#ffd27a"); clouds(3, .4);
    const tower = (c, z, lit) => (x, y, i) => { const a = (8 + chanceTv(i, 2) * 6) * z, b = (16 + chanceTv(i, 3) * 26) * z; rr(x, y - b, a, b + 8, 1, c); if (lit) for (let r = 0; r < b / 3.4 - 1; r++) for (let q = 0; q < 3; q++) if (chanceTv(i * 31 + r, q) > .45) rr(x + a * (.16 + q * .27), y - b + 2.2 + r * 3.4, a * .15, 1.6, .3, "#ffe39a"); };
    const palm = (x, y, i) => { const z = 1 + chanceTv(i, 3) * .5; ctx.save(); ctx.translate(x, y); ctx.scale(z, z); ctx.strokeStyle = "#3a2450"; ctx.lineCap = "round"; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(0, 2); ctx.quadraticCurveTo(.6, -9, 2.4, -18); ctx.stroke(); ctx.lineWidth = 1.5; for (let a = 0; a < 7; a++) { const q = Math.PI * .9 + a * .57 + Math.sin(t * 1.2 + i) * .05; ctx.beginPath(); ctx.moveTo(2.4, -18); ctx.quadraticCurveTo(2.4 + Math.cos(q) * 4.5, -21.5 + Math.sin(q) * 2, 2.4 + Math.cos(q) * 8, -16.4 + Math.sin(q) * 2.6); ctx.stroke(); } ctx.restore(); };
    land(68, 0, 30, 1.6, "#a4659c", tower("#a4659c", 1), 11); land(78, 0, 30, 4, "#6d4488", tower("#6d4488", 1.1, 1), 15); land(90, .6, 30, 11, "#3a2450", palm, 24); rr(-2, 91.5, W + 4, 12, 0, "#4b3566"); for (let i = -1; i < W / 14 + 1; i++) rr(i * 14 - (t * 16 % 14), 95.6, 7, .9, .4, "#ffe39a");
  }
  else {
    ctx.fillStyle = lin(0, 62, "#0b0f3b", "#2d2482", "#d84f9e"); ctx.fillRect(0, 0, W, 62); stars(40, 40); halo(W / 2, 60, 54, "#ff7ac0", .6);
    const tw = (c, z) => (x, y, i) => { const a = (7 + chanceTv(i, 2) * 6) * z, b = (12 + chanceTv(i, 3) * 26) * z; rr(x, y - b, a, b + 6, 1.4, c); rr(x + a * .2, y - b + 2, a * .12, b * .7, .4, ["#53e6ff", "#ff6fc4", "#b1ff7a"][i & 1 ? 0 : (chanceTv(i, 4) * 3) | 0]); }; land(60, 0, 30, 1.4, "#3a2f8f", tw("#3a2f8f", .9), 11); land(63, 0, 30, 3, "#211a63", tw("#211a63", 1.1), 16);
    ctx.fillStyle = lin(63, 100, "#150f4c", "#2b1c78"); ctx.fillRect(0, 63, W, 37); ctx.strokeStyle = "#53e6ff"; ctx.lineWidth = .35; ctx.globalAlpha = .75; ctx.beginPath(); for (let i = -16; i <= 16; i++) { ctx.moveTo(W / 2 + i * 6, 63); ctx.lineTo(W / 2 + i * 34, 100); } for (let i = 0; i < 10; i++) { const z = (i + 1 - (t * 1.5 % 1)) / 10, y = 63 + 37 * z * z; ctx.moveTo(0, y); ctx.lineTo(W, y); } ctx.stroke(); ctx.globalAlpha = 1;
    for (let i = 0; i < 6; i++) { const x = ((chanceTv(i, 5) * W + t * (50 + i * 11)) % (W + 40)) - 20, y = 16 + chanceTv(i, 6) * 40; ctx.fillStyle = i & 1 ? "#53e6ff" : "#ffe36f"; ctx.globalAlpha = .85; ctx.beginPath(); ctx.roundRect(x, y, 9, .9, .45); ctx.fill(); } ctx.globalAlpha = 1;
  }
  ctx.restore();
}

/* Static: a few small noise frames, stretched over whatever has no signal. */
const NOISE = Array.from({ length: 6 }, (_, k) => { const c = document.createElement("canvas"); c.width = 200; c.height = 120; const x = c.getContext("2d"), d = x.createImageData(200, 120); for (let i = 0; i < 24000; i++) { const v = 60 + chanceTv(i, k + 40) * 195; d.data.set([v, v, v + 6, 255], i * 4); } x.putImageData(d, 0, 0); return c; });
export function paintNoiseTv(ctx, w, h, t, a = 1) {
  ctx.save(); ctx.globalAlpha = a; ctx.imageSmoothingEnabled = false; const k = Math.max(2, h / 150), n = NOISE[Math.floor(t * 24) % 6], ox = chanceTv(Math.floor(t * 24), 1) * 60 * k, oy = chanceTv(Math.floor(t * 24), 2) * 40 * k;
  for (let y = -oy; y < h; y += 120 * k) for (let x = -ox; x < w; x += 200 * k) ctx.drawImage(n, x, y, 200 * k, 120 * k);
  const b = (t * 1.6 % 1.4 - .2) * h, G = ctx.createLinearGradient(0, b, 0, b + h * .22); G.addColorStop(0, "#fff0"); G.addColorStop(.5, "#ffffff66"); G.addColorStop(1, "#fff0"); ctx.fillStyle = G; ctx.fillRect(0, b, w, h * .22); ctx.restore();
}
/* The sky of the forecast. level: 0 rain, 1 clouds, 2 sun between clouds, 3 full sun. */
export function paintWeatherTv(ctx, w, h, t, lv, dark) {
  const k = h / 100, W = w / k, pal = dark ? [["#1a2338", "#2f3d58"], ["#1d2d4a", "#3c5274"], ["#17305e", "#38679b"], ["#12306d", "#3f7fc0"]] : [["#94a8b8", "#d3dde4"], ["#8fb4cc", "#dbe8ee"], ["#53b1e6", "#d3f0fb"], ["#2f9fe8", "#bfeafc"]];
  const i = Math.floor(lv), f = lv - i, A = pal[i], B = pal[Math.min(3, i + 1)]; ctx.save(); ctx.scale(k, k);
  const G = ctx.createLinearGradient(0, 0, 0, 100); G.addColorStop(0, blendTv(A[0], B[0], f)); G.addColorStop(1, blendTv(A[1], B[1], f)); ctx.fillStyle = G; ctx.fillRect(0, 0, W, 100);
  const s = Math.max(0, Math.min(1, lv - 1)) , sy = 34 + (1 - s) * 60, sx = W * .76, r = 13 + lv * 2;
  if (s > 0) { ctx.save(); ctx.translate(sx, sy); ctx.rotate(t * .12); ctx.fillStyle = "#ffe58a"; ctx.globalAlpha = Math.max(0, lv - 1.6) * .6; for (let a = 0; a < 12; a++) { ctx.rotate(TAU / 12); ctx.beginPath(); ctx.roundRect(r + 5 + Math.sin(t * 1.5 + a) * 1, -1.5, 9, 3, 1.5); ctx.fill(); } ctx.restore(); const H = ctx.createRadialGradient(sx, sy, r * .5, sx, sy, r * 3.4); H.addColorStop(0, "#fff3bccc"); H.addColorStop(1, "#fff3bc00"); ctx.fillStyle = H; ctx.fillRect(0, 0, W, 100); const S = ctx.createRadialGradient(sx - r * .3, sy - r * .4, 1, sx, sy, r); S.addColorStop(0, "#fff7cf"); S.addColorStop(.6, "#ffd64f"); S.addColorStop(1, "#ffb52e"); ctx.fillStyle = S; ctx.beginPath(); ctx.arc(sx, sy, r, 0, TAU); ctx.fill(); }
  const puff = (x, y, q, c, a) => { ctx.globalAlpha = a; const g = ctx.createLinearGradient(0, y - q * 1.5, 0, y + q); g.addColorStop(0, "#fff"); g.addColorStop(1, c); ctx.fillStyle = g; ctx.beginPath(); for (const [u, v, z] of [[-1.7, .2, .7], [-.8, -.35, .95], [.35, -.5, 1.15], [1.4, 0, .8]]) { ctx.moveTo(x + u * q + z * q, y + v * q); ctx.arc(x + u * q, y + v * q, z * q, 0, TAU); } ctx.roundRect(x - 2.4 * q, y - .1 * q, 4.6 * q, q, q * .5); ctx.fill(); ctx.globalAlpha = 1; };
  const n = Math.round(11 - lv * 3), col = lv < .8 ? (dark ? "#5d6b84" : "#a9b8c4") : "#dcebf3"; for (let j = 0; j < n; j++) { const span = W + 80, x = ((chanceTv(j, 71) * span + t * (1.4 + chanceTv(j, 72) * 2)) % span) - 40; puff(x, 14 + chanceTv(j, 73) * 42, 6 + chanceTv(j, 74) * 7, col, (dark ? .35 : .9) * (.6 + .4 * chanceTv(j, 75))); }
  const rain = Math.max(0, 1 - lv); if (rain > 0) { ctx.strokeStyle = dark ? "#9db8e0" : "#eef7fd"; ctx.lineWidth = .45; ctx.lineCap = "round"; ctx.globalAlpha = rain * .8; ctx.beginPath(); for (let j = 0; j < 90; j++) { const y = (chanceTv(j, 81) * 110 + t * (70 + chanceTv(j, 82) * 40)) % 110, x = (chanceTv(j, 83) * W + W - y * .12) % W; ctx.moveTo(x, y); ctx.lineTo(x - .6, y + 4.5); } ctx.stroke(); }
  ctx.restore();
}
