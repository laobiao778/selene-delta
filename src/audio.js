/*
 * SELENE-Δ — procedural soundscape
 * Everything is synthesized with WebAudio: no files, no samples, no network.
 * Chain: buses (sfx / ambient / music + reverb send) → limiter → master gain → out.
 * Nothing plays until init() is called from a user gesture. All public methods are
 * guarded and never throw; if WebAudio is unavailable they become no-ops.
 */
(function () {
  'use strict';
  const MG = window.MG;
  const U = MG.U;
  const audio = (MG.systems.audio = {});

  const clamp = U.clamp;
  const PI2 = Math.PI * 2;

  /* ------------------------------------------------------------------ */
  /* State                                                              */
  /* ------------------------------------------------------------------ */
  const A = {
    ready: false,
    failed: false,
    inited: false,
    ac: null,
    limiter: null,
    master: null,
    sfxBus: null,
    ambBus: null,
    musicBus: null,
    reverbIn: null,
    reverbOut: null,
    noise: null,
    muted: false,
    masterLevel: 0.85,
    // ambient bed
    bed: null,
    fan: null,
    // engine
    engine: null,
    // music pad
    pad: null,
    padVoices: [],
    // runtime
    ambTimer: 26,
    t: 0,
    lastErr: null
  };

  /* ------------------------------------------------------------------ */
  /* Small builders                                                      */
  /* ------------------------------------------------------------------ */
  function makeNoiseBuffer(ac, seconds) {
    const len = Math.max(1, Math.floor(ac.sampleRate * (seconds || 3)));
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const d = buf.getChannelData(0);
    // Slightly brown-ish noise sounds more like dust/air than pure white.
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      last = (last + 0.03 * w) / 1.03;
      d[i] = w * 0.55 + last * 0.7;
    }
    return buf;
  }

  function makeImpulse(ac, seconds, decay) {
    const len = Math.max(1, Math.floor(ac.sampleRate * seconds));
    const buf = ac.createBuffer(2, len, ac.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const k = 1 - i / len;
        d[i] = (Math.random() * 2 - 1) * Math.pow(k, decay) * (i < 40 ? i / 40 : 1);
      }
    }
    return buf;
  }

  function now() { return A.ac ? A.ac.currentTime : 0; }

  function sendTo(node, amount, reverbOnly) {
    if (!A.ac) return;
    if (amount > 0 && A.reverbIn) {
      const g = A.ac.createGain();
      g.gain.value = amount;
      node.connect(g);
      g.connect(A.reverbIn);
    }
    if (!reverbOnly) node.connect(A.sfxBus);
  }

  /** Simple one-shot oscillator with an attack/decay envelope. */
  function tone(o) {
    if (!A.ready) return null;
    const ac = A.ac;
    const t = now() + (o.delay || 0);
    const dur = Math.max(0.02, o.dur || 0.3);
    const atk = Math.max(0.002, o.atk == null ? 0.008 : o.atk);
    const osc = ac.createOscillator();
    osc.type = o.type || 'sine';
    const f = Math.max(10, o.freq || 440);
    osc.frequency.setValueAtTime(f, t);
    if (o.to != null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(10, o.to), t + dur * (o.glide == null ? 0.85 : o.glide));
    }
    if (o.detune) osc.detune.setValueAtTime(o.detune, t);
    const g = ac.createGain();
    const peak = Math.max(0.0002, o.gain == null ? 0.15 : o.gain);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(atk + 0.02, dur));
    osc.connect(g);
    let out = g;
    if (o.pan && ac.createStereoPanner) {
      const p = ac.createStereoPanner();
      p.pan.setValueAtTime(clamp(o.pan, -1, 1), t);
      g.connect(p);
      out = p;
    }
    if (o.bus) out.connect(o.bus);
    else out.connect(A.sfxBus);
    if (o.send) sendTo(out, o.send, true);
    osc.start(t);
    osc.stop(t + dur + 0.12);
    return osc;
  }

  /** One-shot noise burst through a filter. */
  function noiseHit(o) {
    if (!A.ready) return null;
    const ac = A.ac;
    const t = now() + (o.delay || 0);
    const dur = Math.max(0.03, o.dur || 0.3);
    const src = ac.createBufferSource();
    src.buffer = A.noise;
    src.loop = true;
    const filt = ac.createBiquadFilter();
    filt.type = o.filter || 'bandpass';
    const f0 = Math.max(30, o.freq || 900);
    filt.frequency.setValueAtTime(f0, t);
    if (o.to != null) filt.frequency.exponentialRampToValueAtTime(Math.max(30, o.to), t + dur);
    filt.Q.value = o.q == null ? 1.0 : o.q;
    const g = ac.createGain();
    const peak = Math.max(0.0002, o.gain == null ? 0.08 : o.gain);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + (o.atk == null ? 0.01 : o.atk));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filt); filt.connect(g);
    if (o.bus) g.connect(o.bus);
    else g.connect(A.sfxBus);
    if (o.send) sendTo(g, o.send, true);
    src.start(t, Math.random() * 1.5);
    src.stop(t + dur + 0.1);
    return src;
  }

  /* ------------------------------------------------------------------ */
  /* Ambient bed                                                        */
  /* ------------------------------------------------------------------ */
  function startBed() {
    if (!A.ready || A.bed) return;
    const ac = A.ac;
    const out = ac.createGain();
    out.gain.setValueAtTime(0.0001, ac.currentTime);
    out.gain.linearRampToValueAtTime(0.055, ac.currentTime + 7);
    out.connect(A.ambBus);

    const lp = ac.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 150;
    lp.Q.value = 0.6;
    lp.connect(out);

    // Two detuned low oscillators, slowly evolving
    const a = ac.createOscillator();
    a.type = 'sine';
    a.frequency.value = 41.2;
    a.detune.value = -6;
    const ag = ac.createGain();
    ag.gain.value = 0.75;
    a.connect(ag); ag.connect(lp);

    const b = ac.createOscillator();
    b.type = 'triangle';
    b.frequency.value = 61.7;
    b.detune.value = 7;
    const bg = ac.createGain();
    bg.gain.value = 0.32;
    b.connect(bg); bg.connect(lp);

    // very low sub
    const sub = ac.createOscillator();
    sub.type = 'sine';
    sub.frequency.value = 30.9;
    const sg = ac.createGain();
    sg.gain.value = 0.22;
    sub.connect(sg); sg.connect(out);

    // slow LFO opens/closes the bed filter — "breathing" of a vast space
    const lfo = ac.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 0.031;
    const lfoG = ac.createGain();
    lfoG.gain.value = 62;
    lfo.connect(lfoG); lfoG.connect(lp.frequency);

    // Suit-fan / air noise, barely audible
    const fanSrc = ac.createBufferSource();
    fanSrc.buffer = A.noise;
    fanSrc.loop = true;
    const fanLp = ac.createBiquadFilter();
    fanLp.type = 'lowpass';
    fanLp.frequency.value = 520;
    fanLp.Q.value = 0.4;
    const fanG = ac.createGain();
    fanG.gain.setValueAtTime(0.0001, ac.currentTime);
    fanG.gain.linearRampToValueAtTime(0.0055, ac.currentTime + 4);
    fanSrc.connect(fanLp); fanLp.connect(fanG); fanG.connect(A.ambBus);
    const fanLfo = ac.createOscillator();
    fanLfo.type = 'sine';
    fanLfo.frequency.value = 0.043;
    const fanLfoG = ac.createGain();
    fanLfoG.gain.value = 0.0018;
    fanLfo.connect(fanLfoG); fanLfoG.connect(fanG.gain);

    a.start(); b.start(); sub.start(); lfo.start(); fanSrc.start(); fanLfo.start();
    A.bed = { out, lp, osc: [a, b, sub, lfo, fanLfo], fan: fanSrc };
    A.fan = fanG;
  }

  /* ------------------------------------------------------------------ */
  /* Engine hum                                                         */
  /* ------------------------------------------------------------------ */
  // Idle targets: a very quiet hum exists even before the first engine() call.
  const ENG = {
    cur: { level: 0.03, hum: 46, whine: 168, whineLevel: 0.01, rumble: 0.024, crunch: 0, cutoff: 240 },
    tgt: { level: 0.03, hum: 46, whine: 168, whineLevel: 0.01, rumble: 0.024, crunch: 0, cutoff: 240 }
  };

  function startEngine() {
    if (!A.ready || A.engine) return;
    const ac = A.ac;
    const out = ac.createGain();
    out.gain.value = 0.0001;
    out.connect(A.sfxBus);

    const hum = ac.createOscillator();
    hum.type = 'sine';
    hum.frequency.value = 55;
    const humG = ac.createGain();
    humG.gain.value = 0.5;
    hum.connect(humG); humG.connect(out);

    // harmonic 55 Hz layer so it reads as a motor, not a pure tone
    const hum2 = ac.createOscillator();
    hum2.type = 'triangle';
    hum2.frequency.value = 82.5;
    const hum2G = ac.createGain();
    hum2G.gain.value = 0.16;
    hum2.connect(hum2G); hum2G.connect(out);

    const whine = ac.createOscillator();
    whine.type = 'triangle';
    whine.frequency.value = 168;
    const whineG = ac.createGain();
    whineG.gain.value = 0.02;
    whine.connect(whineG); whineG.connect(out);

    // low rumble noise
    const rumbleSrc = ac.createBufferSource();
    rumbleSrc.buffer = A.noise;
    rumbleSrc.loop = true;
    const rumbleLp = ac.createBiquadFilter();
    rumbleLp.type = 'lowpass';
    rumbleLp.frequency.value = 260;
    rumbleLp.Q.value = 0.5;
    const rumbleG = ac.createGain();
    rumbleG.gain.value = 0.06;
    rumbleSrc.connect(rumbleLp); rumbleLp.connect(rumbleG); rumbleG.connect(out);

    // regolith crunch: band-limited noise tracking speed
    const crunchSrc = ac.createBufferSource();
    crunchSrc.buffer = A.noise;
    crunchSrc.loop = true;
    const crunchBp = ac.createBiquadFilter();
    crunchBp.type = 'bandpass';
    crunchBp.frequency.value = 1300;
    crunchBp.Q.value = 0.9;
    const crunchG = ac.createGain();
    crunchG.gain.value = 0.0001;
    crunchSrc.connect(crunchBp); crunchBp.connect(crunchG); crunchG.connect(out);

    // Slow wobble on the hum, like an unbalanced motor
    const wob = ac.createOscillator();
    wob.type = 'sine';
    wob.frequency.value = 0.9;
    const wobG = ac.createGain();
    wobG.gain.value = 0.7;
    wob.connect(wobG); wobG.connect(hum.frequency);

    hum.start(); hum2.start(); whine.start(); rumbleSrc.start(); crunchSrc.start(); wob.start();
    A.engine = { out, hum, hum2, whine, whineG, rumbleG, crunchG, rumbleLp, crunchBp, whineFreq: whine.frequency };
  }

  /* ------------------------------------------------------------------ */
  /* Music pad (setRelayTone)                                           */
  /* ------------------------------------------------------------------ */
  const PAD_NOTES = [73.42, 110.0, 146.83, 220.0]; // D2 · A2 · D3 · A3
  function startPad() {
    if (!A.ready || A.pad) return;
    const ac = A.ac;
    const out = ac.createGain();
    out.gain.value = 0.0001;
    out.connect(A.musicBus);
    const lp = ac.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1000;
    lp.Q.value = 0.5;
    lp.connect(out);
    A.pad = { out, lp };
  }

  function setPadLevel(n) {
    startPad();
    if (!A.pad) return;
    const ac = A.ac, t = ac.currentTime;
    const notes = PAD_NOTES.slice(0, clamp(n | 0, 0, PAD_NOTES.length));
    // Add missing voices
    for (let i = 0; i < notes.length; i++) {
      if (A.padVoices[i]) continue;
      const f = notes[i];
      const osc = ac.createOscillator();
      osc.type = i % 2 ? 'triangle' : 'sine';
      osc.frequency.value = f;
      osc.detune.value = i === 1 ? 5 : i === 3 ? -4 : 0;
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(i === 0 ? 0.1 : 0.07, t + 4.5);
      osc.connect(g); g.connect(A.pad.lp);
      osc.start(t);
      A.padVoices[i] = { osc, g, f };
    }
    // Fade out extras
    for (let i = notes.length; i < A.padVoices.length; i++) {
      const v = A.padVoices[i];
      if (!v) continue;
      v.g.gain.cancelScheduledValues(t);
      v.g.gain.setValueAtTime(Math.max(0.0001, v.g.gain.value), t);
      v.g.gain.exponentialRampToValueAtTime(0.0001, t + 2.5);
      try { v.osc.stop(t + 2.7); } catch (e) { /* already stopped */ }
      A.padVoices[i] = null;
    }
    if (n > 0) {
      A.pad.out.gain.cancelScheduledValues(t);
      A.pad.out.gain.setValueAtTime(Math.max(0.0001, A.pad.out.gain.value), t);
      A.pad.out.gain.linearRampToValueAtTime(0.05 + 0.035 * notes.length, t + 3.5);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Ambient random events                                              */
  /* ------------------------------------------------------------------ */
  function creak() {
    if (!A.ready) return;
    const t = now();
    const base = 180 + Math.random() * 260;
    // resonant metal creak: noise through a high-Q bandpass sliding down
    noiseHit({ freq: base, to: base * 0.42, dur: 2.2 + Math.random() * 1.6, q: 12, gain: 0.012, send: 0.5 });
    // tiny low thud underneath
    tone({ freq: 62, to: 44, dur: 1.3, gain: 0.02, atk: 0.05, type: 'sine', send: 0.35 });
    // a second, detuned creak a little later
    noiseHit({ delay: 0.45 + Math.random() * 0.7, freq: base * 1.31, to: base * 0.6, dur: 1.6, q: 9, gain: 0.008, send: 0.5 });
    if (A.bed && A.bed.lp) {
      const f = A.bed.lp.frequency;
      f.cancelScheduledValues(t);
      f.setValueAtTime(f.value, t);
      f.linearRampToValueAtTime(f.value + 25, t + 2.4);
    }
  }

  function distantPing() {
    if (!A.ready) return;
    const f = 620 + Math.random() * 900;
    tone({ freq: f, dur: 3.6, gain: 0.009, atk: 0.012, type: 'sine', send: 1.1 });
    tone({ freq: f * 2.005, dur: 2.2, gain: 0.0025, atk: 0.02, type: 'sine', send: 1.0 });
    tone({ freq: f * 0.5, dur: 4.2, gain: 0.004, atk: 0.05, type: 'sine', send: 0.8 });
  }

  /* ------------------------------------------------------------------ */
  /* Public API                                                         */
  /* ------------------------------------------------------------------ */
  const api = {
    /** Must be called from a user gesture. Safe to call repeatedly. */
    init() {
      try {
        if (A.inited) {
          if (A.ac && A.ac.state === 'suspended') A.ac.resume().catch(() => {});
          return;
        }
        const Ctor = window.AudioContext || window.webkitAudioContext;
        if (!Ctor) { A.failed = true; return; }
        const ac = new Ctor({ latencyHint: 'interactive' });
        A.ac = ac;

        // Compressor / limiter
        const limiter = ac.createDynamicsCompressor();
        limiter.threshold.value = -16;
        limiter.knee.value = 8;
        limiter.ratio.value = 10;
        limiter.attack.value = 0.004;
        limiter.release.value = 0.26;
        A.limiter = limiter;

        const master = ac.createGain();
        A.masterLevel = (MG.state.settings && MG.state.settings.muted) ? 0 : 0.85;
        master.gain.value = 0.0001;
        A.master = master;
        limiter.connect(master);
        master.connect(ac.destination);

        const sfx = ac.createGain(); sfx.gain.value = 0.9;
        const amb = ac.createGain(); amb.gain.value = 0.85;
        const music = ac.createGain(); music.gain.value = 0.6;
        sfx.connect(limiter); amb.connect(limiter); music.connect(limiter);
        A.sfxBus = sfx; A.ambBus = amb; A.musicBus = music;

        // Convolution reverb from a procedural impulse (no files)
        const conv = ac.createConvolver();
        conv.buffer = makeImpulse(ac, 2.6, 3.2);
        const rvOut = ac.createGain();
        rvOut.gain.value = 0.26;
        const rvIn = ac.createGain();
        rvIn.gain.value = 1;
        rvIn.connect(conv); conv.connect(rvOut); rvOut.connect(limiter);
        A.reverbIn = rvIn; A.reverbOut = rvOut;

        A.noise = makeNoiseBuffer(ac, 3);

        // Gesture-based resume for suspended contexts
        const resume = () => {
          try {
            if (A.ac && A.ac.state === 'suspended') A.ac.resume().catch(() => {});
          } catch (e) { /* ignore */ }
        };
        window.addEventListener('pointerdown', resume, { passive: true });
        window.addEventListener('keydown', resume);
        document.addEventListener('visibilitychange', () => {
          if (!document.hidden) resume();
        });

        A.muted = !!((MG.state.settings && MG.state.settings.muted));
        try { ac.resume(); } catch (e) { /* ignore */ }
        A.ready = true;
        A.inited = true;
        // fade the master in
        master.gain.setValueAtTime(0.0001, ac.currentTime);
        master.gain.linearRampToValueAtTime(A.muted ? 0 : A.masterLevel, ac.currentTime + 0.7);

        startBed();
        startEngine();
        setPadLevel(MG.state.relays && MG.state.relays.size ? Math.min(3, MG.state.relays.size) : 0);
      } catch (e) {
        A.failed = true;
        A.lastErr = String(e);
        A.ready = false;
      }
    },

    setMuted(b) {
      try {
        A.muted = !!b;
        if (!A.ready || !A.master) return;
        const t = A.ac.currentTime;
        const g = A.master.gain;
        g.cancelScheduledValues(t);
        g.setValueAtTime(Math.max(0.0001, g.value), t);
        g.setTargetAtTime(A.muted ? 0 : A.masterLevel, t, 0.18);
      } catch (e) { /* never throw */ }
    },

    /** Soft UI click/blip. */
    ui() {
      try {
        if (!A.ready) return;
        tone({ freq: 1660, to: 1240, dur: 0.055, atk: 0.003, gain: 0.035, type: 'sine' });
        noiseHit({ freq: 2600, dur: 0.03, q: 2.0, gain: 0.018, atk: 0.002 });
        tone({ freq: 880, dur: 0.09, atk: 0.004, gain: 0.02, type: 'triangle', send: 0.12 });
      } catch (e) { /* never throw */ }
    },

    /** Rising scan sweep with a soft pulse train. */
    scanStart() {
      try {
        if (!A.ready) return;
        const ac = A.ac, t = now();
        const osc = ac.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(150, t);
        osc.frequency.exponentialRampToValueAtTime(1250, t + 1.15);
        const lp = ac.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(700, t);
        lp.frequency.exponentialRampToValueAtTime(3800, t + 1.1);
        lp.Q.value = 1.2;
        const g = ac.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.05, t + 0.12);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
        // pulse train tremolo
        const trem = ac.createOscillator();
        trem.type = 'square';
        trem.frequency.setValueAtTime(7, t);
        trem.frequency.linearRampToValueAtTime(13, t + 1.1);
        const tremG = ac.createGain();
        tremG.gain.value = 0.028;
        trem.connect(tremG); tremG.connect(g.gain);
        osc.connect(lp); lp.connect(g);
        g.connect(A.sfxBus);
        sendTo(g, 0.35, true);
        osc.start(t); osc.stop(t + 1.35);
        trem.start(t); trem.stop(t + 1.35);
        // little rising ticks
        for (let i = 0; i < 5; i++) {
          tone({ delay: 0.1 + i * 0.2, freq: 740 + i * 90, dur: 0.045, gain: 0.014, type: 'sine', send: 0.2, pan: (i % 2 ? 0.25 : -0.25) });
        }
      } catch (e) { /* never throw */ }
    },

    scanStop() {
      try {
        if (!A.ready) return;
        tone({ freq: 760, to: 190, dur: 0.26, atk: 0.004, gain: 0.04, type: 'triangle', send: 0.2 });
        noiseHit({ freq: 1400, to: 380, dur: 0.2, q: 3, gain: 0.012 });
      } catch (e) { /* never throw */ }
    },

    scanDone() {
      try {
        if (!A.ready) return;
        // two-note bright confirmation chime (A5 → E6), with an octave shimmer
        tone({ freq: 880, dur: 0.55, atk: 0.008, gain: 0.09, type: 'sine', send: 0.55 });
        tone({ freq: 1318.5, delay: 0.11, dur: 0.95, atk: 0.008, gain: 0.085, type: 'sine', send: 0.65 });
        tone({ freq: 1760, delay: 0.12, dur: 0.7, atk: 0.01, gain: 0.03, type: 'triangle', send: 0.5 });
        tone({ freq: 2637, delay: 0.12, dur: 0.35, atk: 0.006, gain: 0.016, type: 'sine', send: 0.5 });
        noiseHit({ freq: 5200, dur: 0.05, q: 1.4, gain: 0.01, send: 0.3 });
      } catch (e) { /* never throw */ }
    },

    pickup() {
      try {
        if (!A.ready) return;
        // shimmering four-note arpeggio
        const notes = [1046.5, 1318.5, 1568.0, 2093.0];
        for (let i = 0; i < notes.length; i++) {
          tone({
            freq: notes[i], delay: i * 0.075, dur: 0.5 + i * 0.07, atk: 0.005,
            gain: 0.05 - i * 0.007, type: i % 2 ? 'triangle' : 'sine',
            pan: -0.5 + i * 0.33, send: 0.7
          });
          tone({ freq: notes[i] * 1.003, delay: i * 0.075, dur: 0.42, atk: 0.008, gain: 0.018, type: 'sine', pan: -0.5 + i * 0.33, send: 0.8 });
        }
        noiseHit({ delay: 0.02, freq: 6200, dur: 0.16, q: 1.2, gain: 0.012, send: 0.5 });
        tone({ freq: 2093, delay: 0.36, dur: 0.65, atk: 0.004, gain: 0.022, type: 'sine', send: 0.9 });
      } catch (e) { /* never throw */ }
    },

    /** relay(n): warm chord that grows with n (1..3) + sub thump. */
    relay(n) {
      try {
        if (!A.ready) return;
        const k = clamp(n | 0 || 1, 1, 3);
        const chords = {
          1: [110.0, 164.81],
          2: [110.0, 138.59, 164.81],
          3: [82.41, 110.0, 138.59, 164.81, 220.0]
        };
        const notes = chords[k];
        const t = now();
        // Warm additive chord, each voice with a soft swell
        for (let i = 0; i < notes.length; i++) {
          const f = notes[i];
          tone({ freq: f, dur: 2.6 + k * 0.35, atk: 0.22, gain: 0.05 + k * 0.008, type: 'sine', send: 0.85, pan: (i % 2 ? 0.2 : -0.18) });
          tone({ freq: f * 1.004, dur: 2.4 + k * 0.3, atk: 0.3, gain: 0.03, type: 'triangle', send: 0.7 });
          tone({ freq: f * 2, dur: 1.7 + k * 0.2, atk: 0.15, gain: 0.012, type: 'sine', send: 0.9 });
        }
        // Sub thump — the beacon's base waking up
        const ac = A.ac;
        const sub = ac.createOscillator();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(58, t);
        sub.frequency.exponentialRampToValueAtTime(36, t + 0.9);
        const sg = ac.createGain();
        sg.gain.setValueAtTime(0.0001, t);
        sg.gain.exponentialRampToValueAtTime(0.34 + k * 0.06, t + 0.03);
        sg.gain.exponentialRampToValueAtTime(0.0001, t + 1.5);
        sub.connect(sg); sg.connect(A.sfxBus);
        sendTo(sg, 0.3, true);
        sub.start(t); sub.stop(t + 1.7);
        // A short airy noise bloom
        noiseHit({ delay: 0.06, freq: 600, to: 2600, dur: 1.3, q: 0.8, gain: 0.018 + k * 0.006, send: 0.8 });
        // Bright relay ping
        tone({ delay: 0.18, freq: 1318.5, dur: 1.5, atk: 0.01, gain: 0.02 + k * 0.004, type: 'sine', send: 1.0 });
      } catch (e) { /* never throw */ }
    },

    /** The obelisk awakening: biggest moment in the game. */
    finalThump() {
      try {
        if (!A.ready) return;
        const ac = A.ac, t = now();
        // Duck the ambient bed for headroom
        if (A.bed && A.bed.out) {
          const b = A.bed.out.gain;
          b.cancelScheduledValues(t);
          b.setValueAtTime(Math.max(0.0001, b.value), t);
          b.linearRampToValueAtTime(0.018, t + 1.0);
          b.linearRampToValueAtTime(0.055, t + 12);
        }
        // Huge sub swell
        for (const [f0, f1, level] of [[31, 22.5, 0.5], [43, 30, 0.28], [62, 46, 0.18]]) {
          const o = ac.createOscillator();
          o.type = 'sine';
          o.frequency.setValueAtTime(f0, t);
          o.frequency.exponentialRampToValueAtTime(f1, t + 7.5);
          const g = ac.createGain();
          g.gain.setValueAtTime(0.0001, t);
          g.gain.linearRampToValueAtTime(level, t + 3.2);
          g.gain.linearRampToValueAtTime(level * 0.65, t + 5.4);
          g.gain.exponentialRampToValueAtTime(0.0001, t + 9.2);
          o.connect(g); g.connect(A.sfxBus);
          sendTo(g, 0.35, true);
          o.start(t); o.stop(t + 9.4);
        }
        // Airy riser
        const src = ac.createBufferSource();
        src.buffer = A.noise;
        src.loop = true;
        const lp = ac.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(120, t);
        lp.frequency.exponentialRampToValueAtTime(6800, t + 6.4);
        lp.Q.value = 0.7;
        const ng = ac.createGain();
        ng.gain.setValueAtTime(0.0001, t);
        ng.gain.linearRampToValueAtTime(0.12, t + 4.6);
        ng.gain.linearRampToValueAtTime(0.16, t + 6.2);
        ng.gain.exponentialRampToValueAtTime(0.0001, t + 8.8);
        src.connect(lp); lp.connect(ng); ng.connect(A.sfxBus);
        sendTo(ng, 0.9, true);
        src.start(t); src.stop(t + 9);
        // Slow chord bloom over the swell — cold, wide, additive
        const chord = [55.0, 82.41, 110.0, 164.81, 246.94, 329.63];
        for (let i = 0; i < chord.length; i++) {
          tone({
            freq: chord[i], delay: 1.2 + i * 0.35, dur: 7.5 - i * 0.5, atk: 2.4,
            gain: 0.022 - i * 0.0022, type: i < 2 ? 'sine' : 'triangle',
            pan: -0.6 + (i / (chord.length - 1)) * 1.2, send: 1.1
          });
        }
        // A single distant high bell, once
        tone({ freq: 1174.7, delay: 3.1, dur: 5.0, atk: 0.02, gain: 0.013, type: 'sine', send: 1.2 });
        tone({ freq: 1760, delay: 4.6, dur: 3.4, atk: 0.03, gain: 0.006, type: 'sine', send: 1.2 });
        setPadLevel(3);
      } catch (e) { /* never throw */ }
    },

    /** Continuous engine hum. Call every frame with speed m/s (0..34) and boost bool. */
    engine(speed, boost) {
      try {
        const s = clamp(Math.abs(Number(speed) || 0) / 34, 0, 1);
        const b = boost ? 1 : 0;
        const tgt = ENG.tgt;
        tgt.level = 0.03 + Math.pow(s, 1.2) * 0.34 + b * 0.05;
        tgt.hum = 46 + s * 26 + b * 4;
        tgt.whine = 168 + s * 300 + b * 28;
        tgt.whineLevel = 0.01 + s * 0.075 + b * 0.015;
        tgt.rumble = 0.024 + s * 0.17;
        tgt.crunch = Math.pow(s, 1.7) * 0.14;
        tgt.cutoff = 210 + s * 2200;
      } catch (e) { /* never throw */ }
    },

    /** Parameters smoothed here, once per frame, so multiple engine() calls cost nothing. */
    _tickEngine(dt) {
      const e = A.engine;
      if (!e) return;
      const tgt = ENG.tgt, cur = ENG.cur;
      // Rises quickly (motor responds), falls more slowly (flywheel inertia).
      const up = 1 - Math.exp(-8.0 * dt);
      const down = 1 - Math.exp(-3.4 * dt);
      const k = 1 - Math.exp(-4.6 * dt);
      cur.level += (tgt.level - cur.level) * (tgt.level > cur.level ? up : down);
      cur.hum += (tgt.hum - cur.hum) * k;
      cur.whine += (tgt.whine - cur.whine) * k;
      cur.whineLevel += (tgt.whineLevel - cur.whineLevel) * k;
      cur.rumble += (tgt.rumble - cur.rumble) * k;
      cur.crunch += (tgt.crunch - cur.crunch) * (tgt.crunch > cur.crunch ? up : down);
      cur.cutoff += (tgt.cutoff - cur.cutoff) * k;
      const t = now();
      e.out.gain.setTargetAtTime(cur.level, t, 0.05);
      e.hum.frequency.setTargetAtTime(cur.hum, t, 0.06);
      e.hum2.frequency.setTargetAtTime(cur.hum * 1.502, t, 0.06);
      e.whineFreq.setTargetAtTime(cur.whine, t, 0.06);
      e.whineG.gain.setTargetAtTime(cur.whineLevel, t, 0.08);
      e.rumbleG.gain.setTargetAtTime(cur.rumble, t, 0.08);
      e.rumbleLp.frequency.setTargetAtTime(170 + cur.cutoff * 0.05, t, 0.08);
      e.crunchG.gain.setTargetAtTime(cur.crunch * 0.9, t, 0.06);
      e.crunchBp.frequency.setTargetAtTime(900 + cur.cutoff * 0.55, t, 0.08);
    },

    /** Ensure the ambient bed is running (idempotent); swells it briefly. */
    ambient() {
      try {
        if (!A.ready) return;
        startBed();
        if (A.bed && A.bed.lp) {
          const t = now();
          const f = A.bed.lp.frequency;
          f.cancelScheduledValues(t);
          f.setValueAtTime(f.value, t);
          f.linearRampToValueAtTime(f.value + 40, t + 3.0);
          f.linearRampToValueAtTime(150, t + 9.0);
        }
      } catch (e) { /* never throw */ }
    },

    /** Adds one note to the ambient pad per activated relay (0..3). */
    setRelayTone(n) {
      try {
        if (!A.ready) return;
        setPadLevel(clamp(n | 0, 0, 3));
      } catch (e) { /* never throw */ }
    },

    /** Per-frame driver: smooths the engine, triggers rare ambient events. */
    update(dt) {
      try {
        const d = clamp(Number(dt) || 0, 0, 0.1);
        A.t += d;
        if (!A.ready) return;
        api._tickEngine(d);
        // Rare ambient events: creaks / distant pings
        A.ambTimer -= d;
        if (A.ambTimer <= 0) {
          A.ambTimer = 20 + Math.random() * 40;
          if (Math.random() < 0.45) distantPing(); else creak();
        }
      } catch (e) {
        A.lastErr = String(e);
      }
    },

    /** Dev helper used by the audio test page. */
    debug() {
      try {
        return {
          ready: A.ready, failed: A.failed, muted: A.muted,
          state: A.ac ? A.ac.state : 'none',
          sampleRate: A.ac ? A.ac.sampleRate : 0,
          master: A.master ? A.master.gain.value : null,
          engine: { level: ENG.cur.level, hum: ENG.cur.hum, crunch: ENG.cur.crunch },
          padVoices: A.padVoices.filter(Boolean).length,
          ambTimer: A.ambTimer,
          err: A.lastErr,
          // dev-only: lets a test page meter the graph; not used by the game
          _ac: A.ac, _master: A.master
        };
      } catch (e) { return { err: String(e) }; }
    }
  };

  // Guard every public method so a broken/absent audio backend can never throw.
  const guarded = {};
  Object.keys(api).forEach((k) => {
    guarded[k] = function () {
      try { return api[k].apply(api, arguments); } catch (e) { A.lastErr = String(e); }
    };
  });

  audio.create = function create(ctx) {
    // Keep a reference to the shared context for optional later systems.
    audio.ctx = ctx || null;
    MG.audio = guarded;
    return guarded;
  };
})();
