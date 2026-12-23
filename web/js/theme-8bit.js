/* Monolith "Portátil 8-bit" theme: 4-tone covers, medals, the RPG text box and screen effects.
   The look lives in css/08-theme-8bit.css. This module only acts while that theme is on:
   it watches the main canvas, draws every cover into a small <canvas> and describes the
   chosen item in the text box. The chosen item is the only thing on screen with real colors. */
import { state, els, nav } from "./state.js";
import { formatHoursDetailed, formatIsoDateBr, formatRelativeTime, getCoverUrl, getGameById, getRecentGames } from "./api.js";

const THEME = "8bit";
const root = document.documentElement;
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const COVER_RES = { sm: 64, md: 80, lg: 100 }; // longest side of a card cover, in theme pixels
const FULL = 16; // color level: 0 = only tones, 16 = every pixel in color

const isOn = () => root.dataset.theme === THEME;
const allColored = () => document.body.dataset.pixelCovers === "color";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const sound = (kind) => window.MonolithAudio?.play(kind);

// ==================== TONES ====================
let tones = []; // [r, g, b] from darkest to lightest
let lightScreen = false; // the background is the lightest tone
let fade = 0; // 0 = normal, 3 = everything has the background color

function readTones() {
  const css = getComputedStyle(root);
  const roles = [0, 1, 2, 3].map((i) => {
    const hex = css.getPropertyValue(`--c${i}`).trim();
    return [1, 3, 5].map((at) => parseInt(hex.substr(at, 2), 16));
  });
  const light = ([r, g, b]) => r * 0.3 + g * 0.59 + b * 0.11;
  lightScreen = light(roles[0]) > light(roles[3]);
  tones = lightScreen ? roles.reverse() : roles;
}

// ==================== PIXEL PICTURES ====================
// A picture is { w, h, tone: 0..3 per pixel (CLEAR = transparent), rgb: RGBA bytes }
const CLEAR = 9;
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const SHARPEN = 1.5; // titles and faces survive the reduction
const DITHER = 0.45;
const pictures = new Map();

function toPixels(img, res) {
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
function toMedal(img) {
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

/** Ring of a medal still to be won, for dark and light screens. */
const EMPTY_MEDALS = [1, 2].map((tone) => {
  const pic = blankPicture(MEDAL.w, MEDAL.h);
  for (let y = 0; y < MEDAL.h; y++) {
    for (let x = 0; x < MEDAL.w; x++) {
      const d = Math.hypot(x - MEDAL.cx, y - MEDAL.cy);
      if (d < 27.6 && d > 25) pic.put(x, y, tone, 0, 0, 0);
    }
  }
  return pic;
});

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
  if (canvas.dataset.kind === "empty") return EMPTY_MEDALS[lightScreen ? 1 : 0];
  return pictures.get(canvas.dataset.key);
}

function draw(canvas) {
  const pic = pictureOf(canvas);
  if (!pic) return;
  const level = fade || canvas.dataset.kind === "empty" ? 0 : allColored() ? FULL : canvas.colorLevel || 0;
  if (canvas.width !== pic.w) canvas.width = pic.w;
  if (canvas.height !== pic.h) canvas.height = pic.h;
  canvas.style.width = `${pic.w * Number(canvas.dataset.zoom || 2)}px`;
  const ctx = canvas.getContext("2d");
  const out = ctx.createImageData(pic.w, pic.h);
  for (let y = 0, i = 0; y < pic.h; y++) {
    for (let x = 0; x < pic.w; x++, i++) {
      const tone = pic.tone[i];
      if (tone === CLEAR) continue;
      const at = i * 4;
      if (BAYER[(y & 3) * 4 + (x & 3)] < level) {
        out.data[at] = pic.rgb[at];
        out.data[at + 1] = pic.rgb[at + 1];
        out.data[at + 2] = pic.rgb[at + 2];
      } else {
        const c = tones[lightScreen ? Math.min(3, tone + fade) : Math.max(0, tone - fade)];
        out.data[at] = c[0];
        out.data[at + 1] = c[1];
        out.data[at + 2] = c[2];
      }
      out.data[at + 3] = 255;
    }
  }
  ctx.putImageData(out, 0, 0);
}

const allCanvases = () => els.mainCanvas.querySelectorAll("canvas.px8");
function redrawVisible() {
  allCanvases().forEach((c) => {
    const r = c.getBoundingClientRect();
    if (r.bottom > 0 && r.top < innerHeight) draw(c);
  });
}

/** Dissolves a picture into its real colors, or back to the tones. */
async function tint(canvas, on, instant = false) {
  const me = (canvas.tintRun = (canvas.tintRun || 0) + 1);
  const target = on ? FULL : 0;
  if (instant || calm.matches || allColored()) {
    canvas.colorLevel = target;
    draw(canvas);
    return;
  }
  while ((canvas.colorLevel || 0) !== target) {
    canvas.colorLevel = (canvas.colorLevel || 0) + (on ? 4 : -4);
    if (!fade) draw(canvas);
    await wait(45);
    if (canvas.tintRun !== me) return;
  }
}

// ==================== COVERS ON THE PAGE ====================
const HOLDERS = [
  [".hero-poster", () => 96],
  [".gp-cover-frame", () => 152],
  [".mgr-game-cover", () => 64],
  [".hof-poster", () => 0], // 0 = medal
  [".card-cover-wrap", () => COVER_RES[root.dataset.cardSize] || COVER_RES.md],
];

function newCanvas(kind, zoom) {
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
  draw(badge);
}

function paintCovers() {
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
      const show = () => {
        if (!pictures.has(key)) {
          try {
            pictures.set(key, res ? toPixels(img, res) : toMedal(img));
          } catch (_) {
            return; // the plain title stays in place of the cover
          }
        }
        draw(canvas);
        holder.classList.add("has-px8");
        if (res) addBadge(holder, game);
      };
      if (pictures.has(key) || (img.complete && img.naturalWidth > 0)) show();
      else img.addEventListener("load", show, { once: true });
    });
  }
}

