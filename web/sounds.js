/* Zero-dependency Web Audio API console UI sound engine (Switch & PS5 inspired) */
(() => {
  let ctx = null;
  let profile = "switch"; // off | switch | ps5
  let masterVolume = 0.45;

  function ensureCtx() {
    if (profile === "off") return null;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function tone(c, { type = "sine", freq = 500, endFreq = null, dur = 0.06, gain = 0.14, delay = 0 }) {
    const t0 = c.currentTime + delay;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + dur);
    }
    const peak = Math.max(0.0001, gain * masterVolume);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(peak, t0 + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    osc.connect(g);
    g.connect(c.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.015);
  }

  const CHIP_NOTES = {
    move: [[880, 0.03]],
    select: [[660, 0.05], [990, 0.07]],
    back: [[660, 0.05], [440, 0.08]],
    tab: [[523, 0.05], [784, 0.07]],
    toggle: [[740, 0.05], [587, 0.06]],
    play: [[196, 0.06], [262, 0.06], [330, 0.06], [392, 0.06], [523, 0.06], [659, 0.06], [784, 0.2]],
    medal: [[523, 0.09], [659, 0.09], [784, 0.09], [1047, 0.16], [784, 0.08], [1047, 0.3]],
  };

  function play(kind = "select") {
    const c = ensureCtx();
    if (!c) return;

    try {
      if (document.documentElement.dataset.theme === "8bit") {
        // The 8-bit theme has one voice: a square wave. Each note is [frequency, seconds]
        let delay = 0;
        for (const [freq, dur] of CHIP_NOTES[kind] || []) {
          tone(c, { type: "square", freq, dur: dur + 0.02, gain: 0.09, delay });
          delay += dur;
        }
      } else if (profile === "switch") {
        // Tactile Nintendo Switch-inspired crisp pops & wooden clicks
        switch (kind) {
          case "move":
            tone(c, { type: "triangle", freq: 520, endFreq: 380, dur: 0.032, gain: 0.12 });
            break;
          case "select":
            tone(c, { type: "sine", freq: 680, endFreq: 960, dur: 0.055, gain: 0.16 });
            tone(c, { type: "triangle", freq: 1020, endFreq: 1320, dur: 0.045, gain: 0.08, delay: 0.025 });
            break;
          case "back":
            tone(c, { type: "sine", freq: 440, endFreq: 260, dur: 0.055, gain: 0.14 });
            break;
          case "tab":
            tone(c, { type: "triangle", freq: 620, endFreq: 780, dur: 0.045, gain: 0.13 });
            break;
          case "toggle":
            tone(c, { type: "sine", freq: 740, endFreq: 560, dur: 0.04, gain: 0.12 });
            break;
          case "play":
            // Signature Switch "click-snap" launch confirmation
            tone(c, { type: "triangle", freq: 587, endFreq: 880, dur: 0.07, gain: 0.18 });
            tone(c, { type: "sine", freq: 1175, endFreq: 1568, dur: 0.11, gain: 0.14, delay: 0.055 });
            break;
        }
      } else if (profile === "ps5") {
        // Airy PS5-inspired glassy harmonic chimes
        switch (kind) {
          case "move":
            tone(c, { type: "sine", freq: 392, endFreq: 440, dur: 0.045, gain: 0.1 });
            break;
          case "select":
            tone(c, { type: "sine", freq: 523.25, endFreq: 523.25, dur: 0.1, gain: 0.13 });
            tone(c, { type: "sine", freq: 783.99, endFreq: 783.99, dur: 0.13, gain: 0.1, delay: 0.025 });
            break;
          case "back":
            tone(c, { type: "sine", freq: 392, endFreq: 293.66, dur: 0.09, gain: 0.12 });
            break;
          case "tab":
            tone(c, { type: "sine", freq: 493.88, endFreq: 587.33, dur: 0.08, gain: 0.11 });
            break;
          case "toggle":
            tone(c, { type: "sine", freq: 659.25, endFreq: 587.33, dur: 0.06, gain: 0.1 });
            break;
          case "play":
            tone(c, { type: "sine", freq: 440, endFreq: 440, dur: 0.14, gain: 0.14 });
            tone(c, { type: "sine", freq: 659.25, endFreq: 659.25, dur: 0.18, gain: 0.12, delay: 0.045 });
            tone(c, { type: "sine", freq: 880, endFreq: 880, dur: 0.24, gain: 0.1, delay: 0.095 });
            break;
        }
      }
    } catch (_) {}
  }

  // Cartridge sounds for the 16-bit theme (any profile except "off"): plastic clack and a blow
  function cartridge(kind) {
    const c = ensureCtx();
    if (!c) return;
    const spec = {
      in: { dur: 0.09, filter: "lowpass", freq: 1500, gain: 0.42, decay: 4 },
      out: { dur: 0.05, filter: "lowpass", freq: 3200, gain: 0.34, decay: 4 },
      blow: { dur: 0.26, filter: "bandpass", freq: 900, gain: 0.2, decay: 1 },
    }[kind];
    if (!spec) return;
    try {
      const frames = Math.floor(c.sampleRate * spec.dur);
      const buf = c.createBuffer(1, frames, c.sampleRate);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < frames; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / frames) ** spec.decay;
      const src = c.createBufferSource();
      const flt = c.createBiquadFilter();
      const g = c.createGain();
      src.buffer = buf;
      flt.type = spec.filter;
      flt.frequency.value = spec.freq;
      g.gain.value = spec.gain * masterVolume;
      src.connect(flt).connect(g).connect(c.destination);
      src.start();
      if (kind === "in") tone(c, { type: "square", freq: 150, endFreq: 60, dur: 0.09, gain: 0.14 });
    } catch (_) {}
  }

  // Monolith boot chord: soft low swell + airy rising fifth/octave shimmer (respects "off")
  function playBoot() {
    const c = ensureCtx();
    if (!c) return;
    try {
      tone(c, { type: "sine", freq: 110, endFreq: 110, dur: 1.55, gain: 0.16 });
      tone(c, { type: "triangle", freq: 220, endFreq: 220, dur: 1.4, gain: 0.07, delay: 0.04 });
      tone(c, { type: "sine", freq: 329.63, endFreq: 329.63, dur: 1.35, gain: 0.09, delay: 0.18 });
      tone(c, { type: "sine", freq: 440, endFreq: 440, dur: 1.25, gain: 0.08, delay: 0.34 });
      tone(c, { type: "sine", freq: 659.25, endFreq: 659.25, dur: 1.15, gain: 0.06, delay: 0.5 });
      tone(c, { type: "sine", freq: 1318.5, endFreq: 1760, dur: 0.85, gain: 0.025, delay: 0.68 });
    } catch (_) {}
  }

  window.MonolithAudio = {
    configure(newProfile, newVol) {
      if (newProfile && ["off", "switch", "ps5"].includes(newProfile)) profile = newProfile;
      if (typeof newVol === "number" && !Number.isNaN(newVol)) {
        masterVolume = Math.max(0.05, Math.min(1.0, newVol));
      }
    },
    play,
    playBoot,
    cartridge,
  };
})();
