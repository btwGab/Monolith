/* Canais theme, the start screen: an old set in a dark living room. It turns on by itself and the
   logo wanders around the screen until a key is pressed; then the camera goes into the TV.
   boot.js decides when it is shown and which key leaves it; this file only draws. */
import { state } from "./state.js";
import { blendTv, chanceTv, paintNoiseTv } from "./scene-canais.js";
import { calmTv, lightOfTv, lineupTv, makeTv, nowTv, paintingTv, sfxTv } from "./stage-canais.js";

const W = 880; // the picture tube, in its own pixels
const H = 640;
const LOGO_W = 250;
const LOGO_H = 104;
const WAKES_AT = 4.5; // seconds until it turns on by itself
const TINTS = ["#ffffff", "#7fe3ff", "#ffb27a", "#a9f59b", "#ff9fd0", "#ffe37a", "#b9a8ff"];
const PRISM = new Path2D("M21 19l9.6 5.5v26L21 45zM43 19l-9.6 5.5v26L43 45zM32 12.6L43 19l-9.6 5.5h-2.8L21 19z");
const intro = document.getElementById("boot-intro");

/** The cases on the shelf have the colors of the library. */
function spines() {
  const colors = lineupTv().slice(0, 60).filter((_, i, all) => i % Math.ceil(all.length / 15) === 0).map(lightOfTv);
  let x = 1206;
  return Array.from({ length: 15 }, (_, i) => {
    const w = 13 + ((i * 7) % 8);
    const h = 74 + ((i * 13) % 18);
    const c = colors.length ? colors[i % colors.length] : TINTS[i % TINTS.length];
    const s = `<g style="filter:brightness(.55)"><rect x="${x}" y="${793 - h}" width="${w - 1.5}" height="${h}" rx="2" fill="${c}"/><rect x="${x + 2.5}" y="${793 - h + 9}" width="${w - 6.5}" height="16" rx="1.5" fill="#fff" opacity=".25"/></g>`;
    x += w;
    return s;
  }).join("");
}

