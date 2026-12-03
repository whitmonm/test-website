// Procedural trophy truck. Metres, +X forward, +Y up. Geometry is merged per
// material so a full truck costs only a handful of draw calls.
import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const FRONT_X = 1.6;
const REAR_X = -1.7;
const TRACK = 1.02;
const X_MIN = -2.8;
const X_LEN = 5.4;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

/* ---------- geometry helpers ---------- */

function loft(sections) {
  const pos = [];
  const tri = (a, b, c) => pos.push(...a, ...b, ...c);
  const rings = sections.map(({ x, half }) => [
    ...half.map(([y, z]) => [x, y, z]),
    ...half.slice().reverse().map(([y, z]) => [x, y, -z]),
  ]);
  const n = rings[0].length;
  for (let s = 0; s < rings.length - 1; s++) {
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const [a, b, c, d] = [rings[s][i], rings[s][j], rings[s + 1][j], rings[s + 1][i]];
      tri(a, b, c);
      tri(a, c, d);
    }
  }
  const first = rings[0];
  const last = rings[rings.length - 1];
  for (let i = 1; i < n - 1; i++) {
    tri(first[0], first[i + 1], first[i]);
    tri(last[0], last[i], last[i + 1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  // Sections may run either way along X; make sure faces point outwards.
  g.computeVertexNormals();
  g.computeBoundingBox();
  const c = g.boundingBox.getCenter(new THREE.Vector3());
  const p = g.attributes.position;
  const nn = g.attributes.normal;
  let sum = 0;
  for (let i = 0; i < p.count; i++) {
    sum += (p.getY(i) - c.y) * nn.getY(i) + (p.getZ(i) - c.z) * nn.getZ(i);
  }
  if (sum < 0) {
    const arr = p.array;
    for (let i = 0; i < arr.length; i += 9) {
      for (let k = 0; k < 3; k++) {
        const t = arr[i + 3 + k];
        arr[i + 3 + k] = arr[i + 6 + k];
        arr[i + 6 + k] = t;
      }
    }
  }
  return toCreasedNormals(g, 0.6);
}

// Extrude a side profile outwards, then pull it in towards the top and nose.
function panel(shape, z0, depth, side) {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.04, bevelSegments: 3, curveSegments: 22,
  });
  g.translate(0, 0, z0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const nose = THREE.MathUtils.smoothstep(x, 1.7, 2.5) * 0.2;
    const tail = THREE.MathUtils.smoothstep(-x, 2.0, 2.7) * 0.08;
    const top = Math.max(0, y - 0.62) * 0.34;
    p.setZ(i, p.getZ(i) - nose - tail - top);
  }
  if (side < 0) {
    g.scale(1, 1, -1);
    const arr = p.array;
    for (let i = 0; i < arr.length; i += 9) {
      for (let k = 0; k < 3; k++) {
        const t = arr[i + 3 + k];
        arr[i + 3 + k] = arr[i + 6 + k];
        arr[i + 6 + k] = t;
      }
    }
  }
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  return toCreasedNormals(g, 0.55);
}

function tube(a, b, r = 0.032, seg = 8) {
  const dir = b.clone().sub(a);
  const g = new THREE.CylinderGeometry(r, r, dir.length(), seg);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir.normalize()));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return g;
}

