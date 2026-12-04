// Explosion, smoke, dust, sparks and debris. Particle motion is computed
// analytically in the vertex shader, so the CPU cost per frame is tiny.
import * as THREE from 'three';

export const CYCLE = 5.2; // length of one detonation, in simulation seconds

export function mulberry(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Tileable fractal noise, built once and shared by every effect.
export function makeNoiseTexture(size = 256) {
  const rnd = mulberry(7);
  const out = new Float32Array(size * size);
  let amp = 1, total = 0;
  for (let cells = 4; cells <= 64; cells *= 2) {
    const grid = Float32Array.from({ length: cells * cells }, rnd);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const fx = (x / size) * cells, fy = (y / size) * cells;
        const x0 = Math.floor(fx), y0 = Math.floor(fy);
        let tx = fx - x0, ty = fy - y0;
        tx = tx * tx * (3 - 2 * tx);
        ty = ty * ty * (3 - 2 * ty);
        const x1 = (x0 + 1) % cells, y1 = (y0 + 1) % cells;
        const a = grid[y0 * cells + x0] * (1 - tx) + grid[y0 * cells + x1] * tx;
        const b = grid[y1 * cells + x0] * (1 - tx) + grid[y1 * cells + x1] * tx;
        out[y * size + x] += (a * (1 - ty) + b * ty) * amp;
      }
    }
    total += amp;
    amp *= 0.55;
  }
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < out.length; i++) {
    const v = THREE.MathUtils.clamp((out[i] / total - 0.5) * 1.7 + 0.5, 0, 1) * 255;
    data.set([v, v, v, 255], i * 4);
  }
  const t = new THREE.DataTexture(data, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

const puffVert = /* glsl */ `
attribute vec3 aPos; attribute vec3 aVel; attribute vec4 aLife; attribute vec4 aMisc;
uniform float uTime; uniform float uCycle;
varying vec2 vUv; varying float vT; varying float vSeed; varying float vKind; varying float vFade; varying float vHeat;
void main() {
  // aLife: birth, life, startSize, endSize   aMisc: seed, kind, rise, period
  float period = aMisc.w;
  float age = mod(uTime - aLife.x, period);
  float t = age / aLife.y;
  // Burst particles must not show before their first birth
  if (t >= 1.0 || uTime < aLife.x) { gl_Position = vec4(0., 0., -2., 1.); return; }
  vT = t; vSeed = aMisc.x; vKind = aMisc.y; vUv = position.xy;
  float drag = 1.7;
  vec3 p = aPos + aVel * (1.0 - exp(-drag * age)) / drag;
  p.y += aMisc.z * age * (0.5 + 0.5 * t);
  p.y = max(p.y, 0.1);
  float grow = 1.0 - exp(-4.5 * t);
  float size = mix(aLife.z, aLife.w, grow);
  vFade = smoothstep(0.0, 0.04, t) * (1.0 - smoothstep(0.5, 1.0, t));
  vHeat = 1.0 - smoothstep(0.0, 0.72, t);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vFade *= smoothstep(1.5, 6.0, -mv.z);
  float a = vSeed * 6.283 + (vSeed - 0.5) * t * 1.6;
  mat2 r = mat2(cos(a), sin(a), -sin(a), cos(a));
  mv.xy += r * position.xy * size;
  gl_Position = projectionMatrix * mv;
}`;

const puffFrag = /* glsl */ `
uniform sampler2D uNoise; uniform vec3 uDust; uniform float uGlow;
varying vec2 vUv; varying float vT; varying float vSeed; varying float vKind; varying float vFade; varying float vHeat;
float n2(vec2 p) { return texture2D(uNoise, p).r; }
vec3 fire(float h) {
  vec3 c = mix(vec3(0.0), vec3(0.85, 0.13, 0.008), smoothstep(0.05, 0.35, h));
  c = mix(c, vec3(2.0, 0.52, 0.04), smoothstep(0.3, 0.62, h));
  c = mix(c, vec3(3.0, 1.25, 0.2), smoothstep(0.6, 0.86, h));
  return mix(c, vec3(4.4, 2.7, 0.9), smoothstep(0.88, 1.1, h));
}
void main() {
  float r = length(vUv);
  if (r > 1.0) discard;
  vec2 off = vec2(vSeed * 7.31, vSeed * 3.77);
  float big = n2(vUv * 0.16 + off + vT * 0.03);
  float warp = n2(vUv * 0.3 - off.yx - vT * 0.05);
  float fine = n2(vUv * 0.5 + off + (warp - 0.5) * 0.35);
  float n = big * 0.55 + fine * 0.45;
  float d = smoothstep(0.0, 0.42, (1.0 - r) * 1.15 + (n - 0.62) * 1.25) * smoothstep(1.0, 0.72, r);
  // Fake volume lighting from a noisy hemisphere
  float e = 0.03;
  vec2 g = vec2(n2(vUv * 0.5 + off + vec2(e, 0.)) - n2(vUv * 0.5 + off - vec2(e, 0.)),
                n2(vUv * 0.5 + off + vec2(0., e)) - n2(vUv * 0.5 + off - vec2(0., e)));
  vec3 N = normalize(vec3(vUv * 0.75 - g * 2.2, 0.75));
  float below = clamp(0.5 - N.y * 0.6, 0.0, 1.0);
  float above = clamp(0.35 + N.y * 0.6 + N.x * 0.2, 0.0, 1.0);
  vec3 col; float alpha;
  if (vKind < 0.5) {            // fireball rolling into black smoke
    float h = vHeat * 0.98 + (fine - 0.55) * 0.95 - r * 0.16 - vT * 0.2;
    vec3 smoke = vec3(0.028, 0.024, 0.023) * (0.5 + above * 1.4) + vec3(0.34, 0.085, 0.015) * below * below * (uGlow * 0.8 + 0.12);
    col = smoke + fire(h) * smoothstep(0.02, 0.3, vHeat);
    alpha = d * vFade * 0.94;
  } else if (vKind < 1.5) {     // dark smoke
    col = vec3(0.03, 0.026, 0.025) * (0.4 + above * 1.5) + vec3(0.3, 0.08, 0.018) * below * (uGlow * 0.7 + 0.15);
    alpha = d * vFade * 0.6;
  } else {                      // desert dust
    col = uDust * (0.22 + above * 0.5) + vec3(0.75, 0.24, 0.05) * below * (uGlow * 0.5 + 0.2);
    alpha = d * vFade * 0.42;
  }
  gl_FragColor = vec4(col * alpha, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const PREMULT = {
  transparent: true, depthWrite: false, blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
};

function instancedQuad(attrs, count) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  for (const [k, [arr, n]] of Object.entries(attrs)) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(arr), n));
  g.instanceCount = count;
  return g;
}

/** list items: {p:[x,y,z], v:[x,y,z], birth, life, s0, s1, kind, rise, period} */
export function createPuffs(list, noise) {
  const rnd = mulberry(list.length + 3);
  // Painter's order from the hero camera (looking down -Z)
  const sorted = list.slice().sort((a, b) => a.p[2] + a.v[2] * 0.5 - (b.p[2] + b.v[2] * 0.5));
  const aPos = [], aVel = [], aLife = [], aMisc = [];
  for (const q of sorted) {
    aPos.push(...q.p);
    aVel.push(...q.v);
    aLife.push(q.birth, q.life, q.s0, q.s1);
    aMisc.push(rnd(), q.kind, q.rise, q.period);
  }
  const mat = new THREE.ShaderMaterial({
    vertexShader: puffVert, fragmentShader: puffFrag, ...PREMULT,
    uniforms: {
      uTime: { value: 0 }, uCycle: { value: CYCLE }, uNoise: { value: noise }, uGlow: { value: 1 },
      uDust: { value: new THREE.Color(0.36, 0.225, 0.13) },
    },
  });
  const mesh = new THREE.Mesh(instancedQuad({ aPos: [aPos, 3], aVel: [aVel, 3], aLife: [aLife, 4], aMisc: [aMisc, 4] }, sorted.length), mat);
  mesh.frustumCulled = false;
  return mesh;
}

export function explosionPuffs(center, q) {
  const rnd = mulberry(21);
  const list = [];
  const [cx, cy, cz] = center;
  // Main fireball
  for (let i = 0; i < 120 * q; i++) {
    const a = rnd() * Math.PI * 2;
    const up = Math.pow(rnd(), 0.8);
    const sp = 6 + rnd() * 15;
    const flat = Math.sqrt(1 - up * up * 0.8);
    list.push({
      p: [cx + (rnd() - 0.5) * 3, cy + rnd() * 1.5, cz + (rnd() - 0.5) * 3],
      v: [Math.cos(a) * flat * sp * 1.15, up * sp * 1.15, Math.sin(a) * flat * sp * 0.5],
      birth: rnd() * 0.22, life: 2.4 + rnd() * 2.5, s0: 0.7, s1: 2.2 + rnd() * 2.6, kind: 0, rise: 0.7 + rnd() * 1.3, period: CYCLE,
    });
  }
  // Streamers: chains of shrinking puffs thrown along ballistic arms
  for (let s = 0; s < 11; s++) {
    const a = 0.2 + (s / 10) * (Math.PI - 0.4) + (rnd() - 0.5) * 0.16;
    const sp = 21 + rnd() * 10;
    const dz = (rnd() - 0.4) * 7;
    const n = Math.round(9 * q) + 2;
    for (let i = 0; i < n; i++) {
      const k = (i + 1) / n;
      list.push({
        p: [cx, cy, cz], v: [Math.cos(a) * sp * k, Math.sin(a) * sp * k, dz * k],
        birth: 0.02 + rnd() * 0.05, life: 1.5 + (1 - k) * 2, s0: 0.35, s1: 1.7 - k * 1.1, kind: 0, rise: -0.5 * k, period: CYCLE,
      });
    }
  }
  // Fire that keeps burning between blasts
  for (let i = 0; i < 84 * q; i++) {
    const life = 1.5 + rnd() * 1.1;
    list.push({
      p: [cx + (rnd() - 0.5) * 17, cy + 0.6, cz + (rnd() - 0.5) * 4], v: [(rnd() - 0.5) * 3, 5 + rnd() * 9, 0],
      birth: -rnd() * 2.6, life, s0: 0.9, s1: 1.8 + rnd() * 1.9, kind: 0, rise: 1.8, period: 2.6,
    });
  }
  // Smoke column leaning with the wind
  for (let i = 0; i < 46 * q; i++) {
    list.push({
      p: [cx + (rnd() - 0.5) * 9, cy + 3 + rnd() * 3, cz - 3 - rnd() * 3], v: [2 + rnd() * 3, 5 + rnd() * 5, 0],
      birth: -rnd() * 10.4, life: 8 + rnd() * 2, s0: 1.8, s1: 5.5 + rnd() * 3.5, kind: 1, rise: 1.5, period: 10.4,
    });
  }
  // Ground shockwave of dust
  for (let i = 0; i < 64 * q; i++) {
    const a = (i / (64 * q)) * Math.PI * 2;
    const sp = 18 + rnd() * 14;
    list.push({
      p: [cx, 0.3, cz], v: [Math.cos(a) * sp * 1.4, 0.8 + rnd() * 2, Math.sin(a) * sp * 0.5],
      birth: rnd() * 0.12, life: 2.8 + rnd() * 2.2, s0: 0.7, s1: 2.2 + rnd() * 1.7, kind: 2, rise: 0.25, period: CYCLE,
    });
  }
  return list;
}

// Low dust haze that drifts across the foreground
export function groundDust(q) {
  const rnd = mulberry(5);
  return Array.from({ length: Math.round(30 * q) }, () => ({
    p: [(rnd() - 0.5) * 46, 0.2 + rnd() * 0.8, -12 + rnd() * 17], v: [2 + rnd() * 2, 0.3, 0],
    birth: -rnd() * 9, life: 7 + rnd() * 2, s0: 1.6, s1: 3.4 + rnd() * 2.4, kind: 2, rise: 0.12, period: 9,
  }));
}

// Dirt streaming off airborne tyres, in truck-local space
export function wheelDust(q) {
  const rnd = mulberry(99);
  const list = [];
  for (const x of [1.5, -1.8]) {
    for (const z of [-1, 1]) {
      for (let i = 0; i < 12 * q; i++) {
        list.push({
          p: [x - 0.3, -0.8, z], v: [-5 - rnd() * 6, -1.2 - rnd() * 2.6, (rnd() - 0.5) * 1.4],
          birth: -rnd() * 1.5, life: 0.9 + rnd() * 0.6, s0: 0.14, s1: 0.6 + rnd() * 0.75, kind: 2, rise: -0.5, period: 1.5,
        });
      }
    }
  }
  return list;
}

export function createSparks(center, count) {
  const rnd = mulberry(44);
  const aPos = [], aVel = [], aMisc = [];
  for (let i = 0; i < count; i++) {
    const ember = i % 3 === 0;
    const a = rnd() * Math.PI * 2;
    const el = 0.15 + rnd() * 1.35;
    const sp = 12 + rnd() * 30;
    if (ember) {
      aPos.push(center[0] + (rnd() - 0.5) * 34, rnd() * 5, center[2] + rnd() * 18);
      aVel.push(1 + rnd() * 2.5, 1 + rnd() * 2.4, (rnd() - 0.5) * 2);
      aMisc.push(-rnd() * CYCLE, 2.5 + rnd() * 2.6, 0.02 + rnd() * 0.028, 1);
    } else {
      aPos.push(...center);
      aVel.push(Math.cos(a) * Math.cos(el) * sp, Math.sin(el) * sp, Math.sin(a) * Math.cos(el) * sp * 0.75);
      aMisc.push(rnd() * 0.15, 0.8 + rnd() * 2.2, 0.022 + rnd() * 0.035, 0);
    }
  }
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute vec3 aPos; attribute vec3 aVel; attribute vec4 aMisc;
      uniform float uTime; varying float vT; varying vec2 vUv; varying float vE;
      void main() {
        float age = mod(uTime - aMisc.x, ${CYCLE.toFixed(1)});
        float t = age / aMisc.y;
        if (t >= 1.0 || uTime < aMisc.x) { gl_Position = vec4(0., 0., -2., 1.); return; }
        float ember = aMisc.w; float drag = mix(0.9, 0.1, ember); float grav = mix(7.0, -0.2, ember);
        vec3 p = aPos + aVel * (1.0 - exp(-drag * age)) / drag; p.y -= 0.5 * grav * age * age;
        p.xz += ember * vec2(sin(age * 2.3 + aMisc.x * 9.0), cos(age * 1.9 + aMisc.x * 7.0)) * 0.4;
        vec3 v = aVel * exp(-drag * age); v.y -= grav * age;
        if (p.y < 0.0) { gl_Position = vec4(0., 0., -2., 1.); return; }
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vec2 dir = (modelViewMatrix * vec4(v, 0.0)).xy;
        float sp = length(dir); dir = sp > 0.001 ? dir / sp : vec2(0., 1.);
        float len = aMisc.z * (1.0 + mix(min(sp, 26.0) * 0.75, 0.4, ember));
        mv.xy += dir * position.y * len + vec2(dir.y, -dir.x) * position.x * aMisc.z;
        vT = t; vUv = position.xy; vE = ember;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying float vT; varying vec2 vUv; varying float vE;
      void main() {
        float d = smoothstep(1.0, 0.0, abs(vUv.x)) * smoothstep(1.0, 0.1, abs(vUv.y));
        vec3 c = mix(vec3(9.0, 4.6, 1.5), vec3(3.2, 0.5, 0.04), smoothstep(0.0, 0.7, vT + vE * 0.3));
        gl_FragColor = vec4(c * d * (1.0 - vT), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(instancedQuad({ aPos: [aPos, 3], aVel: [aVel, 3], aMisc: [aMisc, 4] }, count), mat);
  mesh.frustumCulled = false;
  return mesh;
}

/** Tumbling rock chunks; call update(cycleAge) */
export function createDebris(center, count) {
  const rnd = mulberry(12);
  const g = new THREE.IcosahedronGeometry(1, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const k = 0.78 + 0.36 * Math.abs(Math.sin(p.getX(i) * 12.9 + p.getY(i) * 7.2 + p.getZ(i) * 4.1));
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.75, p.getZ(i) * k);
  }
  g.computeVertexNormals();
  const mesh = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: 0x3d281b, roughness: 1, flatShading: true }), count);
  mesh.frustumCulled = false;
  const bits = Array.from({ length: count }, () => {
    const a = rnd() * Math.PI * 2;
    const el = 0.4 + rnd() * 1.05;
    const sp = 9 + rnd() * 17;
    return {
      v: [Math.cos(a) * Math.cos(el) * sp, Math.sin(el) * sp, Math.sin(a) * Math.cos(el) * sp * 0.85 + 1.5],
      s: 0.04 + Math.pow(rnd(), 3) * 0.34, r: [rnd() * 6, rnd() * 6], w: 2 + rnd() * 7,
    };
  });
  const o = new THREE.Object3D();
  return {
    mesh,
    update(t) {
      bits.forEach((b, i) => {
        const k = (1 - Math.exp(-0.25 * t)) / 0.25;
        const y = center[1] + b.v[1] * k - 3.4 * t * t;
        o.position.set(center[0] + b.v[0] * k, y, center[2] + b.v[2] * k);
        o.rotation.set(b.r[0] + b.w * t, b.r[1] + b.w * 0.7 * t, 0);
        o.scale.setScalar(y < -0.3 ? 0.0001 : b.s);
        o.updateMatrix();
        mesh.setMatrixAt(i, o.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