// ==================== FRAME, TEXT BOX AND BARS ====================
const frame = document.createElement("div");
frame.className = "frame8";
frame.setAttribute("aria-hidden", "true");
frame.innerHTML = `<i class="led8"></i><span class="battery8">Bateria</span>
  <span class="keys8"><span><b>Setas</b> Mover</span><span><b>Enter</b> Escolher</span><span><b>Esc</b> Voltar</span></span><i class="speaker8"></i>`;
const box = document.createElement("div");
box.className = "say8";
box.setAttribute("aria-hidden", "true"); // repeats what the items already say
box.innerHTML = "<p></p><p></p>";
const [line1, line2] = box.children;
const bars = document.createElement("div");
bars.className = "bars8 hidden";
bars.setAttribute("aria-hidden", "true");
bars.innerHTML = `${"<i></i>".repeat(14)}<p></p>`;

let typing = 0;
async function say(first, second = "") {
  const me = ++typing;
  const a = [...first];
  const b = [...second];
  if (!calm.matches) {
    for (let i = 0; i <= a.length + b.length; i += 3) {
      line1.textContent = a.slice(0, i).join("");
      line2.textContent = b.slice(0, Math.max(0, i - a.length)).join("");
      await wait(16);
      if (typing !== me) return;
    }
  }
  line1.textContent = first;
  line2.textContent = second;
}

const HINTS = {
  "tab:library": ["Biblioteca", "Continue de onde parou ou escolha outro jogo"],
  "tab:emulators": ["Emuladores", "Abra e configure cada emulador"],
  "tab:stats": ["Estatísticas", "Seu tempo de jogo, dia a dia"],
  "tab:manage": ["Gerenciar", "Adicione ou remova jogos e consoles"],
  "appearance-btn": ["Aparência", "Tema, cor, tamanho dos cards e sons"],
  "rescan-btn": ["Atualizar", "Procura jogos novos e capas que faltam"],
  "sidebar-home-btn": ["Início", "Continue de onde parou ou escolha outro jogo"],
  "sidebar-lists-btn": ["Minhas listas", "Suas coleções de jogos"],
  "sidebar-hof-btn": ["Hall da Fama", "Uma medalha para cada jogo que você zerou"],
  "gp-lists-btn": ["Listas", "Guarda este jogo em uma lista"],
};

function describeGame(g) {
  const played = g.playtimeSeconds >= 60 ? `${formatHoursDetailed(g.playtimeSeconds)} jogados` : g.lastPlayed ? "" : "ainda não jogado";
  const isRunning = g.isRunning || state.runningGameIds.has(g.id);
  const parts = [
    g.consoleName,
    played,
    isRunning ? "jogando agora" : g.lastPlayed ? formatRelativeTime(g.lastPlayed).toLowerCase() : "",
    g.completed ? "zerado" : "",
    g.needsEmulator ? "falta o emulador" : "",
  ];
  return [g.releaseYear ? `${g.title} (${g.releaseYear})` : g.title, parts.filter(Boolean).join(", ")];
}

