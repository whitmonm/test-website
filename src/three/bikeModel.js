// Procedural superbike, Panigale-inspired (original design). Exposed trellis frame, V4 engine,
// chain and sprockets, racing suspension and brakes, a fairing with optional winglets,
// and a windscreen and exhaust that change with the config.
// Metres, +X forward, +Y up. Wheels sit on y = 0.
import * as THREE from 'three';
import { box, between, brakeAssembly, createMaterials, plate, profilePanel, rimRadius, wheel } from './vehicleKit.js';

const FRONT_X = 0.72;
const REAR_X = -0.72;
const WHEEL_IN = 17;
const TYRE_OUTER = rimRadius(WHEEL_IN) + 0.095;
const PITCH = 0.0127; // chain pitch in metres
const sprocketR = (teeth) => (teeth * PITCH) / (2 * Math.PI);

const FAIRING_TOP = [[-0.15, 0.92], [0.15, 1.0], [0.45, 1.02], [0.7, 0.92], [0.95, 0.72], [1.02, 0.58]];
const FAIRING_BOTTOM = [[1.0, 0.45], [0.82, 0.36], [0.5, 0.36], [0.15, 0.38], [-0.15, 0.6]];

/** Clear a group's children and dispose their geometry. */
function clearGroup(g) {
  while (g.children.length) {
    const c = g.children.pop();
    c.traverse((o) => o.geometry?.dispose());
    g.remove(c);
  }
}

