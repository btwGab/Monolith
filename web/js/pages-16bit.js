/* Pages that only exist in the "Cartucho 16-bit" theme: the world map of games, the results
   level (Estatísticas) and the treasure room (Hall da Fama). Each function lays out the page
   and returns its scene: { draw(d) } is called on every frame with the time in 60ths of a second. */
import { state, els, nav } from "./state.js";
import { escapeHtml, formatHoursDetailed, formatIsoDateBr, getGameById } from "./api.js";
import { applyOrderByIds, getSidebarLayout } from "./sidebar.js";
import {
  DAYTIMES, GROUND_Y, PixelLayer, WORLD_H, cssColor, ditherAt, drawFlame, drawPine, drawTree, hashText, hueColor,
  mixColor, paintWorld, seededRandom, shadeOf,
} from "./scene-16bit.js";
import { MASCOT_H, drawMascot } from "./mascot-16bit.js";
import {
  artOf, calm16, cartHtml, daytime16, glintCart, loadArt, pageScroll16, paintCarts, pause16, sfx16, typeText16, watchSize16, worldOf,
} from "./stage-16bit.js";

const ZOOM = 3;
const make = (html) => {
  const t = document.createElement("template");
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
};
const canvasIn = (host) => {
  const canvas = document.createElement("canvas");
  host.prepend(canvas);
  return [canvas, canvas.getContext("2d")];
};
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const twoDigits = (n) => String(n).padStart(2, "0");
const played = (g) => (g.playtimeSeconds || 0) >= 60;

/** The facts of a game, as separate pieces of text. */
export const factsHtml = (parts) => parts.filter(Boolean).map((text) => `<span>${escapeHtml(text)}</span>`).join("");
export const gameFacts = (g) => [
  g.consoleName,
  g.releaseYear,
  played(g) ? `${formatHoursDetailed(g.playtimeSeconds)} de jogo` : "Ainda não jogado",
  g.completed && "Zerado",
];

// ==================== MAP: ONE ISLAND PER CONSOLE, ONE STAGE PER GAME ====================
const MAP_H = 270;
const SPARE_SEA = 60; // rows at the bottom of the drawing that are always water
const SEA = [24, 66, 150];
const PER_ISLAND = 36;
const PER_REGION = 44; // big libraries are split into several maps
const LANDS = [[112, 52, 48], [205, 30, 88], [38, 62, 66], [150, 44, 40], [286, 32, 52], [86, 50, 50], [18, 46, 50], [176, 40, 44]]; // hue, saturation, light
let mapRegion = 0;
let regionCache = null;

function mapRegions() {
  const consoles = applyOrderByIds(state.library?.consoles || [], getSidebarLayout().consoleOrder, (c) => c.id);
  const regions = [[]];
  let count = 0;
  consoles.forEach((c, land) => {
    const games = (state.library?.games || []).filter((g) => g.consoleId === c.id);
    for (let i = 0; i < games.length; i += PER_ISLAND) {
      const part = games.slice(i, i + PER_ISLAND);
      if (count && count + part.length > PER_REGION) {
        regions.push([]);
        count = 0;
      }
      regions[regions.length - 1].push({ console: c, land, ids: part.map((g) => g.id) });
      count += part.length;
    }
  });
  return regions;
}

/** Smooth noise, used for the coast and the grass. */
function smoothNoise(random) {
  const grid = Array.from({ length: 4096 }, random);
  const at = (a, b) => grid[(a & 63) * 64 + (b & 63)];
  const ease = (k) => k * k * (3 - 2 * k);
  const blend = (a, b, k) => a + (b - a) * k;
  return (u, v) => {
    const i = Math.floor(u);
    const j = Math.floor(v);
    const f = ease(u - i);
    return blend(blend(at(i, j), at(i + 1, j), f), blend(at(i, j + 1), at(i + 1, j + 1), f), ease(v - j));
  };
}

function distanceTo(px, py, a, b) {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const k = clamp(((px - a.x) * vx + (py - a.y) * vy) / (vx * vx + vy * vy || 1), 0, 1);
  return Math.hypot(px - a.x - vx * k, py - a.y - vy * k);
}

