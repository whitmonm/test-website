// All sound is synthesised with Web Audio, so there are no audio files to download or license.
let ctx, master, noiseBuf, engine;

function setup() {
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  const comp = ctx.createDynamicsCompressor();
  master = ctx.createGain();
  master.gain.value = 0;
  master.connect(comp).connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}

let idleMute;

function startEngine() {
  const out = ctx.createGain();
  out.gain.value = 0.13;
  // Separate mute node, so the idle can be silenced while a garage engine plays
  idleMute = ctx.createGain();
  idleMute.gain.value = 1;
  const shaper = ctx.createWaveShaper();
  shaper.curve = Float32Array.from({ length: 257 }, (_, i) => Math.tanh(((i - 128) / 128) * 3.5));
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 520;
  shaper.connect(lp).connect(out).connect(idleMute).connect(master);
  const oscs = [[1, 'sawtooth', 0.5], [0.5, 'square', 0.38], [1.51, 'sawtooth', 0.2], [0.25, 'triangle', 0.5]].map(([m, type, g]) => {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = 62 * m;
    const a = ctx.createGain();
    a.gain.value = g;
    o.connect(a).connect(shaper);
    o.start();
    return { o, m };
  });
  // Lumpy idle
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 11;
  const lg = ctx.createGain();
  lg.gain.value = 0.035;
  lfo.connect(lg).connect(out.gain);
  lfo.start();
  engine = { oscs, lp };
}

export function rev() {
  if (!engine || ctx.state !== 'running') return;
  const t = ctx.currentTime;
  const sweep = (p, lo, hi) => {
    p.cancelScheduledValues(t);
    p.setTargetAtTime(hi, t, 0.16);
    p.setTargetAtTime(lo, t + 0.75, 0.55);
  };
  engine.oscs.forEach(({ o, m }) => sweep(o.frequency, 62 * m, 178 * m));
  sweep(engine.lp.frequency, 520, 1900);
}

export function boom() {
  if (!ctx || ctx.state !== 'running' || master.gain.value < 0.01) return;
  const t = ctx.currentTime;
  const n = ctx.createBufferSource();
  n.buffer = noiseBuf;
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.setValueAtTime(3200, t);
  f.frequency.exponentialRampToValueAtTime(70, t + 2.4);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.95, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 2.8);
  n.connect(f).connect(g).connect(master);
  n.start(t);
  n.stop(t + 2.9);
  const s = ctx.createOscillator();
  s.frequency.setValueAtTime(115, t);
  s.frequency.exponentialRampToValueAtTime(26, t + 0.9);
  const sg = ctx.createGain();
  sg.gain.setValueAtTime(0.9, t);
  sg.gain.exponentialRampToValueAtTime(0.0001, t + 1.5);
  s.connect(sg).connect(master);
  s.start(t);
  s.stop(t + 1.6);
}

/** Shared audio graph for other modules. Creates the context if needed, without starting the idle. */
export function ensureAudio() {
  if (!ctx) setup();
  return { ctx, master, noise: noiseBuf };
}

/** Silence or restore the built-in truck idle, e.g. while a garage engine is playing. */
export function setTruckIdleMuted(muted) {
  if (idleMute && ctx) idleMute.gain.setTargetAtTime(muted ? 0 : 1, ctx.currentTime, 0.05);
}

export async function setSound(on) {
  if (!ctx) {
    if (!on) return;
    setup();
  }
  if (!engine) startEngine();
  if (on) {
    await ctx.resume();
    master.gain.setTargetAtTime(0.6, ctx.currentTime, 0.08);
    setTimeout(() => { boom(); rev(); }, 220);
  } else {
    master.gain.setTargetAtTime(0, ctx.currentTime, 0.06);
    setTimeout(() => { if (master.gain.value < 0.02) ctx.suspend(); }, 500);
  }
}

// Stay quiet when the tab is in the background
document.addEventListener('visibilitychange', () => {
  if (!ctx || master.gain.value < 0.01) return;
  if (document.hidden) ctx.suspend();
  else ctx.resume();
});
