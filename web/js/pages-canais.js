/* Canais theme, the other pages: the Hall as a shop window of TV sets, and the statistics as a
   weather forecast (the more you play, the more sun). */
import { state, els, nav } from "./state.js";
import { escapeHtml, formatIsoDateBr, getCoverUrl, getGameById } from "./api.js";
import { chanceTv, paintNoiseTv, paintSceneTv, paintWeatherTv } from "./scene-canais.js";
import { cabinetTv, calmTv, channelTv, fitTv, iconsTv, lightOfTv, lineupTv, makeTv, paintingTv, phaseTv, sealTv, sfxTv, timeTv } from "./stage-canais.js";

const BR = { day: "numeric", month: "short" };
const shortDate = (d) => d.toLocaleDateString("pt-BR", BR).replace(" de ", " ").replace(".", "");
const count = (n, one, more) => `${n} ${n === 1 ? one : more}`;
let say = () => {};
/** The front panel writes what the pages tell it: say(number, title, detail). */
export const wirePagesTv = (fn) => (say = fn);

// ==================== HALL DA FAMA ====================
const covers = new Map(); // id -> image, for the scrambled channels
const inSight = new Set(); // the sets near the screen
let watcher = null;
let chosen = null; // the set under the pointer or the focus
let chosenId = "";

function coverOf(game) {
  if (!covers.has(game.id)) {
    const img = new Image();
    img.src = getCoverUrl(game);
    covers.set(game.id, img);
  }
  return covers.get(game.id);
}

/** A channel without signal: the cover is there, but sliced, shifted and in the wrong colors. */
function scramble(ctx, w, h, t, img) {
  ctx.fillStyle = "#333";
  ctx.fillRect(0, 0, w, h);
  if (img.complete && img.naturalWidth) {
    const beat = Math.floor(t * 14);
    const slices = 26;
    const k = Math.max(w / img.naturalWidth, h / img.naturalHeight);
    const iw = img.naturalWidth * k;
    const ih = img.naturalHeight * k;
    ctx.filter = `hue-rotate(${150 + 60 * Math.sin(t)}deg) invert(.85) saturate(1.8) contrast(1.15)`;
    for (let i = 0; i < slices; i++) {
      const y = (i * h) / slices;
      const off = (Math.sin(i * 0.9 + t * 5) * 0.3 + (chanceTv(i, beat) - 0.5) * 0.7) * w;
      const from = ((y + (ih - h) / 2) / ih) * img.naturalHeight;
      for (const wrap of [0, -iw, iw]) ctx.drawImage(img, 0, from, img.naturalWidth, h / slices / k, off + wrap + (w - iw) / 2, y, iw, h / slices + 1);
    }
    ctx.filter = "none";
  }
  paintNoiseTv(ctx, w, h, t, 0.16);
}

function setHtml(game) {
  const { screen, svg } = cabinetTv(game);
  const [x, y, w, h] = screen;
  const inside = game.completed
    ? `<canvas></canvas><div class="cov-c"><img src="${getCoverUrl(game)}" alt="" onerror="this.remove()" /></div>`
    : '<canvas></canvas><div class="bars-c"><b>?</b></div>';
  return `<div class="unit-c">${game.completed ? '<div class="lamp-c"></div>' : ""}${svg}<div class="scr-c crt-c" style="left:${x}%; top:${y}%; width:${w}%; height:${h}%;">${inside}<div class="gloss-c"></div></div>${game.completed ? sealTv : ""}</div>`;
}

/** The sets are only put together when their shelf gets near the screen. */
function furnish(entries) {
  for (const { target, isIntersecting } of entries) {
    const game = getGameById(target.dataset.set);
    if (!game) continue;
    if (isIntersecting) {
      if (!target.childElementCount) target.innerHTML = setHtml(game);
      inSight.add(target);
    } else {
      inSight.delete(target);
      if (target !== chosen) target.replaceChildren();
    }
  }
}

function chooseSet(el, quiet) {
  if (!el || el === chosen) return;
  chosen?.classList.remove("is-lit", "pad-first");
  chosen = el;
  chosenId = el.dataset.set;
  el.classList.add("is-lit", "pad-first");
  if (!quiet) sfxTv("move");
  tellSet();
}

