// Adapter that puts the existing trophy truck (truck.js) behind the common model API.
// The truck module is unchanged. Variant (livery) and wheel colour are chosen at build time,
// so the viewer rebuilds this model when either changes.
import * as THREE from 'three';
import { SITE, TRUCKS } from '../config.js';
import { createTruck } from './truck.js';

const hex = (s) => parseInt(String(s).replace('#', ''), 16);

export function buildTrophy({ variant = 0, wheelColor = '#a4a8ae' } = {}) {
  const T = TRUCKS[variant] || TRUCKS[0];
  const livery = { ...T.livery, rim: hex(wheelColor) };
  const truck = createTruck(livery, SITE.brand, { castShadow: true });
  truck.setGlow(0.32);
  const root = new THREE.Group();
  root.add(truck.root);
  let travel = 0.5;

  /** Ride height in mm maps onto the truck's 0..1 travel. Positive lifts the body. */
  function placeFor(t) {
    travel = t;
    truck.setTravel(t);
    const hub = THREE.MathUtils.lerp(-0.42, 0.22, t);
    truck.root.position.set(0.1, 0.5 - hub, 0);
  }
  placeFor(0.5);

  return {
    root,
    specId: 'trophy',
    focus: {
      three: new THREE.Vector3(0.1, 0.9, 0),
      engine: new THREE.Vector3(-1.0, 1.4, 0),
      wheel: new THREE.Vector3(1.6, 0.4, 0),
    },
    size: { length: 5.8, height: 2.6, width: 2.4 },
    applyConfig(cfg) {
      // Ride height: positive raises the truck, so less travel
      const mm = Number(cfg.suspensionMm) || 0;
      placeFor(Math.min(1, Math.max(0, 0.5 - mm / 120)));
    },
    setDoor() {},
    setLights() {},
    setRideHeight(mm) {
      placeFor(Math.min(1, Math.max(0, 0.5 - mm / 120)));
    },
    spin(d) {
      truck.spin(d);
    },
    dispose() {
      truck.dispose();
    },
    get travel() {
      return travel;
    },
  };
}
