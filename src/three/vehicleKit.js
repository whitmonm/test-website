// Shared helpers for the procedural cars and bikes. Metres, +X forward, +Y up, +Z to the right.
// Everything is built from primitives and extruded side profiles, so there are no model files to license or load.
import * as THREE from 'three';

export const DEG = Math.PI / 180;
const UP = new THREE.Vector3(0, 1, 0);

let carbon;
/** Diagonal twill weave, drawn once and shared. */
export function carbonTexture() {
  if (carbon) return carbon;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#16171a';
  g.fillRect(0, 0, 128, 128);
  for (let i = -128; i < 256; i += 8) {
    g.strokeStyle = i % 16 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.55)';
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i + 128, 128);
    g.stroke();
  }
  carbon = new THREE.CanvasTexture(c);
  carbon.wrapS = carbon.wrapT = THREE.RepeatWrapping;
  carbon.repeat.set(3, 3);
  carbon.colorSpace = THREE.SRGBColorSpace;
  return carbon;
}

/** The material set shared by a vehicle build. Colours are updated in place, not rebuilt. */
export function createMaterials() {
  return {
    paint: new THREE.MeshPhysicalMaterial({ color: 0xc4161c, metalness: 0.3, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.12 }),
    accent: new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.1, roughness: 0.45 }),
    carbon: new THREE.MeshStandardMaterial({ map: carbonTexture(), color: 0xffffff, metalness: 0.25, roughness: 0.42 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x0e0f12, metalness: 0.2, roughness: 0.7 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x05070b, metalness: 0, roughness: 0.08, clearcoat: 1, transparent: true, opacity: 0.88 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x7d838c, metalness: 1, roughness: 0.38 }),
    titanium: new THREE.MeshStandardMaterial({ color: 0xb9c6d6, metalness: 1, roughness: 0.3 }),
    disc: new THREE.MeshStandardMaterial({ color: 0x9aa0a8, metalness: 0.9, roughness: 0.4 }),
    caliper: new THREE.MeshStandardMaterial({ color: 0xc4161c, metalness: 0.5, roughness: 0.4 }),
    rim: new THREE.MeshStandardMaterial({ color: 0xb9bec6, metalness: 0.9, roughness: 0.28 }),
    tyre: new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.92 }),
    head: new THREE.MeshStandardMaterial({ color: 0xfff4e0, emissive: 0xfff0d0, emissiveIntensity: 0.2 }),
    tail: new THREE.MeshStandardMaterial({ color: 0x300000, emissive: 0xff1a0a, emissiveIntensity: 0.2 }),
    engine: new THREE.MeshStandardMaterial({ color: 0x3a3d44, metalness: 0.7, roughness: 0.45 }),
    cover: new THREE.MeshStandardMaterial({ color: 0xa3121a, metalness: 0.45, roughness: 0.4 }),
    exhaust: new THREE.MeshStandardMaterial({ color: 0x2b2e33, metalness: 0.9, roughness: 0.5 }),
    glow: new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.4, 0.1).multiplyScalar(2.5) }),
  };
}

/** Apply a livery or colour value to a material. */
export function tint(mat, hex) {
  mat.color.set(hex);
  return mat;
}

/** Box centred on (x, y, z). Rotations are in radians. */
export function box(w, h, d, mat, x, y, z, { rx = 0, ry = 0, rz = 0, parent } = {}) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  m.receiveShadow = true;
  if (parent) parent.add(m);
  return m;
}

/** Cylinder from point a to point b. */
export function between(a, b, r, mat, { seg = 12, parent } = {}) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg), mat);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(UP, dir.normalize());
  m.castShadow = true;
  if (parent) parent.add(m);
  return m;
}

/**
 * Side-profile panel: an extruded 2D outline (x forward, y up), `thickness` thick in z,
 * with its inner face at z = `z`. Used for side panels, cabins and fairings.
 */
export function profilePanel(points, thickness, mat, z, { parent, bevel = 0.012 } = {}) {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 10 });
  geo.translate(0, 0, z);
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = m.receiveShadow = true;
  if (parent) parent.add(m);
  return m;
}

/** Linear interpolation between two points, to place parts along a profile. */
export function along(points, t) {
  const n = points.length - 1;
  const i = Math.min(n - 1, Math.max(0, Math.floor(t * n)));
  const k = t * n - i;
  const [x0, y0] = points[i];
  const [x1, y1] = points[i + 1];
  return [x0 + (x1 - x0) * k, y0 + (y1 - y0) * k];
}

/** Thin plate lying on a sloped top surface from x0 to x1, at height y0..y1. */
export function plate(x0, y0, x1, y1, width, mat, z = 0, { parent, thick = 0.05 } = {}) {
  const len = Math.hypot(x1 - x0, y1 - y0);
  const ang = Math.atan2(y1 - y0, x1 - x0);
  return box(len, thick, width, mat, (x0 + x1) / 2, (y0 + y1) / 2, z, { rz: ang, parent });
}

/** Rim radius in metres for a wheel size in inches. */
export function rimRadius(inches) {
  return (Number(inches) * 0.0254) / 2;
}

/**
 * A wheel with its tyre, rim and spokes, axis along z. The centre sits at the origin, so
 * the caller positions the group. The result spins around its local z axis.
 */
export function wheel({ inches, tyreWidth, design, rimMat, mats }) {
  const g = new THREE.Group();
  const rim = rimRadius(inches);
  const outer = rim + 0.11;
  const tyre = new THREE.Mesh(new THREE.CylinderGeometry(outer, outer, tyreWidth, 40).rotateX(Math.PI / 2), mats.tyre);
  tyre.castShadow = true;
  g.add(tyre);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(rim, rim, tyreWidth * 0.92, 32).rotateX(Math.PI / 2), rimMat);
  g.add(barrel);
  const face = (z) => {
    // Spokes sit on the outer face of the rim
    const count = design === 'mesh' ? 12 : design === 'turbine' ? 6 : 5;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const len = rim * 0.85;
      const w = design === 'mesh' ? 0.012 : design === 'turbine' ? 0.03 : 0.045;
      const s = box(w, len, 0.03, rimMat, Math.cos(a) * rim * 0.45, Math.sin(a) * rim * 0.45, z, { rz: a - Math.PI / 2, parent: g });
      s.castShadow = false;
    }
    if (design === 'turbine') {
      box(rim * 1.5, rim * 1.5, 0.02, mats.dark, 0, 0, z - 0.01, { parent: g });
    }
    box(rim * 0.35, rim * 0.35, 0.04, rimMat, 0, 0, z + 0.01, { parent: g });
  };
  face(tyreWidth / 2 - 0.02);
  face(-tyreWidth / 2 + 0.02);
  return { group: g, outer };
}

/** Brake disc and caliper. `disc` is the disc radius. Put this group inside the wheel at the hub. */
export function brakeAssembly({ disc, caliperMat, discMat, side = 1 }) {
  const g = new THREE.Group();
  const d = new THREE.Mesh(new THREE.CylinderGeometry(disc, disc, 0.035, 36).rotateX(Math.PI / 2), discMat);
  d.castShadow = true;
  g.add(d);
  // Caliper straddles the top of the disc
  box(disc * 0.55, disc * 0.5, 0.09, caliperMat, -disc * 0.2, disc * 0.7, side * 0.07, { parent: g });
  return g;
}