function describe(el) {
  const hint = HINTS[el.dataset.tab ? `tab:${el.dataset.tab}` : el.id];
  if (hint) return hint;
  const game = getGameById(
    el.dataset.openGame || el.dataset.sidebarGame || el.querySelector("[data-open-game]")?.dataset.openGame
  );
  if (el.matches(".hof-card, .empty8")) {
    if (!game?.completed) return [game?.title || "", "Zere este jogo para ganhar a medalha"];
    const when = game.completedAt ? `Zerado em ${formatIsoDateBr(game.completedAt)}` : "Zerado";
    const time = game.playtimeSeconds >= 60 ? `, com ${formatHoursDetailed(game.playtimeSeconds)} de jogo` : "";
    return [game.title, `${when}${time}.${game.verdict ? ` “${game.verdict}”` : ""}`];
  }
  if (el.matches(".session-diary-row")) {
    const text = (s) => el.querySelector(s)?.textContent.replace(/\s+/g, " ").trim() || "";
    return [text(".session-title"), `${text(".session-sub")} • ${text(".top-game-hours")}`];
  }
  if (game && !el.matches("button:not([data-sidebar-game])")) return describeGame(game);
  if (el.matches("#gp-play-btn, [data-hero-play]")) {
    const g = getGameById(el.dataset.heroPlay || state.selectedGameId);
    return [el.classList.contains("running") ? "Jogando" : "Jogar", g ? `Abre no ${g.emulatorName}` : ""];
  }
  const text = (el.getAttribute("aria-label") || el.innerText || "").replace(/\s+/g, " ").trim();
  const title = el.title || "";
  if (el.matches(".activity-bar-col, .weekday-col") || !text) {
    const cut = title.indexOf(": ");
    return cut > 0 ? [title.slice(0, cut), title.slice(cut + 2)] : [title || text, ""];
  }
  return [text, title === text ? "" : title];
}

function describePage() {
  if (state.mainTab === "emulators") {
    const consoles = state.library?.consoles || [];
    const ready = consoles.filter((c) => !c.needsEmulator).length;
    return ["Emuladores", `${ready} de ${consoles.length} consoles prontos para jogar`];
  }
  if (state.mainTab === "stats") return ["Estatísticas", "Escolha um dia ou um jogo para ver os números"];
  if (state.mainTab === "manage") return ["Gerenciar", "Escolha um console para adicionar jogos ou trocar o emulador"];
  const text = (s) => els.mainCanvas.querySelector(s)?.textContent.replace(/\s+/g, " ").trim() || "";
  return [text(".page-title, .stats-hero h1"), text(".page-subtitle, .stats-hero-sub")];
}

// ==================== SELECTION ====================
const PICKABLE = [
  ".game-card", ".hero-poster", ".mgr-game-tile", ".hof-card", ".empty8", ".top-game-row", ".session-diary-row",
  ".activity-bar-col", ".weekday-col", ".console-stat-row", ".emu-bios", "button", "label", "a", "select",
].join(", ");
let picked = null;
let pickedKey = null; // finds the same item again after the page is rendered anew

const keyOf = (el) => ({
  id: el.id,
  game: el.dataset.openGame || el.dataset.sidebarGame || "",
  cls: el.classList[0],
});

function findAgain(key) {
  if (!key) return null;
  if (key.id) return document.getElementById(key.id);
  if (!key.game || !key.cls) return null;
  return document.querySelector(`.${key.cls}:is([data-open-game="${key.game}"], [data-sidebar-game="${key.game}"])`);
}

/** Covers inside the game page stay colored; everywhere else color follows the selection. */
const tintable = (el) => (el.matches(".game-card, .hero-poster, .mgr-game-tile, .hof-card") ? el.querySelectorAll("canvas.px8") : []);

function pick(el, { quiet = false, instant = false } = {}) {
  if (!el || el === picked) return;
  if (picked) {
    picked.classList.remove("is-picked8");
    tintable(picked).forEach((c) => tint(c, false));
  }
  picked = el;
  pickedKey = keyOf(el);
  el.classList.add("is-picked8");
  tintable(el).forEach((c) => tint(c, true, instant));
  if (!quiet) say(...describe(el));
}