function tellSet() {
  const game = chosen && getGameById(chosenId);
  if (!game) return;
  if (game.completed) {
    const when = `zerado${game.completions > 1 ? ` ${game.completions}x` : ""}${game.completedAt ? ` em ${formatIsoDateBr(game.completedAt)}` : ""}`;
    const facts = [game.consoleShortName, when, game.playtimeSeconds ? timeTv(game.playtimeSeconds) : ""].filter(Boolean).join(", ");
    say(channelTv(game), game.title, game.verdict ? `“${game.verdict}”` : facts);
    chosen.title = game.verdict ? `${facts}. “${game.verdict}”` : facts;
  }
  else say(channelTv(game), "Fora do ar", `${game.consoleShortName}. Zere o jogo para liberar o sinal`);
}

export const chosenSetTv = () => (chosen?.isConnected ? chosen : null);

export function layoutHallTv(hall, openFrom) {
  const games = lineupTv();
  const finished = games.filter((g) => g.completed);
  const done = finished.length;
  const clears = finished.reduce((sum, g) => sum + Math.max(1, g.completions || 1), 0);
  const hours = timeTv(finished.reduce((sum, g) => sum + (g.playtimeSeconds || 0), 0), "0 min");
  inSight.clear();
  watcher?.disconnect();
  chosen = null;
  if (!games.length) return;
  const shop = makeTv("section", "window-c");
  shop.append(makeTv("p", "window-note-c", `${done} de ${count(games.length, "canal", "canais")} no ar. ${done === games.length ? "A programação está completa." : "Os outros esperam você zerar o jogo."}${done ? ` Você zerou ${clears === 1 ? "uma vez" : `${clears} vezes`} e jogou ${hours} nesses canais.` : ""}`));
  const rack = makeTv("div", "rack-c");
  watcher = new IntersectionObserver(furnish, { root: els.mainCanvas, rootMargin: "300px 0px" });
  for (const game of games) {
    const el = makeTv("button", `set-c${game.completed ? " is-gold" : ""}`);
    el.dataset.set = game.id;
    el.tabIndex = -1;
    el.style.setProperty("--light", lightOfTv(game));
    el.setAttribute("aria-label", game.completed ? game.title : `Canal ${channelTv(game)}, fora do ar`);
    rack.append(el);
    watcher.observe(el);
  }
  shop.append(rack);
  hall.append(shop);
  rack.addEventListener("mousemove", (e) => chooseSet(e.target.closest(".set-c")));
  rack.addEventListener("monolith:focus", (e) => chooseSet(e.target.closest(".set-c"), true));
  rack.addEventListener("click", (e) => {
    const el = e.target.closest(".set-c");
    const game = el && getGameById(el.dataset.set);
    if (!game) return;
    chooseSet(el, true);
    if (game.completed) {
      openFrom(el.querySelector(".scr-c"));
      return nav.openGamePage(game.id);
    }
    sfxTv("nosignal");
    say(channelTv(game), "Sem sinal", "Zere este jogo para descobrir o que passa aqui");
    if (!calmTv.matches) el.animate([{ translate: "0" }, { translate: "-6px" }, { translate: "6px" }, { translate: "0" }], { duration: 300 });
  });
  const start = rack.querySelector(`[data-set="${CSS.escape(chosenId)}"]`) || rack.querySelector(".is-gold") || rack.firstChild;
  chooseSet(start, true);
  paintingTv("hall", paintHall);
}

export function showSetTv(id) {
  const el = els.mainCanvas.querySelector(`.set-c[data-set="${CSS.escape(id)}"]`);
  if (!el) return null;
  chooseSet(el, true);
  el.scrollIntoView({ block: "center" });
  if (!el.childElementCount) el.innerHTML = setHtml(getGameById(id));
  return el.querySelector(".scr-c");
}

export function dropPagesTv() {
  watcher?.disconnect();
  watcher = chosen = null;
  inSight.clear();
  paintingTv("hall", null);
  paintingTv("sky", null);
}

function paintHall(t) {
  const time = calmTv.matches ? 3 : t;
  for (const el of inSight) {
    const game = getGameById(el.dataset.set);
    const canvas = el.querySelector("canvas");
    if (!game || !canvas || (!game.completed && el !== chosen)) continue;
    const r = el.getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight) continue;
    const ctx = fitTv(canvas, 260);
    if (game.completed) paintSceneTv(ctx, canvas.width, canvas.height, phaseTv(game) + (time % 5000), game);
    else scramble(ctx, canvas.width, canvas.height, time, coverOf(game));
  }
}

