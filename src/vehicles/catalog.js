// Vehicle catalog. Pure data: no three.js or DOM imports, so it can be tested in Node.
// To add a vehicle: add an entry to VEHICLES, a builder to src/three/models.js,
// and an engine profile to src/audio/engineProfiles.js if it needs its own sound.
//
// Units: power in hp, torque in lb-ft, weight in lb, speed in mph, lengths in metres.
// Every performance number is SIMULATED (see src/sim/performance.js).

import { TRUCKS } from '../config.js';

export const CATEGORIES = [
  { id: 'trucks', label: 'Trucks' },
  { id: 'cars', label: 'Cars' },
  { id: 'motorcycles', label: 'Motorcycles' },
];

/** Shared customization options. Each vehicle lists the keys it supports. */
export const OPTIONS = {
  paint: {
    label: 'Body paint', type: 'swatch', default: '#c4161c',
    values: [
      { value: '#c4161c', label: 'Rosso' }, { value: '#ffc400', label: 'Giallo' }, { value: '#0c3d8f', label: 'Blu notte' },
      { value: '#e8e9ec', label: 'Argento' }, { value: '#14161a', label: 'Nero' }, { value: '#1f7a4d', label: 'Verde' },
    ],
  },
  accent: {
    label: 'Livery accent', type: 'swatch', default: '#ffffff',
    values: [{ value: '#ffffff', label: 'White' }, { value: '#ffb000', label: 'Amber' }, { value: '#ff5a0a', label: 'Fire' }, { value: '#14161a', label: 'Black' }],
  },
  livery: {
    label: 'Livery style', type: 'choice', default: 'solid',
    values: [{ value: 'solid', label: 'Solid' }, { value: 'stripe', label: 'Racing stripe' }, { value: 'race', label: 'Full race livery' }],
  },
  carbon: {
    label: 'Carbon fibre finish', type: 'toggle', default: false,
    help: 'Carbon panels on the hood, roof and doors.',
  },
  wheels: {
    label: 'Wheel design', type: 'choice', default: 'multispoke',
    values: [{ value: 'multispoke', label: 'Multi-spoke' }, { value: 'mesh', label: 'Mesh' }, { value: 'turbine', label: 'Turbine' }],
  },
  wheelColor: {
    label: 'Wheel colour', type: 'swatch', default: '#b9bec6',
    values: [{ value: '#b9bec6', label: 'Silver' }, { value: '#14161a', label: 'Gloss black' }, { value: '#d4a22e', label: 'Gold' }, { value: '#ff5a0a', label: 'Orange' }],
  },
  wheelSize: {
    label: 'Wheel size', type: 'choice', default: '19',
    values: [{ value: '18', label: '18 in' }, { value: '19', label: '19 in' }, { value: '20', label: '20 in' }, { value: '21', label: '21 in' }],
  },
  tires: {
    label: 'Tyres', type: 'choice', default: 'street',
    values: [{ value: 'street', label: 'Street' }, { value: 'semi', label: 'Semi-slick' }, { value: 'slick', label: 'Full racing slick' }],
  },
  calipers: {
    label: 'Brake caliper colour', type: 'swatch', default: '#c4161c',
    values: [{ value: '#c4161c', label: 'Red' }, { value: '#ffc400', label: 'Yellow' }, { value: '#14161a', label: 'Black' }, { value: '#ffffff', label: 'White' }],
  },
  brakes: {
    label: 'Brake package', type: 'choice', default: 'stock',
    values: [{ value: 'stock', label: 'Stock' }, { value: 'race', label: 'Racing discs and pads' }],
  },
  suspensionMm: {
    label: 'Ride height', type: 'range', default: 0, min: -30, max: 60, step: 5, unit: 'mm',
    help: 'Positive raises the body. Negative lowers it.',
  },
  exhaust: {
    label: 'Exhaust', type: 'choice', default: 'factory',
    values: [{ value: 'factory', label: 'Factory' }, { value: 'slipon', label: 'Slip-on' }, { value: 'titanium', label: 'Full titanium' }, { value: 'race', label: 'Race' }],
  },
  induction: {
    label: 'Engine configuration', type: 'choice', default: 'NA',
    values: [{ value: 'NA', label: 'Naturally aspirated' }, { value: 'SC', label: 'Supercharged' }, { value: 'TT', label: 'Twin-turbo' }],
  },
  tune: {
    label: 'Engine tune', type: 'range', default: 0, min: 0, max: 3, step: 1, unit: 'stage',
    help: 'Stage 0 is stock. Higher stages add power and cost reliability (not modelled).',
  },
  aero: {
    label: 'Aero package', type: 'choice', default: 'stock',
    values: [{ value: 'stock', label: 'Stock' }, { value: 'track', label: 'Track aero' }, { value: 'max', label: 'Maximum downforce' }],
  },
  wing: {
    label: 'Rear wing', type: 'choice', default: 'low',
    values: [{ value: 'low', label: 'Low-mount, flat' }, { value: 'high', label: 'High-mount, 12Â°' }, { value: 'gt', label: 'Gurney, 22Â°' }],
  },
  windscreen: {
    label: 'Windscreen', type: 'choice', default: 'stock',
    values: [{ value: 'stock', label: 'Stock' }, { value: 'sport', label: 'Sport' }, { value: 'race', label: 'Race (low)' }, { value: 'tall', label: 'Touring (tall)' }],
  },
  winglets: {
    label: 'Carbon winglets', type: 'choice', default: 'none',
    values: [{ value: 'none', label: 'None' }, { value: 'small', label: 'Small' }, { value: 'large', label: 'Large' }],
  },
  sprocket: {
    label: 'Rear sprocket', type: 'choice', default: '43',
    values: [40, 41, 42, 43, 44, 45, 46].map((t) => ({ value: String(t), label: `${t} teeth` })),
    help: 'More teeth: stronger acceleration, lower top speed.',
  },
};