function onPoint(e) {
  if (!isOn() || !bars.classList.contains("hidden") || roulette) return;
  const el = e.target.closest?.(PICKABLE);
  if (el?.closest(".topbar, .app-shell")) pick(el);
}

/** After a page is drawn: keep the selection, or choose the most useful starting item. */
function pickAfterRender(changedView) {
  const stale = picked && !picked.isConnected;
  if (stale) picked = null;
  if (!changedView) {
    if (stale) pick(findAgain(pickedKey), { quiet: true, instant: true });
    return;
  }
  const first = els.mainCanvas.querySelector(".hero-poster, #gp-play-btn, .hof-card, .game-card");
  if (first) pick(first, { quiet: true });
  if (state.libraryView === "game" && state.mainTab === "library") {
    const game = getGameById(state.selectedGameId);
    if (game && !roulette) say(...describeGame(game));
  } else if (first?.matches(".hero-poster, .hof-card")) say(...describe(first));
  else say(...describePage());
}

// ==================== GAME PAGE: COVER AND ACTIONS | SHEET AND TEXTS ====================
function panel(title, ...children) {
  const section = document.createElement("section");
  section.className = "panel8";
  if (title) {
    const h = document.createElement("h2");
    h.className = "panel8-title";
    h.textContent = title;
    section.append(h);
  }
  section.append(...children.filter(Boolean));
  return section;
}

/** Rearranges the rendered page. The nodes are moved, not copied, so every button keeps working. */
function layoutGamePage(game) {
  const page = els.mainCanvas.querySelector(".game-page");
  if (!page || page.querySelector(".sheet8")) return;
  const take = (s) => page.querySelector(s);
  const facts = document.createElement("dl");
  facts.className = "facts8";
  const fact = (label, value) => {
    if (!value) return;
    const row = document.createElement("div");
    const dt = document.createElement("dt");
    const dd = document.createElement("dd");
    dt.textContent = label;
    dd.append(value);
    row.append(dt, dd);
    facts.append(row);
  };
  const sessions = (state.library?.sessions || []).filter((s) => s.gameId === game.id).length;
  fact("Console", game.consoleShortName);
  fact("Ano", game.releaseYear);
  fact("Gênero", (game.genres || [])[0]);
  fact("Tempo", game.playtimeSeconds > 0 ? formatHoursDetailed(game.playtimeSeconds) : "Nenhum");
  fact("Sessões", String(sessions));
  fact("Última vez", game.lastPlayed ? formatRelativeTime(game.lastPlayed) : "Nunca");
  fact("Emulador", game.emulatorName);
  fact("Zerado", game.completed ? formatIsoDateBr(game.completedAt) || "Sim" : "Ainda não");
  fact("Nota", take(".star-rating"));

  const alerts = document.createElement("div");
  alerts.className = "alerts8";
  alerts.append(...page.querySelectorAll(".gp-tag-warn, .gp-tag-live"));

  const left = document.createElement("div");
  left.append(panel("", take(".gp-cover-stage")), panel("Ação", take(".gp-action-bar")));
  const right = document.createElement("div");
  const sheet = panel("Ficha", take(".gp-title-row"), alerts, facts, take(".gp-list-pills"));
  right.append(sheet, ...page.querySelectorAll(".gp-sect"));
  const layout = document.createElement("div");
  layout.className = "sheet8";
  layout.append(left, right);
  page.prepend(layout);
}

// ==================== HALL OF FAME: MEDALS STILL TO BE WON ====================
function addEmptyMedals() {
  const grid = els.mainCanvas.querySelector(".hof-grid");
  if (!grid || grid.querySelector(".empty8")) return;
  for (const g of (state.library?.games || []).filter((x) => !x.completed)) {
    const slot = document.createElement("button");
    slot.type = "button";
    slot.className = "empty8";
    slot.dataset.openGame = g.id;
    slot.setAttribute("aria-label", `Sem medalha: ${g.title}`);
    const ring = newCanvas("empty", 2);
    const mark = document.createElement("span");
    mark.textContent = "?";
    slot.append(ring, mark);
    slot.addEventListener("click", () => nav.openGamePage(g.id));
    grid.append(slot);
    draw(ring);
  }
}

