// SIMULATED performance model.
//
// Every number here is an estimate from simple physics (drag, rolling resistance,
// tyre grip, gear ratios, a torque curve with turbo lag). None of it is measured on a
// real vehicle, and the UI labels all output as SIMULATED.
//
// Pure functions only: no DOM, no three.js. Runs under Node for tests.

import { getBase, stockConfig, VEHICLE_BY_ID } from '../vehicles/catalog.js';

const G = 9.80665;
const RHO = 1.2; // air density, kg/m^3
const CRR = 0.012; // rolling resistance coefficient
const DRIVE_EFF = 0.9; // driveline efficiency
const LB_TO_KG = 0.45359237;
const LBFT_TO_NM = 1.35582;
const MPH_TO_MS = 0.44704;
const M_TO_FT = 3.28084;
const SHIFT_TIME = 0.25; // seconds without drive force during a gear change
const SPROCKET_STOCK = 43;

export const INDUCTION = {
  NA: { power: 1, weight: 0, lag: 0, boostRpm: 0 },
  SC: { power: 1.22, weight: 0.02, lag: 0.05, boostRpm: 0 },
  TT: { power: 1.36, weight: 0.03, lag: 0.4, boostRpm: 2600 },
};
const EXHAUST = {
  factory: { power: 1.0, weight: 0 },
  slipon: { power: 1.01, weight: -0.004 },
  titanium: { power: 1.02, weight: -0.008 },
  race: { power: 1.04, weight: -0.012 },
};
const TYRES = { street: 1.0, semi: 1.08, slick: 1.16 };
const BRAKES = { stock: 1.0, race: 1.07 };
const AERO = {
  stock: { df: 1, drag: 1 },
  track: { df: 1.12, drag: 1.03 },
  max: { df: 1.25, drag: 1.07 },
};
const WING = {
  low: { df: 1, drag: 1 },
  high: { df: 1.18, drag: 1.08 },
  gt: { df: 1.38, drag: 1.16 },
};
// Winglets add downforce directly (N per (m/s)^2) and a little drag
const WINGLETS = {
  none: { df: 0, drag: 0 },
  small: { df: 0.02, drag: 0.01 },
  large: { df: 0.05, drag: 0.02 },
};
const WINDSCREEN = { stock: 1, sport: 0.96, race: 0.93, tall: 1.04 };

/** Torque multiplier across the rev range (1.0 at peak). */
export function torqueFactor(rpm, p) {
  const { idle, redline, peakRpm, fall = 0.2 } = p;
  let f;
  if (rpm <= peakRpm) {
    const k = Math.max(0, Math.min(1, (rpm - idle) / Math.max(1, peakRpm - idle)));
    f = 0.55 + 0.45 * Math.pow(k, 0.7);
  } else {
    f = 1 - fall * Math.min(1, (rpm - peakRpm) / Math.max(1, redline - peakRpm));
  }
  return Math.max(0.05, f);
}

/** Crank torque (lb-ft) at an rpm. `boost` is the 0..1 turbo state (1 = fully spooled). */
export function crankTorque(rpm, p, boost = 1) {
  let f = torqueFactor(rpm, p);
  if (p.boostRpm && rpm < p.boostRpm) {
    f *= 0.6 + 0.4 * Math.max(0, (rpm - p.idle) / Math.max(1, p.boostRpm - p.idle));
  }
  return p.torque * f * boost;
}

