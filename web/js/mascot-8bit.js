/* The mascot of the 8-bit theme: a little prism with a scarf, boots and mittens. It is drawn in
   the 4 roles of art-8bit.js, part by part, and a line of background goes around the whole figure
   so that it never gets lost in the scenery. */
import { Board, CLEAR } from "./art-8bit.js";

const W = 60;
const H = 46;
const CX = 29;
const FEET = 41;
const WIDE = 18;
const TALL = 26;

/** Puts one part on top of the others, with a line of ink around it. */
function place(board, part, line = 3) {
  const { w, px } = part;
  for (let k = 0; k < px.length; k++) {
    if (px[k] !== CLEAR) board.px[k] = px[k];
    else if (px[k - 1] < CLEAR || px[k + 1] < CLEAR || px[k - w] < CLEAR || px[k + w] < CLEAR) board.px[k] = line;
  }
}
const newPart = (draw) => {
  const part = new Board(W, H);
  draw(part);
  return part;
};

// ==================== POSES ====================
// Where a foot is in each moment of a stride: how far in front, how high
const STRIDE = [[5, 1], [3, 0], [-1, 0], [-5, 0], [-5, 3], [1, 4]];
const REST = { feet: [[0, 0], [0, 0]], back: [-13, 17], front: [10, 17], up: 0, eyes: "open", mouth: "smile", look: 0, wind: 0.15 };

function poseOf(pose, t) {
  const blink = t % 38 > 35;
  if (pose === "run") {
    const f = Math.floor(t) % 6;
    const swing = Math.round(Math.cos((f / 6) * Math.PI * 2) * 3);
    return { ...REST, feet: [STRIDE[f], STRIDE[(f + 3) % 6]], back: [-13 - swing, 15], front: [10 + swing, 15], up: f % 3 === 2 ? 2 : 1, look: 1, mouth: "open", wind: 1 };
  }
  if (pose === "jump") return { ...REST, feet: [[-3, 1], [3, 3]], back: [-14, 16], front: [11, 4], look: 1, mouth: "open", wind: 0.8 };
  if (pose === "cheer") {
    const beat = Math.floor(t / 2) % 2;
    return { ...REST, feet: [[-1, 0], [1, beat * 2]], back: [-14, 6 - beat * 2], front: [11, 4 + beat * 2], up: beat, eyes: "happy", mouth: "open", wind: 0.6 };
  }
  if (pose === "play") {
    const press = Math.floor(t / 3) % 2;
    return { ...REST, back: null, front: null, hands: [[-7, 19 - press], [7, 18 + press]], look: 0, down: 1, eyes: blink ? "shut" : "open", mouth: t % 60 > 44 ? "wow" : t % 60 > 24 ? "open" : "flat" };
  }
  if (pose === "water") return { ...REST, back: [-13, 16], front: [11, 15], look: 1, mouth: "smile", eyes: blink ? "shut" : "open" };
  if (pose === "sleep") return { ...REST, feet: [[-2, 0], [2, 0]], back: [-12, 18], front: [9, 18], up: -3 + (Math.floor(t / 9) % 2), eyes: "shut", mouth: "small" };

  // Standing: breathes, looks around and now and then waves
  const at = t % 320;
  const still = { ...REST, up: -(Math.floor(t / 7) % 2), eyes: blink ? "shut" : "open" };
  if (at > 70 && at < 92) still.look = 1;
  if (at > 100 && at < 122) still.look = -1;
  if (at > 200 && at < 236) return { ...still, up: 0, front: [11 + (Math.floor(t / 3) % 2) * 2, 5], eyes: "happy", mouth: "open" };
  return still;
}

// ==================== PARTS ====================
const POCKET = ["22222222222", "20000000002", "20333333302", "20300000302", "20300000302", "20333333302", "22222222222"];
const CAN = ["...333.....", "..3...3....", "2222222....", "2222222..33", "2222222333.", "22222223...", "2222222...."];

function drawBoot(s, x, y) {
  place(s, newPart((p) => {
    p.rect(x, y - 4, 4, 2, 2);
    p.rect(x, y - 2, 6, 2, 2);
    p.p(x + 4, y - 2, 0);
  }));
}

function drawMitten(s, x, y) {
  place(s, newPart((p) => p.rect(x, y, 3, 3, 0)));
}
function drawArm(s, from, [x, y]) {
  const [x0, y0] = from;
  const n = Math.max(Math.abs(x - x0), Math.abs(y - y0), 1);
  place(s, newPart((p) => {
    for (let i = 0; i <= n; i++) p.rect(Math.round(x0 + ((x + 1 - x0) * i) / n), Math.round(y0 + ((y + 1 - y0) * i) / n), 2, 2, 1);
  }));
  drawMitten(s, x, y);
}