function buildRegion(islands) {
  const key = `${daytime16()}|${islands.map((s) => `${s.land}:${s.ids.join()}`).join("|")}`;
  if (regionCache?.key === key) return regionCache;
  const random = seededRandom(77);
  const nodes = [];
  let x = 86;
  const lands = islands.map(({ console: c, land, ids }, at) => {
    const first = nodes.length;
    ids.forEach((id, i) => {
      const y = Math.round(112 + [0, -30, 22, -12, 30][(i + land) % 5] + (random() - 0.5) * 8);
      nodes.push({ id, x: Math.round(x), y, land: at });
      x += 50;
    });
    x += 44;
    return { console: c, first, last: nodes.length - 1, tone: LANDS[land % LANDS.length] };
  });
  const width = Math.max(620, Math.round(x + 30));
  const map = new PixelLayer(0, DAYTIMES[daytime16()], width, MAP_H);
  const noise = smoothNoise(random);

  // How far each point is from the coast (negative = land) and from the path
  const coast = new Float32Array(width * MAP_H).fill(99);
  const path = new Float32Array(width * MAP_H).fill(99);
  const owner = new Uint8Array(width * MAP_H);
  lands.forEach((s, i) => {
    const from = Math.max(0, nodes[s.first].x - 70);
    const to = Math.min(width - 1, nodes[s.last].x + 70);
    for (let px = from; px <= to; px++) {
      const near = nodes.slice(s.first, s.last + 1).filter((n) => Math.abs(n.x - px) < 110);
      for (let y = 0; y < MAP_H; y++) {
        let d = 99;
        for (let n = 0; n < near.length; n++) d = Math.min(d, distanceTo(px, y, near[n], near[n + 1] || near[n]));
        const f = d - 30 - (noise(px / 19, y / 19) - 0.5) * 26 - (noise(px / 7, y / 7) - 0.5) * 7;
        const at = y * width + px;
        if (f < coast[at]) {
          coast[at] = f;
          path[at] = d;
          owner[at] = i;
        }
      }
    }
  });

  const seaRamp = [SEA, [34, 98, 184], [58, 142, 214], [126, 204, 236]];
  const waves = [];
  for (let y = 0; y < MAP_H; y++) {
    for (let px = 0; px < width; px++) {
      const at = y * width + px;
      const f = coast[at];
      const above = y > 6 ? at - 6 * width : -1;
      let color;
      if (f > 0) {
        const cliff = above >= 0 && coast[above] < 0;
        if (cliff) color = coast[at - width] <= 0 ? [60, 38, 34] : mixColor(hueColor(lands[owner[above]].tone[0] - 60, 34, 30), [90, 56, 44], 0.6);
        else {
          color = shadeOf(seaRamp, 1 - Math.min(1, f / 26) * 0.9 - (noise(px / 26, y / 16) - 0.5) * 0.3, px, y);
          if (f > 8 && random() < 0.0035) waves.push([px, y, random() * 60]);
        }
      } else if (f > -3.5) color = [246, 220, 150];
      else {
        const [h, s, l] = lands[owner[at]].tone;
        const grass = [hueColor(h + 14, s, l * 0.74), hueColor(h, s, l), hueColor(h - 10, s, Math.min(94, l * 1.18))];
        color = (px * 7 + y * 13) % 53 ? shadeOf(grass, 0.28 + noise(px / 11 + 9, y / 11) * 0.5, px, y) : hueColor(h + 10, s, l * 0.66);
      }
      map.p(px, y, color);
    }
  }
  plantRegion(map, lands, { coast, path, owner, width, random });
  drawPaths(map, nodes, (px, y) => (px > 0 && px < width ? coast[Math.round(y) * width + px] : 9));
  map.done();
  regionCache = { key, canvas: map.cv, nodes, lands, width, waves };
  return regionCache;
}

/** Trees, pines and rocks, away from the path. */
function plantRegion(map, lands, { coast, path, owner, width, random }) {
  const spots = [];
  for (let i = 0; i < width * 1.1; i++) {
    const x = (random() * width) | 0;
    const y = (random() * MAP_H) | 0;
    const at = y * width + x;
    if (coast[at] < -7 && path[at] > 15 && !spots.some((s) => Math.hypot(s[0] - x, (s[1] - y) * 1.5) < 12)) spots.push([x, y]);
  }
  spots.sort((a, b) => a[1] - b[1]);
  const rock = [[74, 52, 62], [132, 100, 88], [196, 164, 128]];
  for (const [x, y] of spots) {
    const [h] = lands[owner[y * width + x]].tone;
    map.disc(x + 1, y, 4, (u, v) => (Math.abs(v) > 0.4 ? null : hueColor(h + 14, 40, 26)));
    if (h === 205) drawPine(map, x, y + 1, 15, [[24, 70, 96], [44, 116, 126], [232, 246, 255]], [14, 40, 72]);
    else if (h === 38 || random() < 0.24) {
      for (let q = 0; q < 12; q++) {
        for (let e = -q; e <= q; e++) map.p(x + e, y - 12 + q, q < 3 && h !== 38 ? [250, 250, 255] : shadeOf(rock, 0.55 - (e / (q + 1)) * 0.45, x + e, q));
      }
    } else {
      const leaves = [hueColor(h + 26, 50, 22), hueColor(h + 12, 48, 36), hueColor(h - 6, 58, 54)];
      drawTree(map, x, y + 1, 4 + ((random() * 2) | 0), leaves, hueColor(h + 30, 50, 13));
    }
  }
}

