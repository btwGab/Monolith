/* The mascot of the 16-bit theme: a living cartridge. Its label takes the color of the game on
   screen, and the plastic turns gold when that game is finished. Every pose is built from parts
   (body, face, arms, legs), and each part gets its own outline before the next one goes on top. */
import { cssColor, ditherAt, hueColor } from "./scene-16bit.js";

const W = 52;
const H = 50;
const CX = 26;
const FEET = 44;
export const MASCOT_H = 26; // from the feet to the top, with the outline

const LINE = "#17112c";
const PLASTIC = { top: "#ffffff", hi: "#ecebf7", mid: "#cfcde2", low: "#aaa7c6", side: "#827ea6", deep: "#5d587f", limb: "#6d688f" };
const GOLD = { top: "#fffbe0", hi: "#ffe98a", mid: "#ffcb3f", low: "#eda121", side: "#c2731a", deep: "#87480f", limb: "#9a5a1a" };
const INK = "#1b1233";
const SHOE = { hi: "#ff8a86", mid: "#ee4350", low: "#b0253f", sole: "#ffffff", soleLow: "#c9c6de" };
const GLOVE = { hi: "#ffffff", low: "#c4c1dc" };

const grid = new Array(W * H).fill(null);
const part = new Array(W * H).fill(null);
const dot = (x, y, c) => {
  x = Math.round(x);
  y = Math.round(y);
  if (c && x >= 0 && y >= 0 && x < W && y < H) part[y * W + x] = c;
};
const box = (x, y, w, h, c) => {
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) dot(x + i, y + j, c);
};

/** Puts the part just drawn on top of the others, with a line around it. */
function place() {
  for (let k = 0; k < part.length; k++) {
    if (part[k]) {
      grid[k] = part[k];
      continue;
    }
    const i = k % W;
    if ((i && part[k - 1]) || (i < W - 1 && part[k + 1]) || part[k - W] || part[k + W]) grid[k] = LINE;
  }
  part.fill(null);
}

const labels = new Map();
/** Shades of the label for a cover color, always light enough for the face. */
function labelColors(hue) {
  const h = Math.round(hue / 15) * 15;
  if (!labels.has(h)) labels.set(h, [[h - 8, 92, 86], [h, 88, 74], [h + 8, 80, 63], [h + 16, 68, 46]].map((c) => cssColor(hueColor(...c))));
  return labels.get(h);
}

// ==================== POSES ====================
// One turn of a leg: how far in front it is and how high
const STRIDE = [[6, 1], [3, 0], [-1, 0], [-5, 0], [-5, 3], [1, 4]];
const RUN_LIFT = [0, 0, 1, 0, 0, 1];
const REST = { feet: [[0, 0], [0, 0]], back: [-12, 12], front: [9, 12], up: 0, lean: 0, eyes: "open", mouth: "smile", look: 0 };

function poseOf(pose, t) {
  const blink = t % 140 < 6 || (t % 420 > 12 && t % 420 < 17);
  if (pose === "run") {
    const f = Math.floor(t / 4.4) % 6;
    const swing = Math.round(Math.cos((f / 6) * Math.PI * 2) * 4);
    return { ...REST, feet: [STRIDE[f], STRIDE[(f + 3) % 6]], back: [-11 - swing, 11 - Math.abs(swing >> 1)], front: [9 + swing, 11 - Math.abs(swing >> 1)], up: RUN_LIFT[f], lean: 1, mouth: "open", look: 1 };
  }
  if (pose === "jump") return { ...REST, feet: [[-3, 1], [3, 4]], back: [-13, 13], front: [9, -2], lean: 1, mouth: "open", look: 1 };
  if (pose === "fall") return { ...REST, feet: [[-3, 1], [3, 0]], back: [-13, 4], front: [11, 4], mouth: "wow" };
  if (pose === "land") return { ...REST, feet: [[-3, 0], [3, 0]], back: [-13, 9], front: [11, 9], up: -2, eyes: "shut", mouth: "smile" };
  if (pose === "cheer") {
    const beat = Math.floor(t / 9) % 2;
    return { ...REST, feet: [[-1, 0], [1, beat]], back: [-12, beat - 2], front: [9, -1 - beat], up: beat, eyes: "happy", mouth: "open" };
  }
  if (pose === "sit") return { ...REST, feet: null, back: null, front: [10, 11], mouth: "open", look: 1, eyes: blink ? "shut" : "open" };
  if (pose === "badge") return { ...REST, back: null, front: null };

  // Standing: breathes, looks around and now and then waves
  const at = t % 900;
  const breath = Math.floor(t / 26) % 2;
  const still = { ...REST, up: -breath, back: [-12, 12], front: [9, 12], eyes: blink ? "shut" : "open" };
  if (at > 230 && at < 300) still.look = 1;
  if (at > 330 && at < 400) still.look = -1;
  if (at > 560 && at < 670) return { ...still, up: 0, front: [10 + (Math.floor(t / 8) % 2) * 2, 0], eyes: "happy", mouth: "open" };
  return still;
}

