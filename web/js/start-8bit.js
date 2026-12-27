/* 8-bit theme, the start screen: the little logo that drops when the console is turned on, then the
   night where the mascot reaches the monolith. boot.js decides when it is shown and which key
   leaves it; this file only draws. */
import { state } from "./state.js";
import { Board, drawPrism, drawTitle, palette, readPalette, showBoard, titleWidth } from "./art-8bit.js";
import { drawHero } from "./mascot-8bit.js";
import { blocks8, calm8, levelOf, sfx8, wait8, ZOOM8 } from "./stage-8bit.js";

const STEP_MS = 50;
const LOGO_AT = 8; // steps with the screen still empty
const LANDS_AT = 40;
const SCENE_AT = 64;
const WALK = 46; // steps walked before stopping by the monolith

const intro = document.getElementById("boot-intro");
const root = document.createElement("div");
root.className = "start8";
root.innerHTML = `<canvas></canvas><p class="start8-press">Aperte qualquer tecla</p><p class="start8-data"></p>`;
const canvas = root.firstChild;
let timer = 0;
let step = 0;
let leaving = -1; // steps since the key was pressed
let layers = null;

function paintLayers(w, h) {
  const ground = Math.round(h * 0.78);
  const scale = Math.max(2, Math.min(5, Math.floor((w - 24) / titleWidth(1)), Math.floor(h / 30)));
  const titleY = Math.round(h * 0.11);
  const tall = Math.min(Math.round(h * 0.44), ground - titleY - 7 * scale - 10);
  const sky = new Board(w, h, 0);
  for (let y = 0; y < ground; y++) for (let x = 0; x < w; x++) sky.p(x, y, 1.1 * (y / ground) ** 2.4 + 0.001);
  for (let i = 0; i < w / 6; i++) sky.p((i * 97.3) % w, (i * 53.7) % (ground * 0.75), i % 4 ? 2 : 3);
  sky.oval(w * 0.17, h * 0.42, 15, 15, (x, y, d) => (d > 0.94 ? 3 : Math.hypot(x - 5, y + 4) < 3.5 || Math.hypot(x + 6, y - 5) < 2.6 ? 1 : 2.5));
  const far = new Board(w + 24, h);
  far.land((x) => ground - 9 - Math.sin(x / 31) * 6 - Math.sin(x / 12 + 1) * 3, (x, y, d) => (d < 1 ? 2 : 0.9), 2, ground);
  const near = new Board(w + 100, h);
  near.rect(0, ground, near.w, h - ground, 0);
  near.rect(0, ground, near.w, 1, 3);
  for (let i = 0; i < near.w / 7; i++) near.art(["3.3", ".3."], (i * 61.7) % near.w, ground + 3 + ((i * 29) % 9));
  for (let i = 0; i < near.w / 11; i++) near.rect((i * 83.1) % near.w, ground + 2 + ((i * 17) % 11), 4, 1, 1);
  return { w, h, ground, scale, titleY, tall, sky, far, near, stoneX: Math.round(w * 0.6) };
}