const roomSvg = () => `<svg viewBox="-400 -200 2400 1300">
<defs>
<linearGradient id="wl-c" x1="0" y1="0" x2="0" y2="1">
<stop offset="0" stop-color="#141832"/>
<stop offset="1" stop-color="#232847"/></linearGradient>
<linearGradient id="wd-c" x1="0" y1="0" x2="0" y2="1">
<stop offset="0" stop-color="#5c4038"/>
<stop offset="1" stop-color="#38251f"/></linearGradient>
<linearGradient id="bd-c" x1="0" y1="0" x2="1" y2="1">
<stop offset="0" stop-color="#8d8f9d"/>
<stop offset=".5" stop-color="#5d5f6e"/>
<stop offset="1" stop-color="#363848"/></linearGradient>
<linearGradient id="fl-c" x1="0" y1="0" x2="0" y2="1">
<stop offset="0" stop-color="#2a2030"/>
<stop offset="1" stop-color="#120d18"/></linearGradient>
<radialGradient id="lt-c">
<stop offset="0" stop-color="#fff"/>
<stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>
  <rect x="-400" y="-200" width="2400" height="1100" fill="url(#wl-c)"/>
<g fill="#fff" opacity=".018">${Array.from({ length: 30 }, (_, i) => `<rect x="${-400 + i * 80}" y="-200" width="40" height="1100"/>`).join("")}</g>
  <g opacity=".2" fill="#8fb0ff" transform="translate(60 40) skewX(-14)">${Array.from({ length: 11 }, (_, i) => `<rect x="0" y="${i * 27}" width="300" height="15" rx="3"/>`).join("")}</g>
  <rect x="-400" y="868" width="2400" height="300" fill="url(#fl-c)"/>
<rect x="-400" y="858" width="2400" height="12" fill="#2f2438"/>
<ellipse class="glow2-c" cx="800" cy="930" rx="760" ry="90" fill="url(#lt-c)" opacity="0"/>
<ellipse class="glow-c" cx="800" cy="430" rx="900" ry="640" fill="url(#lt-c)" opacity="0"/>
  <path d="M250 868c-24-90-30-210-8-300M262 868c10-120 40-190 86-250M246 868c-40-80-90-130-130-190" stroke="#1d4a3c" stroke-width="7" fill="none"/>
<g fill="#256350">
<path d="M242 568c-44-60-30-130 4-170 34 46 36 118-4 170z"/>
<path d="M348 618c0-72 44-116 96-132 2 64-34 118-96 132z"/>
<path d="M116 678c-70-14-104-66-102-120 60 12 100 60 102 120z"/>
<path d="M250 740c-60-30-120-20-150 10 40 34 104 34 150-10z"/>
<path d="M262 760c40-50 100-60 144-36-30 46-90 62-144 36z"/></g>
<path d="M196 800h112l-14 76H210z" fill="#7a4a3c"/>
  <rect x="380" y="690" width="1160" height="16" rx="6" fill="#74524a"/>
<rect x="392" y="704" width="1136" height="100" fill="#251815"/>
<rect x="380" y="796" width="1160" height="66" rx="6" fill="url(#wd-c)"/>
<rect x="380" y="700" width="16" height="140" fill="#5c4038"/>
<rect x="1524" y="700" width="16" height="140" fill="#5c4038"/>
<rect x="1180" y="700" width="12" height="100" fill="#4a332c"/>
<rect x="430" y="860" width="34" height="22" fill="#2b1c18"/>
<rect x="1456" y="860" width="34" height="22" fill="#2b1c18"/>${spines()}
  <rect x="640" y="712" width="400" height="44" rx="6" fill="#15161f"/>
<rect x="662" y="724" width="150" height="12" rx="4" fill="#05060a"/>
<rect x="852" y="718" width="92" height="32" rx="6" fill="#04110d"/>
<rect x="960" y="727" width="58" height="8" rx="4" fill="#33364a"/>
  <rect x="430" y="746" width="170" height="50" rx="10" fill="#c9cbd8"/>
<rect x="430" y="774" width="170" height="22" rx="10" fill="#8e90a4"/>
<rect x="474" y="738" width="82" height="14" rx="4" fill="#5a5d74"/>
<circle cx="452" cy="784" r="4" fill="#ff5b52"/>
<path d="M590 784c70 60 10 100-60 130s-40 60 30 58" stroke="#0b0b12" stroke-width="6" fill="none"/>
  <g transform="translate(560 940)">
<path d="M10 30c4-30 30-34 50-26h50c22-8 46-4 50 26 4 34-16 44-34 26-10-10-20-12-41-12s-31 2-41 12c-18 18-38 8-34-26z" fill="#b9bccd"/>
<circle cx="42" cy="26" r="9" fill="#5a5d74"/>
<circle cx="122" cy="20" r="5" fill="#ff7a70"/>
<circle cx="134" cy="30" r="5" fill="#ffd25e"/></g>
  <path d="M700 178L560 -30M890 178L1050 -60" stroke="#8d90a5" stroke-width="6" stroke-linecap="round"/>
<circle cx="560" cy="-30" r="8" fill="#8d90a5"/>
<circle cx="1050" cy="-60" r="8" fill="#8d90a5"/>
<path d="M720 182q75-46 150 0z" fill="#2b2d3c"/>
  <path d="M520 176h560c44 0 58 14 60 56v390c0 46-14 60-58 60H518c-44 0-58-14-58-60V232c2-42 16-56 60-56z" fill="url(#bd-c)"/>
<path d="M512 208h576c16 0 22 6 22 22v396c0 16-6 22-22 22H512c-16 0-22-6-22-22V230c0-16 6-22 22-22z" fill="#1a1b26"/>
<circle class="led-c" cx="1088" cy="664" r="5" fill="#ff4d45"/>
<g fill="#24262f">${Array.from({ length: 12 }, (_, i) => `<rect x="${530 + i * 16}" y="656" width="8" height="16" rx="4"/>`).join("")}</g>
<rect x="560" y="680" width="80" height="14" fill="#14151d"/>
<rect x="960" y="680" width="80" height="14" fill="#14151d"/></svg>`;

