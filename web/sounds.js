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
    medal: [[523, 0.09], [659, 0.09], [784, 0.09], [1047, 0.16], [784, 0.08], [1047, 0.12], [1175, 0.12], [1319, 0.4]],
    swap: [[784, 0.04], [587, 0.05]],
    level: [[587, 0.07], [740, 0.07], [880, 0.07], [1175, 0.14], [988, 0.07], [1175, 0.3]],
    power: [[1319, 0.07], [1976, 0.55]],
    start: [[392, 0.07], [523, 0.07], [659, 0.07], [784, 0.12], [659, 0.07], [784, 0.07], [1047, 0.4]],
  };
  // The other two voices: a triangle for the bass and noise for the hits.
  // Bass: [frequency, start, seconds, end frequency]. Hits: [seconds, gain, frequency, start]
  const CHIP_BASS = {
    play: [[98, 0, 0.36, 196], [196, 0.36, 0.24]],
    medal: [[131, 0, 0.27], [165, 0.27, 0.24], [196, 0.51, 0.12], [175, 0.63, 0.12], [131, 0.75, 0.45]],
    level: [[147, 0, 0.21], [147, 0.21, 0.14], [98, 0.35, 0.07], [147, 0.42, 0.35]],
    start: [[131, 0, 0.21], [98, 0.21, 0.12], [165, 0.33, 0.14], [131, 0.47, 0.45, 65]],
    land: [[140, 0, 0.12, 50]],
  };
  const CHIP_HITS = {
    play: [[0.05, 0.5, 5000, 0], [0.05, 0.5, 5000, 0.18], [0.22, 0.7, 1800, 0.36]],
    medal: [[0.05, 0.5, 5000, 0], [0.05, 0.5, 5000, 0.27], [0.3, 0.6, 6000, 0.75]],
    start: [[0.05, 0.5, 5000, 0], [0.05, 0.5, 5000, 0.21], [0.35, 0.6, 2400, 0.47]],
    land: [[0.09, 0.8, 700, 0]],
  };

  // The 16-bit theme: soft waves and noise through an echo, like the sound chips of the time
  let echo = null;
  function echoBus(c) {
    if (!echo) {
      echo = c.createGain();
      const tame = c.createBiquadFilter();
      const delay = c.createDelay(1);
      const dull = c.createBiquadFilter();
      const again = c.createGain();
      const wet = c.createGain();
      tame.type = dull.type = "lowpass";
      tame.frequency.value = 5200;
      dull.frequency.value = 2300;
      delay.delayTime.value = 0.115;
      again.gain.value = 0.36;
      wet.gain.value = 0.34;
      echo.connect(tame).connect(c.destination);
      tame.connect(delay).connect(dull).connect(again).connect(delay);
      dull.connect(wet).connect(c.destination);
    }
    echo.gain.value = masterVolume * 0.5;
    return echo;
  }

  function note16(c, freq, at, len, gain = 0.5, type = "triangle", endFreq = 0) {
    const t0 = c.currentTime + at;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, t0 + len);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.006);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + len);
    osc.connect(g).connect(echoBus(c));
    osc.start(t0);
    osc.stop(t0 + len + 0.02);
  }

  /** Without an output of its own it goes through the echo of the 16-bit theme. */
  function noise16(c, len, gain, freq, q = 0.8, at = 0, out = echoBus(c)) {
    const buf = c.createBuffer(1, Math.floor(c.sampleRate * len), c.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / ch.length);
    const src = c.createBufferSource();
    const flt = c.createBiquadFilter();
    const g = c.createGain();
    src.buffer = buf;
    flt.type = "bandpass";
    flt.frequency.value = freq;
    flt.Q.value = q;
    g.gain.value = gain;
    src.connect(flt).connect(g).connect(out);
    src.start(c.currentTime + at);
  }

  // Each note: [frequency, start, length, gain, wave, end frequency]
  const NOTES_16 = {
    move: [[1046, 0, 0.07, 0.24]],
    select: [[784, 0, 0.09, 0.4], [1175, 0.05, 0.18, 0.4]],
    play: [[784, 0, 0.09, 0.4], [1175, 0.05, 0.18, 0.4]],
    back: [[784, 0, 0.09, 0.35], [523, 0.05, 0.16, 0.35]],
    tab: [[659, 0, 0.07, 0.35], [988, 0.04, 0.14, 0.35]],
    toggle: [[880, 0, 0.06, 0.3], [660, 0.04, 0.1, 0.3]],
    eject: [[330, 0, 0.12, 0.35, "square", 620]],
    plug: [[130, 0, 0.14, 0.8, "triangle", 62], [1318, 0.09, 0.2, 0.22]],
    blow: [],
    jump: [[330, 0, 0.17, 0.35, "triangle", 880]],
    gem: [[1318, 0, 0.07, 0.3], [1976, 0.06, 0.3, 0.3]],
    tick: [[1568, 0, 0.03, 0.14, "square"]],
    step: [[523, 0, 0.05, 0.2]],
    // The logo of the start screen comes from far away, then lands
    flight: [[98, 0, 0.98, 0.3, "triangle", 523], [147, 0.1, 0.86, 0.14, "square", 784]],
    land: [
      [110, 0, 0.5, 0.9, "triangle", 41], [131, 0.02, 1.5, 0.5],
      ...[523, 659, 784, 988, 1318].map((freq, i) => [freq, 0.05 + i * 0.075, 1.5 - i * 0.12, 0.34]),
    ],
    start: [
      [523, 0, 0.24, 0.42], [659, 0.07, 0.24, 0.42], [784, 0.14, 0.24, 0.42], [1046, 0.21, 0.24, 0.42],
      [262, 0, 0.5, 0.4], [1318, 0.3, 0.6, 0.4], [392, 0.3, 0.6, 0.3],
    ],
    // A rising run and four chords, the last one held
    chest: [
      ...Array.from({ length: 12 }, (_, i) => [392 * 2 ** (i / 12), i * 0.055, 0.1, 0.24 + i * 0.012]),
      ...[[131, 523, 659, 784], [147, 587, 740, 880], [165, 659, 831, 988], [196, 784, 988, 1318]].flatMap((chord, i) =>
        chord.map((freq, voice) => [freq, 0.8 + [0, 0.16, 0.32, 0.5][i], i === 3 ? 1.3 : 0.17, voice ? 0.32 : 0.5])
      ),
    ],
  };
  const NOISES_16 = { eject: [0.07, 0.8, 900], plug: [0.09, 1.4, 420], blow: [0.42, 1.6, 1500, 0.4], flight: [0.95, 0.5, 1900, 0.5], land: [0.4, 1.3, 620] };

  // The Monolith theme's hall: low, glassy tones. Each one: [frequency, end frequency, seconds, gain, start]
  const HALL_TONES = {
    step: [[98, 92, 0.42, 0.24, 0], [784, 784, 0.3, 0.05, 0.05]],
    rise: [[110, 110, 0.9, 0.22, 0], [329.6, 329.6, 0.8, 0.07, 0.08]],
    enter: [[82.4, 164.8, 1.1, 0.24, 0], [329.6, 329.6, 1.1, 0.08, 0.14], [493.9, 493.9, 1.2, 0.07, 0.22], [987.8, 987.8, 1.1, 0.03, 0.3]],
    door: [110, 220, 329.6, 440, 659.3].map((f, i) => [f, f, 1.7 - i * 0.15, 0.2 - i * 0.03, i * 0.13]),
    gold: [523.3, 659.3, 784, 1046.5, 1318.5].map((f, i) => [f, f, 1.2, 0.09, i * 0.2]),
  };

  // The Canais theme: soft bubbles and little bells. Each one: [frequency, end frequency, seconds, gain, start, wave]
  const bells = (freqs, gap, dur, gain) => freqs.map((f, i) => [f, f, dur, gain, i * gap]);
  const TV_TONES = {
    move: [[560, 780, 0.09, 0.11, 0]],
    page: [[420, 640, 0.13, 0.13, 0], [620, 900, 0.13, 0.11, 0.06]],
    select: [[660, 990, 0.1, 0.11, 0]],
    back: [[700, 420, 0.16, 0.13, 0]],
    tab: [[480, 480, 0.1, 0.13, 0, "triangle"], [960, 960, 0.22, 0.07, 0.02]],
    toggle: [[620, 740, 0.08, 0.12, 0]],
    open: bells([523, 659, 784, 1047], 0.07, 0.5, 0.11),
    zap: [[330, 330, 0.1, 0.09, 0.18, "triangle"]],
    nosignal: [[200, 140, 0.22, 0.15, 0, "triangle"]],
    play: [[392, 392, 0.2, 0.13, 0], [587, 587, 0.2, 0.13, 0.12], [784, 784, 0.7, 0.15, 0.24]],
    gold: bells([659, 784, 988, 1319, 1568], 0.1, 0.9, 0.11),
    corner: bells([784, 988, 1175], 0.08, 0.6, 0.09),
    power: [[90, 50, 0.25, 0.4, 0], [2400, 5200, 0.4, 0.026, 0.05]],
  };
  // The static: [seconds, gain, frequency]
  const TV_STATIC = { open: [0.18, 0.11, 2600], zap: [0.24, 0.28, 2600], nosignal: [0.3, 0.22, 1200], power: [0.5, 0.26, 3800] };

  function play(kind = "select") {
    const c = ensureCtx();
    if (!c) return;

    try {
      const theme = document.documentElement.dataset.theme;
      if (theme === "16bit") {
        if (NOISES_16[kind]) noise16(c, ...NOISES_16[kind]);
        for (const n of NOTES_16[kind] || []) note16(c, ...n);
      } else if (theme === "8bit") {
        // The melody is a square wave, one note after the other: [frequency, seconds]
        let delay = 0;
        for (const [freq, dur] of CHIP_NOTES[kind] || []) {
          tone(c, { type: "square", freq, dur: dur + 0.02, gain: 0.09, delay });
          delay += dur;
        }
        for (const [freq, at, dur, endFreq = null] of CHIP_BASS[kind] || []) tone(c, { type: "triangle", freq, endFreq, dur, gain: 0.3, delay: at });
        for (const [dur, gain, freq, at] of CHIP_HITS[kind] || []) {
          const out = c.createGain();
          out.gain.value = masterVolume * 0.16;
          out.connect(c.destination);
          noise16(c, dur, gain, freq, 0.6, at, out);
        }
      } else if (theme === "canais") {
        for (const [freq, endFreq, dur, gain, delay, type] of TV_TONES[kind] || []) tone(c, { type, freq, endFreq, dur, gain, delay });
        if (TV_STATIC[kind]) {
          const out = c.createGain();
          out.gain.value = masterVolume;
          out.connect(c.destination);
          noise16(c, ...TV_STATIC[kind], 0.6, 0, out);
        }
      } else if (HALL_TONES[kind]) {
        for (const [freq, endFreq, dur, gain, delay] of HALL_TONES[kind]) tone(c, { freq, endFreq, dur, gain, delay });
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
  };
})();