// ==================== SCREEN EFFECTS ====================
function setFade(level) {
  fade = level;
  if (level) root.dataset.fade = level;
  else delete root.dataset.fade;
  if (level) redrawVisible();
  else allCanvases().forEach(draw); // covers below the fold were painted while faded
}

let fadeRun = 0;
/** A new page comes up from the background color, one tone at a time. */
async function fadeIn() {
  const me = ++fadeRun;
  for (const level of [3, 2, 1, 0]) {
    setFade(level);
    if (level) await wait(level === 3 ? 70 : 55);
    if (me !== fadeRun) return;
  }
}

/** Bars close the screen like the start of a battle, while the emulator opens. */
let barsRun = 0;
async function battle(game) {
  if (!isOn() || calm.matches) return;
  const me = ++barsRun;
  const strips = [...bars.querySelectorAll("i")];
  const label = bars.querySelector("p");
  label.textContent = `Abrindo ${game.title}`;
  label.style.visibility = "hidden";
  bars.classList.remove("hidden");
  const slide = (closing) => {
    const moves = strips.map((strip, i) => {
      const away = { transform: `translateX(${i % 2 ? 101 : -101}%)` };
      const frames = closing ? [away, { transform: "none" }] : [{ transform: "none" }, away];
      return strip.animate(frames, { duration: 380, delay: i * 14, easing: "steps(14)", fill: "both" });
    });
    // The animation clock stops while the window is hidden, and the emulator is about to cover it
    const limit = wait(750).then(() => moves.forEach((m) => m.finish()));
    return Promise.race([limit, Promise.all(moves.map((m) => m.finished))]).catch(() => {});
  };
  await slide(true);
  if (me !== barsRun) return;
  label.style.visibility = "visible";
  await wait(850);
  if (me !== barsRun) return;
  label.style.visibility = "hidden";
  await slide(false);
  if (me !== barsRun) return;
  bars.classList.add("hidden");
  if (state.runningGameIds.has(game.id)) say(`Jogando ${game.title}`, "A luz da bateria fica acesa até você fechar o jogo");
}

// ---- "Sortear jogo": covers and names roll until one stops ----
let roulette = null;
function startRoulette(pool, chosen, announce) {
  if (!isOn() || calm.matches || pool.length < 2) return false;
  const picks = [];
  for (let i = 0; i < 9; i++) {
    const options = pool.filter((g) => g.id !== picks[picks.length - 1]?.id && g.id !== chosen.id);
    if (!options.length) break;
    picks.push(options[Math.floor(Math.random() * options.length)]);
  }
  roulette = { chosen, picks, announce, started: false };
  return true;
}

function loadPicture(game, res) {
  const key = `${new URL(getCoverUrl(game), location.href).href}|${res}`;
  if (pictures.has(key)) return key;
  const img = new Image();
  img.addEventListener("load", () => pictures.set(key, toPixels(img, res)), { once: true });
  img.src = getCoverUrl(game);
  return key;
}

async function runRoulette() {
  const r = roulette;
  r.started = true;
  const title = els.mainCanvas.querySelector(".gp-title");
  const canvas = els.mainCanvas.querySelector(".gp-cover-frame canvas.px8:not(.badge8)");
  const chosenKey = canvas?.dataset.key;
  const keys = r.picks.map((g) => loadPicture(g, 152));
  const current = () => roulette === r && title?.isConnected;
  await wait(120);
  for (let i = 0; i < r.picks.length && current(); i++) {
    typing++;
    title.textContent = line1.textContent = r.picks[i].title;
    line2.textContent = "Sorteando...";
    if (canvas && pictures.has(keys[i])) {
      canvas.dataset.key = keys[i];
      draw(canvas);
    }
    sound("move");
    await wait(70 + i * 16);
  }
  if (title) title.textContent = r.chosen.title;
  if (canvas) {
    canvas.dataset.key = chosenKey;
    draw(canvas);
    tint(canvas, true);
  }
  endRoulette(r);
}

function endRoulette(r) {
  if (roulette !== r) return;
  roulette = null;
  r.announce();
  say(...describeGame(r.chosen));
}

// ==================== MOUNTING ====================
let mounted = false;
let lastView = "";
let lastCompleted = null; // { id, completed } of the game on screen, to celebrate a new medal

function shownGame() {
  if (state.mainTab !== "library") return null;
  if (state.libraryView === "game") return getGameById(state.selectedGameId);
  return state.libraryView === "home" ? getRecentGames()[0] || null : null;
}