/**
 * Vehicles. `base` is the stock simulated baseline.
 * `options` lists which OPTIONS keys this vehicle offers, in display order.
 * `defaults` override OPTIONS defaults for this vehicle.
 */
export const VEHICLES = [
  {
    id: 'trophy',
    category: 'trucks',
    name: 'TROPHY',
    subtitle: 'Off-road trophy truck',
    number: '27',
    personality: 'Loud, wide and unapologetic. Built to land badly and keep going.',
    environment: 'Desert dunes and silt washes',
    // The three existing trucks are variants of this vehicle.
    variants: TRUCKS.map((t, i) => ({ id: t.id, name: t.name, index: i, livery: t.livery, specs: t.specs })),
    engine: { profile: 'bigblock-tt', label: 'Twin-turbo big-block V8', cylinders: 8 },
        // Top gear is set so redline is near the 142 mph top speed in the spec
    gears: [4.9, 3.4, 2.4, 1.9, 1.45],
    finalDrive: 3.7,
    tyreRadiusM: 0.46,
    drive: 'AWD',
    options: ['wheelColor', 'suspensionMm'],
    defaults: { wheelColor: '#a4a8ae', suspensionMm: 0 },
    stock: { induction: 'TT', exhaust: 'factory', tires: 'street', brakes: 'stock', aero: 'stock', wing: 'low', tune: 0, suspensionMm: 0 },
    // Truck performance is taken from the variant's specs (see getBase).
    base: { hp: 1100, torqueLbft: 980, weightLb: 6300, gripG: 0.75, brakeG: 0.6, cdA: 1.25, downforceK: 0.15, idle: 700, redline: 7200, peakRpm: 4600, fall: 0.18, stockExhaust: 'factory' },
  },
  {
    id: 'boxer-rally',
    category: 'cars',
    name: 'BOXER RALLY',
    subtitle: 'Rally sedan, WRX-inspired',
    number: '11',
    personality: 'A boxer engine, big boost and a rally car that wants gravel under every tyre.',
    environment: 'Forest gravel stages',
    engine: { profile: 'boxer-turbo', label: 'Turbocharged flat-four boxer', cylinders: 4 },
    gears: [3.62, 2.19, 1.52, 1.14, 0.93, 0.76],
    finalDrive: 4.1,
    tyreRadiusM: 0.33,
    drive: 'AWD',
    options: ['paint', 'accent', 'livery', 'wheels', 'wheelColor', 'wheelSize', 'tires', 'calipers', 'brakes', 'suspensionMm', 'exhaust', 'wing', 'tune'],
    defaults: { paint: '#0c3d8f', accent: '#ffc400', livery: 'stripe', wheels: 'multispoke', wheelColor: '#d4a22e', wheelSize: '18', calipers: '#ffc400', suspensionMm: 30 },
    stock: { induction: 'TT', exhaust: 'factory', tires: 'semi', brakes: 'stock', aero: 'stock', wing: 'high', tune: 0, wheelSize: '18' },
    base: { hp: 320, torqueLbft: 330, weightLb: 3300, gripG: 1.0, brakeG: 1.05, cdA: 0.72, downforceK: 0.35, idle: 800, redline: 7000, peakRpm: 4200, fall: 0.28, stockExhaust: 'factory' },
  },
  {
    id: 'strato-v10',
    category: 'cars',
    name: 'STRATO V10',
    subtitle: 'Track supercar, Lamborghini-inspired',
    number: '05',
    personality: 'A naturally aspirated V10 that screams to 9,000 rpm and punishes every mistake.',
    environment: 'Circuit at night, pit lane and grandstands',
    engine: { profile: 'v10-na', label: 'Naturally aspirated 5.2 V10', cylinders: 10 },
    gears: [2.9, 2.1, 1.7, 1.4, 1.2, 1.05, 0.95],
    finalDrive: 3.4,
    tyreRadiusM: 0.35,
    drive: 'RWD',
    options: ['paint', 'accent', 'livery', 'carbon', 'wheels', 'wheelColor', 'wheelSize', 'tires', 'calipers', 'brakes', 'suspensionMm', 'exhaust', 'aero', 'wing', 'induction', 'tune'],
    defaults: { paint: '#ffc400', accent: '#14161a', livery: 'race', carbon: true, wheels: 'mesh', wheelColor: '#14161a', wheelSize: '20', tires: 'street', calipers: '#14161a', suspensionMm: -15 },
    stock: { induction: 'NA', exhaust: 'factory', tires: 'street', brakes: 'stock', aero: 'stock', wing: 'low', tune: 0, carbon: false, wheelSize: '20' },
    base: { hp: 640, torqueLbft: 440, weightLb: 3300, gripG: 1.05, brakeG: 1.2, cdA: 0.72, downforceK: 0.9, idle: 900, redline: 9000, peakRpm: 7000, fall: 0.15, stockExhaust: 'factory' },
  },
  {
    id: 'kora-v4',
    category: 'motorcycles',
    name: 'KORA V4 R',
    subtitle: 'Superbike, Panigale-inspired',
    number: '1',
    personality: 'A 1,100 cc V4 that wants 16,000 rpm, a quickshifter and nothing between you and the apex.',
    environment: 'Race track at dusk',
    engine: { profile: 'v4-na', label: 'Naturally aspirated 1,100 cc V4', cylinders: 4 },
    // Gearbox ratios. Overall ratio = gear x final drive, so 1st gear is about 13.5 and top about 5.9.
    // Top gear is set to reach redline near 190 mph, so top speed is rev-limited, as on a real bike.
    gears: [4.7, 3.55, 2.89, 2.47, 2.23, 2.06],
    finalDrive: 2.87,
    tyreRadiusM: 0.31,
    drive: 'RWD',
    options: ['paint', 'accent', 'livery', 'wheelColor', 'tires', 'brakes', 'exhaust', 'windscreen', 'winglets', 'sprocket', 'tune'],
    defaults: { paint: '#c4161c', accent: '#14161a', livery: 'race', wheelColor: '#14161a', tires: 'street', brakes: 'stock', exhaust: 'factory', windscreen: 'stock', winglets: 'none', sprocket: '43' },
    stock: { induction: 'NA', exhaust: 'factory', tires: 'street', brakes: 'stock', aero: 'stock', wing: 'low', tune: 0, windscreen: 'stock', winglets: 'none', sprocket: '43' },
    base: { hp: 215, torqueLbft: 87, weightLb: 431, gripG: 1.0, brakeG: 1.2, cdA: 0.36, downforceK: 0, idle: 1100, redline: 16500, peakRpm: 13000, fall: 0.25, stockExhaust: 'factory' },
  },
];