// ==================== ESTATÍSTICAS: THE FORECAST ====================
const LEVELS = [
  ["Chuva", "Nenhum jogo ligado. Dia de chuva no controle."],
  ["Nublado", "Só uma passadinha rápida."],
  ["Sol entre nuvens", "Um tempinho bom de jogo."],
  ["Sol forte", "Mais de uma hora jogando."],
];
const DAY_NAMES = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const rays = (x, y, r) =>
  Array.from({ length: 8 }, (_, i) => {
    const a = (i * Math.PI) / 4;
    const at = (d) => `${(x + Math.cos(a) * d).toFixed(1)} ${(y + Math.sin(a) * d).toFixed(1)}`;
    return `<path d="M${at(r + 4)}L${at(r + 8)}"/>`;
  }).join("");
const sun = (x, y, r) => `<g stroke="#f2a71b" stroke-width="3" stroke-linecap="round">${rays(x, y, r)}</g><circle cx="${x}" cy="${y}" r="${r}" fill="#ffc93c"/>`;
const cloud = (c) => `<path d="M17 38a9 9 0 0 1 0-18 13 13 0 0 1 25-2 10 10 0 0 1 2 20z" fill="${c}" stroke="#8fa6b5" stroke-width="1.5"/>`;
const SIGNS = [
  `${cloud("#a9bac6")}<path d="M20 43l-2 5M30 43l-2 5M40 43l-2 5" stroke="#3d9bd8" stroke-width="3" stroke-linecap="round"/>`,
  cloud("#e6eef3"),
  sun(41, 17, 9) + cloud("#fff"),
  sun(30, 25, 12),
];

let week = 0; // weeks back from now
let day = 6;
let weather = 0; // what the sky shows now, on its way to the level of the day
let sky = null; // { canvas, days }

function weekDays() {
  const now = new Date();
  const sessions = state.library?.sessions || [];
  return Array.from({ length: 7 }, (_, i) => {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6 + i - week * 7);
    const from = date / 1000;
    const to = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1) / 1000;
    const played = sessions.filter((s) => (s.endedAt || s.startedAt) >= from && (s.endedAt || s.startedAt) < to);
    const sec = played.reduce((sum, s) => sum + (s.durationSec || 0), 0);
    return { date, played, sec, level: sec <= 0 ? 0 : sec < 900 ? 1 : sec < 3600 ? 2 : 3 };
  });
}

const oldestSession = () => Math.min(Infinity, ...(state.library?.sessions || []).map((s) => (s.endedAt || s.startedAt || Infinity) * 1000));
const nameOf = (d, i) => (!week && i === 6 ? "Hoje" : DAY_NAMES[d.date.getDay()]);

function tellDay(root) {
  const { days } = sky;
  const d = days[day];
  const [name, line] = LEVELS[d.level];
  root.querySelectorAll(".day-c").forEach((el, i) => {
    el.classList.toggle("is-on", i === day);
    el.classList.toggle("pad-first", i === day);
    el.setAttribute("aria-pressed", String(i === day));
  });
  const titles = [...new Set(d.played.map((s) => getGameById(s.gameId)?.title).filter(Boolean))];
  const shownTitles = titles.length > 3 ? `${titles.slice(0, 3).join(", ")} e mais ${titles.length - 3}` : titles.join(" e ");
  const total = days.reduce((sum, x) => sum + x.sec, 0);
  root.querySelector(".fore-c").innerHTML = `<h2>${nameOf(d, day)}: ${name.toLowerCase()}</h2><p>${titles.length ? `${timeTv(d.sec)} com ${escapeHtml(shownTitles)}.` : line}</p><p>Na semana: ${timeTv(total, "0 min")}.</p>`;
  say(String(d.date.getDate()).padStart(2, "0"), name, d.sec ? `${timeTv(d.sec)} de jogo` : "Nenhum jogo nesse dia");
}

function fillWeek(root) {
  sky.days = weekDays();
  const { days } = sky;
  root.querySelector(".week-c span").textContent = `${shortDate(days[0].date)} a ${shortDate(days[6].date)}`;
  const [older, newer] = root.querySelectorAll(".week-c button");
  older.disabled = +days[0].date <= oldestSession();
  newer.disabled = week === 0;
  root.querySelector(".days-c").innerHTML = days
    .map((d, i) => `<button type="button" class="day-c" data-day="${i}" title="${LEVELS[d.level][0]}"><b>${nameOf(d, i).slice(0, week || i < 6 ? 3 : 4)}</b><small>${shortDate(d.date)}</small><svg viewBox="0 0 60 50" aria-hidden="true">${SIGNS[d.level]}</svg><strong>${timeTv(d.sec, "0 min").replace("menos de", "&lt;")}</strong></button>`)
    .join("");
  tellDay(root);
}

