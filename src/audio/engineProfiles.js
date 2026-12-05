// Engine sound and response profiles. Each vehicle's engine picks one profile by id.
// These are synthesis settings, not recordings. To add an engine, add a profile here.
//
//   idle, redline   rpm limits (match the vehicle's catalog values)
//   pulses          firing pulses per crank revolution. This sets the pitch.
//   wave            oscillator shape: 'sawtooth' is bright and raspy, 'square' is hollow and burbly
//   body            gain of the sub-octave layer, for weight and rumble
//   bright          [low, high] lowpass cutoff in Hz, swept with rpm. Sets how harsh it sounds.
//   inertia         seconds for rpm to follow the throttle (lower is snappier)
//   crackle         amount of exhaust crackle on throttle lift
//   pops            amount of overrun pops on deceleration
//   turbo           optional { whistle, lag }: turbo whine and spool lag in seconds

export const ENGINE_PROFILES = {
  'v10-na': {
    label: 'Naturally aspirated V10',
    idle: 900, redline: 9000, pulses: 2.5,
    wave: 'sawtooth', body: 0.35, bright: [900, 4800],
    inertia: 0.22, crackle: 0.45, pops: 0.25,
    turbo: null,
  },
  'boxer-turbo': {
    label: 'Turbocharged flat-four boxer',
    idle: 800, redline: 7000, pulses: 1.0,
    wave: 'square', body: 0.6, bright: [500, 2400],
    inertia: 0.42, crackle: 0.3, pops: 0.7,
    turbo: { whistle: 0.35, lag: 0.35 },
  },
  'v4-na': {
    label: 'Naturally aspirated V4',
    idle: 1100, redline: 16500, pulses: 2.0,
    wave: 'sawtooth', body: 0.15, bright: [1200, 6500],
    inertia: 0.15, crackle: 0.35, pops: 0.6,
    turbo: null,
  },
  'bigblock-tt': {
    label: 'Twin-turbo big-block V8',
    idle: 700, redline: 7200, pulses: 2.0,
    wave: 'sawtooth', body: 0.9, bright: [300, 1900],
    inertia: 0.35, crackle: 0.6, pops: 0.8,
    turbo: { whistle: 0.7, lag: 0.45 },
  },
};

/** Exhaust choices shape the same engine: volume, brightness and crackle. */
export const EXHAUST_TUNE = {
  factory: { gain: 0.7, bright: 0.8, crackle: 0.6 },
  titanium: { gain: 0.9, bright: 1.05, crackle: 1.0 },
  race: { gain: 1.05, bright: 1.25, crackle: 1.6 },
};