/** Dots between the stages of an island, a bridge between islands. */
function drawPaths(map, nodes, coastAt) {
  const sand = [250, 232, 176];
  const dark = [96, 66, 48];
  for (let n = 0; n < nodes.length - 1; n++) {
    const a = nodes[n];
    const b = nodes[n + 1];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (a.land === b.land) {
      for (let d = 13; d < length - 10; d += 7) {
        const x = a.x + ((b.x - a.x) * d) / length;
        const y = a.y + ((b.y - a.y) * d) / length;
        map.r(x - 2, y - 1, 5, 4, dark);
        map.r(x - 2, y - 1, 5, 3, sand);
      }
      continue;
    }
    for (let x = a.x + 10; x < b.x - 9; x++) {
      const y = Math.round(a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x));
      if (coastAt(x, y) <= -5) {
        if ((x - a.x) % 7 < 5) {
          map.r(x, y - 1, 1, 3, sand);
          map.p(x, y + 2, dark);
        }
        continue;
      }
      map.r(x, y - 4, 1, 9, x % 4 ? [178, 116, 66] : [96, 56, 36]);
      map.p(x, y - 4, [226, 170, 108]);
      map.r(x, y + 5, 1, 2, [70, 40, 30]);
      if (x % 12 === 0) map.r(x, y - 7, 2, 15, [120, 72, 44]);
    }
  }
}

function drawStage(ctx, x, y, game, t, i, chosen) {
  const [hi, mid, low] = game.completed ? ["#fff3b8", "#ffd23c", "#b8780e"] : played(game) ? ["#c4e4ff", "#4a9cf0", "#1c559c"] : ["#ffc4bc", "#e8505a", "#8c1e30"];
  const box = (a, b, w, h, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(x + a, y + b, w, h);
  };
  box(-7, -3, 15, 7, "#14101f");
  box(-5, -5, 11, 11, "#14101f");
  box(-6, -2, 13, 5, "#ffffff");
  box(-4, -4, 9, 9, "#ffffff");
  box(-5, -2, 11, 4, low);
  box(-3, -3, 7, 7, low);
  box(-5, -2, 11, 3, mid);
  box(-3, -3, 7, 5, mid);
  box(-3, -2, 3, 1, hi);
  if (game.completed) {
    const wave = Math.round(Math.sin(t * 0.12 + i)) > 0 ? 1 : 0;
    box(5, -19, 1, 17, "#14101f");
    box(6, -19 + wave, 9, 7, "#14101f");
    box(6, -18 + wave, 8, 5, "#ffd23c");
    box(9, -17 + wave, 2, 3, "#fff6c8");
  }
  if (chosen && ((t / 10) | 0) % 2) {
    ctx.strokeStyle = "#ffffff";
    ctx.strokeRect(x - 9.5, y - 7.5, 20, 16);
  }
}