function mount() {
  if (!isOn()) {
    if (mounted) unmount();
    return;
  }
  if (!mounted) {
    mounted = true;
    document.body.append(frame, box, bars);
    readTones();
  }
  if (!state.library) return;
  frame.classList.toggle("is-on", state.runningGameIds.size > 0);

  const view = [state.mainTab, state.libraryView, state.selectedGameId, state.statsSubTab].join("|");
  const changedView = view !== lastView;
  const isFirst = !lastView;
  lastView = view;

  const onGamePage = state.mainTab === "library" && state.libraryView === "game";
  const game = shownGame();
  if (roulette?.started && (!onGamePage || game?.id !== roulette.chosen.id)) endRoulette(roulette);
  if (onGamePage && game) layoutGamePage(game);
  addEmptyMedals();
  if (changedView && !isFirst && !calm.matches) fadeIn();
  paintCovers();

  if (onGamePage && game) {
    const rolling = roulette?.chosen.id === game.id;
    els.mainCanvas.querySelectorAll(".gp-cover-frame canvas.px8").forEach((c) => {
      if (!rolling) tint(c, true, !changedView);
    });
    if (rolling && !roulette.started) runRoulette();
    if (lastCompleted?.id === game.id && !lastCompleted.completed && game.completed) {
      els.mainCanvas.querySelector(".gp-cover-frame .badge8")?.classList.add("new8");
      sound("medal");
      say("Medalha conquistada!", `${game.title} entrou na sua coleção do Hall da Fama`);
      lastCompleted = { id: game.id, completed: true };
      pickAfterRender(false);
      return;
    }
    lastCompleted = { id: game.id, completed: Boolean(game.completed) };
  }
  pickAfterRender(changedView);
}

function unmount() {
  mounted = false;
  lastView = "";
  picked = pickedKey = lastCompleted = roulette = null;
  typing++;
  fadeRun++;
  barsRun++;
  fade = 0;
  delete root.dataset.fade;
  bars.classList.add("hidden");
  frame.remove();
  box.remove();
  bars.remove();
  document.querySelectorAll(".is-picked8").forEach((e) => e.classList.remove("is-picked8"));
  if (state.library) nav.renderAll(); // puts the rearranged pages back
}

let lastLook = "";
function onAppearanceChange() {
  const look = [root.dataset.theme, root.dataset.color, root.dataset.cardSize, document.body.dataset.pixelCovers].join("|");
  if (look === lastLook) return;
  lastLook = look;
  if (isOn()) readTones();
  mount();
  if (isOn()) allCanvases().forEach(draw);
}

// ==================== KEYBOARD (THIS THEME ONLY): ARROWS, ENTER AND ESC ====================
function onKey(e) {
  if (!isOn() || e.ctrlKey || e.altKey || e.metaKey) return;
  const pad = window.MonolithPad;
  const typingIn = e.target.matches?.("textarea, select, input:not([type='checkbox'])");
  const overlay = document.querySelector(".modal-backdrop:not(.hidden), .lightbox-backdrop:not(.hidden), .gp-drawer.open");
  if (typingIn || !pad || !els.shotLightbox.classList.contains("hidden")) return;
  const dir = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" }[e.key];
  if (dir) {
    e.preventDefault();
    document.activeElement?.blur?.();
    pad.move(dir);
  } else if (e.key === "Enter" && pad.current()) {
    e.preventDefault();
    e.stopPropagation();
    sound("select");
    pad.current().click();
  } else if (e.key === "Escape" && !overlay && !(state.mainTab === "library" && state.libraryView === "home")) {
    nav.openLibraryHome();
  }
}

export function initTheme8() {
  new MutationObserver(mount).observe(els.mainCanvas, { childList: true });
  const looks = new MutationObserver(onAppearanceChange);
  looks.observe(root, { attributes: true, attributeFilter: ["data-theme", "data-color", "data-card-size"] });
  looks.observe(document.body, { attributes: true, attributeFilter: ["data-pixel-covers"] });
  document.addEventListener("mouseover", onPoint);
  document.addEventListener("focusin", onPoint);
  document.addEventListener("monolith:focus", onPoint);
  document.addEventListener("keydown", onKey, true);
  nav.launchEffects.push(battle);
  nav.rouletteEffects.push(startRoulette);
}