const root = makeTv("div", "start-c", '<div class="room-c"></div><p class="start-hint-c"><span>Aperte qualquer tecla para ligar</span></p>');
const white = makeTv("div", "white-c");
const room = root.firstChild;
const hint = root.lastChild;
let parts = null;
let zoom = 1;
let mode = ""; // off (dark), wake (static), saver (the logo), go (leaving)
let since = 0;
let shelfFor = null; // the library the shelf was drawn with
const logo = { x: 0, y: 0, vx: 118, vy: 91, tint: 0, corners: 0, flash: -9 };

function furnish() {
  shelfFor = state.library;
  room.innerHTML = `${roomSvg()}<div class="tube-c crt-c"><canvas width="${W}" height="${H}"></canvas></div><div class="vcr-c"></div>`;
  const get = (s) => room.querySelector(s);
  parts = { ctx: get("canvas").getContext("2d"), glow: get(".glow-c"), glow2: get(".glow2-c"), led: get(".led-c"), stops: room.querySelectorAll("#lt-c stop"), clock: get(".vcr-c") };
}

function fitRoom() {
  zoom = Math.max(innerWidth / 1600, innerHeight / 900);
  room.style.transform = `translate(-50%, -50%) scale(${zoom})`;
}

function bounce(dt) {
  const right = W - LOGO_W;
  const floor = H - LOGO_H;
  logo.x += logo.vx * dt;
  logo.y += logo.vy * dt;
  const sideways = logo.x <= 0 || logo.x >= right;
  const upright = logo.y <= 0 || logo.y >= floor;
  if (sideways) {
    logo.x = Math.max(0, Math.min(right, logo.x));
    logo.vx *= -1;
  }
  if (upright) {
    logo.y = Math.max(0, Math.min(floor, logo.y));
    logo.vy *= -1;
  }
  const corner = (sideways && Math.min(logo.y, floor - logo.y) < 5) || (upright && Math.min(logo.x, right - logo.x) < 5);
  return { hit: sideways || upright, corner };
}

/** Plays the bounce backwards from a corner, so the logo is sure to hit one about 20 s later. */
function aimAtCorner() {
  Object.assign(logo, { x: 0, y: 0, vx: 118, vy: 91, corners: 0, flash: -9 });
  for (let i = 0; i < 2000; i++) bounce(0.01);
  logo.vx *= -1;
  logo.vy *= -1;
}

function paintOff(ctx, t) {
  // The window of the room, reflected on the dark glass
  ctx.globalAlpha = 0.09;
  ctx.fillStyle = "#cfe0ff";
  ctx.save();
  ctx.transform(1, 0, -0.2, 1, 190, 90);
  for (let i = 0; i < 7; i++) ctx.fillRect(0, i * 28, 190, 15);
  ctx.restore();
  ctx.globalAlpha = 1;
  if (t - since > WAKES_AT) turn("wake", t);
  return [0, "#9fc0ff"];
}

/** A line of light that opens into the static. */
function paintWaking(ctx, t) {
  const q = Math.min(1, (t - since) / 0.28);
  const h = q < 0.55 ? 5 : 5 + ((q - 0.55) / 0.45) * (H - 5);
  const w = Math.min(1, q / 0.5) * W;
  ctx.save();
  ctx.beginPath();
  ctx.rect((W - w) / 2, (H - h) / 2, w, h);
  ctx.clip();
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, W, H);
  if (q >= 1) paintNoiseTv(ctx, W, H, t);
  ctx.restore();
  if (mode === "wake" && t - since > 0.75) turn("saver", t);
  return [0.3 + 0.2 * q + (q >= 1 ? chanceTv(Math.floor(t * 24)) * 0.1 : 0), "#dfe9ff"];
}