/** Derive simulated parameters for a vehicle config. Stock values are the reference point. */
export function deriveParams(vehicleId, cfg) {
  const vehicle = VEHICLE_BY_ID[vehicleId];
  if (!vehicle) throw new Error(`Unknown vehicle: ${vehicleId}`);
  const stock = stockConfig(vehicle);
  const base = getBase(vehicle, cfg); // this variant's stock numbers
  const baseStock = getBase(vehicle, stock);

  const ind = INDUCTION[cfg.induction] || INDUCTION.NA;
  const indStock = INDUCTION[stock.induction] || INDUCTION.NA;
  const exh = EXHAUST[cfg.exhaust] || EXHAUST.factory;
  const exhStock = EXHAUST[stock.exhaust] || EXHAUST.factory;
  const tune = Number(cfg.tune) || 0;

  // Power and torque, relative to the factory build
  const powerMult = (ind.power / indStock.power) * (exh.power / exhStock.power) * (1 + 0.04 * tune);

  // Mass: induction hardware, exhaust, and body carbon
  let weightLb = base.weightLb;
  weightLb *= 1 + (ind.weight - indStock.weight);
  weightLb *= 1 + (exh.weight - exhStock.weight);
  if (cfg.carbon && !stock.carbon) weightLb *= 0.98;
  if (!cfg.carbon && stock.carbon) weightLb *= 1.02;

  // Gearing: a sprocket change scales the final drive (bikes only)
  const sprocketRatio = cfg.sprocket ? Number(cfg.sprocket) / SPROCKET_STOCK : 1;
  const finalDrive = vehicle.finalDrive * sprocketRatio;

  // Aero. The base downforce is the factory-config value, so scale it by the wing and aero choices.
  const aero = AERO[cfg.aero] || AERO.stock;
  const aeroStock = AERO[stock.aero] || AERO.stock;
  const wing = WING[cfg.wing] || WING.low;
  const wingStock = WING[stock.wing] || WING.low;
  const winglets = WINGLETS[cfg.winglets] || WINGLETS.none;
  const winglestStock = WINGLETS[stock.winglets] || WINGLETS.none;
  const screen = WINDSCREEN[cfg.windscreen] || 1;
  const screenStock = WINDSCREEN[stock.windscreen] || 1;
  const downforceK =
    base.downforceK * (wing.df / wingStock.df) * (aero.df / aeroStock.df) + (winglets.df - winglestStock.df);
  const cdA =
    base.cdA * (wing.drag / wingStock.drag) * (aero.drag / aeroStock.drag) * (screen / screenStock) * (1 + winglets.drag - winglestStock.drag);

  // Grip and braking
  const ride = Number(cfg.suspensionMm) || 0;
  const rideMult = 1 - ride / 2000; // higher ride height costs a little grip
  const tyreGrip = TYRES[cfg.tires] || TYRES.street;
  const tyreStock = TYRES[stock.tires] || TYRES.street;
  const grip = base.gripG * (tyreGrip / tyreStock) * rideMult;
  const brake = base.brakeG * (BRAKES[cfg.brakes] || 1);

  return {
    id: vehicleId,
    gears: vehicle.gears,
    finalDrive,
    tireRadius: vehicle.tyreRadiusM * (1 + ride / 3000),
    mass: weightLb * LB_TO_KG,
    weightLb,
    cdA,
    downforceK,
    grip,
    brake,
    torque: base.torqueLbft * powerMult,
    idle: base.idle,
    redline: base.redline,
    peakRpm: base.peakRpm,
    fall: base.fall,
    boostRpm: ind.boostRpm,
    lag: ind.lag,
    powerMult,
    tune,
  };
}

/** Dyno curve across the rev range. Turbo boost is taken as fully built (steady-state pull). */
export function dynoCurve(p, steps = 90) {
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const rpm = p.idle + ((p.redline - p.idle) * i) / steps;
    const torque = crankTorque(rpm, p, 1);
    pts.push({ rpm: Math.round(rpm), torque, hp: (torque * rpm) / 5252 });
  }
  return pts;
}

/**
 * Full-throttle run from a standstill. Returns a time series of {t, v, rpm, gear, x}.
 * Stops at maxTime, or once the car has been stalled in top gear for two seconds.
 */
