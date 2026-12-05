// Registry of vehicle model builders. To add a vehicle, add a builder here and a catalog entry
// in src/vehicles/catalog.js. The viewer and the garage UI need no other changes.
import { buildCar } from './carModel.js';
import { buildBike } from './bikeModel.js';
import { buildTrophy } from './trophyModel.js';

const BUILDERS = {
  trophy: (cfg) => buildTrophy({ variant: cfg.variant ?? 0, wheelColor: cfg.wheelColor }),
  'boxer-rally': () => buildCar('boxer-rally'),
  'strato-v10': () => buildCar('strato-v10'),
  'kora-v4': () => buildBike(),
};

/** Build the 3D model for a vehicle. Throws for an unknown id. */
export function buildModel(vehicleId, cfg) {
  const build = BUILDERS[vehicleId];
  if (!build) throw new Error(`No model for vehicle: ${vehicleId}`);
  return build(cfg);
}

/** A key that changes only when a build must be recreated, not just restyled. */
export function modelKey(vehicleId, cfg) {
  if (vehicleId === 'trophy') return `trophy|${cfg.variant}|${cfg.wheelColor}`;
  return vehicleId;
}
