/* Canais theme, shared by its pages: the clock that moves everything, canvas sizes, channel numbers
   and the drawings of the sets. */
import { state } from "./state.js";
import { hashText } from "./scene-16bit.js";
import { shadeTv } from "./scene-canais.js";

export const calmTv = matchMedia("(prefers-reduced-motion: reduce)");
export const nowTv = () => performance.now() / 1000;
export const sfxTv = (kind) => window.MonolithAudio?.play(kind);
export const waitTv = (ms) => new Promise((done) => setTimeout(done, ms));

export function makeTv(tag, className = "", html = "") {
  const el = document.createElement(tag);
  el.className = className;
  if (html) el.innerHTML = html;
  if (tag === "button") el.type = "button";
  return el;
}

// ==================== ICONS ====================
const icon = (d) => `<svg class="ic-c" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
export const iconsTv = {
  tv: icon('<rect x="3" y="7" width="18" height="13" rx="4"/><path d="M8 3l4 4 4-4"/>'),
  star: icon('<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z"/>'),
  sun: icon('<circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M18.7 5.3l-1.4 1.4M6.7 17.3l-1.4 1.4"/>'),
  left: icon('<path d="M15 5l-7 7 7 7"/>'),
  right: icon('<path d="M9 5l7 7-7 7"/>'),
  down: icon('<path d="M5 9l7 7 7-7"/>'),
  guide: icon('<path d="M4 6h16M4 12h16M4 18h10"/>'),
  pad: icon('<path d="M7.5 7h9a5 5 0 0 1 4.9 6l-.7 3.2a2.3 2.3 0 0 1-4 1L15 15H9l-1.7 2.2a2.3 2.3 0 0 1-4-1L2.6 13a5 5 0 0 1 4.9-6zM8.5 9.5v3M7 11h3M16 11h.01"/>'),
  box: icon('<path d="M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8"/>'),
};
export const sealTv =
  '<svg class="seal-c" viewBox="0 0 40 40" aria-hidden="true"><path d="M20 1l4.7 4 6-1.2 2.1 5.8 5.8 2.1L37.4 18 39 20l-1.6 5.5.6 4.8-5.6 2.2-2.3 5.7-6-1.3L20 39l-4.5-3.5-6 1.2-2.1-5.8-5.8-2.1L2.7 22 1 20l1.7-5.5L2 9.7l5.6-2.2L9.9 1.8l6 1.3z" fill="#f0b93a"/><circle cx="20" cy="20" r="13.5" fill="#fff0b8"/><path d="M20 10.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5-5.9-3.1-5.9 3.1 1.2-6.5-4.8-4.6 6.6-.9z" fill="#c4850f"/></svg>';
export const prismTv =
  '<svg viewBox="20 11 24 42" fill="currentColor" aria-hidden="true"><path d="M21 19l9.6 5.5v26L21 45zM43 19l-9.6 5.5v26L43 45zM32 12.6L43 19l-9.6 5.5h-2.8L21 19z"/></svg>';

// ==================== CANVAS ====================
/** Matches the canvas to its size on screen, at most `cap` pixels wide. */
export function fitTv(canvas, cap = 1400) {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  const k = Math.min(Math.min(1.5, devicePixelRatio || 1), cap / Math.max(1, w));
  const W = Math.max(2, Math.round(w * k));
  const H = Math.max(2, Math.round(h * k));
  if (canvas.width !== W || canvas.height !== H) {
    canvas.width = W;
    canvas.height = H;
  }
  return canvas.getContext("2d");
}

/** Each game starts its scenery at another point, always the same one. */
export const phaseTv = (g) => 3 + (hashText(g.id) % 90) * 7;

// ==================== THE CLOCK ====================
const painters = new Map(); // name -> paint(t, dt)
let frameId = 0;
let lastFrame = 0;

function onFrame() {
  frameId = requestAnimationFrame(onFrame);
  const t = nowTv();
  const dt = Math.min(0.05, t - lastFrame);
  // Behind an open game nothing moves: the machine is the emulator's
  if (state.runningGameIds.size && !document.hasFocus()) return;
  lastFrame = t;
  const behind = window.MonolithBoot?.covers() && painters.has("start");
  for (const [name, paint] of [...painters]) if (!behind || name === "start") paint(t, dt);
}

/** Without a function it stops painting that name. */
export function paintingTv(name, paint) {
  if (paint) painters.set(name, paint);
  else painters.delete(name);
  if (painters.size && !frameId) frameId = requestAnimationFrame(onFrame);
  if (!painters.size && frameId) {
    cancelAnimationFrame(frameId);
    frameId = 0;
  }
}

// ==================== CHANNELS ====================
let numbered = null; // the library the numbers were made for
let line = [];
let numbers = new Map();

/** Every game in the order of its channel number: console by console, by title in each one. */
export function lineupTv() {
  const lib = state.library;
  if (numbered !== lib) {
    numbered = lib;
    const order = new Map((lib?.consoles || []).map((c, i) => [c.id, i]));
    line = [...(lib?.games || [])].sort((a, b) => (order.get(a.consoleId) ?? 99) - (order.get(b.consoleId) ?? 99) || a.title.localeCompare(b.title, "pt-BR", { numeric: true }));
    numbers = new Map(line.map((g, i) => [g.id, i + 1]));
  }
  return line;
}

export function channelTv(g) {
  lineupTv();
  return String(numbers.get(g.id) || 0).padStart(2, "0");
}

export const lightOfTv = (g) => g.gradient?.[0] || g.accent || "#8fb7c4";

export function timeTv(sec, none = "Ainda não jogado") {
  const m = Math.round((sec || 0) / 60);
  if (!sec || sec <= 0) return none;
  if (m < 1) return "menos de 1 min";
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}`;
}