// ==================== PARTS ====================
function drawLimb(x0, y0, x1, y1, thick, color) {
  const n = Math.max(1, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
  for (let i = 0; i <= n; i++) box(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), thick, thick, color);
  place();
}

function drawGlove(x, y) {
  box(x, y, 4, 4, GLOVE.hi);
  box(x, y + 3, 4, 1, GLOVE.low);
  dot(x + 3, y + 2, GLOVE.low);
  place();
}

/** x, y = heel, on the ground */
function drawShoe(x, y) {
  box(x, y - 4, 4, 1, SHOE.sole); // sock
  box(x, y - 3, 5, 1, SHOE.mid);
  box(x, y - 2, 6, 1, SHOE.mid);
  dot(x + 1, y - 3, SHOE.hi);
  dot(x, y - 2, SHOE.low);
  dot(x + 3, y - 3, SHOE.sole); // lace
  dot(x + 5, y - 2, SHOE.sole); // toe cap
  box(x, y - 1, 6, 1, SHOE.sole);
  box(x, y, 6, 1, SHOE.soleLow);
  place();
}

const BODY_W = 16;
const BODY_H = 18;
const LABEL = { x: 2, y: 4, w: 11, h: 9 };

function drawBody(x, y, lean, shell, label, shine) {
  for (let j = 0; j < BODY_H; j++) {
    const dx = x + (j < 3 ? lean : 0);
    const round = j === 0 ? 2 : j === 1 ? 1 : 0;
    const foot = j >= BODY_H - 2 ? 2 : 0; // the narrower end that goes into the console
    for (let i = round + foot; i < BODY_W - round - foot; i++) {
      let c = i >= BODY_W - 2 - foot ? (j < 2 ? shell.low : shell.side) : j === 0 ? shell.top : i < 1 + foot ? shell.top : shell.mid;
      if (j === 1 && i < BODY_W - 3) c = shell.hi;
      if (j === 2 && i > 1 && i < BODY_W - 3) c = i % 2 ? shell.side : shell.hi; // grip
      if (j === 14 && i < BODY_W - 2) c = i < 1 ? shell.top : shell.hi;
      if (j === 15 && i < BODY_W - 2) c = shell.low;
      if (foot) c = i === 2 || i >= BODY_W - 4 ? shell.deep : i % 2 ? "#ffd75a" : j === BODY_H - 1 ? "#a8640f" : "#c98420"; // contacts
      dot(dx + i, y + j, c);
    }
  }
  for (let j = -1; j <= LABEL.h; j++) {
    const dx = x + LABEL.x;
    for (let i = -1; i <= LABEL.w; i++) {
      const rim = j < 0 || i < 0 || j === LABEL.h || i === LABEL.w;
      if (rim && (j < 0 || j === LABEL.h) && (i < 0 || i === LABEL.w)) continue;
      const k = (j / LABEL.h) * 2.4 + ditherAt(i, j) * 0.8 - 0.2;
      let c = rim ? (j < 0 || i < 0 ? shell.side : shell.top) : label[Math.max(0, Math.min(2, Math.floor(k)))];
      if (!rim && j === LABEL.h - 1) c = label[3];
      const band = i + j - shine;
      if (!rim && (band === 0 || band === 1 || band === 3)) c = "#ffffff";
      dot(dx + i, y + LABEL.y + j, c);
    }
  }
}