export function buildBike() {
  const mats = createMaterials();
  mats.chain = new THREE.MeshStandardMaterial({ color: 0x2a2c31, metalness: 0.8, roughness: 0.5 });
  mats.frame = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, metalness: 0.95, roughness: 0.32 });
  mats.swing = new THREE.MeshStandardMaterial({ color: 0x1b1d21, metalness: 0.7, roughness: 0.4 });
  const root = new THREE.Group();
  const memo = {};
  const once = (name, key, fn) => {
    if (memo[name] === key) return;
    memo[name] = key;
    fn();
  };

  // Engine: 90-degree V4 seen from the front. Two banks of two, with heads on top.
  const engine = new THREE.Group();
  root.add(engine);
  box(0.36, 0.22, 0.3, mats.engine, 0.02, 0.36, 0, { parent: engine });
  for (const s of [1, -1]) {
    const a = 45 * (Math.PI / 180);
    const axis = new THREE.Vector3(0, Math.cos(a), s * Math.sin(a)).normalize();
    for (const dx of [-0.08, 0.1]) {
      const pos = new THREE.Vector3(0.02 + dx, 0.56, s * 0.14);
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.16, 16), mats.engine);
      c.position.copy(pos);
      c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis);
      c.castShadow = true;
      engine.add(c);
      const head = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.07, 16), mats.cover);
      head.position.copy(pos).addScaledVector(axis, 0.11);
      head.quaternion.copy(c.quaternion);
      engine.add(head);
    }
  }

  // Trellis frame, in view on both sides
  const tube = (a, b, r = 0.018, mat = mats.frame) => {
    for (const z of [0.12, -0.12]) {
      between(new THREE.Vector3(a[0], a[1], z), new THREE.Vector3(b[0], b[1], z), r, mat, { parent: root });
    }
  };
  tube([0.55, 0.82], [-0.25, 0.8]);
  tube([-0.25, 0.8], [-0.6, 0.58]);
  tube([0.55, 0.82], [0.1, 0.28]);
  tube([0.1, 0.28], [-0.5, 0.3]);
  tube([-0.5, 0.3], [-0.6, 0.58]);
  tube([0.1, 0.28], [0.55, 0.82], 0.012);
  tube([-0.25, 0.8], [-0.25, 0.3], 0.014);
  box(0.12, 0.05, 0.36, mats.engine, 0.6, 0.84, 0, { parent: root }); // steering head clamp

  // Front fork and handlebar
  for (const z of [0.16, -0.16]) {
    between(new THREE.Vector3(FRONT_X, 0.86, z), new THREE.Vector3(FRONT_X, TYRE_OUTER + 0.05, z), 0.023, mats.frame, { parent: root });
  }
  for (const s of [1, -1]) {
    between(new THREE.Vector3(0.6, 0.9, s * 0.3), new THREE.Vector3(0.48, 0.96, s * 0.2), 0.012, mats.engine, { parent: root });
  }

  // Swingarm, a pair of arms from the pivot to each side of the rear axle
  for (const z of [0.14, -0.14]) {
    between(new THREE.Vector3(-0.25, 0.3, z), new THREE.Vector3(REAR_X, TYRE_OUTER, z), 0.024, mats.swing, { parent: root });
  }
  // Rear shock, with a spring hint
  between(new THREE.Vector3(-0.3, 0.32, 0.05), new THREE.Vector3(-0.55, 0.7, 0.05), 0.025, mats.frame, { parent: root });

  // Fuel tank, seat and tail
  box(0.42, 0.12, 0.24, mats.paint, 0.12, 0.98, 0, { parent: root });
  box(0.42, 0.05, 0.18, mats.dark, -0.4, 0.86, 0, { parent: root }); // seat
  box(0.3, 0.1, 0.2, mats.paint, -0.68, 0.76, 0, { parent: root }); // tail

  // Fairing: two side panels, a top plate and a belly pan, all in the paint colour
  const fairing = new THREE.Group();
  root.add(fairing);
  for (const side of [1, -1]) {
    const z = side > 0 ? 0.13 : -0.19;
    profilePanel([...FAIRING_TOP, ...FAIRING_BOTTOM], 0.06, mats.paint, z, { parent: fairing, bevel: 0.01 });
  }
  plate(0.15, 1.0, 0.7, 0.92, 0.26, mats.paint, 0, { parent: fairing });
  const stripe = new THREE.Group();
  fairing.add(stripe);
  for (const side of [1, -1]) {
    box(0.55, 0.035, 0.008, mats.accent, 0.6, 0.78, side * 0.195, { rz: -0.35, parent: stripe });
  }
  box(0.2, 0.03, 0.26, mats.accent, 0.1, 1.04, 0, { parent: stripe });

  // Headlights and tail light
  for (const z of [0.1, -0.1]) box(0.04, 0.05, 0.12, mats.head, 1.02, 0.7, z, { parent: root });
  box(0.04, 0.04, 0.12, mats.tail, -0.78, 0.82, 0, { parent: root });

  // Brakes: double discs up front, single at the rear
  const frontBrakes = new THREE.Group();
  root.add(frontBrakes);
  const rearBrake = new THREE.Group();
  root.add(rearBrake);

  // Wheels
  const frontWheel = new THREE.Group();
  frontWheel.position.set(FRONT_X, TYRE_OUTER, 0);
  root.add(frontWheel);
  const rearWheel = new THREE.Group();
  rearWheel.position.set(REAR_X, TYRE_OUTER, 0);
  root.add(rearWheel);

  // Chain and sprockets
  const chainGroup = new THREE.Group();
  root.add(chainGroup);
  const sprocketGroup = new THREE.Group();
  root.add(sprocketGroup);

  // Winglets: small carbon wings on the fairing sides
  const wingletGroup = new THREE.Group();
  fairing.add(wingletGroup);

  // Windscreen: transparent, its height set by the config
  const screenGroup = new THREE.Group();
  root.add(screenGroup);

  // Exhaust: headers and silencer, styled per config
  const exhaustGroup = new THREE.Group();
  root.add(exhaustGroup);


  function rebuildWheels(cfg) {
    once('wheels', [cfg.wheelColor, cfg.tires, cfg.brakes].join('|'), () => {
      const rimMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(cfg.wheelColor), metalness: 0.9, roughness: 0.3 });
      if (memo.rimMat) memo.rimMat.dispose();
      memo.rimMat = rimMat;
      const slick = cfg.tires === 'slick';
      mats.tyre.color.set(slick ? 0x0c0c0c : 0x1b1b1b);
      const disc = rimRadius(WHEEL_IN) * 0.85 * (cfg.brakes === 'race' ? 1.08 : 1);
      clearGroup(frontWheel);
      clearGroup(rearWheel);
      clearGroup(frontBrakes);
      clearGroup(rearBrake);
      const fw = wheel({ inches: WHEEL_IN, tyreWidth: slick ? 0.13 : 0.12, design: 'multispoke', rimMat, mats });
      frontWheel.add(fw.group);
      const rw = wheel({ inches: WHEEL_IN, tyreWidth: slick ? 0.2 : 0.18, design: 'multispoke', rimMat, mats });
      rearWheel.add(rw.group);
      for (const z of [0.1, -0.1]) {
        const b = brakeAssembly({ disc, caliperMat: mats.caliper, discMat: mats.disc, side: Math.sign(z) });
        b.position.set(FRONT_X, TYRE_OUTER, z);
        frontBrakes.add(b);
      }
      const rb = brakeAssembly({ disc, caliperMat: mats.caliper, discMat: mats.disc, side: 1 });
      rb.position.set(REAR_X, TYRE_OUTER, 0.08);
      rearBrake.add(rb);
    });
  }

  function rebuildChain(cfg) {
    once('chain', cfg.sprocket, () => {
      clearGroup(chainGroup);
      clearGroup(sprocketGroup);
      const rearTeeth = Number(cfg.sprocket) || 43;
      const frontTeeth = 15;
      const rf = sprocketR(frontTeeth);
      const rr = sprocketR(rearTeeth);
      const front = new THREE.Vector3(0.0, 0.28, 0.13);
      const rear = new THREE.Vector3(REAR_X, TYRE_OUTER, 0.1);
      // Sprockets: discs with a ring of teeth
      for (const [c, r, mat] of [[front, rf, mats.engine], [rear, rr, mats.chain]]) {
        const disc = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.012, Math.max(16, Math.round(r * 300))).rotateX(Math.PI / 2), mat);
        disc.position.copy(c);
        sprocketGroup.add(disc);
      }
      // Chain: links along the top and bottom runs, on the outside of the sprockets
      const segs = [
        [new THREE.Vector3(front.x, front.y + rf, front.z), new THREE.Vector3(rear.x, rear.y + rr, rear.z)],
        [new THREE.Vector3(front.x, front.y - rf, front.z), new THREE.Vector3(rear.x, rear.y - rr, rear.z)],
      ];
      const linkGeo = new THREE.BoxGeometry(0.02, 0.008, 0.012);
      const perSeg = 46;
      const inst = new THREE.InstancedMesh(linkGeo, mats.chain, perSeg * segs.length);
      inst.castShadow = true;
      const m4 = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      let k = 0;
      for (const [a, b] of segs) {
        const dir = new THREE.Vector3().subVectors(b, a);
        const ang = Math.atan2(dir.y, dir.x);
        q.setFromEuler(new THREE.Euler(0, 0, ang));
        for (let i = 0; i < perSeg; i++) {
          const p = new THREE.Vector3().lerpVectors(a, b, i / (perSeg - 1));
          m4.compose(p, q, new THREE.Vector3(1, 1, 1));
          inst.setMatrixAt(k++, m4);
        }
      }
      inst.instanceMatrix.needsUpdate = true;
      chainGroup.add(inst);
    });
  }

  function rebuildWinglets(cfg) {
    once('winglets', cfg.winglets, () => {
      clearGroup(wingletGroup);
      const size = { none: 0, small: 0.09, large: 0.16 }[cfg.winglets] ?? 0;
      if (!size) return;
      for (const s of [1, -1]) {
        const wing = box(size, 0.012, 0.07, mats.carbon, 0.66, 0.6, s * 0.21, { rx: s * -0.45, rz: -0.25, parent: wingletGroup });
        wing.castShadow = true;
      }
    });
  }

  function rebuildScreen(cfg) {
    once('screen', cfg.windscreen, () => {
      clearGroup(screenGroup);
      const h = { stock: 0.2, sport: 0.26, race: 0.08, tall: 0.36 }[cfg.windscreen] ?? 0.2;
      const pane = new THREE.Mesh(new THREE.BoxGeometry(0.01, h, 0.3), mats.glass);
      pane.position.set(0.6, 1.08 + h * 0.3, 0);
      pane.rotation.z = -0.5 + (cfg.windscreen === 'race' ? 0.2 : 0);
      pane.castShadow = true;
      screenGroup.add(pane);
    });
  }

  function rebuildExhaust(cfg) {
    once('exhaust', cfg.exhaust, () => {
      clearGroup(exhaustGroup);
      const style = cfg.exhaust;
      const pipe = style === 'titanium' ? mats.titanium : style === 'race' ? mats.exhaust : mats.steel;
      const silencer = style === 'factory' ? { r: 0.055, len: 0.5, mat: mats.steel } : style === 'slipon' ? { r: 0.045, len: 0.32, mat: mats.exhaust }
        : style === 'titanium' ? { r: 0.05, len: 0.44, mat: mats.titanium } : { r: 0.038, len: 0.26, mat: mats.exhaust };
      for (const z of [0.16, -0.16]) {
        between(new THREE.Vector3(0.12, 0.25, z), new THREE.Vector3(-0.28, 0.22, z * 0.8), 0.022, pipe, { parent: exhaustGroup });
      }
      between(new THREE.Vector3(-0.28, 0.25, 0.14), new THREE.Vector3(-0.28 - silencer.len, 0.3, 0.14), silencer.r, silencer.mat, { parent: exhaustGroup });
    });
  }

  return {
    root,
    specId: 'kora-v4',
    focus: {
      three: new THREE.Vector3(0, 0.6, 0),
      engine: new THREE.Vector3(0.02, 0.5, 0),
      wheel: new THREE.Vector3(FRONT_X, TYRE_OUTER, 0),
    },
    size: { length: 2.1, height: 1.2, width: 0.6 },
    applyConfig(cfg) {
      mats.paint.color.set(cfg.paint);
      mats.accent.color.set(cfg.accent);
      stripe.visible = cfg.livery !== 'solid';
      rebuildWheels(cfg);
      rebuildChain(cfg);
      rebuildWinglets(cfg);
      rebuildScreen(cfg);
      rebuildExhaust(cfg);
    },
    setDoor() {},
    setLights({ head = false, brake = false } = {}) {
      mats.head.emissiveIntensity = head ? 2.4 : 0.2;
      mats.tail.emissiveIntensity = brake ? 3.2 : 0.25;
    },
    setRideHeight() {},
    spin(d) {
      if (frontWheel.children[0]) frontWheel.children[0].rotation.z -= d;
      if (rearWheel.children[0]) rearWheel.children[0].rotation.z -= d;
    },
    dispose() {
      root.traverse((o) => o.geometry?.dispose());
      Object.values(mats).forEach((m) => m.dispose?.());
      memo.rimMat?.dispose();
    },
  };
}