/** startId = the game where the mascot is standing */
export function renderMap16(startId, onChoose) {
  const regions = mapRegions();
  if (!regions[0].length) {
    els.mainCanvas.innerHTML = `
      <div class="empty-state"><h3>O mapa ainda está vazio</h3>
        <p>Adicione jogos na aba <strong>Gerenciar</strong> e cada console vira uma ilha.</p>
        <button class="btn btn-primary" type="button">Ir para Gerenciar</button></div>`;
    els.mainCanvas.querySelector("button").addEventListener("click", () => nav.openMainTab("manage"));
    return null;
  }
  const home = regions.findIndex((islands) => islands.some((s) => s.ids.includes(startId)));
  mapRegion = clamp(home >= 0 ? home : mapRegion, 0, regions.length - 1);
  const region = buildRegion(regions[mapRegion]);
  const nodes = region.nodes.map((n) => ({ ...n, game: getGameById(n.id) }));

  const page = make(`
    <div class="map16">
      <canvas></canvas>
      <div class="signs16"></div>
      <div class="map-bar16" role="group" aria-label="Ir para a ilha"></div>
      <div class="map-info16 win16"></div>
    </div>`);
  els.mainCanvas.replaceChildren(page);
  const canvas = page.querySelector("canvas");
  const ctx = canvas.getContext("2d");
  const signs = page.querySelector(".signs16");
  const info = page.querySelector(".map-info16");
  const bar = page.querySelector(".map-bar16");

  const goRegion = (at, id) => {
    const change = () => {
      mapRegion = at;
      onChoose(id);
      nav.renderMap();
    };
    if (nav.transition) nav.transition(change);
    else change();
  };

  const seen = new Set();
  regions.forEach((islands, at) => {
    for (const s of islands) {
      if (seen.has(s.console.id)) continue;
      seen.add(s.console.id);
      const chip = make(`<button type="button" class="filter-pill" data-console="${escapeHtml(s.console.id)}">${escapeHtml(s.console.shortName)}</button>`);
      chip.addEventListener("click", () => {
        if (at === mapRegion) walkTo(nodes.findIndex((n) => n.id === s.ids[0]));
        else goRegion(at, s.ids[0]);
      });
      bar.append(chip);
    }
  });
  for (const s of region.lands) {
    const own = nodes.slice(s.first, s.last + 1);
    const x = (own[0].x + own[own.length - 1].x) / 2;
    const y = Math.min(...own.map((n) => n.y)) - 42;
    signs.append(make(`<span class="sign16" style="left:${x * ZOOM}px; top:${y * ZOOM}px;">${escapeHtml(s.console.name)}</span>`));
  }
  nodes.forEach((n, i) => {
    const title = escapeHtml(n.game.title);
    const spot = make(`<button type="button" class="spot16" tabindex="-1" title="${title}" aria-label="${title}" style="left:${n.x * ZOOM}px; top:${n.y * ZOOM}px;"></button>`);
    spot.addEventListener("click", () => (i === at && goal === i ? enter() : walkTo(i)));
    signs.append(spot);
  });

  let at = Math.max(0, nodes.findIndex((n) => n.id === startId)); // stage where the mascot is
  let goal = at; // stage where it is going
  let pos = { x: nodes[at].x, y: nodes[at].y };
  let camera = null;
  let facing = 1;
  let hop = 0;
  let t = 0;

  const enter = () => nav.openGamePage(nodes[goal].id);
  function describe() {
    const g = nodes[goal].game;
    onChoose(g.id);
    info.innerHTML = `
      ${cartHtml(g, 34)}
      <div class="map-text16"><h2>${escapeHtml(g.title)}</h2><p class="facts16">${factsHtml(gameFacts(g))}</p></div>
      <button type="button" class="btn btn-primary map-enter16">Entrar</button>`;
    info.querySelector("button").addEventListener("click", enter);
    paintCarts(info, { now: true });
    bar.querySelectorAll("button").forEach((b) => b.classList.toggle("active", b.dataset.console === g.consoleId));
  }
  function walkTo(i) {
    if (i < 0 || i === goal) return;
    goal = i;
    sfx16("step");
    describe();
    if (calm16.matches) {
      at = i;
      pos = { x: nodes[i].x, y: nodes[i].y };
      draw(0);
    }
  }
  /** One stage in a direction. Returns false when there is nothing that way. */
  function step(dir) {
    const [dx, dy] = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[dir];
    const here = nodes[goal];
    let best = -1;
    let bestScore = 0.2;
    for (const i of [goal - 1, goal + 1]) {
      const n = nodes[i];
      if (!n) continue;
      const score = ((n.x - here.x) * dx + (n.y - here.y) * dy) / Math.hypot(n.x - here.x, n.y - here.y);
      if (score > bestScore) [best, bestScore] = [i, score];
    }
    if (best >= 0) walkTo(best);
    else if (dx > 0 && goal === nodes.length - 1 && regions[mapRegion + 1]) goRegion(mapRegion + 1, regions[mapRegion + 1][0].ids[0]);
    else if (dx < 0 && goal === 0 && regions[mapRegion - 1]) goRegion(mapRegion - 1, regions[mapRegion - 1].at(-1).ids.at(-1));
    else return dy !== 0;
    return true;
  }

  function walk(d) {
    if (goal === at && pos.x === nodes[at].x) return false;
    const next = goal === at ? at : at + Math.sign(goal - at);
    const to = nodes[next];
    const vx = to.x - pos.x;
    const vy = to.y - pos.y;
    const left = Math.hypot(vx, vy);
    const speed = (1.5 + Math.abs(goal - at) * 0.75) * d;
    if (vx) facing = vx > 0 ? 1 : -1;
    if (left <= speed) {
      pos = { x: to.x, y: to.y };
      at = next;
      if (at === goal) hop = 16;
    } else pos = { x: pos.x + (vx / left) * speed, y: pos.y + (vy / left) * speed };
    return true;
  }

  function draw(d) {
    t += d;
    const walking = walk(d);
    const w = canvas.width;
    const h = canvas.height;
    const free = h - 52; // the text window covers the rest
    const aim = { x: clamp(pos.x - w / 2, 0, Math.max(0, region.width - w)), y: Math.max(-27 - Math.max(0, h - 284) / 2, Math.min(pos.y - free / 2 + 8, 196 - free)) };
    const follow = Math.min(1, 0.12 * d);
    camera = !camera || calm16.matches ? aim : { x: camera.x + (aim.x - camera.x) * follow, y: camera.y + (aim.y - camera.y) * follow };
    const left = Math.round(camera.x);
    const top = Math.round(camera.y);
    ctx.fillStyle = cssColor(DAYTIMES[daytime16()].f(SEA));
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(region.canvas, -left, -top);
    // open sea above and below the drawing, in tall windows
    ctx.drawImage(region.canvas, 0, MAP_H - SPARE_SEA, region.width, SPARE_SEA, -left, -top - SPARE_SEA, region.width, SPARE_SEA);
    ctx.drawImage(region.canvas, 0, MAP_H - SPARE_SEA, region.width, SPARE_SEA, -left, MAP_H - top, region.width, SPARE_SEA);
    if (region.width < w) ctx.drawImage(region.canvas, 0, 0, 1, MAP_H, region.width - left, -top, w, MAP_H);
    ctx.fillStyle = "rgba(255, 255, 255, 0.75)";
    for (const [x, y, phase] of region.waves) {
      const k = Math.sin((t + phase * 9) * 0.045);
      if (k <= 0.2 || x <= left || x >= left + w) continue;
      const size = k > 0.7 ? 5 : 3;
      ctx.fillRect(x - left, y - top, size, 1);
      ctx.fillRect(x - left - 1, y - top + 1, 1, 1);
      ctx.fillRect(x - left + size, y - top + 1, 1, 1);
    }
    nodes.forEach((n, i) => {
      if (n.x - left > -20 && n.x - left < w + 20) drawStage(ctx, n.x - left, n.y - top, n.game, t, i, i === goal);
    });
    if (hop > 0) hop -= d;
    const lift = hop > 0 ? Math.sin((hop / 16) * Math.PI) * 6 : 0;
    drawMascot(ctx, pos.x - left, pos.y - top + 1 - lift, t, walking ? "run" : lift ? "cheer" : "idle", facing, artOf(nodes[at].game));
    signs.style.transform = `translate(${-left * ZOOM}px, ${-top * ZOOM}px)`;
  }

  watchSize16(page, () => {
    canvas.width = Math.ceil(page.clientWidth / ZOOM);
    canvas.height = Math.ceil(page.clientHeight / ZOOM);
    canvas.style.width = `${canvas.width * ZOOM}px`;
    canvas.style.height = `${canvas.height * ZOOM}px`;
    draw(0);
  });
  describe();
  return {
    draw,
    /** Arrows and the controller walk on the map while nothing else on the screen is chosen. */
    takes(action) {
      const focus = window.MonolithPad?.current();
      if (focus) return false;
      if (action === "ok") {
        sfx16("select");
        enter();
        return true;
      }
      return ["left", "right", "up", "down"].includes(action) && step(action);
    },
  };
}