function paintSaver(ctx, t, dt) {
  const { hit, corner } = calmTv.matches ? {} : bounce(dt);
  if (hit) logo.tint = (logo.tint + 1) % TINTS.length;
  if (corner) {
    logo.corners++;
    logo.flash = t;
    if (!document.hidden) sfxTv("corner");
  }
  const color = TINTS[logo.tint];
  const cx = logo.x + LOGO_W / 2;
  const cy = logo.y + LOGO_H / 2;
  const light = ctx.createRadialGradient(cx, cy, 10, cx, cy, 420);
  light.addColorStop(0, blendTv("#0a0f1e", color, 0.3));
  light.addColorStop(1, "#0a0f1e");
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, W, H);
  const party = Math.max(0, 1 - (t - logo.flash) / 1.6);
  for (let i = 0; party > 0 && i < 60; i++) {
    const a = chanceTv(i, logo.corners) * Math.PI * 2;
    const d = (1 - party) * (120 + chanceTv(i, 9) * 520);
    ctx.fillStyle = TINTS[i % 7];
    ctx.globalAlpha = party;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d + (1 - party) ** 2 * 160, 4 + chanceTv(i, 3) * 6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = color;
  ctx.save();
  ctx.translate(logo.x - 32, logo.y - 20);
  ctx.scale(2.02, 2.02);
  ctx.fill(PRISM);
  ctx.restore();
  ctx.font = '700 35px "Monolith Redonda"';
  ctx.textBaseline = "middle";
  ctx.fillText("Monolith", logo.x + 80, cy + 2);
  return [0.3 + party * 0.3, color];
}

function turn(to, t = nowTv()) {
  mode = to;
  since = t;
}

function paint(t, dt) {
  if (shelfFor !== state.library && mode !== "go") furnish(); // the library has just arrived
  const { ctx, glow, glow2, led, stops, clock } = parts;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.fillStyle = mode === "off" ? "#0d1016" : "#0a0f1e";
  ctx.fillRect(0, 0, W, H);
  const [power, color] = mode === "off" ? paintOff(ctx, t) : mode === "saver" ? paintSaver(ctx, t, dt) : paintWaking(ctx, t);
  ctx.globalAlpha = 0.16;
  ctx.fillStyle = "#000";
  for (let y = 0; y < H; y += 4) ctx.fillRect(0, y, W, 1.6);
  ctx.globalAlpha = 1;
  glow.setAttribute("opacity", power);
  glow2.setAttribute("opacity", power * 1.5);
  for (const s of stops) s.setAttribute("stop-color", color);
  led.setAttribute("fill", mode !== "off" ? "#4be08a" : Math.sin(t * 2.4) > -0.3 ? "#ff4d45" : "#7a2320");
  const d = new Date();
  clock.textContent = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/** idle: it came back by itself, so the set is already on. */
function start(idle) {
  room.getAnimations().forEach((a) => a.cancel());
  furnish();
  fitRoom();
  hint.style.opacity = "";
  aimAtCorner();
  turn(idle || calmTv.matches ? "saver" : "off");
  intro.append(root);
  window.addEventListener("resize", fitRoom);
  paintingTv("start", paint);
}

function leave(done) {
  const finish = () => {
    paintingTv("start", null);
    window.removeEventListener("resize", fitRoom);
    done();
    root.remove();
    room.getAnimations().forEach((a) => a.cancel());
  };
  hint.style.opacity = 0;
  sfxTv("power");
  if (calmTv.matches) return finish();
  turn("go");
  // Into the screen: its center is 26 units above the center of the room
  const near = Math.max(innerWidth / 470, innerHeight / 340);
  room.animate([{ transform: room.style.transform }, { transform: `translate(-50%, calc(-50% + ${26 * near}px)) scale(${near})` }], { duration: 950, delay: 420, easing: "cubic-bezier(.65, 0, .2, 1)", fill: "forwards" }).onfinish = finish;
  document.body.append(white);
  white.animate([{ opacity: 0 }, { opacity: 1 }, { opacity: 0 }], { duration: 760, delay: 1000, easing: "ease-in-out", fill: "backwards" }).onfinish = () => white.remove();
}

window.MonolithBoot?.use("canais", { start, leave });
