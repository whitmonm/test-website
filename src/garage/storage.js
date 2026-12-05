// Saved builds, kept in this browser's localStorage. Nothing is sent to a server.
// Every access is wrapped: if storage is blocked or the data is corrupt, the garage starts empty.
import { VEHICLE_BY_ID } from '../vehicles/catalog.js';

const KEY = 'ironsand.garage.v1';
export const MAX_BUILDS = 24;

const clean = (s, max = 40) => String(s ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, max);

function valid(b) {
  return b && typeof b === 'object' && typeof b.id === 'string' && VEHICLE_BY_ID[b.vehicleId] && b.config && typeof b.config === 'object';
}

export function loadBuilds() {
  try {
    const raw = window.localStorage.getItem(KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter(valid).slice(0, MAX_BUILDS) : [];
  } catch {
    return [];
  }
}

/** Returns true if the write succeeded. */
export function saveBuilds(list) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX_BUILDS)));
    return true;
  } catch {
    return false;
  }
}

export function makeBuild({ name, vehicleId, config }) {
  return {
    id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`,
    name: clean(name) || `${VEHICLE_BY_ID[vehicleId].name} build`,
    vehicleId,
    config: { ...config },
    savedAt: new Date().toISOString(),
  };
}

export { clean as cleanName };