// ==================== THE SETS OF THE HALL ====================
const softened = new Map();
/** The color of the console, in the pastel tone of painted plastic. */
function plasticOf(hex) {
  if (!softened.has(hex)) {
    const ok = /^#[0-9a-f]{6}$/i.test(hex || "");
    const n = parseInt((ok ? hex : "#8fa3ad").slice(1), 16);
    const rgb = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(v + (196 - v) * 0.42));
    softened.set(hex, `#${rgb.map((v) => v.toString(16).padStart(2, "0")).join("")}`);
  }
  return softened.get(hex);
}

/** One of four models, by the game. screen: [left, top, width, height] in percent. */
export function cabinetTv(g) {
  const paint = plasticOf(g.accent);
  const c = g.completed ? "url(#gold-c)" : paint;
  const d = g.completed ? "#a96f0c" : shadeTv(paint, -0.32);
  const l = g.completed ? "#fff0b8" : shadeTv(paint, 0.5);
  const knob = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${l}" stroke="${d}" stroke-width="1.5"/><path d="M${x} ${y - r + 1.5}v${r - 1}" stroke="${d}" stroke-width="2" stroke-linecap="round"/>`;
  const slots = (x, y, w, n) => Array.from({ length: n }, (_, i) => `<path d="M${x} ${y + i * 5}h${w}" stroke="${d}" stroke-width="2" stroke-linecap="round" opacity=".7"/>`).join("");
  const [screen, art] = [
    [[12, 33, 60, 56], `<path d="M84 24L58 4M100 24l22-22" stroke="#7d8b95" stroke-width="3" stroke-linecap="round"/><circle cx="58" cy="4" r="3.5" fill="${d}"/><circle cx="122" cy="2" r="3.5" fill="${d}"/><path d="M40 150l-6 14M150 150l6 14" stroke="${d}" stroke-width="8" stroke-linecap="round"/><rect class="body-c" x="10" y="24" width="180" height="131" rx="24" fill="${c}"/>${knob(163, 62, 10)}${knob(163, 92, 10)}${slots(152, 114, 22, 5)}`],
    [[16, 24, 68, 60], `<path d="M50 160h12M138 160h12" stroke="${d}" stroke-width="9" stroke-linecap="round"/><rect class="body-c" x="16" y="14" width="168" height="144" rx="20" fill="${c}"/>${slots(40, 138, 60, 3)}${knob(128, 143, 7)}${knob(150, 143, 7)}`],
    [[15, 34, 70, 54], `<path d="M62 30V20q0-9 9-9h58q9 0 9 9v10" fill="none" stroke="${d}" stroke-width="7"/><path d="M44 162h112" stroke="${d}" stroke-width="7" stroke-linecap="round"/><rect class="body-c" x="12" y="28" width="176" height="130" rx="36" fill="${c}"/><circle cx="100" cy="150" r="3" fill="${d}"/>`],
    [[21, 30, 58, 58], `<path d="M100 26V4" stroke="#7d8b95" stroke-width="3" stroke-linecap="round"/><circle cx="100" cy="4" r="4.5" fill="none" stroke="#7d8b95" stroke-width="3"/><path d="M60 156l-10 8M140 156l10 8" stroke="${d}" stroke-width="8" stroke-linecap="round"/><path class="body-c" d="M36 24h128q24 0 26 30l-3 74q-3 28-28 28H41q-25 0-28-28l-3-74q2-30 26-30z" fill="${c}"/>${slots(20, 66, 13, 9)}${slots(167, 66, 13, 9)}`],
  ][hashText(`${g.id}tv`) % 4];
  return { screen, svg: `<svg class="cab-c" viewBox="0 0 200 178.6" aria-hidden="true"><g transform="translate(0 11)">${art}</g></svg>` };
}

/** Shapes used by the CSS and the cabinets: the bulging glass and the gold. */
export const defsTv = makeTv(
  "div",
  "defs-c",
  '<svg width="0" height="0" aria-hidden="true"><defs><clipPath id="crt-c" clipPathUnits="objectBoundingBox"><path d="M.5 0C.74 0 .9.004.95.03C.988.055.991.15.995.27C1.002.42 1.002.58.995.73C.991.85.988.945.95.97C.9.996.74 1 .5 1C.26 1 .1.996.05.97C.012.945.009.85.005.73C-.002.58-.002.42.005.27C.009.15.012.055.05.03C.1.004.26 0 .5 0Z"/></clipPath><linearGradient id="gold-c" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff0b8"/><stop offset=".4" stop-color="#f0b93a"/><stop offset=".55" stop-color="#ffe48f"/><stop offset="1" stop-color="#b97b12"/></linearGradient></defs></svg>'
);