// ==================== RESULTS: EACH DAY IS A TOWER OF BLOCKS ====================
const BLOCK = 9;

function drawBlock(ctx, x, y, w, chosen) {
  const box = (a, b, bw, bh, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(x + a, y + b, bw, bh);
  };
  const edge = chosen ? "#d49a28" : "#b46a1c";
  box(0, 0, w, BLOCK, "#3a1c08");
  box(1, 0, w - 2, 8, chosen ? "#ffe67a" : "#f0a838");
  box(1, 0, w - 2, 1, "#fff3c8");
  box(1, 0, 1, 8, "#ffe0a0");
  box(w - 2, 1, 1, 7, edge);
  box(1, 7, w - 2, 1, edge);
  if (w > 9) for (const a of [3, w - 4]) for (const b of [2, 5]) box(a, b, 1, 1, "#8a4c12");
}

function activityDays(count) {
  const now = new Date();
  const keyOf = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  const days = Array.from({ length: count }, (_, i) => {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (count - 1 - i));
    return { date, key: keyOf(date), seconds: 0, games: new Set() };
  });
  const byKey = new Map(days.map((d) => [d.key, d]));
  for (const s of state.library?.sessions || []) {
    const day = byKey.get(keyOf(new Date((s.endedAt || s.startedAt || 0) * 1000)));
    if (!day) continue;
    day.seconds += s.durationSec || 0;
    day.games.add(getGameById(s.gameId)?.title || s.gameId);
  }
  // A round value per block, so that the tallest tower has at most 6
  const most = Math.max(60, ...days.map((d) => d.seconds)) / 60;
  const unit = [5, 10, 15, 30, 60, 120, 240, 480].find((u) => most / u <= 6) || Math.ceil(most / 6);
  for (const d of days) d.blocks = d.seconds ? Math.max(1, Math.round(d.seconds / 60 / unit)) : 0;
  return { days, unit };
}

/** Numbers run up to their value. The text itself comes from the page. */
async function countUp(value, i) {
  const final = value.innerHTML;
  const text = value.textContent.trim();
  if (calm16.matches || !/\d/.test(text)) return;
  const at = (k) => text.replace(/\d+/g, (n) => String(Math.round(Number(n) * k)));
  value.textContent = at(0);
  await pause16(300 + i * 240);
  for (let n = 1; n <= 12 && value.isConnected; n++) {
    value.textContent = at(n / 12);
    if (n % 2) sfx16("tick");
    await pause16(28);
  }
  value.innerHTML = final;
}