function paint() {
  const w = Math.ceil(root.clientWidth / ZOOM8);
  const h = Math.ceil(root.clientHeight / ZOOM8);
  if (w < 20 || h < 20) return;
  if (layers?.w !== w || layers.h !== h) layers = paintLayers(w, h);
  const { ground, scale, titleY, tall, sky, far, near, stoneX } = layers;
  const b = new Board(w, h, 0);
  canvas.style.width = `${w * ZOOM8}px`;
  const at = step - SCENE_AT;
  root.classList.toggle("is-ready", at > 14);
  if (at < 0) {
    if (step >= LOGO_AT) {
      const small = Math.max(1, Math.min(2, scale - 1));
      const rest = h / 2 - 7;
      const y = -14 + (rest + 14) * Math.min(1, (step - LOGO_AT) / (LANDS_AT - LOGO_AT));
      drawTitle(b, Math.round((w - titleWidth(small)) / 2), Math.round(y), small, { plain: true });
    }
    return showBoard(canvas, b, step > SCENE_AT - 9 ? Math.min(3, Math.floor((step - SCENE_AT + 9) / 3) + 1) : 0);
  }
  const still = calm8.matches;
  const left = still ? 0 : Math.max(0, WALK - at) * 2; // how far the land still has to come
  b.blit(sky);
  if (!still && at % 170 > 150) {
    const k = (at % 170) - 150;
    b.line(w * 0.82 - k * 5, 6 + k * 2, w * 0.82 - k * 5 + 9, 6 + k * 2 - 4, 3);
  }
  b.blit(far, -Math.round((WALK * 2 - left) / 6));
  b.blit(near, left - 92);
  // The monolith and the light it throws on the ground
  const x = stoneX + left;
  const wide = Math.round(tall * 0.42);
  const mid = x + wide / 2;
  const glow = still ? 0.5 : Math.sin(at / 9) * 0.5 + 0.5;
  for (let y = 0; y < 13; y++) for (let i = -8 - y * 3; i <= 8 + y * 3; i++) b.p(mid + i, ground + y + 1, 2.3 - y / 7 - (Math.abs(i) / (8 + y * 3)) * 1.2 + glow * 0.4);
  for (let y = ground - tall - 4; y < ground; y++) {
    for (let i = -wide; i <= wide; i++) {
      const d = Math.hypot(i / wide, (y - ground + tall / 2) / (tall * 0.75));
      const halo = (1 - d) * (2.2 + glow * 0.6);
      if (halo > 0.4) b.p(mid + i, y, Math.max(halo, b.px[y * w + Math.round(mid + i)] || 0));
    }
  }
  const opening = leaving > 15 ? (leaving - 15) * 5 : 0;
  drawPrism(b, x, ground - tall + 3, wide, tall, { seamW: Math.min(wide - 4, 3 + opening), left: 1, right: 0, top: 2 });
  // The mascot
  const stand = Math.round(w * 0.3);
  const reach = Math.round(mid - 1);
  const run = leaving < 0 ? stand : Math.min(reach, stand + ((reach - stand) / 15) * leaving);
  if (leaving < 16) {
    const pose = leaving >= 0 || left > 0 ? "run" : at > 520 ? "sleep" : "idle";
    drawHero(b, run, ground + 6, still ? 12 : step >> 1, pose);
  }
  const drop = still ? 0 : Math.max(0, 12 - at) ** 2 / 3;
  drawTitle(b, Math.round((w - titleWidth(scale)) / 2), Math.round(titleY - drop), scale, { shine: still ? -99 : ((at * 7) % (w * 3)) - 20 });
  let fade = still ? 0 : Math.max(0, 3 - Math.floor(at / 3));
  if (leaving > 19) {
    // The light takes the screen, then everything goes dark
    const k = (leaving - 19) / 4;
    b.oval(mid, ground - tall / 2, Math.min(w * 1.3, w * k), Math.min(h * 1.6, h * k), 3);
    if (leaving > 24) fade = Math.min(3, leaving - 24);
  }
  showBoard(canvas, b, fade);
}

function dataLine() {
  const games = state.library?.games;
  if (!games) return;
  const medals = games.filter((g) => g.completed).length;
  const total = games.reduce((n, g) => n + (g.playtimeSeconds || 0), 0);
  const many = (n, one, more) => `${n} ${n === 1 ? one : more}`;
  root.lastChild.textContent = `${many(games.length, "jogo", "jogos")}, ${many(medals, "medalha", "medalhas")}, jogador nível ${levelOf(total).level}`;
}

function tick() {
  step++;
  if (leaving >= 0) leaving++;
  if (step === LANDS_AT) sfx8("power");
  if (step % 10 === 0) dataLine();
  paint();
}

/** idle: it came back by itself, so there is no logo and no sound. */
function start(idle) {
  readPalette();
  layers = null;
  leaving = -1;
  step = idle || calm8.matches ? SCENE_AT : 0;
  if (calm8.matches) step += 30;
  root.lastChild.textContent = "";
  dataLine();
  intro.append(root);
  document.documentElement.dataset.start8 = "";
  clearInterval(timer);
  timer = setInterval(calm8.matches ? dataLine : tick, STEP_MS);
  paint();
}

/** The mascot runs into the light, and the app comes up from the dark. done() takes the screen away. */
async function leave(done) {
  sfx8("start");
  const finish = () => {
    clearInterval(timer);
    delete document.documentElement.dataset.start8;
    done();
    root.remove();
  };
  if (calm8.matches) return finish();
  if (step < SCENE_AT) {
    // Still on the logo: go straight in
    step = SCENE_AT - 9;
    await wait8(200);
  } else {
    step = Math.max(step, SCENE_AT + WALK);
    root.classList.add("is-leaving");
    leaving = 0;
    await wait8(STEP_MS * 28);
    root.classList.remove("is-leaving");
  }
  const opened = blocks8(false, 420, 0); // it starts with the screen covered
  finish();
  await opened;
}

window.MonolithBoot?.use("8bit", { start, leave });
