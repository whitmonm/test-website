// Engine simulator. One instance per running engine.
//
// The rpm model runs in plain JS (update(dt, throttle)) and is independent of audio, so
// the rev counter and tests work even when sound is off. The audio graph follows the
// same state. If Web Audio is unavailable, the engine stays silent but still works.

import { ensureAudio } from '../audio.js';
import { ENGINE_PROFILES, EXHAUST_TUNE } from './engineProfiles.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const SHAPER = Float32Array.from({ length: 257 }, (_, i) => Math.tanh(((i - 128) / 128) * 3.5));

export function createEngineSim(profileId, { exhaust = 'factory' } = {}) {
  const P = ENGINE_PROFILES[profileId];
  if (!P) throw new Error(`Unknown engine profile: ${profileId}`);
  const X = EXHAUST_TUNE[exhaust] || EXHAUST_TUNE.factory;

  let audio = null;
  try {
    audio = ensureAudio();
  } catch {
    audio = null; // no Web Audio: run silently
  }
  const ctx = audio?.ctx;
  const nodes = [];
  let bus, osc, sub, lp, tone, whistleGain, whistleFilter, noiseSrc;

  if (audio) {
    bus = ctx.createGain();
    bus.gain.value = 0;
    bus.connect(audio.master);
    nodes.push(bus);

    osc = ctx.createOscillator();
    osc.type = P.wave;
    sub = ctx.createOscillator();
    sub.type = 'square';
    const subGain = ctx.createGain();
    subGain.gain.value = P.body * X.gain * 0.5;
    const shaper = ctx.createWaveShaper();
    shaper.curve = SHAPER;
    lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 1.1;
    tone = ctx.createGain();
    tone.gain.value = 0.2 * X.gain;
    osc.connect(shaper);
    sub.connect(subGain).connect(shaper);
    shaper.connect(lp).connect(tone).connect(bus);
    osc.start();
    sub.start();
    nodes.push(osc, sub, subGain, shaper, lp, tone);

    if (P.turbo) {
      noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = audio.noise;
      noiseSrc.loop = true;
      whistleFilter = ctx.createBiquadFilter();
      whistleFilter.type = 'bandpass';
      whistleFilter.Q.value = 5;
      whistleFilter.frequency.value = 2000;
      whistleGain = ctx.createGain();
      whistleGain.gain.value = 0;
      noiseSrc.connect(whistleFilter).connect(whistleGain).connect(bus);
      noiseSrc.start();
      nodes.push(noiseSrc, whistleFilter, whistleGain);
    }
  }

  // Engine state
  let rpm = 0;
  let throttle = 0;
  let throttleEff = 0; // throttle after turbo lag
  let running = false;
  let fadeTimer = 0;
  let prevThrottle = 0;

  /** One-shot noise burst into the engine bus (crackle, pops, shifts). */
  function burst({ amp, dur, type = 'highpass', freq }) {
    if (!audio || !running) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = audio.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(amp, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(bus);
    src.start(t, Math.random() * 2);
    src.stop(t + dur + 0.02);
  }

  function crackle(strength) {
    const n = Math.round(2 + strength * 4 * X.crackle * Math.random());
    for (let i = 0; i < n; i++) {
      setTimeout(() => burst({ amp: 0.35 * X.crackle * (0.6 + Math.random() * 0.6), dur: 0.02 + Math.random() * 0.02, freq: 1400 + Math.random() * 2600 }), i * (25 + Math.random() * 60));
    }
  }

  return {
    profile: P,
    exhaust,

    /** Turn the engine on. Cranks up to idle. */
    start() {
      if (running) return;
      running = true;
      if (audio) {
        clearTimeout(fadeTimer);
        bus.gain.setTargetAtTime(1, ctx.currentTime, 0.12);
        burst({ amp: 0.25, dur: 0.12, type: 'lowpass', freq: 700 });
      }
    },

    /** Turn the engine off. The rpm falls with overrun pops, then the audio fades out. */
    stop() {
      if (!running) return;
      // burst() only plays while running, so the shutdown pop goes first
      if (audio) burst({ amp: 0.4 * X.crackle, dur: 0.14, type: 'lowpass', freq: 900 });
      running = false;
      throttle = 0;
      if (audio) {
        clearTimeout(fadeTimer);
        fadeTimer = setTimeout(() => {
          if (!running && rpm < 60) bus.gain.setTargetAtTime(0, ctx.currentTime, 0.2);
        }, 1400);
      }
    },

    isRunning: () => running,

    /** Gear change. 'up' drops rpm; 'quick' is a quickshifter cut with no throttle lift. 'down' is a rev-matched blip. */
    shift(direction, { quick = false } = {}) {
      if (!running) return;
      if (direction === 'up') {
        rpm = Math.max(P.idle, rpm * (quick ? 0.94 : 0.86));
        if (quick || P.pops > 0.4) burst({ amp: 0.5 * X.crackle, dur: 0.05, type: 'bandpass', freq: 1000 });
      } else {
        rpm = Math.min(P.redline, rpm * 1.12 + 600);
        burst({ amp: 0.3 * X.crackle, dur: 0.08, type: 'bandpass', freq: 500 });
      }
    },

    /**
     * Advance by dt seconds. `input` is throttle from 0 to 1, or null to keep the current value.
     * Returns the state for the UI.
     */
    update(dt, input = null) {
      if (input != null) throttle = clamp(input, 0, 1);
      const lagTau = P.turbo ? P.turbo.lag : 0.05;
      throttleEff += (throttle - throttleEff) * (1 - Math.exp(-dt / lagTau));

      const target = running ? P.idle + throttleEff * (P.redline - P.idle) : 0;
      // Overrun falls faster than it rises, which gives a clear engine-braking feel
      const tau = !running || throttleEff < 0.05 ? P.inertia * 1.8 : P.inertia;
      rpm += (target - rpm) * (1 - Math.exp(-dt / tau));
      if (!running && rpm < 1) rpm = 0;

      // Throttle lift crackles and overrun pops
      if (running && prevThrottle > 0.6 && throttle < 0.25) crackle(0.8 + throttleEff);
      if (running && throttle < 0.05 && rpm > P.idle * 1.6 && Math.random() < P.pops * X.crackle * dt * 6) {
        burst({ amp: 0.45 * X.crackle, dur: 0.035, type: 'bandpass', freq: 800 + Math.random() * 500 });
      }
      prevThrottle = throttle;

      if (audio && running) {
        const t = ctx.currentTime;
        const hz = (P.pulses * rpm) / 60;
        osc.frequency.setTargetAtTime(Math.max(20, hz), t, 0.015);
        sub.frequency.setTargetAtTime(Math.max(15, hz * 0.5), t, 0.015);
        const k = clamp((rpm - P.idle) / (P.redline - P.idle), 0, 1);
        const cutoff = (P.bright[0] + (P.bright[1] - P.bright[0]) * k) * X.bright * (0.35 + 0.65 * throttleEff);
        lp.frequency.setTargetAtTime(clamp(cutoff, 120, 12000), t, 0.03);
        if (whistleGain) {
          const boost = clamp(rpm / (P.redline * 0.55), 0, 1);
          whistleGain.gain.setTargetAtTime(P.turbo.whistle * throttleEff * boost * 0.45, t, 0.05);
          whistleFilter.frequency.setTargetAtTime(1500 + 3000 * k, t, 0.05);
        }
      }

      return { rpm, throttle: throttleEff, running };
    },

    /** Replay mode: set rpm directly (used by the acceleration test). */
    setRpm(value) {
      rpm = clamp(value, 0, P.redline);
    },

    getState: () => ({ rpm, throttle: throttleEff, running }),

    dispose() {
      running = false;
      clearTimeout(fadeTimer);
      if (audio) {
        try {
          if (osc) osc.stop();
          if (sub) sub.stop();
          if (noiseSrc) noiseSrc.stop();
        } catch {
          // already stopped
        }
        nodes.forEach((n) => {
          try {
            n.disconnect();
          } catch {
            // already disconnected
          }
        });
        bus.disconnect();
      }
    },
  };
}
