/* Canais theme, the channel: the page of a game is its set taking the whole screen, with the moving
   scenery behind and the information in the lower third, like on a TV show. */
import { state, els, nav } from "./state.js";
import { escapeHtml, formatRelativeTime, getCoverUrl } from "./api.js";
import { chanceTv, paintNoiseTv, paintSceneTv } from "./scene-canais.js";
import { calmTv, channelTv, fitTv, iconsTv, lightOfTv, makeTv, nowTv, paintingTv, phaseTv, sfxTv, timeTv, waitTv } from "./stage-canais.js";

const GROW = { duration: 430, easing: "cubic-bezier(.55, 0, .15, 1)", fill: "both" };
const LATE = { duration: 420, delay: 120, fill: "backwards", easing: "cubic-bezier(.2, 1.2, .4, 1)" };
const ROUND = "14% / 20%";

export const screenTv = makeTv("div", "chan-c", '<canvas></canvas><div class="pic-c"></div><div class="vig-c"></div><div class="frame-c"></div>');
export const messageTv = makeTv("div", "msg-c");
const canvas = screenTv.firstChild;
const picture = screenTv.querySelector(".pic-c");
export const coverTv = makeTv("img", "fly-c"); // the cover, on its way from the set to the page
coverTv.alt = "";

let shown = null; // the game on the whole screen
let zapAt = -9;
let goldAt = -9;
let run = 0; // a newer movement cancels the older one
let landed = null; // where the cover stopped after growing, for the page to take it from there
let messageRun = 0;

export const channelNowTv = () => shown;

function tuneScreen(game) {
  shown = game;
  picture.style.backgroundImage = game.bannerUrl ? `url("${game.bannerUrl}")` : "";
  screenTv.classList.toggle("is-gold", Boolean(game.completed));
  screenTv.classList.add("is-on");
  paintingTv("channel", paint);
}

function turnOff() {
  shown = null;
  screenTv.classList.remove("is-on", "is-over");
  paintingTv("channel", null);
}

export function resetChannelTv() {
  run++;
  messageRun++;
  landed = null;
  screenTv.getAnimations().forEach((a) => a.cancel());
  landCover();
  messageTv.classList.remove("is-on");
  turnOff();
}

function landCover() {
  coverTv.classList.remove("is-on");
  coverTv.getAnimations().forEach((a) => a.cancel());
}

const framed = (r) => ({ transform: `translate(${r.left}px, ${r.top}px) scale(${r.width / innerWidth}, ${r.height / innerHeight})`, borderRadius: ROUND });
const whole = { transform: "none", borderRadius: "0" };

/** The set in the wall grows until it is the whole screen. Resolves when the page can change. */
export async function growChannelTv(game, from, cover) {
  const mine = ++run;
  tuneScreen(game);
  sfxTv("open");
  if (calmTv.matches || !from) return true;
  screenTv.classList.add("is-over");
  const start = screenTv.animate([framed(from), whole], GROW);
  if (cover?.width) {
    coverTv.src = getCoverUrl(game);
    const high = Math.min(innerHeight * 0.42, cover.height * 2.4);
    const wide = (cover.width / cover.height) * high;
    coverTv.style.cssText = `left:${(innerWidth - wide) / 2}px; top:${(innerHeight - high) / 2}px; width:${wide}px; height:${high}px;`;
    coverTv.classList.add("is-on");
    const dx = cover.left + cover.width / 2 - innerWidth / 2;
    const dy = cover.top + cover.height / 2 - innerHeight / 2;
    coverTv.animate([{ transform: `translate(${dx}px, ${dy}px) scale(${cover.width / wide})` }, { transform: "none" }], GROW);
    landed = { left: (innerWidth - wide) / 2, top: (innerHeight - high) / 2, width: wide, height: high };
  }
  await start.finished.catch(() => {});
  return mine === run;
}

/** The whole screen shrinks back into its set. to: the element that receives it. */
export async function shrinkChannelTv(to) {
  const mine = ++run;
  landCover();
  screenTv.getAnimations().forEach((a) => a.cancel());
  if (!shown || calmTv.matches || !to) return turnOff();
  screenTv.classList.add("is-over");
  const r = to.getBoundingClientRect();
  const move = screenTv.animate([whole, framed(r)], { ...GROW, duration: 460 });
  await move.finished.catch(() => {});
  move.cancel();
  if (mine === run) turnOff();
}

