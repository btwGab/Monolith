/* The start screen: it stays until a key, a click or a controller button, and comes back when the
 * app is left alone. This file draws the one of the Monolith theme (~2.5s): the prism and its
 * reflection meet on a mirrored floor, then the light seam runs down the front edge (with a subtle
 * chord) and the wordmark is revealed. On the way out the seam opens the dark like a door.
 * The other themes draw their own, in js/start-16bit.js, js/start-8bit.js and
 * js/start-canais.js.
 * Preferences are cached in localStorage so it can decide instantly on first paint, before the
 * library/settings finish loading from the server.
 */
(() => {
  const CACHE_KEY = "monolith.bootPrefs";
  const CHORD_DELAY_MS = 900; // in sync with the light seam ignition (CSS delay 0.95s)
  const DOOR_MS = 1000; // same as the bootDoor animations
  const OPENS_AT_MS = 300; // when the page starts to show

  function readPrefs() {
    try {
      return JSON.parse(localStorage.getItem(CACHE_KEY) || "{}") || {};
    } catch (_) {
      return {};
    }
  }

  function savePrefs(patch) {
    try {
      const next = { ...readPrefs(), ...patch };
      localStorage.setItem(CACHE_KEY, JSON.stringify(next));
      document.documentElement.dataset.boot = next.intro === false ? "off" : "on";
    } catch (_) {}
    // The saved copy was missing or old: this is the start screen of another theme
    if (gate && patch.theme && patch.theme !== gate) finish();
  }

  const el = document.getElementById("boot-intro");
  let hideTimer = null;
  let audioTimer = null;
  let running = false;
  let gate = ""; // the theme whose start screen is up; empty when there is none
  const OWN = ["16bit", "8bit", "canais"]; // themes that draw their own
  const drawn = {}; // the ones already loaded: { start(idle), leave(done) }
  let open = false; // its door is already showing the page

  function hide() {
    el.classList.remove("boot-run", "boot-leaving", "boot-gate", "boot-own", "boot-forced");
    el.classList.add("boot-hidden");
    el.setAttribute("aria-hidden", "true");
    gate = "";
  }

  function enter() {
    open = true;
    document.dispatchEvent(new CustomEvent("monolith:enter"));
  }

  /** The seam grows to the height of the screen and the dark opens to both sides. */
  function openDoor() {
    const seam = el.querySelector(".boot-seam").getBoundingClientRect();
    el.style.setProperty("--seam-y", `${seam.top + seam.height / 2}px`);
    el.style.setProperty("--seam-k", String(seam.height / Math.max(1, innerHeight)));
    el.classList.add("boot-leaving");
    window.MonolithAudio?.play("enter");
    setTimeout(enter, OPENS_AT_MS);
    hideTimer = setTimeout(hide, DOOR_MS);
  }

  function finish() {
    if (!el || !running) return;
    running = false;
    clearTimeout(audioTimer);
    if (OWN.includes(gate)) {
      const done = () => {
        hide();
        enter();
      };
      return drawn[gate] ? drawn[gate].leave(done) : done(); // pressed before the theme was loaded
    }
    openDoor();
  }

  /** force: shows it even when turned off. idle: comes back after a while without use, in silence. */
  function play({ force = false, idle = false } = {}) {
    if (!el) return;
    const prefs = readPrefs();
    if (!force && prefs.intro === false) {
      el.classList.add("boot-hidden");
      el.classList.remove("boot-run");
      return;
    }

    clearTimeout(hideTimer);
    clearTimeout(audioTimer);
    el.classList.remove("boot-hidden", "boot-leaving", "boot-run");
    open = false;
    gate = document.documentElement.dataset.theme || "monolith";
    const own = OWN.includes(gate);
    el.classList.toggle("boot-gate", !own);
    el.classList.toggle("boot-own", own);
    el.classList.toggle("boot-forced", force);
    void el.offsetWidth; // restart CSS animations
    el.classList.add("boot-run");
    el.removeAttribute("aria-hidden");
    running = true;
    const audio = window.MonolithAudio;
    if (audio && !idle) audio.configure(prefs.sound, typeof prefs.vol === "number" ? prefs.vol : undefined);
    if (own) return void drawn[gate]?.start(idle);
    if (idle) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 700, easing: "ease-out" });

    if (audio && !idle) audioTimer = setTimeout(() => audio.playBoot?.(), CHORD_DELAY_MS);
  }

  const NOT_A_PRESS = ["Shift", "Control", "Alt", "AltGraph", "Meta", "F5", "F11", "F12"];

  // Any click / key press enters
  if (el) {
    el.addEventListener("click", finish);
    window.addEventListener(
      "keydown",
      (e) => {
        if (!gate || NOT_A_PRESS.includes(e.key) || e.ctrlKey || e.altKey || e.metaKey) return;
        e.preventDefault();
        e.stopImmediatePropagation(); // the page behind does not use this key
        if (!e.repeat) finish();
      },
      true
    );
  }

  window.MonolithBoot = {
    play,
    savePrefs,
    readPrefs,
    /** A theme loaded after this file brings its own start screen. */
    use(theme, screen) {
      drawn[theme] = screen;
      if (running && gate === theme) screen.start(false);
    },
    /** Whether the page is completely behind it. */
    covers: () => Boolean(el) && !el.classList.contains("boot-hidden") && !open,
    /** A controller button: the start screen uses it to enter. */
    takesInput() {
      if (!gate) return false;
      finish();
      return true;
    },
  };
  play();
})();
