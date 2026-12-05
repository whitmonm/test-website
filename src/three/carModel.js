// Procedural cars. One builder, driven by a spec, so a new car is a spec entry, not new code.
// Every model exposes the same API as the bikes and trucks (see models.js).
import * as THREE from 'three';
import { DEG, box, between, brakeAssembly, createMaterials, plate, profilePanel, rimRadius, wheel } from './vehicleKit.js';

const TYRE_WIDTH = { street: 1, semi: 1.1, slick: 1.2 };

/**
 * Car specs. Lengths in metres. `top` runs rear to front and `bottom` runs front to rear.
 * The body is built from thin side panels plus plates, so the engine bay is open when the cover lifts.
 */
export const CAR_SPECS = {
  'strato-v10': {
    top: [[-2.22, 0.62], [-2.12, 0.84], [-1.6, 0.9], [-0.9, 0.92], [0.1, 0.9], [1.1, 0.8], [1.9, 0.66], [2.22, 0.5]],
    bottom: [[2.24, 0.32], [2.0, 0.26], [-2.0, 0.26], [-2.24, 0.36]],
    width: 2.0,
    cabin: [[-1.05, 0.9], [-0.75, 1.12], [0.2, 1.14], [0.78, 0.98], [1.0, 0.9]],
    cabinWidth: 1.5,
    frontX: 1.4, rearX: -1.42, trackZ: 1.0,
    inches: 20, tyreWidth: 0.3, rearTyreWidth: 0.36,
    hood: { x0: 0.8, y0: 0.92, x1: 2.2, y1: 0.52 },
    cover: { x0: -2.18, y0: 0.84, x1: -1.05, y1: 0.91 },
    deck: { x0: -1.05, y0: 0.91, x1: 0.8, y1: 0.92 },
    doorPivot: { x: 0.55, y: 0.88 },
    doorLength: 1.0,
    engine: 'v10',
    wingMount: { x: -1.95, y: 0.9 },
    tailX: -2.24, headX: 2.22, exhaustY: 0.42,
  },
  'boxer-rally': {
    top: [[-2.12, 0.78], [-1.95, 1.02], [-1.2, 1.12], [0, 1.16], [0.8, 1.12], [1.55, 0.98], [1.95, 0.8], [2.12, 0.66]],
    bottom: [[2.14, 0.42], [1.9, 0.36], [-1.9, 0.36], [-2.12, 0.46]],
    width: 1.9,
    cabin: [[-1.1, 1.12], [-0.55, 1.48], [0.45, 1.48], [0.95, 1.12]],
    cabinWidth: 1.56,
    frontX: 1.25, rearX: -1.2, trackZ: 0.92,
    inches: 18, tyreWidth: 0.26, rearTyreWidth: 0.26,
    hood: { x0: 0.45, y0: 1.14, x1: 1.95, y1: 0.82 },
    cover: { x0: -2.05, y0: 1.0, x1: -1.1, y1: 1.12 },
    deck: { x0: -1.1, y0: 1.12, x1: 0.45, y1: 1.14 },
    doorPivot: { x: 0.3, y: 1.0 },
    doorLength: 1.0,
    engine: 'boxer',
    wingMount: { x: -1.7, y: 1.1 },
    tailX: -2.12, headX: 2.12, exhaustY: 0.4,
    rally: true,
  },
};

/** Dispose a group's geometry and remove its children. Shared materials are kept. */
function clearGroup(g) {
  while (g.children.length) {
    const c = g.children.pop();
    c.traverse((o) => o.geometry?.dispose());
    g.remove(c);
  }
}