function paint(t) {
  if (!shown) return;
  const ctx = fitTv(canvas);
  const { width: w, height: h } = canvas;
  const still = calmTv.matches;
  if (!shown.bannerUrl || t - zapAt < 0.3) paintSceneTv(ctx, w, h, phaseTv(shown) + (still ? 0 : t % 5000), shown);
  const age = t - zapAt;
  const covering = !still && age < 0.5;
  if (covering) paintNoiseTv(ctx, w, h, t, age < 0.24 ? 1 : 1 - (age - 0.24) / 0.26);
  picture.style.opacity = covering && age < 0.3 ? 0 : 1;
  const b = (t - goldAt) / 2.2;
  if (b >= 1 || still) return;
  for (let i = 0; i < 90; i++) {
    const a = chanceTv(i, 1) * Math.PI * 2;
    const d = b * (0.2 + chanceTv(i, 2)) * w * 0.5;
    ctx.globalAlpha = 1 - b;
    ctx.fillStyle = ["#ffd34d", "#fff0b8", "#f0a92e", "#fff"][i % 4];
    ctx.beginPath();
    ctx.arc(w / 2 + Math.cos(a) * d, h * 0.4 + Math.sin(a) * d * 0.7 + b * b * h * 0.4, ((4 + chanceTv(i, 3) * 9) * w) / 1400, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

export function celebrateTv() {
  goldAt = nowTv();
  sfxTv("gold");
}

// ==================== THE PAGE ====================
/** Rearranges the page of the game. how: "same" (it only refreshed), "zap", "open" or "roulette". */
export function layoutChannelTv(game, how, zap) {
  const page = els.mainCanvas.querySelector(".game-page");
  if (!page || page.querySelector(".first-c")) return;
  const take = (s) => page.querySelector(s);
  if (how === "zap") {
    zapAt = nowTv();
    run++;
    sfxTv("zap");
  }
  screenTv.getAnimations().forEach((a) => a.cancel());
  landCover();
  screenTv.classList.remove("is-over");
  tuneScreen(game);

  const first = makeTv("section", "first-c");
  first.style.setProperty("--acc", lightOfTv(game));
  const back = makeTv("button", "back-c", `${iconsTv.left}Voltar`);
  back.addEventListener("click", () => leaveChannelTv());
  const num = makeTv("div", "onum-c", `<b>${channelTv(game)}</b><small>${escapeHtml(game.consoleName)}</small>`);
  const keys = makeTv("div", "zaps-c");
  for (const [by, label, art] of [[-1, "Canal anterior", iconsTv.left], [1, "Próximo canal", iconsTv.right]]) {
    const b = makeTv("button", "zap-c", art);
    b.title = label;
    b.setAttribute("aria-label", label);
    b.addEventListener("click", () => zap(by));
    keys.append(b);
  }
  num.append(keys);

  const facts = makeTv("div", "facts-c");
  const fact = (text) => text && facts.append(Object.assign(document.createElement("span"), { textContent: text }));
  facts.append(...page.querySelectorAll(".gp-tag-live, .gp-tag-warn"));
  fact(game.releaseYear);
  (game.genres || []).forEach(fact);
  fact(timeTv(game.playtimeSeconds));
  if (game.lastPlayed) fact(formatRelativeTime(game.lastPlayed));
  fact(game.emulatorName);

  const info = makeTv("div", "info-c");
  const about = makeTv("div", "syn-c");
  const links = makeTv("div", "syn-links-c");
  links.append(...[take(".gp-wiki-link"), take("#gp-refresh-info-btn")].filter(Boolean));
  const refresh = links.querySelector("#gp-refresh-info-btn");
  if (refresh) refresh.textContent = "Atualizar informações";
  about.append(take("#gp-synopsis-box"));
  info.append(...[take(".gp-title-row"), facts, take(".gp-list-pills"), about, links].filter(Boolean));

  const bar = take(".gp-action-bar");
  const rating = bar.querySelector(".star-rating");
  const verdict = makeTv("span", "sig-c");
  verdict.textContent = game.rating ? `Sinal ${game.rating} de 5` : "Sem nota";
  rating?.append(verdict);
  if (rating) rating.title = "Sua nota: a força do sinal, de 1 a 5";

  const third = makeTv("div", "third-c", '<div class="tbg-c"></div>');
  third.append(take(".gp-cover-stage"), info, bar);
  first.append(back, num, third);

  const [, notes, shots] = page.querySelectorAll(".gp-sect");
  const more = makeTv("section", "more-c");
  more.append(notes, shots);
  page.prepend(first, more);
  if (how === "same" || calmTv.matches) {
    landed = null;
    return;
  }

  const slide = [{ opacity: 0, transform: "translateY(60px)" }, { opacity: 1, transform: "none" }];
  if (how === "zap") {
    third.animate([{ transform: "translateY(130%)" }, { transform: "none" }], { ...LATE, duration: 380 });
    num.animate([{ transform: "scale(1.25)" }, { transform: "none" }], { duration: 260 });
    return;
  }
  for (const el of [third.querySelector(".tbg-c"), info, bar]) el.animate(slide, LATE);
  for (const el of [back, num, more]) el.animate([{ opacity: 0 }, { opacity: 1 }], LATE);
  const stage = third.querySelector(".gp-cover-stage");
  const from = landed;
  landed = null;
  const fly = () => {
    const to = stage.getBoundingClientRect();
    if (!from || !to.width) return void stage.animate(slide, LATE);
    const dx = from.left + from.width / 2 - to.left - to.width / 2;
    const dy = from.top + from.height / 2 - to.top - to.height / 2;
    stage.animate([{ transform: `translate(${dx}px, ${dy}px) scale(${from.width / to.width})` }, { transform: "none" }], { duration: 420, easing: "cubic-bezier(.5, 0, .15, 1)", fill: "backwards" });
  };
  const img = stage.querySelector("img.card-cover-img");
  if (img && !img.complete) img.decode().then(fly, fly);
  else fly();
}

/** Where "Voltar" goes: the page the channel was opened from. */
let origin = "home";
export const setOriginTv = (view) => (origin = view);
export function leaveChannelTv() {
  sfxTv("back");
  if (origin === "lists") nav.openLibraryLists();
  else if (origin === "hof") nav.openLibraryHof();
  else if (origin === "library") nav.openLibraryHome();
  else if (origin !== "home") nav.openMainTab(origin);
  else nav.openLibraryHome();
}

// ==================== DRAWING LOTS ====================
/** The channels go by faster and faster, then slower, until they stop on the chosen game. */
export async function rollChannelsTv(picks, chosen, announce) {
  const mine = ++run;
  const title = els.mainCanvas.querySelector(".first-c .gp-title");
  const num = els.mainCanvas.querySelector(".onum-c b");
  const from = els.mainCanvas.querySelector(".onum-c small");
  const third = els.mainCanvas.querySelector(".third-c");
  third?.classList.add("is-rolling");
  const here = () => mine === run && title?.isConnected;
  for (let i = 0; i < picks.length && here(); i++) {
    tuneScreen(picks[i]);
    title.textContent = picks[i].title;
    num.textContent = channelTv(picks[i]);
    if (from) from.textContent = picks[i].consoleName;
    zapAt = nowTv() - 0.12;
    sfxTv("move");
    await waitTv(80 + i * i * 4);
  }
  if (here()) {
    tuneScreen(chosen);
    title.textContent = chosen.title;
    num.textContent = channelTv(chosen);
    if (from) from.textContent = chosen.consoleName;
    zapAt = nowTv();
    sfxTv("zap");
  }
  third?.classList.remove("is-rolling");
  announce();
}

// ==================== OPENING A GAME ====================
export async function announceLaunchTv(game) {
  const mine = ++messageRun;
  messageTv.innerHTML = `<b>${escapeHtml(game.title)}</b><span>Abrindo no ${escapeHtml(game.emulatorName || "emulador")}</span>`;
  messageTv.classList.add("is-on");
  await waitTv(2100);
  if (mine === messageRun) messageTv.classList.remove("is-on");
}