export function layoutResults16({ entering }) {
  const page = els.mainCanvas.querySelector(".stats-page");
  const [activity, rhythm, ...others] = page.querySelectorAll(".stats-two-col > .stats-panel");
  const sessions = page.querySelector(":scope > .stats-panel");
  const { days, unit } = activityDays(state.activityRangeDays || 14);
  const count = days.length;

  const level = make(`<section class="level16"><div class="days16"></div><div class="day-tip16 win16" hidden></div></section>`);
  const [canvas, ctx] = canvasIn(level);
  const [columns, tip] = level.querySelectorAll(".days16, .day-tip16");
  const range = activity.querySelector(".stats-subtabs");
  range.classList.add("range16");
  level.append(page.querySelector(".stats-hero"), range);
  level.append(make(`<p class="level-key16 outline16">Cada bloco vale ${escapeHtml(formatHoursDetailed(unit * 60))}</p>`));
  page.prepend(level);
  const last = make(`<section class="stats-two-col"></section>`);
  last.append(sessions, rhythm);
  page.append(last);
  activity.closest(".stats-two-col").remove();
  page.querySelectorAll(".stats-panel, .stats-kpi-card").forEach((el) => el.classList.add("win16"));
  if (entering) page.querySelectorAll(".stats-kpi-value").forEach(countUp);

  const favorite = [...(state.library?.games || [])].sort((a, b) => (b.playtimeSeconds || 0) - (a.playtimeSeconds || 0))[0];
  let world = favorite ? null : worldOf({ id: "place-stats", title: "", genres: [], hue: 210, biome: "realm" });
  if (favorite) {
    const art = artOf(favorite);
    loadArt(art).then(() => {
      world = worldOf(art);
      draw(0);
    });
  }

  let chosen = count - 1;
  let colW = 0;
  let blockW = 0;
  let x = 0;
  let y = 0;
  let speed = 0;
  let jumping = false;
  let t = 60;
  let clock = 0;
  let grown = entering && !calm16.matches ? 0 : 999;
  const middle = (i) => Math.round(8 + (i + 0.5) * colW);
  const topOf = (i) => days[i].blocks * BLOCK;

  days.forEach((d, i) => {
    const label = `${twoDigits(d.date.getDate())}/${twoDigits(d.date.getMonth() + 1)}`;
    const time = d.seconds ? formatHoursDetailed(d.seconds) : "nenhuma partida";
    const button = make(`<button type="button" class="day16 outline16 ${i === count - 1 ? "today" : ""}" aria-label="${label}: ${escapeHtml(time)}"></button>`);
    button.dataset.long = label;
    button.dataset.short = twoDigits(d.date.getDate());
    button.addEventListener("mouseenter", () => choose(i));
    button.addEventListener("focus", () => choose(i));
    button.addEventListener("click", () => choose(i));
    button.addEventListener("monolith:focus", () => choose(i));
    columns.append(button);
  });

  function choose(i) {
    const d = days[i];
    const date = d.date.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit" });
    const lines = d.seconds ? [formatHoursDetailed(d.seconds), ...[...d.games].slice(0, 5)] : ["Nenhuma partida"];
    tip.hidden = false;
    tip.innerHTML = `<strong>${escapeHtml(date)}</strong>${lines.map((l) => `<span>${escapeHtml(l)}</span>`).join("")}`;
    const half = tip.offsetWidth / 2 + 6;
    const above = (GROUND_Y - topOf(i) - MASCOT_H - 6) * ZOOM;
    const highest = tip.offsetHeight + 96; // under the title
    let left = middle(i) * ZOOM;
    if (above < highest) left += (half + 17 * ZOOM) * (left > level.clientWidth / 2 ? -1 : 1); // no room: beside the mascot
    tip.style.left = `${clamp(left, half, level.clientWidth - half)}px`;
    tip.style.top = `${Math.max(highest, above)}px`;
    if (i === chosen) return;
    chosen = i;
    sfx16("jump");
    if (calm16.matches) {
      x = middle(i);
      y = topOf(i);
      draw(0);
      return;
    }
    jumping = true;
    speed = Math.max(3.2, Math.sqrt(Math.max(0, topOf(i) - y + 10) * 0.42));
  }

  function draw(d) {
    t += d * 0.12;
    clock += d;
    grown += d * 0.35;
    if (!world || pageScroll16() > 400) return;
    paintWorld(ctx, world, t, canvas.width, WORLD_H);
    ctx.fillStyle = "rgba(12, 8, 30, 0.34)";
    ctx.fillRect(0, 0, canvas.width, WORLD_H);
    days.forEach((day, i) => {
      const shown = Math.min(day.blocks, grown - i * 0.35);
      for (let n = 0; n < shown; n++) drawBlock(ctx, middle(i) - (blockW >> 1), GROUND_Y - (n + 1) * BLOCK, blockW, i === chosen);
    });
    if (jumping) {
      x += (middle(chosen) - x) * Math.min(1, 0.16 * d);
      y += speed * d;
      speed -= 0.21 * d;
      if (speed < 0 && y <= topOf(chosen)) {
        jumping = false;
        x = middle(chosen);
        y = topOf(chosen);
      }
    }
    drawMascot(ctx, x, GROUND_Y - (jumping ? y : topOf(chosen)) + 1, clock, !jumping ? "idle" : speed > -0.6 ? "jump" : "fall", 1, world.art);
  }

  watchSize16(level, () => {
    canvas.width = Math.ceil(level.clientWidth / ZOOM);
    canvas.height = WORLD_H;
    colW = (canvas.width - 16) / count;
    blockW = Math.min(20, Math.floor(colW) - 3);
    columns.querySelectorAll(".day16").forEach((b, i) => {
      b.style.left = `${(8 + i * colW) * ZOOM}px`;
      b.style.width = `${colW * ZOOM}px`;
      const everyThird = (count - 1 - i) % 3 === 0;
      const long = colW * ZOOM > 58 || count > 14;
      b.textContent = count <= 14 || everyThird ? (long ? b.dataset.long : b.dataset.short) : "";
    });
    x = middle(chosen);
    y = topOf(chosen);
    jumping = false;
    tip.hidden = true;
    draw(0);
  });
  return { draw };
}

