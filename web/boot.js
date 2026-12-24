/* Monolith boot intro (~2.5s): the prism and its reflection meet on a mirrored floor, then the
 * light seam runs down the front edge (with a subtle chord) and the wordmark is revealed.
 * In the Monolith theme it is the start screen: it stays until a key, a click or a controller
 * button, then the seam opens the dark like a door. In the 8-bit theme it is a start screen too,
 * but js/start-8bit.js draws it. In the other themes it leaves by itself.
 * Preferences are cached in localStorage so the intro can decide instantly on first paint,
 * before the library/settings finish loading from the server.
 */
(() => {
  const CACHE_KEY = "monolith.bootPrefs";
  const RUN_MS = 2500;
  const CHORD_DELAY_MS = 900; // in sync with the light seam ignition (CSS delay 0.95s)
  const FADE_MS = 560;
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
  let finishTimer = null;
  let hideTimer = null;
  let audioTimer = null;
  let running = false;
  let gate = ""; // the theme whose start screen is up; empty when this is only the intro
  const GATED = ["monolith", "8bit"]; // themes with a start screen here
  const drawn = {}; // themes that draw their own: { start(idle), leave(done) }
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
    clearTimeout(finishTimer);
    clearTimeout(audioTimer);
    if (gate && gate !== "monolith") {
      const done = () => {
        hide();
        enter();
      };
      return drawn[gate] ? drawn[gate].leave(done) : done(); // pressed before the theme was loaded
    }
    if (gate) return openDoor();
    // Double-rAF guarantees the leave fade starts on a clean compositor frame
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        el.classList.add("boot-leaving");
        hideTimer = setTimeout(hide, FADE_MS);
      });
    });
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

    clearTimeout(finishTimer);
    clearTimeout(hideTimer);
    clearTimeout(audioTimer);
    el.classList.remove("boot-hidden", "boot-leaving", "boot-run");
    open = false;
    const theme = document.documentElement.dataset.theme || "monolith";
    gate = GATED.includes(theme) ? theme : "";
    const own = Boolean(gate) && gate !== "monolith";
    el.classList.toggle("boot-gate", gate === "monolith");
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

    if (!gate) finishTimer = setTimeout(finish, RUN_MS);
  }

  const NOT_A_PRESS = ["Shift", "Control", "Alt", "AltGraph", "Meta", "F5", "F11", "F12"];

  // Any click / key press enters, or skips the intro
  if (el) {
    el.addEventListener("click", finish);
    window.addEventListener(
      "keydown",
      (e) => {
        if (gate) {
          if (NOT_A_PRESS.includes(e.key) || e.ctrlKey || e.altKey || e.metaKey) return;
          e.preventDefault();
          e.stopImmediatePropagation(); // the page behind does not use this key
          if (!e.repeat) finish();
        } else if (running) {
          e.preventDefault();
          finish();
        }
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