export function runFullThrottle(p, { maxTime = 60, dt = 0.01 } = {}) {
  let v = 0, x = 0, t = 0, gear = 0, shiftLeft = 0;
  let boost = p.lag > 0 ? 0.35 : 1; // turbo starts low and spools over `lag` seconds
  let maxV = 0, stalledFor = 0;
  const series = [];
  const topGear = p.gears.length - 1;
  // A clutch launch holds the engine near this rpm until the car is rolling
  const launchRpm = Math.min(p.peakRpm, p.redline * 0.45);
  while (t < maxTime) {
    const rpmFromSpeed = (v / p.tireRadius) * p.gears[gear] * p.finalDrive * 60 / (2 * Math.PI);
    if (rpmFromSpeed >= p.redline * 0.97 && gear < topGear && shiftLeft <= 0) {
      gear += 1;
      shiftLeft = SHIFT_TIME;
    }
    if (shiftLeft > 0) shiftLeft -= dt;
    if (p.lag > 0) boost += (1 - boost) * (1 - Math.exp(-dt / p.lag));
    const rpm = Math.max(p.idle, Math.min(p.redline, Math.max(rpmFromSpeed, gear === 0 ? launchRpm : 0)));
    const limiter = rpmFromSpeed >= p.redline;
    const torque = crankTorque(rpm, p, boost);
    const wheelTorque = torque * LBFT_TO_NM * p.gears[gear] * p.finalDrive * DRIVE_EFF;
    const driveForce = shiftLeft > 0 || limiter ? 0 : wheelTorque / p.tireRadius;
    const gripForce = p.grip * (p.mass * G + p.downforceK * v * v);
    const dragForce = 0.5 * RHO * p.cdA * v * v + CRR * p.mass * G;
    const a = (Math.min(driveForce, gripForce) - dragForce) / p.mass;
    v = Math.max(0, v + a * dt);
    x += v * dt;
    t += dt;
    series.push({ t, v, rpm, gear: gear + 1, x });
    if (v > maxV + 0.01) {
      maxV = v;
      stalledFor = 0;
    } else {
      stalledFor += dt;
      if (stalledFor > 2 && gear === topGear) break;
    }
  }
  return series;
}

/** Time at which a series first reaches a speed (m/s), or null. */
function timeTo(series, speed) {
  const hit = series.find((s) => s.v >= speed);
  return hit ? hit.t : null;
}

/** Full simulated report for a vehicle config. Every field is SIMULATED. */
export function simulate(vehicleId, cfg) {
  const p = deriveParams(vehicleId, cfg);
  const curve = dynoCurve(p);
  const peak = curve.reduce((a, b) => (b.hp > a.hp ? b : a));
  const series = runFullThrottle(p, { maxTime: 120 });
  const t60 = timeTo(series, 60 * MPH_TO_MS);
  const t100 = timeTo(series, 100 / 3.6);
  const topSpeedMs = series.reduce((m, s) => Math.max(m, s.v), 0);

  // Braking from 60 mph to a stop: the lesser of brake force and tyre grip
  const v60 = 60 * MPH_TO_MS;
  const decel = Math.min(p.brake * G, p.grip * (G + (p.downforceK * v60 * v60) / p.mass));
  const brakeFt = ((v60 * v60) / (2 * decel)) * M_TO_FT;

  const v100 = 100 * MPH_TO_MS;
  const downforceLbAt100 = (p.downforceK * v100 * v100) / 4.44822;

  return {
    simulated: true,
    vehicleId,
    hp: Math.round(peak.hp),
    peakHpRpm: peak.rpm,
    torqueLbft: Math.round(Math.max(...curve.map((c) => c.torque))),
    weightLb: Math.round(p.weightLb),
    hpPerTonne: Math.round(peak.hp / (p.mass / 1000)),
    zeroTo60s: t60 == null ? null : +t60.toFixed(2),
    zeroTo100kmhS: t100 == null ? null : +t100.toFixed(2),
    topSpeedMph: Math.round(topSpeedMs / MPH_TO_MS),
    brake60To0Ft: Math.round(brakeFt),
    lateralG: +p.grip.toFixed(2),
    downforceLbAt100Mph: Math.round(downforceLbAt100),
    turboLagS: p.lag,
    redline: p.redline,
    dyno: curve,
    series,
  };
}

/** Difference (b - a) for the headline numbers in a compare table. */
export function compareReports(a, b) {
  const keys = ['hp', 'torqueLbft', 'weightLb', 'zeroTo60s', 'zeroTo100kmhS', 'topSpeedMph', 'brake60To0Ft', 'lateralG', 'downforceLbAt100Mph'];
  return Object.fromEntries(keys.map((k) => [k, a[k] == null || b[k] == null ? null : +(b[k] - a[k]).toFixed(2)]));
}