function box(w, h, d, x, y, z, rz = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

// Projects livery UVs: atlas rows are right side, left side and top.
function paintUV(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const p = g.attributes.position;
  const uv = new Float32Array(p.count * 2);
  const a = V(), b = V(), c = V();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, i + 1).sub(a);
    c.fromBufferAttribute(p, i + 2).sub(a);
    const n = b.cross(c).normalize();
    const row = Math.abs(n.z) > Math.abs(n.y) * 0.9 ? (n.z > 0 ? 0 : 1) : 2;
    for (let k = i; k < i + 3; k++) {
      const t = row === 2 ? (1.2 - p.getZ(k)) / 2.4 : p.getY(k) / 1.65;
      uv[k * 2] = (p.getX(k) - X_MIN) / X_LEN;
      uv[k * 2 + 1] = 1 - (row + 1 - THREE.MathUtils.clamp(t, 0.01, 0.99)) / 3;
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

function merge(list) {
  return mergeGeometries(list.map((src) => {
    const g = src.index ? src.toNonIndexed() : src;
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) {
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    }
    return g;
  }));
}

/* ---------- livery texture ---------- */

function liveryTexture({ base, accent, dark, number, name }, brand) {
  const W = 2048, H = 1536, R = 512;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const c = cv.getContext('2d');
  const px = (x) => ((x - X_MIN) / X_LEN) * W;
  const py = (y) => R - (y / 1.65) * R;
  const poly = (color, pts) => {
    c.fillStyle = color;
    c.beginPath();
    pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.fill();
  };
  const text = (s, x, y, size, color, flip) => {
    c.save();
    c.translate(x, y);
    if (flip) c.scale(-1, 1);
    c.font = `italic 800 ${size}px "Barlow Condensed", Impact, sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = color;
    c.fillText(s, 0, 0);
    c.restore();
  };

  for (let row = 0; row < 2; row++) {
    const flip = row === 1;
    c.save();
    c.beginPath();
    c.rect(0, row * R, W, R);
    c.clip();
    c.translate(0, row * R);
    c.fillStyle = base;
    c.fillRect(0, 0, W, R);
    // Shards raking back from the nose
    poly(dark, [[0, py(0.62)], [px(-0.6), py(0.5)], [px(0.6), py(0.36)], [px(2.6), py(0.5)], [px(2.6), R], [0, R]]);
    poly(accent, [[px(2.6), py(0.64)], [px(1.1), py(0.52)], [px(-0.2), py(0.42)], [px(-1.1), py(0.56)], [px(0.4), py(0.36)], [px(2.6), py(0.5)]]);
    poly(accent, [[0, py(1.22)], [px(-1.5), py(0.98)], [px(-2.1), py(0.78)], [0, py(0.9)]]);
    poly(dark, [[0, py(1.12)], [px(-1.9), py(0.92)], [0, py(0.98)]]);
    for (let i = 0; i < 6; i++) {
      const x = px(0.9 + i * 0.16);
      poly(accent, [[x, py(0.95)], [x + 22, py(0.95)], [x - 30, py(0.72)], [x - 52, py(0.72)]]);
    }
    // Door number plate
    poly('#f3efe6', [[px(-0.72), py(0.92)], [px(0.5), py(0.92)], [px(0.4), py(0.36)], [px(-0.82), py(0.36)]]);
    text(number, px(-0.16), py(0.63), 196, '#0b0b0c', flip);
    text(brand, px(-1.78), py(1.0), 62, '#f3efe6', flip);
    text(name, px(1.55), py(0.93), 40, '#f3efe6', flip);
    c.restore();
  }

  // Top view: hood stripes and roof number
  c.save();
  c.translate(0, R * 2);
  c.fillStyle = base;
  c.fillRect(0, 0, W, R);
  const mid = R / 2;
  poly(dark, [[px(2.6), mid - 105], [px(0.6), mid - 60], [px(0.6), mid + 60], [px(2.6), mid + 105]]);
  poly(accent, [[px(2.6), mid - 135], [px(0.6), mid - 82], [px(0.6), mid - 68], [px(2.6), mid - 112]]);
  poly(accent, [[px(2.6), mid + 135], [px(0.6), mid + 82], [px(0.6), mid + 68], [px(2.6), mid + 112]]);
  c.translate(px(-0.3), mid);
  c.rotate(Math.PI / 2);
  text(number, 0, 0, 190, '#f3efe6', false);
  c.restore();

  // Dust, scratches and grime
  for (let i = 0; i < 2600; i++) {
    const y = Math.random() * H;
    c.fillStyle = `rgba(176,128,82,${Math.random() * 0.12})`;
    c.fillRect(Math.random() * W, y, 1 + Math.random() * 16, 1 + Math.random() * 2);
  }
  for (let row = 0; row < 2; row++) {
    const g = c.createLinearGradient(0, row * R + R * 0.45, 0, row * R + R);
    g.addColorStop(0, 'rgba(150,104,62,0)');
    g.addColorStop(1, 'rgba(150,104,62,0.4)');
    c.fillStyle = g;
    c.fillRect(0, row * R, W, R);
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/* ---------- shared wheel geometry ---------- */

let wheelCache;
function wheelGeometry() {
  if (wheelCache) return wheelCache;
  // Axis along Z, outer face at +Z
  const profile = [[0.27, -0.17], [0.4, -0.19], [0.47, -0.17], [0.49, -0.12], [0.49, 0.12], [0.47, 0.17], [0.4, 0.19], [0.27, 0.17]]
    .map(([r, y]) => new THREE.Vector2(r, y));
  const tyre = [new THREE.LatheGeometry(profile, 40).rotateX(Math.PI / 2)];
  const N = 30;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    const knob = (w, h, d, z, skew, off, r = 0.497) => {
      const g = new THREE.BoxGeometry(w, h, d);
      g.rotateY(skew);
      g.translate(0, r, z);
      g.rotateZ(a + off);
      tyre.push(g);
    };
    const half = Math.PI / N;
    knob(0.062, 0.045, 0.085, 0.14, 0, 0);
    knob(0.062, 0.045, 0.085, -0.14, 0, half);
    knob(0.058, 0.04, 0.085, 0.045, 0.45, half);
    knob(0.058, 0.04, 0.085, -0.045, 0.45, 0);
    if (i % 2 === 0) {
      knob(0.05, 0.07, 0.03, 0.185, 0, 0, 0.45);
      knob(0.05, 0.07, 0.03, -0.185, 0, half, 0.45);
    }
  }
  const metal = [
    new THREE.TorusGeometry(0.272, 0.022, 8, 40).translate(0, 0, 0.175),
    new THREE.CylinderGeometry(0.27, 0.27, 0.32, 36, 1, true).rotateX(Math.PI / 2),
    new THREE.CylinderGeometry(0.075, 0.095, 0.11, 18).rotateX(Math.PI / 2).translate(0, 0, 0.1),
  ];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    for (const o of [-0.1, 0.1]) {
      metal.push(new THREE.BoxGeometry(0.2, 0.03, 0.035).translate(0.17, 0, 0.1).rotateZ(a + o));
    }
  }
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    metal.push(new THREE.CylinderGeometry(0.009, 0.009, 0.02, 6).rotateX(Math.PI / 2)
      .translate(Math.cos(a) * 0.272, Math.sin(a) * 0.272, 0.2));
  }
  const dark = [
    new THREE.CylinderGeometry(0.19, 0.19, 0.03, 28).rotateX(Math.PI / 2).translate(0, 0, 0.01),
    new THREE.CylinderGeometry(0.265, 0.265, 0.02, 28).rotateX(Math.PI / 2).translate(0, 0, -0.1),
  ];
  wheelCache = { tyre: merge(tyre), metal: merge(metal), dark: merge(dark) };
  return wheelCache;
}

let glowTex;
export function glowTexture() {
  if (glowTex) return glowTex;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const c = cv.getContext('2d');
  const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.12, 'rgba(255,240,215,.6)');
  g.addColorStop(0.4, 'rgba(255,200,140,.12)');
  g.addColorStop(1, 'rgba(255,180,100,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 128, 128);
  glowTex = new THREE.CanvasTexture(cv);
  glowTex.colorSpace = THREE.SRGBColorSpace;
  return glowTex;
}

/* ---------- body shapes ---------- */

function frontFender() {
  const s = new THREE.Shape();
  s.moveTo(0.8, 0.14);
  s.lineTo(0.8, 0.95);
  s.bezierCurveTo(1.2, 1.01, 1.9, 1.03, 2.36, 0.78);
  s.lineTo(2.46, 0.64);
  s.lineTo(2.38, 0.46);
  s.lineTo(1.6 + Math.cos(0.42) * 0.71, 0.15 + Math.sin(0.42) * 0.71);
  s.absarc(1.6, 0.15, 0.71, 0.42, 3.06, false);
  s.closePath();
  return s;
}

function doorSkin() {
  const s = new THREE.Shape();
  s.moveTo(-0.96, 0.08);
  s.lineTo(-0.96, 0.98);
  s.lineTo(0.8, 0.94);
  s.lineTo(0.84, 0.08);
  s.closePath();
  return s;
}

function bedside() {
  const s = new THREE.Shape();
  s.moveTo(-0.96, 0.14);
  s.lineTo(-0.94, 1.0);
  s.bezierCurveTo(-1.4, 1.14, -2.1, 1.16, -2.68, 1.2);
  s.lineTo(-2.66, 0.94);
  s.lineTo(-2.42, 0.66);
  s.lineTo(-1.7 + Math.cos(2.52) * 0.73, 0.15 + Math.sin(2.52) * 0.73);
  s.absarc(-1.7, 0.15, 0.73, 2.52, 0.08, true);
  s.closePath();
  return s;
}

function buildStaticGeometry() {
  const paint = [], metal = [], dark = [], glass = [], lamp = [], amber = [], red = [];

  // Hood
  const hood = (x, bot, top, w) => ({ x, half: [[bot, w * 0.9], [top - 0.14, w], [top - 0.03, w * 0.9], [top + 0.015, w * 0.5], [top + 0.03, 0.01]] });
  paint.push(loft([hood(0.74, 0.3, 0.98, 0.84), hood(1.4, 0.3, 0.92, 0.8), hood(2.0, 0.32, 0.81, 0.74), hood(2.34, 0.4, 0.7, 0.68), hood(2.46, 0.46, 0.62, 0.62)]));
  paint.push(box(0.5, 0.06, 0.5, 1.15, 0.98, 0, -0.09));
  dark.push(box(0.02, 0.05, 0.42, 1.41, 0.965, 0, -0.09));
  for (const z of [-0.5, 0.5]) for (let i = 0; i < 4; i++) dark.push(box(0.035, 0.02, 0.24, 1.3 + i * 0.1, 0.93 - i * 0.017, z * 0.95, 0.35));

  for (const s of [-1, 1]) {
    paint.push(panel(frontFender(), 0.7, 0.4, s), panel(doorSkin(), 0.78, 0.14, s), panel(bedside(), 0.82, 0.3, s));
    dark.push(box(0.012, 0.8, 0.02, -0.78, 0.54, s * 0.955), box(0.012, 0.8, 0.02, 0.62, 0.54, s * 0.955));
    metal.push(box(0.14, 0.03, 0.03, -0.62, 0.78, s * 0.925));
    // Window net
    for (let i = 0; i < 5; i++) dark.push(tube(V(-0.62 + i * 0.16, 0.95, s * 0.85), V(-0.6 + i * 0.13, 1.42, s * 0.71), 0.008, 4));
    for (let i = 0; i < 3; i++) dark.push(tube(V(-0.66, 1.06 + i * 0.12, s * (0.83 - i * 0.034)), V(0.12, 1.06 + i * 0.12, s * (0.83 - i * 0.034)), 0.008, 4));
    // Mirrors
    metal.push(tube(V(0.62, 0.98, s * 0.82), V(0.6, 1.12, s * 0.98), 0.012, 6));
    dark.push(box(0.07, 0.12, 0.16, 0.6, 1.15, s * 1.0));
  }

  // Cab: smoked glass volume, roof skin, pillars
  glass.push(loft([
    { x: 0.74, half: [[0.9, 0.8], [0.94, 0.8], [0.96, 0.7], [0.97, 0.01]] },
    { x: 0.16, half: [[0.9, 0.8], [1.2, 0.74], [1.46, 0.64], [1.48, 0.01]] },
    { x: -0.74, half: [[0.9, 0.8], [1.2, 0.74], [1.46, 0.64], [1.48, 0.01]] },
    { x: -0.96, half: [[0.9, 0.8], [1.0, 0.78], [1.1, 0.7], [1.12, 0.01]] },
  ]));
  const roof = (x, y, w) => ({ x, half: [[y - 0.05, w], [y, w], [y + 0.04, w * 0.92], [y + 0.055, 0.01]] });
  paint.push(loft([roof(0.24, 1.46, 0.69), roof(-0.2, 1.5, 0.73), roof(-0.84, 1.48, 0.71)]));
  for (const s of [-1, 1]) {
    metal.push(tube(V(0.78, 0.94, s * 0.82), V(0.18, 1.48, s * 0.7), 0.034), tube(V(-0.16, 0.94, s * 0.86), V(-0.2, 1.48, s * 0.72), 0.028));
    metal.push(tube(V(-0.9, 0.9, s * 0.84), V(-0.8, 1.5, s * 0.7), 0.036));
    // Rear cage and bed rails
    metal.push(tube(V(-0.8, 1.48, s * 0.7), V(-2.5, 1.02, s * 0.56), 0.036), tube(V(-0.86, 0.3, s * 0.55), V(-1.5, 1.28, s * 0.65), 0.032));
    metal.push(tube(V(-1.5, 1.28, s * 0.65), V(-2.3, 0.4, s * 0.5), 0.032), tube(V(-2.5, 1.02, s * 0.56), V(-2.3, 0.4, s * 0.5), 0.032));
    metal.push(tube(V(2.1, 0.12, s * 0.35), V(2.62, 0.42, s * 0.42), 0.032), tube(V(2.62, 0.42, s * 0.42), V(2.36, 0.72, s * 0.46), 0.028));
    metal.push(tube(V(-2.3, 0.4, s * 0.5), V(-2.72, 0.5, s * 0.5), 0.03));
    metal.push(tube(V(1.55, 0.2, s * 0.4), V(1.5, 0.84, s * 0.5), 0.035));
  }
  metal.push(tube(V(-0.8, 1.5, -0.7), V(-0.8, 1.5, 0.7), 0.034), tube(V(-1.5, 1.28, -0.65), V(-1.5, 1.28, 0.65), 0.032));
  metal.push(tube(V(-1.5, 1.28, -0.65), V(-0.86, 0.5, 0.6), 0.026), tube(V(-1.5, 1.28, 0.65), V(-0.86, 0.5, -0.6), 0.026));
  metal.push(tube(V(2.62, 0.42, -0.42), V(2.62, 0.42, 0.42), 0.036), tube(V(2.62, 0.3, -0.36), V(2.62, 0.3, 0.36), 0.028));
  metal.push(tube(V(-2.72, 0.5, -0.62), V(-2.72, 0.5, 0.62), 0.036), tube(V(-2.5, 1.02, -0.56), V(-2.5, 1.02, 0.56), 0.034));

  // Belly, skid plate, engine, exhaust
  dark.push(box(3.2, 0.3, 0.9, 0.5, 0.2, 0), box(1.6, 0.5, 1.5, -0.1, 0.4, 0), box(1.4, 0.24, 1.0, -1.65, 0.62, 0));
  metal.push(box(0.8, 0.03, 0.86, 2.2, 0.17, 0, 0.36), box(2.6, 0.025, 1.0, 0.5, 0.04, 0));
  for (let i = 0; i < 5; i++) dark.push(new THREE.CylinderGeometry(0.035, 0.035, 0.035, 12).rotateZ(0.36).translate(2.0 + (i % 3) * 0.2, 0.1 + (i % 3) * 0.075, i < 3 ? -0.22 : 0.22));
  for (const s of [-1, 1]) {
    metal.push(tube(V(-0.5, 0.12, s * 0.42), V(-1.3, 0.42, s * 0.36), 0.05, 12), tube(V(-1.3, 0.42, s * 0.36), V(-2.6, 0.72, s * 0.3), 0.055, 12));
  }
  // Grille
  dark.push(box(0.05, 0.2, 1.06, 2.45, 0.52, 0));
  for (let i = 0; i < 9; i++) metal.push(box(0.03, 0.15, 0.012, 2.485, 0.52, -0.28 + i * 0.07));

  // Radiator with twin fans behind the cab, fuel cell
  dark.push(box(0.1, 0.46, 1.05, -1.12, 1.08, 0, -0.3));
  for (const s of [-1, 1]) metal.push(new THREE.TorusGeometry(0.19, 0.014, 6, 28).rotateY(Math.PI / 2).rotateZ(-0.3).translate(-1.19, 1.06, s * 0.26));
  metal.push(box(0.5, 0.3, 0.86, -1.45, 0.84, 0));

  // Lights
  for (const s of [-1, 1]) {
    lamp.push(box(0.03, 0.055, 0.22, 2.475, 0.6, s * 0.44), box(0.03, 0.02, 0.26, 2.465, 0.545, s * 0.46));
    dark.push(new THREE.CylinderGeometry(0.105, 0.085, 0.1, 20).rotateZ(-Math.PI / 2).translate(2.66, 0.58, s * 0.2));
    lamp.push(new THREE.CylinderGeometry(0.088, 0.088, 0.02, 20).rotateZ(Math.PI / 2).translate(2.715, 0.58, s * 0.2));
    red.push(box(0.03, 0.06, 0.26, -2.71, 0.98, s * 0.8));
    amber.push(box(0.05, 0.05, 0.12, -1.5, 1.34, s * 0.4));
  }
  metal.push(tube(V(0.2, 1.6, -0.6), V(0.2, 1.6, 0.6), 0.018));
  for (let i = 0; i < 6; i++) {
    const z = -0.55 + i * 0.22;
    dark.push(new THREE.CylinderGeometry(0.1, 0.075, 0.1, 20).rotateZ(-Math.PI / 2).translate(0.25, 1.64, z));
    lamp.push(new THREE.CylinderGeometry(0.084, 0.084, 0.02, 20).rotateZ(Math.PI / 2).translate(0.305, 1.64, z));
  }
  // Whip antennas
  dark.push(tube(V(-0.85, 1.5, 0.6), V(-1.15, 2.5, 0.62), 0.008, 4), tube(V(-0.85, 1.5, -0.6), V(-1.1, 2.25, -0.62), 0.008, 4));

  return {
    paint: merge(paint.map(paintUV)), metal: merge(metal), dark: merge(dark),
    glass: merge(glass), lamp: merge(lamp), amber: merge(amber), red: merge(red),
  };
}

let bodyCache;
let springCache;
function springGeometry() {
  if (springCache) return springCache;
  class Helix extends THREE.Curve {
    getPoint(t, out = V()) {
      const a = t * Math.PI * 2 * 7;
      return out.set(Math.cos(a) * 0.075, t - 0.5, Math.sin(a) * 0.075);
    }
  }
  springCache = new THREE.TubeGeometry(new Helix(), 130, 0.014, 6);
  return springCache;
}

/* ---------- public factory ---------- */

export function createTruck(livery, brand, { castShadow = false } = {}) {
  bodyCache ||= buildStaticGeometry();
  const root = new THREE.Group();
  const map = liveryTexture(livery, brand);
  const mats = {
    paint: new THREE.MeshPhysicalMaterial({ map, metalness: 0.25, roughness: 0.42, clearcoat: 0.8, clearcoatRoughness: 0.22, side: THREE.DoubleSide }),
    metal: new THREE.MeshStandardMaterial({ color: 0x8b8f96, metalness: 0.95, roughness: 0.34 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x141416, metalness: 0.35, roughness: 0.68 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x030304, metalness: 0, roughness: 0.18, envMapIntensity: 0.45 }),
    lamp: new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.82, 0.55).multiplyScalar(3.2) }),
    amber: new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.4, 0.04).multiplyScalar(4) }),
    red: new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.05, 0.02).multiplyScalar(3) }),
    tyre: new THREE.MeshStandardMaterial({ color: 0x1d1a18, roughness: 0.94 }),
    rim: new THREE.MeshStandardMaterial({ color: livery.rim || 0xa4a8ae, metalness: 0.9, roughness: 0.3 }),
    spring: new THREE.MeshStandardMaterial({ color: livery.accent, metalness: 0.3, roughness: 0.4 }),
  };
  const mesh = (geo, mat, parent = root) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = m.receiveShadow = castShadow;
    parent.add(m);
    return m;
  };
  for (const k of ['paint', 'metal', 'dark', 'glass', 'lamp', 'amber', 'red']) mesh(bodyCache[k], mats[k]);

  // Wheels
  const wg = wheelGeometry();
  const makeWheel = (parent) => {
    const spin = new THREE.Group();
    mesh(wg.tyre, mats.tyre, spin);
    mesh(wg.metal, mats.rim, spin);
    mesh(wg.dark, mats.dark, spin);
    parent.add(spin);
    return spin;
  };
  const wheels = [];
  for (const [x, front] of [[FRONT_X, true], [REAR_X, false]]) {
    for (const s of [-1, 1]) {
      const hub = new THREE.Group();
      hub.position.set(x, 0.1, s * TRACK);
      const face = new THREE.Group();
      if (s < 0) face.rotation.y = Math.PI;
      hub.add(face);
      root.add(hub);
      wheels.push({ hub, spin: makeWheel(face), s, front, x });
    }
  }
  // Two spares strapped in the bed
  for (const s of [-1, 1]) {
    const g = new THREE.Group();
    g.position.set(-2.02, 1.12, s * 0.27);
    g.rotation.set(0, 0, 0);
    g.scale.setScalar(0.88);
    if (s < 0) g.rotation.y = Math.PI;
    makeWheel(g);
    root.add(g);
  }

  // Moving suspension links, re-aimed whenever travel changes
  const unit = new THREE.CylinderGeometry(1, 1, 1, 10);
  const links = [];
  const link = (a, b, r, mat, geo = unit) => {
    const m = mesh(geo, mat);
    links.push({ m, a, b, r, coil: geo !== unit });
  };
  for (const w of wheels) {
    const { s, x } = w;
    const hub = (dx, dy, dz) => () => V(x + dx, w.hub.position.y + dy, s * (TRACK + dz));
    const fixed = (px, y, z) => () => V(px, y, s * z);
    if (w.front) {
      for (const dx of [-0.28, 0.28]) {
        link(fixed(x + dx, 0.1, 0.3), hub(0, -0.12, -0.14), 0.03, mats.metal);
        link(fixed(x + dx * 0.7, 0.36, 0.36), hub(0, 0.14, -0.14), 0.024, mats.metal);
      }
      link(fixed(x - 0.04, 0.8, 0.52), hub(-0.04, -0.06, -0.3), 0.045, mats.metal);
      link(fixed(x - 0.04, 0.8, 0.52), hub(-0.04, -0.02, -0.3), 1, mats.spring, springGeometry());
    } else {
      link(fixed(-0.55, 0.12, 0.5), hub(0.04, -0.04, -0.26), 0.055, mats.metal);
      link(fixed(-0.62, 0.4, 0.2), hub(0, 0.12, -0.7), 0.03, mats.metal);
      link(fixed(-1.45, 1.2, 0.62), hub(0.28, 0, -0.34), 0.05, mats.metal);
      link(fixed(-1.45, 1.2, 0.62), hub(0.28, 0.02, -0.34), 1, mats.spring, springGeometry());
    }
  }
  const [rl, rr] = [wheels[2], wheels[3]];
  link(() => rl.hub.position.clone(), () => rr.hub.position.clone(), 0.065, mats.metal);
  const diff = mesh(new THREE.SphereGeometry(0.19, 20, 14), mats.metal);

  const up = V(0, 1, 0);
  /** 0 = fully drooped (airborne), 1 = bottomed out */
  function setTravel(front, rear = front) {
    for (const w of wheels) {
      const t = w.front ? front : rear;
      w.hub.position.y = THREE.MathUtils.lerp(-0.42, w.front ? 0.2 : 0.24, t);
      w.hub.rotation.x = w.s * (w.front ? (0.5 - t) * 0.14 : 0);
    }
    for (const l of links) {
      const a = l.a();
      const b = l.b();
      const d = b.clone().sub(a);
      const len = d.length();
      l.m.position.copy(a).add(b).multiplyScalar(0.5);
      l.m.quaternion.setFromUnitVectors(up, d.normalize());
      l.m.scale.set(l.coil ? 1 : l.r, len * (l.coil ? 0.82 : 1), l.coil ? 1 : l.r);
    }
    diff.position.set(REAR_X, rl.hub.position.y, 0);
  }
  setTravel(0.5);

  // Soft glows around the main lamps
  const glows = [];
  for (const [x, y, z, size] of [[2.8, 0.58, 0.2, 1.5], [2.8, 0.58, -0.2, 1.5], [0.4, 1.64, 0.33, 1.5], [0.4, 1.64, -0.33, 1.5]]) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture(), color: 0xffd9a0, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.6,
    }));
    sp.position.set(x, y, z);
    sp.scale.setScalar(size);
    root.add(sp);
    glows.push(sp);
  }

  return {
    root,
    setTravel,
    spin(d) {
      for (const w of wheels) w.spin.rotation.z -= d * w.s;
    },
    steer(a) {
      for (const w of wheels) if (w.front) w.hub.rotation.y = a;
    },
    setGlow(o) {
      for (const g of glows) g.material.opacity = o;
    },
    dispose() {
      map.dispose();
      Object.values(mats).forEach((m) => m.dispose());
      glows.forEach((g) => g.material.dispose());
      unit.dispose();
      diff.geometry.dispose();
    },
  };
}