// ==================== TREASURE ROOM: FINISHED GAMES ON PEDESTALS ====================
const PEDESTAL_W = 82;
const WALL = [[58, 46, 96], [44, 34, 78], [32, 24, 60]];
const MORTAR = [20, 14, 42];
let shownTreasure = null;

function buildRoom(w, h, floorY) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  const box = (x, y, bw, bh, color) => {
    ctx.fillStyle = typeof color === "string" ? color : cssColor(color);
    ctx.fillRect(x, y, bw, bh);
  };
  for (let y = 0; y < h; y += 12) {
    for (let x = -((y / 12) % 2) * 12; x < w; x += 24) {
      const n = hashText(`${x}.${y}`) % 5;
      const stone = y >= floorY ? [74, 56, 104] : WALL[n === 0 ? 0 : n < 3 ? 1 : 2];
      box(x, y, 24, 12, MORTAR);
      box(x, y, 23, 11, stone);
      box(x, y, 23, 1, mixColor(stone, [255, 255, 255], 0.1));
      box(x, y + 10, 23, 1, mixColor(stone, [0, 0, 0], 0.3));
      if (n === 4) box(x + 6, y + 4, 5, 1, mixColor(stone, [0, 0, 0], 0.3));
    }
  }
  box(0, floorY, w, 2, [110, 84, 140]);
  box(0, floorY + 6, w, 16, "#8a1f3c"); // carpet
  for (const y of [7, 20]) box(0, floorY + y, w, 1, "#ffd23c");
  for (let x = 0; x < w; x += 8) box(x, floorY + 12, 4, 4, "#b02c50");
  return canvas;
}

function drawPedestal(ctx, a, floorY, full) {
  const [hi, mid, low, deep] = full ? ["#f4e6c0", "#cdb488", "#8a6c4c", "#4a3428"] : ["#8a80a8", "#665c88", "#463e66", "#2a2444"];
  const box = (x, y, w, h, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(a + x, floorY + y, w, h);
  };
  box(-31, -33, 63, 7, "#0e0a1c");
  box(-30, -32, 61, 5, mid);
  box(-30, -32, 61, 1, hi);
  box(-30, -28, 61, 1, low);
  box(-25, -26, 51, 24, "#0e0a1c");
  box(-24, -26, 49, 23, mid);
  for (let k = -22; k < 24; k += 6) {
    box(k, -24, 2, 20, low);
    box(k + 2, -24, 1, 20, hi);
  }
  box(20, -26, 5, 23, low);
  box(-31, -4, 63, 7, "#0e0a1c");
  box(-30, -3, 61, 5, mid);
  box(-30, -3, 61, 1, hi);
  box(-30, 1, 61, 1, deep);
}

function drawTorch(ctx, x, floorY, t, i) {
  ctx.fillStyle = "#1a1228";
  ctx.fillRect(x - 4, floorY - 86, 9, 3);
  ctx.fillRect(x - 1, floorY - 84, 3, 14);
  ctx.fillStyle = "#b8780e";
  ctx.fillRect(x - 3, floorY - 86, 7, 2);
  const r = 17 + Math.sin(t * 0.2 + i) * 2;
  ctx.fillStyle = "rgba(255, 170, 70, 0.5)";
  for (let y = Math.ceil(-r); y < r; y++) {
    for (let k = Math.ceil(-r); k < r; k++) {
      const d = Math.hypot(k, y);
      if (d < r && ditherAt((x + k) & 3, (y + 99) & 3) > 0.55 + (d / r) * 0.4) ctx.fillRect(x + k, floorY - 92 + y, 1, 1);
    }
  }
  drawFlame(ctx, x, floorY - 86, t + i * 30);
}