/** One end of the scarf, waving behind. wind: 0 hangs, 1 flies. */
function drawTail(s, x, y, long, t, wind, beat) {
  place(s, newPart((p) => {
    for (let i = 0; i < long; i++) {
      const wave = Math.sin(t * 0.8 - i * 0.55 + beat) * i * 0.2 * (0.35 + wind);
      const top = Math.round(y + wave + (1 - wind) * i * 0.8);
      p.rect(x - Math.round(i * (0.55 + wind * 0.45)), top, 1, 3, i === long - 3 || i === long - 5 ? 0 : 3);
    }
  }));
}

// The body is a prism seen from its left corner: a narrow side in the shade and a wide front with the face
const EDGE = 5; // column of the edge, the line of light of the monolith
const slant = (i) => (i < EDGE ? Math.floor((EDGE - i) / 2) : Math.floor((i - EDGE) / 3)); // how much higher than the edge
const roofOf = (i) => (i < 12 ? 2 - Math.floor(i / 5) : Math.floor((i - 12) / 3)); // the two far sides of the top
const EAVE = 6;

function drawBody(s, x, y) {
  for (let i = 0; i < WIDE; i++) {
    const eave = EAVE - slant(i);
    const base = TALL - 1 - slant(i);
    const roof = Math.min(eave, roofOf(i));
    for (let j = roof; j <= base; j++) {
      const line = j === roof || j === eave || j === base || i === 0 || i === WIDE - 1 || (i === EDGE && j > eave);
      s.p(x + i, y + j, line ? 3 : j < eave ? 2 : i < EDGE ? 1.5 : 1);
    }
  }
}

function drawScarf(s, x, y) {
  for (let i = -1; i <= WIDE; i++) {
    const top = y - (i < EDGE ? Math.floor((EDGE - i) / 3) : Math.floor((i - EDGE) / 5));
    s.rect(x + i, top, 1, 4, 3);
    s.p(x + i, top - 1, 0); // a light rim, so that it stands out from the body
    s.p(x + i, top + 4, 0);
  }
  place(s, newPart((p) => p.rect(x + 1, y - 1, 3, 4, 3)), 0); // the knot
}

const EYES = {
  open: ["33", "33", "33", "33"],
  happy: [".3.", "3.3"],
  shut: ["333"],
};
const MOUTHS = {
  smile: ["3..3", ".33."],
  open: ["3333", ".33."],
  wow: [".33.", ".33."],
  flat: ["....", ".333"],
  small: [".33.", ".33."],
};

function drawLook(s, x, y, { eyes, mouth, look, down = 0 }) {
  const top = y + 7 + down;
  const lower = eyes === "happy" ? 1 : eyes === "shut" ? 2 : 0;
  for (const at of [7, 13]) s.art(EYES[eyes], x + at + look, top + lower);
  s.art(MOUTHS[mouth], x + 9 + look, top + 5 - down);
}

/** The medal of a finished game, hanging from the scarf */
function drawMedal(s, x, y) {
  s.rect(x + 2, y - 2, 1, 2, 0);
  place(s, newPart((p) => p.art([".333.", "33033", "30003", "33033", ".333."], x, y)), 0);
}

/** A night cap whose tip falls to the side */
function drawCap(s, x, y, t) {
  const sway = Math.floor(t / 9) % 2;
  place(s, newPart((p) => {
    for (let i = 0; i < WIDE; i++) {
      const top = Math.round(y - 6 + (i < 12 ? (12 - i) * 0.75 : (i - 12) * 0.5));
      for (let j = top; j < y + EAVE - slant(i); j++) p.p(x + i, j, (i + j * 2 + 40) % 9 < 3 ? 1 : 2);
    }
    p.rect(x + 14, y - 5, 5, 3, 2);
    p.rect(x + 18, y - 4 + sway, 3, 5, 2);
  }));
  place(s, newPart((p) => p.rect(x + 18, y + 2 + sway, 4, 3, 0)));
  place(s, newPart((p) => {
    for (let i = -1; i <= WIDE; i++) p.rect(x + i, y + EAVE - slant(i) - 1, 1, 2, 0);
  }));
}

// ==================== THE WHOLE MASCOT ====================
/** x, y: the feet, at the middle. pose: idle, run, jump, cheer, play, water, sleep.
    medal: the game in question is finished. */
