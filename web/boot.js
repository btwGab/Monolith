/* Monolith boot intro (~2.5s): the prism and its reflection meet on a mirrored floor, then the
 * light seam runs down the front edge (with a subtle chord) and the wordmark is revealed.
 * Preferences are cached in localStorage so the intro can decide instantly on first paint,
 * before the library/settings finish loading from the server.
 */
(() => {
  const CACHE_KEY = "monolith.bootPrefs";
  const RUN_MS = 2500;
  const CHORD_DELAY_MS = 900; // in sync with the light seam ignition (CSS delay 0.95s)
  const FADE_MS = 560;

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
  }

  const el = document.getElementById("boot-intro");
  let finishTimer = null;
  let hideTimer = null;
  let audioTimer = null;
  let running = false;

  function finish() {
    if (!el || !running) return;
    running = false;
    clearTimeout(finishTimer);
    clearTimeout(audioTimer);
    // Double-rAF guarantees the leave fade starts on a clean compositor frame
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        el.classList.add("boot-leaving");
        hideTimer = setTimeout(() => {
          el.classList.remove("boot-run", "boot-leaving");
          el.classList.add("boot-hidden");
          el.setAttribute("aria-hidden", "true");
        }, FADE_MS);
      });
    });
  }

  function play({ force = false } = {}) {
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
    void el.offsetWidth; // restart CSS animations
    el.classList.add("boot-run");
    el.removeAttribute("aria-hidden");
    running = true;

    const audio = window.MonolithAudio;
    if (audio) {
      audio.configure(prefs.sound, typeof prefs.vol === "number" ? prefs.vol : undefined);
      audioTimer = setTimeout(() => audio.playBoot?.(), CHORD_DELAY_MS);
    }

    finishTimer = setTimeout(finish, RUN_MS);
  }

  // Skip instantly with any click / key press
  if (el) {
    el.addEventListener("click", finish);
    window.addEventListener(
      "keydown",
      (e) => {
        if (running) {
          e.preventDefault();
          finish();
        }
      },
      true
    );
  }

  window.MonolithBoot = { play, savePrefs, readPrefs };
  play();
})();