export function layoutTreasure16({ entering }) {
  const page = els.mainCanvas.querySelector(".stats-page");
  const won = (state.library?.games || [])
    .filter((g) => g.completed)
    .sort((a, b) => (b.completedAt || "").localeCompare(a.completedAt || "") || (b.rating || 0) - (a.rating || 0));
  if (!won.some((g) => g.id === shownTreasure)) shownTreasure = won[0]?.id || null;
  const explore = page.querySelector("#hof-go-library-btn");
  const hero = page.querySelector(".stats-hero");
  page.replaceChildren(hero);
  page.classList.add("room16");
  const [canvas, ctx] = canvasIn(page);
  const total = state.library?.games.length || 0;
  const time = won.reduce((sum, g) => sum + (g.playtimeSeconds || 0), 0);
  hero.querySelector("h1").textContent = "Sala do tesouro";
  hero.querySelector(".stats-hero-sub").innerHTML = factsHtml([`${won.length} de ${total} zerados`, time >= 60 && `${formatHoursDetailed(time)} nesses jogos`]);
  hero.querySelector(".stats-hero-sub").classList.add("facts16");

  const row = make(`<div class="pedestals16"></div>`);
  const text = make(`<div class="verdict16 win16"></div>`);
  page.append(row, text);
  for (const g of won) {
    const ped = make(`<button type="button" class="ped16" data-open-game="${escapeHtml(g.id)}" aria-label="${escapeHtml(g.title)}">${cartHtml(g, 64)}</button>`);
    for (const type of ["mouseenter", "focus", "monolith:focus"]) ped.addEventListener(type, () => choose(g.id));
    ped.addEventListener("click", () => nav.openGamePage(g.id));
    row.append(ped);
  }
  const free = Math.min(total - won.length, Math.max(1, Math.ceil(els.mainCanvas.clientWidth / (PEDESTAL_W * ZOOM)) - won.length));
  for (let i = 0; i < free; i++) row.append(make(`<div class="ped16 is-free"><span>?</span></div>`));
  paintCarts(row);

  function describe(writeIt) {
    const g = getGameById(shownTreasure);
    row.querySelectorAll(".ped16").forEach((p) => p.classList.toggle("active", Boolean(g) && p.dataset.openGame === g.id));
    if (!g) {
      text.innerHTML = `<div><h2>Nenhum tesouro ainda</h2><p>Abra o baú na página de um jogo que você zerou e ele ganha um pedestal aqui.</p></div>`;
      if (explore) text.append(explore);
      return;
    }
    const when = g.completedAt ? `Zerado em ${formatIsoDateBr(g.completedAt)}` : "Zerado";
    const facts = [g.consoleName, `${when}${g.completions > 1 ? ` (${g.completions} vezes)` : ""}`, played(g) && `${formatHoursDetailed(g.playtimeSeconds)} de jogo`];
    text.innerHTML = `
      <div>
        <h2>${escapeHtml(g.title)}</h2>
        <p>${g.verdict ? `“${escapeHtml(g.verdict)}”` : "Sem frase final ainda. Dá para escrever na página do jogo."}</p>
        <p class="facts16 mute16">${factsHtml(facts)}${g.rating ? `<span class="stars16" aria-label="Nota ${g.rating} de 5">${"★".repeat(Math.round(g.rating))}</span>` : ""}</p>
      </div>
      <button type="button" class="btn btn-secondary">Ver jogo</button>`;
    text.querySelector("button").addEventListener("click", () => nav.openGamePage(g.id));
    if (writeIt && g.verdict) typeText16(text.querySelector("p"), 1);
  }
  function choose(id) {
    if (id === shownTreasure) return;
    shownTreasure = id;
    sfx16("move");
    describe(true);
    glintCart(row.querySelector(".ped16.active .cart16"));
    if (calm16.matches) draw(0);
  }

  let back = null;
  let floorY = 0;
  let t = 0;
  function draw(d) {
    t += d;
    if (!back) return;
    ctx.drawImage(back, 0, 0);
    const scroll = Math.round(row.scrollLeft / ZOOM);
    [...row.children].forEach((ped, i) => {
      const a = 7 + i * PEDESTAL_W - scroll + PEDESTAL_W / 2;
      if (a < -60 || a > canvas.width + 60) return;
      const full = !ped.classList.contains("is-free");
      if (full) {
        const on = ped.classList.contains("active");
        ctx.fillStyle = on ? "rgba(255, 238, 160, 0.5)" : "rgba(190, 176, 255, 0.35)";
        for (let y = 20; y < floorY - 30; y++) {
          const half = Math.round(9 + (y - 20) * 0.17);
          for (let k = -half; k < half; k++) if (ditherAt((a + k) & 3, y) > (on ? 0.62 : 0.8)) ctx.fillRect(a + k, y, 1, 1);
        }
      }
      drawPedestal(ctx, a, floorY, full);
      drawTorch(ctx, a + PEDESTAL_W / 2, floorY, t, i);
    });
  }
  watchSize16(page, () => {
    const w = Math.max(1, Math.ceil(page.clientWidth / ZOOM));
    const h = Math.max(1, Math.ceil(page.clientHeight / ZOOM));
    canvas.width = w;
    canvas.height = h;
    canvas.style.height = `${h * ZOOM}px`;
    floorY = Math.round((row.offsetTop + row.offsetHeight) / ZOOM) - 6;
    back = buildRoom(w, h, floorY);
    draw(0);
  });
  describe(entering);
  return { draw };
}