/** Build a car from a spec. Returns the model API used by the viewer. */
export function buildCar(specId) {
  const S = CAR_SPECS[specId];
  if (!S) throw new Error(`No car spec: ${specId}`);
  const mats = createMaterials();
  const root = new THREE.Group();
  const body = new THREE.Group(); // lifts with ride height; wheels stay on the floor
  root.add(body);
  const W = S.width;
  const carbonParts = []; // these swap to carbon fibre when the carbon option is on

  // Side panels give the silhouette
  for (const side of [1, -1]) {
    const z = side > 0 ? W / 2 - 0.08 : -W / 2;
    profilePanel([...S.top, ...S.bottom], 0.08, mats.paint, z, { parent: body, bevel: 0.01 });
  }
  carbonParts.push(profilePanel(S.cabin, S.cabinWidth, mats.paint, -S.cabinWidth / 2, { parent: body, bevel: 0.03 }));
  // Floor of the engine bay
  box(Math.abs(S.rearX - S.frontX) + 2.0, 0.04, W * 0.92, mats.dark, (S.frontX + S.rearX) / 2, 0.28, 0, { parent: body });
  // Fixed deck between the cabin and the bay
  carbonParts.push(plate(S.deck.x0, S.deck.y0, S.deck.x1, S.deck.y1, W * 0.98, mats.paint, 0, { parent: body }));

  // Hood (front lid) and rear cover, each hinged on a pivot
  const hoodPivot = new THREE.Group();
  hoodPivot.position.set(S.hood.x0, S.hood.y0, 0);
  body.add(hoodPivot);
  carbonParts.push(plate(0, 0, S.hood.x1 - S.hood.x0, S.hood.y1 - S.hood.y0, W * 0.98, mats.paint, 0, { parent: hoodPivot }));
  box(1.2, 0.2, 1.6, mats.dark, 1.35, 0.6, 0, { parent: body });

  const coverPivot = new THREE.Group();
  coverPivot.position.set(S.cover.x1, S.cover.y1, 0);
  body.add(coverPivot);
  carbonParts.push(plate(S.cover.x0 - S.cover.x1, S.cover.y0 - S.cover.y1, 0, 0, W * 0.98, mats.paint, 0, { parent: coverPivot }));

  // Doors, hinged at the front-top edge (scissor style)
  const doors = {};
  for (const side of [1, -1]) {
    const pivot = new THREE.Group();
    pivot.position.set(S.doorPivot.x, S.doorPivot.y, side * (W / 2 + 0.015));
    body.add(pivot);
    carbonParts.push(box(S.doorLength, 0.42, 0.05, mats.paint, -S.doorLength / 2, -0.21, 0, { parent: pivot }));
    doors[side > 0 ? 'doorR' : 'doorL'] = pivot;
  }

  // Side intakes with grilles
  for (const side of [1, -1]) {
    box(0.7, 0.2, 0.05, mats.dark, -0.35, 0.58, side * (W / 2 + 0.005), { parent: body });
    for (let i = 0; i < 4; i++) box(0.6, 0.012, 0.06, mats.carbon, -0.35, 0.5 + i * 0.04, side * (W / 2 + 0.02), { parent: body });
  }

  // Engine, visible when the cover or hood is open
  const engine = new THREE.Group();
  body.add(engine);
  if (S.engine === 'v10') {
    // Two banks of five, splayed like a V
    for (const s of [1, -1]) {
      for (let i = 0; i < 5; i++) {
        const axis = new THREE.Vector3(0, Math.cos(36 * DEG), s * Math.sin(36 * DEG)).normalize();
        const pos = new THREE.Vector3(-1.95 + i * 0.22, 0.62, s * 0.22);
        const c = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.3, 14), mats.engine);
        c.position.copy(pos);
        c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis);
        c.castShadow = true;
        engine.add(c);
        const head = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.05, 14), mats.cover);
        head.position.copy(pos).addScaledVector(axis, 0.17);
        head.quaternion.copy(c.quaternion);
        engine.add(head);
      }
    }
    box(1.3, 0.14, 0.55, mats.carbon, -1.5, 0.9, 0, { parent: engine }); // intake plenum
  } else {
    // Flat-four boxer: cylinders lie across the car, two per side
    for (const x of [0.85, 1.12]) {
      for (const y of [0.78, 0.94]) {
        for (const s of [1, -1]) {
          const c = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.36, 14), mats.engine);
          c.rotation.x = Math.PI / 2;
          c.position.set(x, y, s * 0.4);
          c.castShadow = true;
          engine.add(c);
        }
      }
    }
    box(0.5, 0.14, 1.0, mats.carbon, 1.0, 1.04, 0, { parent: engine }); // airbox
  }

  // Lights: emissive materials, toggled by setLights()
  for (const side of [1, -1]) {
    box(0.06, 0.08, 0.36, mats.head, S.headX, 0.66, side * 0.66, { parent: body });
    box(0.06, 0.1, 0.36, mats.tail, S.tailX, 0.7, side * 0.72, { parent: body });
  }

  // Splitter and diffuser
  box(0.36, 0.03, W * 0.95, mats.carbon, S.headX - 0.1, 0.24, 0, { parent: body });
  box(0.5, 0.12, W * 0.8, mats.carbon, S.tailX + 0.22, 0.22, 0, { rz: -0.25, parent: body });

  // Rally extras
  if (S.rally) {
    box(0.9, 0.12, 0.5, mats.dark, 0.15, 1.6, 0, { parent: body }); // roof light pod
    for (const side of [1, -1]) box(0.1, 0.1, 0.1, mats.head, 0.6, 1.55, side * 0.2, { parent: body });
    box(3.4, 0.05, 1.2, mats.dark, 0, 0.3, 0, { parent: body }); // skid plate
  }

  // Groups rebuilt when their option changes
  const aeroGroup = new THREE.Group();
  body.add(aeroGroup);
  for (const side of [1, -1]) box(S.headX * 1.4, 0.06, 0.05, mats.carbon, 0, 0.2, side * (W / 2 + 0.01), { parent: aeroGroup });
  box(0.3, 0.03, W * 0.7, mats.carbon, S.headX - 0.1, 0.36, 0, { rz: 0.4, parent: aeroGroup });
  const boostGroup = new THREE.Group();
  body.add(boostGroup);
  const exhaustGroup = new THREE.Group();
  body.add(exhaustGroup);
  const wingGroup = new THREE.Group();
  root.add(wingGroup);
  const wheelGroup = new THREE.Group();
  root.add(wheelGroup);
  const brakeGroup = new THREE.Group();
  root.add(brakeGroup);
  const liveryGroup = new THREE.Group();
  body.add(liveryGroup);
  for (const side of [1, -1]) {
    box(3.8, 0.1, 0.012, mats.accent, 0, 0.52, side * (W / 2 + 0.004), { parent: liveryGroup });
    box(3.2, 0.08, 0.012, mats.accent, -0.05, 0.42, side * (W / 2 + 0.004), { parent: liveryGroup });
  }
  box(1.6, 0.012, 0.42, mats.accent, 0.5, 0.95, 0, { parent: liveryGroup });

  const memo = {};
  const once = (name, key, fn) => {
    if (memo[name] === key) return;
    memo[name] = key;
    fn();
  };

  function rebuildWheels(cfg) {
    const key = [cfg.wheels, cfg.wheelSize, cfg.tires, cfg.wheelColor, cfg.calipers, cfg.brakes].join('|');
    once('wheels', key, () => {
      clearGroup(wheelGroup);
      clearGroup(brakeGroup);
      if (memo.rimMat) memo.rimMat.dispose();
      const rimMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(cfg.wheelColor), metalness: 0.9, roughness: 0.3 });
      memo.rimMat = rimMat;
      mats.caliper.color.set(cfg.calipers);
      const tw = TYRE_WIDTH[cfg.tires] ?? 1;
      const disc = rimRadius(cfg.wheelSize) * 0.78 * (cfg.brakes === 'race' ? 1.1 : 1);
      for (const [x, front] of [[S.frontX, true], [S.rearX, false]]) {
        for (const s of [1, -1]) {
          const tyreW = (front ? S.tyreWidth : S.rearTyreWidth) * tw;
          const { group, outer } = wheel({ inches: cfg.wheelSize, tyreWidth: tyreW, design: cfg.wheels, rimMat, mats });
          const hub = new THREE.Group();
          hub.position.set(x, outer, s * S.trackZ);
          hub.add(group);
          wheelGroup.add(hub);
          const brake = brakeAssembly({ disc, caliperMat: mats.caliper, discMat: mats.disc, side: s });
          brake.position.set(x, outer, s * S.trackZ);
          brakeGroup.add(brake);
        }
      }
    });
  }

  function rebuildWing(cfg) {
    once('wing', [cfg.wing, cfg.suspensionMm].join('|'), () => {
      clearGroup(wingGroup);
      const angle = { low: 0, high: 12, gt: 22 }[cfg.wing] ?? 0;
      const mountH = cfg.wing === 'low' ? 1.25 : 1.42;
      const m = S.wingMount;
      const span = W * 0.82;
      for (const side of [1, -1]) {
        box(0.06, mountH - m.y, 0.05, mats.carbon, m.x, (mountH + m.y) / 2, side * span * 0.36, { parent: wingGroup });
      }
      const wing = new THREE.Group();
      wing.position.set(m.x, mountH, 0);
      wing.rotation.z = angle * DEG;
      wingGroup.add(wing);
      box(0.5, 0.03, span, mats.carbon, 0, 0, 0, { parent: wing });
      box(0.08, 0.12, span, mats.carbon, 0.25, -0.05, 0, { parent: wing });
    });
  }

  function rebuildExhaust(cfg) {
    once('exhaust', cfg.exhaust, () => {
      clearGroup(exhaustGroup);
      const style = cfg.exhaust;
      const mat = style === 'titanium' ? mats.titanium : style === 'race' ? mats.exhaust : mats.steel;
      const r = style === 'race' ? 0.07 : style === 'titanium' ? 0.05 : 0.045;
      const xEnd = S.tailX - 0.02;
      const spots = style === 'race' ? [0.42, 0.66, -0.42, -0.66] : [0.5, -0.5];
      for (const z of spots) {
        between(new THREE.Vector3(xEnd + 0.12, S.exhaustY, z), new THREE.Vector3(xEnd - 0.18, S.exhaustY, z), r, mat, { parent: exhaustGroup });
        if (style === 'race') {
          const tip = new THREE.Mesh(new THREE.CircleGeometry(r * 0.8, 16), mats.glow);
          tip.position.set(xEnd - 0.19, S.exhaustY, z);
          tip.rotation.y = -Math.PI / 2;
          exhaustGroup.add(tip);
        }
      }
    });
  }

  function rebuildBoost(cfg) {
    once('boost', cfg.induction, () => {
      clearGroup(boostGroup);
      if (cfg.induction === 'TT') {
        for (const s of [1, -1]) {
          const t = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.32, 16), mats.steel);
          t.rotation.z = Math.PI / 2;
          t.position.set(S.tailX + 0.45, 0.5, s * 0.32);
          boostGroup.add(t);
        }
      } else if (cfg.induction === 'SC') {
        box(0.6, 0.2, 0.5, mats.steel, 0.2, 0.98, 0, { parent: boostGroup });
      }
    });
  }

  return {
    root,
    specId,
    focus: {
      three: new THREE.Vector3(0, 0.6, 0),
      engine: new THREE.Vector3(-1.3, 0.8, 0),
      wheel: new THREE.Vector3(S.frontX, 0.35, 0),
    },
    size: { length: 4.5, height: 1.2, width: W },
    /** Apply a config. Colours and visibility update in place. Geometry only rebuilds when its option changes. */
    applyConfig(cfg) {
      mats.paint.color.set(cfg.paint);
      mats.accent.color.set(cfg.accent);
      for (const p of carbonParts) p.material = cfg.carbon ? mats.carbon : mats.paint;
      body.position.y = (Number(cfg.suspensionMm) || 0) / 1000;
      aeroGroup.visible = cfg.aero !== 'stock';
      liveryGroup.visible = cfg.livery !== 'solid';
      rebuildBoost(cfg);
      boostGroup.visible = cfg.induction !== 'NA';
      rebuildWing(cfg);
      rebuildExhaust(cfg);
      rebuildWheels(cfg);
    },
    setDoor(name, t) {
      const k = Math.max(0, Math.min(1, t));
      if (name === 'hood') hoodPivot.rotation.z = k * 0.6;
      else if (name === 'cover') coverPivot.rotation.z = -k * 0.8;
      else if (doors[name]) doors[name].rotation.z = -k * 0.9;
    },
    setLights({ head = false, brake = false } = {}) {
      mats.head.emissiveIntensity = head ? 2.4 : 0.2;
      mats.tail.emissiveIntensity = brake ? 3.2 : 0.25;
    },
    setRideHeight(mm) {
      body.position.y = mm / 1000;
    },
    spin(d) {
      wheelGroup.children.forEach((hub) => {
        hub.children[0].rotation.z -= d;
      });
    },
    dispose() {
      root.traverse((o) => o.geometry?.dispose());
      Object.values(mats).forEach((m) => m.dispose?.());
      memo.rimMat?.dispose();
    },
  };
}