function chooseDay(root, i, quiet) {
  if (i === day || !(i >= 0 && i <= 6)) return;
  day = i;
  if (!quiet) sfxTv("move");
  tellDay(root);
}

function turnWeek(root, by) {
  week = Math.max(0, week + by);
  sfxTv("page");
  fillWeek(root);
}

function thermometers() {
  const games = state.library?.games || [];
  const list = (state.library?.consoles || [])
    .map((c) => ({ ...c, sec: games.filter((g) => g.consoleId === c.id).reduce((sum, g) => sum + (g.playtimeSeconds || 0), 0) }))
    .filter((c) => games.some((g) => g.consoleId === c.id));
  const top = Math.max(1, ...list.map((c) => c.sec));
  const box = makeTv("div", "therms-c");
  box.innerHTML = list
    .map((c) => {
      const q = c.sec ? 6 + (74 * c.sec) / top : 0;
      return `<div class="therm-c" title="${escapeHtml(c.name)}: ${timeTv(c.sec, "0 min")}, ${count(c.gameCount || 0, "jogo", "jogos")}"><b>${timeTv(c.sec, "0").replace("menos de", "&lt;")}</b><svg viewBox="0 0 34 118" aria-hidden="true"><rect x="9" y="3" width="16" height="100" rx="8" fill="var(--well)"/><circle cx="17" cy="101" r="14" fill="var(--well)"/><circle cx="17" cy="101" r="9.5" fill="var(--sig)"/><rect x="13" y="${92 - q}" width="8" height="${q + 8}" rx="4" fill="var(--sig)"/></svg><span>${escapeHtml(c.shortName)}</span></div>`;
    })
    .join("");
  return box;
}

function newsline() {
  const games = state.library?.games || [];
  const total = games.reduce((sum, g) => sum + (g.playtimeSeconds || 0), 0);
  const top = games.reduce((best, g) => ((g.playtimeSeconds || 0) > (best?.playtimeSeconds || 0) ? g : best), null);
  const news = [
    `${count(games.length, "canal", "canais")} na programação`,
    `${timeTv(total, "0 min")} de jogo no total`,
    count(games.filter((g) => g.completed).length, "jogo zerado", "jogos zerados"),
    top ? `Campeão de audiência: ${top.title}, ${timeTv(top.playtimeSeconds)}` : "",
    `${count(games.filter((g) => !g.playtimeSeconds).length, "jogo", "jogos")} ainda sem estreia`,
  ];
  const once = news.filter(Boolean).map((n) => `<span>${escapeHtml(n)}</span>`).join("");
  return makeTv("div", "tick-c", `<div>${once}</div><div aria-hidden="true">${once}</div>`);
}

/** Puts the sky on top of the statistics page; the charts of the app stay below it. */
export function layoutForecastTv() {
  const page = els.mainCanvas.querySelector(".stats-page");
  const figures = page?.querySelector(".stats-kpi-grid");
  if (!figures) return;
  const root = makeTv("section", "sky-c", `<canvas aria-hidden="true"></canvas><div class="fore-c" aria-live="polite"></div><div class="week-c"><button type="button" aria-label="Semana anterior">${iconsTv.left}</button><span></span><button type="button" aria-label="Próxima semana">${iconsTv.right}</button></div><div class="days-c"></div>`);
  figures.before(root, newsline());
  sky = { canvas: root.firstChild, days: [] };
  fillWeek(root);
  weather = calmTv.matches ? sky.days[day].level : weather;
  root.addEventListener("click", (e) => {
    const at = e.target.closest(".day-c");
    if (at) return chooseDay(root, Number(at.dataset.day));
    const turn = e.target.closest(".week-c button");
    if (turn) turnWeek(root, turn === turn.parentElement.firstElementChild ? 1 : -1);
  });
  root.addEventListener("monolith:focus", (e) => e.target.matches(".day-c") && chooseDay(root, Number(e.target.dataset.day), true));
  const list = page.querySelector(".console-stat-list");
  if (list) list.replaceWith(thermometers());
  paintingTv("sky", (t, dt) => {
    if (!sky?.canvas.isConnected) return;
    const goal = sky.days[day].level;
    weather += (goal - weather) * (calmTv.matches ? 1 : Math.min(1, dt * 3));
    if (els.mainCanvas.scrollTop > root.offsetTop + root.offsetHeight) return;
    const { canvas } = sky;
    paintWeatherTv(fitTv(canvas, 1300), canvas.width, canvas.height, calmTv.matches ? 3 : t, weather, document.documentElement.dataset.color === "night");
  });
}