function drawFace(x, y, { eyes, mouth, look }) {
  const left = x + LABEL.x + 2 + look;
  const right = left + 5;
  const top = y + LABEL.y + 1;
  for (const ex of [left, right]) {
    if (eyes === "happy") {
      dot(ex - 1, top + 2, INK);
      box(ex, top + 1, 2, 1, INK);
      dot(ex + 2, top + 2, INK);
    } else if (eyes === "shut") box(ex, top + 2, 2, 1, INK);
    else {
      for (let j = 0; j < 4; j++) box(ex, top + j, 2, 1, INK);
      dot(ex, top, "#ffffff");
      dot(ex + 1, top + 3, "#6a5aa8");
    }
  }
  const my = top + 4;
  const mx = left + 2;
  dot(left - 1, my, "#ff7f97");
  dot(right + 2, my, "#ff7f97");
  if (mouth === "open") {
    box(mx, my, 3, 1, INK);
    box(mx, my + 1, 3, 1, "#ff6f7d");
    dot(mx, my + 1, INK);
    dot(mx + 2, my + 1, INK);
    dot(mx + 1, my + 2, INK);
  } else if (mouth === "wow") box(mx + 1, my, 2, 2, INK);
  else {
    dot(mx, my, INK);
    box(mx + 1, my + 1, 1, 1, INK);
    dot(mx + 2, my, INK);
  }
}

/** Little clouds raised by the feet */
function drawDust(ctx, x, y, t) {
  for (let i = 0; i < 3; i++) {
    const age = (t / 13 + i / 3) % 1;
    const size = age < 0.45 ? 2 : 1;
    ctx.fillStyle = `rgba(255, 255, 255, ${(0.62 * (1 - age)).toFixed(2)})`;
    ctx.fillRect(Math.round(x - 7 - age * 13), Math.round(y - 1 - age * (3 + i * 2)), size, size);
  }
}

function drawSparkles(ctx, x, y, t) {
  for (let i = 0; i < 3; i++) {
    const age = (t / 60 + i / 3) % 1;
    const turn = Math.floor(t / 60 + i / 3) * 2.4 + i * 2.1;
    if (age > 0.4) continue;
    const sx = Math.round(x + Math.cos(turn) * 13);
    const sy = Math.round(y - 13 + Math.sin(turn) * 12);
    ctx.fillStyle = "#fff6c8";
    if (age > 0.1 && age < 0.3) {
      ctx.fillRect(sx - 1, sy, 3, 1);
      ctx.fillRect(sx, sy - 1, 1, 3);
    } else ctx.fillRect(sx, sy, 1, 1);
  }
}

// ==================== THE WHOLE MASCOT ====================
/** x, y = feet. pose: idle, run, jump, fall, land, cheer, sit (in the kart) or badge (no arms).
    look: { hue, gold } of the game on screen. dir -1 = facing left. */
export function drawMascot(ctx, x, y, t, pose = "idle", dir = 1, { hue = 205, gold = false } = {}) {
  const p = poseOf(pose, t);
  const shell = gold ? GOLD : PLASTIC;
  grid.fill(null);
  const bx = CX - 8;
  const by = FEET - 5 - BODY_H - p.up;
  const hips = by + BODY_H - 2;

  if (p.back) {
    drawLimb(bx - 1, by + 8, CX + p.back[0] + 2, by + p.back[1] + 1, 2, shell.limb);
    drawGlove(CX + p.back[0], by + p.back[1]);
  }
  if (p.feet) {
    [[2, p.feet[1]], [-6, p.feet[0]]].forEach(([at, [dx, lift]]) => {
      const foot = FEET - lift;
      drawLimb(CX + at, hips, CX + at + dx, foot - 5, 3, shell.limb);
      drawShoe(CX + at - 1 + dx, foot);
    });
  }
  drawBody(bx, by, p.lean, shell, labelColors(hue), Math.floor(t / 2) % 170);
  drawFace(bx, by, p);
  place();
  if (p.front) {
    drawLimb(bx + BODY_W - 1, by + 8, CX + p.front[0], by + p.front[1] + 1, 2, shell.limb);
    drawGlove(CX + p.front[0], by + p.front[1]);
  }

  x = Math.round(x);
  y = Math.round(y);
  ctx.save();
  if (dir < 0) {
    ctx.translate(x * 2 + 1, 0);
    ctx.scale(-1, 1);
  }
  if (pose !== "badge" && pose !== "sit") {
    ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
    ctx.fillRect(x - 8, y, 17, 1);
  }
  if (pose === "run") drawDust(ctx, x, y, t);
  grid.forEach((c, k) => {
    if (!c) return;
    ctx.fillStyle = c;
    ctx.fillRect(x - CX + (k % W), y - 1 - FEET + Math.floor(k / W), 1, 1);
  });
  if (gold && pose !== "badge") drawSparkles(ctx, x, y, t);
  ctx.restore();
}