export function drawHero(b, x, y, t, pose = "idle", flip = false, medal = false) {
  const p = poseOf(pose, t);
  const s = new Board(W, H);
  const x0 = CX - WIDE / 2;
  const y0 = FEET - 28 - p.up;
  drawTail(s, x0, y0 + 17, 7, t, p.wind * 0.6, 2);
  drawTail(s, x0, y0 + 15, 12, t, p.wind, 0);
  if (p.back) drawArm(s, [x0 + 1, y0 + 18], [CX + p.back[0], y0 + p.back[1]]);
  drawBoot(s, CX + 1 + p.feet[1][0], FEET - p.feet[1][1]);
  drawBoot(s, CX - 7 + p.feet[0][0], FEET - p.feet[0][1]);
  drawBody(s, x0, y0);
  drawLook(s, x0, y0, p);
  drawScarf(s, x0, y0 + 16);
  if (medal && pose !== "play") drawMedal(s, CX - 1, y0 + 21);
  if (p.front) drawArm(s, [x0 + WIDE - 2, y0 + 17], [CX + p.front[0], y0 + p.front[1]]);
  if (pose === "play") {
    place(s, newPart((q) => q.art(POCKET, CX - 4, y0 + 18)));
    if (t % 8 < 4) s.rect(CX + (t % 3), y0 + 21 + (t % 2), 2, 1, 3);
    for (const [hx, hy] of p.hands) drawMitten(s, CX + hx, y0 + hy);
  } else if (pose === "water") {
    place(s, newPart((q) => q.art(CAN, CX + 13, y0 + 12)));
  } else if (pose === "sleep") drawCap(s, x0, y0, t);

  // A line of background around everything
  const whole = new Board(W, H);
  place(whole, s, 0);
  if (pose === "water") for (let i = 0; i < 5; i++) whole.rect(CX + 26 + (i % 2) * 2, y0 + 15 + ((t * 2 + i * 3) % 13), 1, 2, i % 2 ? 2 : 3);
  if (pose === "sleep") {
    for (const [from, big] of [[0, true], [8, false]]) {
      const z = Math.floor((t + from) / 2) % 16;
      if (z < 12) whole.art(big ? ["3333", "..3.", ".3..", "3333"] : ["333", ".3.", "333"], CX + 15 + Math.floor(z / 3), y0 - Math.floor(z / 1.5));
    }
  }
  if (pose === "run") for (let i = 0; i < 2; i++) {
    const age = (Math.floor(t) + i * 3) % 6;
    whole.rect(CX - 12 - age * 2, FEET - 1 - Math.floor(age / 2), age < 3 ? 2 : 1, age < 3 ? 2 : 1, 2);
  }
  if (flip) for (let j = 0; j < H; j++) whole.px.subarray(j * W, (j + 1) * W).reverse();
  b.blit(whole, Math.round(x) - (flip ? W - 1 - CX : CX), Math.round(y) - 1 - FEET);
}

/** The face beside the text. mood: calm, talk, happy, wow, sleep, busy. */
export function drawFace(t, mood = "calm", talking = false) {
  const b = new Board(22, 22, 1);
  const side = 4;
  b.rect(0, 0, side, 22, 2);
  for (let i = 0; i < 22; i++) {
    const eave = i <= side ? 4 - Math.floor((side - i) / 2) : 4 - Math.floor((i - side) / 5);
    b.rect(i, 0, 1, eave, 2);
    b.p(i, eave, 3);
    b.rect(i, eave + 15, 1, 8, 3); // the scarf
    b.p(i, eave + 14, 0);
  }
  b.rect(side, 4, 1, 14, 3);
  const blink = t % 38 > 35;
  const glance = mood === "busy" ? (Math.floor(t / 4) % 3) - 1 : 0;
  const nod = mood === "sleep" ? Math.floor(t / 9) % 2 : 0;
  for (const x of [7, 15]) {
    if (mood === "sleep" || (blink && mood !== "happy")) b.art(["3..3", ".33."], x, 9 + nod);
    else if (mood === "happy") b.art([".33.", "3333", "3..3"], x, 7);
    else if (mood === "wow") b.art([".33.", "3333", "3003", "3003", "3333", ".33."], x, 5);
    else b.art(["3333", "3003", "3033", "3333", "3333"], x + glance, 6);
  }
  if (mood !== "wow") b.rect(6, 12, 2, 1, 2), b.rect(18, 12, 2, 1, 2); // cheeks
  const mouth = talking && t % 4 < 2;
  if (mouth || mood === "wow") b.art([".3333.", "300003", ".3333."], 10, 13);
  else if (mood === "happy") b.art(["333333", "300003", ".3333."], 10, 12);
  else if (mood === "sleep") b.rect(12, 14 + nod, 2, 2, 3);
  else b.art(["3....3", ".3333."], 10, 13);
  return b;
}