export const VEHICLE_BY_ID = Object.fromEntries(VEHICLES.map((v) => [v.id, v]));

/** Default config for a vehicle: stock values overlaid with that vehicle's defaults. */
export function defaultConfig(vehicle) {
  const cfg = { ...(vehicle.stock || {}) };
  for (const key of vehicle.options) {
    const opt = OPTIONS[key];
    if (!opt) continue;
    cfg[key] = vehicle.defaults?.[key] ?? opt.default;
  }
  if (vehicle.variants) cfg.variant = vehicle.variants[0].index;
  // Stock values are the baseline for comparisons, so keep them separate from the build.
  return cfg;
}

/**
 * Stock config: the factory car, used as the comparison baseline.
 * Starts from the shared option defaults, then applies the vehicle's stock values.
 */
export function stockConfig(vehicle) {
  const cfg = {};
  for (const key of Object.keys(OPTIONS)) cfg[key] = OPTIONS[key].default;
  Object.assign(cfg, vehicle.stock || {});
  if (vehicle.variants) cfg.variant = vehicle.variants[0].index;
  return cfg;
}

/** Baseline numbers for a vehicle variant. Trucks read their specs from config. */
export function getBase(vehicle, cfg = {}) {
  if (vehicle.variants) {
    const v = vehicle.variants[cfg.variant ?? 0] || vehicle.variants[0];
    const s = v.specs;
    return {
      ...vehicle.base,
      hp: s.power,
      torqueLbft: s.torque,
      weightLb: s.weight,
      topSpeedMph: s.speed,
    };
  }
  return vehicle.base;
}




