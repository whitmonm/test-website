import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { createTruck } from './truck.js';
import {
  CYCLE, createDebris, createPuffs, createSparks, explosionPuffs, groundDust, makeNoiseTexture, mulberry, wheelDust,
} from './fx.js';
import { emberEnvironment } from './environment.js';
import { SITE, TRUCKS } from '../config.js';

const BLAST = [0.5, 0.6, -13];
const FOG = 0x1d100b;

function sky(noise) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uNoise: { value: noise }, uGlow: { value: 1 }, uTime: { value: 0 } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: /* glsl */ `
      uniform sampler2D uNoise; uniform float uGlow; uniform float uTime; varying vec3 vP;
      void main() {
        vec3 d = normalize(vP); float h = max(d.y, 0.0);
        vec3 c = mix(vec3(0.42, 0.125, 0.032), vec3(0.085, 0.034, 0.026), smoothstep(0.0, 0.2, h));
        c = mix(c, vec3(0.009, 0.010, 0.015), smoothstep(0.14, 0.62, h));
        vec2 p = d.xz / (d.y + 0.22);
        float n = texture2D(uNoise, p * 0.11 + uTime * 0.002).r * 0.6 + texture2D(uNoise, p * 0.29 - uTime * 0.003).r * 0.4;
        float cl = smoothstep(0.46, 0.8, n);
        c = mix(c, vec3(0.014, 0.011, 0.012) + vec3(0.34, 0.085, 0.018) * exp(-h * 5.5), cl * 0.8);
        float g = max(dot(d, normalize(vec3(0.03, 0.2, -1.0))), 0.0);
        c += vec3(1.0, 0.27, 0.045) * (pow(g, 14.0) * 0.4 + pow(g, 5.0) * 0.07) * uGlow * (0.65 + n * 0.6);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  return new THREE.Mesh(new THREE.SphereGeometry(400, 40, 24), mat);
}

function terrain(noise) {
  const data = noise.image.data;
  const size = noise.image.width;
  const sample = (x, y) => {
    const f = (v) => ((Math.floor(v) % size) + size) % size;
    const fx = x - Math.floor(x), fy = y - Math.floor(y);
    const at = (a, b) => data[(f(b) * size + f(a)) * 4] / 255;
    return (at(x, y) * (1 - fx) + at(x + 1, y) * fx) * (1 - fy) + (at(x, y + 1) * (1 - fx) + at(x + 1, y + 1) * fx) * fy;
  };
  const g = new THREE.PlaneGeometry(260, 200, 220, 180).rotateX(-Math.PI / 2).translate(0, 0, -70);
  const p = g.attributes.position;
  const col = new Float32Array(p.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    const r = Math.hypot(x - BLAST[0], z - BLAST[2]);
    const big = sample(x * 1.4 + 40, z * 1.4 + 90);
    const small = sample(x * 9, z * 9);
    const away = THREE.MathUtils.smoothstep(Math.abs(x), 10, 60);
    const crater = Math.exp(-Math.pow((r - 8) / 2.6, 2)) * 0.9 - Math.exp(-Math.pow(r / 6, 2)) * 1.2;
    p.setY(i, big * (1.2 + away * 7) - 0.9 + small * 0.28 + crater);
    const scorch = THREE.MathUtils.smoothstep(r, 5, 22);
    c.setRGB(0.12, 0.075, 0.048).multiplyScalar((0.45 + small * 0.75) * (0.18 + scorch * 0.82));
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  const bump = noise.clone();
  bump.repeat.set(34, 26);
  bump.needsUpdate = true;
  return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, bumpMap: bump, bumpScale: 2.5 }));
}

function mesas(group) {
  const rnd = mulberry(31);
  [[-85, 8, 0x1c0e09], [-120, 17, 0x32180d], [-160, 29, 0x4a2110]].forEach(([z, h, color], k) => {
    const W = 420;
    const s = new THREE.Shape();
    s.moveTo(-W / 2, -6);
    let x = -W / 2;
    let y = h * 0.4;
    while (x < W / 2) {
      const gap = Math.abs(x) < 22 ? 0.5 : 1;
      const nextY = (rnd() < 0.5 ? 0.22 + rnd() * 0.2 : 0.65 + rnd() * 0.35) * h * gap;
      const slope = 1.5 + rnd() * 4;
      s.lineTo(x, y);
      s.lineTo(x + slope * 0.6, y + (nextY - y) * 0.75);
      s.lineTo(x + slope, nextY);
      x += slope; for (let i = 0, n = 2 + rnd() * 6; i < n; i++) { x += 0.8 + rnd() * 2.6; s.lineTo(x, nextY + (rnd() - 0.5) * h * 0.07); }
      y = nextY + (rnd() - 0.5) * 1.2;
    }
    s.lineTo(W / 2, -6);
    const m = new THREE.Mesh(new THREE.ShapeGeometry(s), new THREE.MeshBasicMaterial({ color, fog: false }));
    m.position.z = z;
    m.renderOrder = -5 + (2 - k) * 0.1;
    group.add(m);
  });
}

function cacti(scene) {
  const mat = new THREE.MeshStandardMaterial({ color: 0x15170f, roughness: 1 });
  const rnd = mulberry(8);
  for (const [x, z, s] of [[-19, -16, 1.2], [-13, -27, 1], [20, -19, 1.35], [15, -32, 1.1], [29, -34, 1.5], [-31, -31, 1.5], [-9, -42, 1.2]]) {
    const g = new THREE.Group();
    const part = (r, len, px, py, rz = 0) => {
      const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 4, 9), mat);
      m.position.set(px, py, 0);
      m.rotation.z = rz;
      g.add(m);
    };
    part(0.28, 4.4, 0, 2.2);
    const side = rnd() > 0.5 ? 1 : -1;
    part(0.17, 0.6, side * 0.5, 2.2, Math.PI / 2);
    part(0.19, 1.6, side * 0.95, 3.1);
    part(0.16, 0.5, -side * 0.45, 2.9, Math.PI / 2);
    part(0.18, 1, -side * 0.85, 3.5);
    g.position.set(x, 0, z);
    g.rotation.y = rnd() - 0.5;
    g.scale.setScalar(s);
    scene.add(g);
  }
}

export function createHero(canvas, { low = false, reduced = false, onBlast } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: low, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = !low;
  let dpr = Math.min(window.devicePixelRatio || 1, low ? 1.25 : 1.5);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(FOG, 0.012);
  const env = emberEnvironment(renderer);
  scene.environment = env.texture;
  scene.environmentIntensity = 0.75;
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 900);

  const noise = makeNoiseTexture();
  const dome = sky(noise);
  dome.renderOrder = -10;
  scene.add(dome);
  const ridges = new THREE.Group();
  mesas(ridges);
  scene.add(ridges, terrain(noise));
  cacti(scene);

  // Lighting: fire from behind, cool key from the camera side so liveries read
  const fireLight = new THREE.PointLight(0xff6a1c, 900, 90, 1.7);
  fireLight.position.set(BLAST[0], 6, BLAST[2] + 5);
  const key = new THREE.DirectionalLight(0xffe2c8, 2.1);
  key.position.set(-7, 15, 17);
  key.target.position.set(0, 5, 0);
  if (!low) {
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -10, right: 10, top: 8, bottom: -8, near: 1, far: 50 });
    key.shadow.bias = -0.0006;
    key.shadow.normalBias = 0.03;
  }
  const rim = new THREE.DirectionalLight(0xff7a2a, 3.4);
  rim.position.set(5, 5, -14);
  scene.add(fireLight, key, key.target, rim, new THREE.HemisphereLight(0x5a6a88, 0x7a3512, 0.7));

  // Effects
  const q = low ? 0.5 : 1;
  const puffs = createPuffs([...explosionPuffs(BLAST, q), ...groundDust(q)], noise);
  puffs.renderOrder = 1;
  const sparks = createSparks(BLAST, low ? 240 : 620);
  sparks.renderOrder = 3;
  const debris = createDebris(BLAST, low ? 70 : 170);
  scene.add(puffs, sparks, debris.mesh);

  // Trucks
  const rigs = [TRUCKS[0], TRUCKS[1]].map((t, i) => {
    const truck = createTruck(t.livery, SITE.brand, { castShadow: !low });
    truck.setTravel(i ? 0.12 : 0.02, i ? 0.02 : 0.1);
    truck.root.rotation.order = 'YXZ';
    const dust = createPuffs(wheelDust(q), noise);
    dust.renderOrder = 2;
    truck.root.add(dust);
    scene.add(truck.root);
    return { truck, dust, base: new THREE.Vector3(), rot: [0, 0, 0], scale: 1 };
  });

  const cam = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
  function layout(aspect) {
    const tall = aspect < 0.95;
    const [a, b] = rigs;
    if (tall) {
      camera.fov = 52;
      cam.pos.set(0, 1.7, 17);
      cam.look.set(0, 5.4, 0);
      a.base.set(-0.4, 4.6, 2);
      b.base.set(0.9, 10.9, -2.5);
      a.scale = 1.05;
      b.scale = 1.1;
    } else {
      camera.fov = 40;
      const pull = Math.max(0, 1.7 - aspect) * 8;
      cam.pos.set(0, 1.5, 16.5 + pull);
      cam.look.set(0, 4.5, 0);
      a.base.set(-3.6, 5.7, 3);
      b.base.set(4.5, 7.2, -1.2);
      a.scale = 1.22;
      b.scale = 1.16;
    }
    a.rot = [-0.1, -0.62, 0.2];
    b.rot = [0.13, -0.98, 0.1];
  }

  let composer, bloom;
  if (!low) {
    composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }));
    composer.addPass(new RenderPass(scene, camera));
    bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.2, 0.55, 1.1);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
  }

  let simT = 0, wall = 0, sinceBlast = 0, lastCycle = 0, running = false, visible = true, raf = 0, last = 0;
  let scroll = 0, frames = 0, acc = 0, sized = '';
  const ptr = { x: 0, y: 0, tx: 0, ty: 0 };

  function resize(force) {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    const id = `${w}x${h}@${dpr}`;
    if (!force && id === sized) return;
    sized = id;
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    if (composer) {
      composer.setPixelRatio(dpr);
      composer.setSize(w, h);
    }
    layout(w / h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  function pose(still) {
    const age = simT % CYCLE;
    const flash = Math.exp(-age * 2.4);
    const flicker = 0.85 + 0.15 * Math.sin(wall * 21) * Math.sin(wall * 13.3);
    const glow = (0.42 + flash * 1.5) * flicker;
    fireLight.intensity = 620 + 1900 * flash * flicker;
    rim.intensity = 2.5 + 3 * flash * flicker;
    dome.material.uniforms.uGlow.value = glow;
    dome.material.uniforms.uTime.value = wall;
    puffs.material.uniforms.uTime.value = simT;
    puffs.material.uniforms.uGlow.value = glow;
    sparks.material.uniforms.uTime.value = simT;
    debris.update(age);

    // Trucks leap in on load, then hang in slow motion
    rigs.forEach((r, i) => {
      const intro = still ? 1 : 1 - Math.pow(1 - THREE.MathUtils.clamp((wall - i * 0.14) / 1.9, 0, 1), 4);
      const f = wall * 0.42 + i * 2.1;
      const kick = wall > 3 ? Math.exp(-sinceBlast * 1.5) * Math.sin(Math.min(sinceBlast * 3, Math.PI)) : 0;
      r.truck.root.position.set(
        r.base.x + Math.sin(f) * 0.28 - (1 - intro) * 9,
        r.base.y + Math.sin(f * 1.3) * 0.2 - (1 - intro) * 7.5 + kick * 0.35,
        r.base.z - (1 - intro) * 6,
      );
      const [rx, ry, rz] = r.rot;
      r.truck.root.rotation.set(
        rx + Math.sin(f * 0.9) * 0.035 + kick * 0.04 * (i ? -1 : 1),
        ry + Math.sin(f * 0.6) * 0.04,
        rz + Math.cos(f) * 0.035 + (1 - intro) * 0.3,
      );
      r.truck.root.scale.setScalar(r.scale);
      r.truck.steer(Math.sin(f * 1.1) * 0.16 - 0.08);
      r.dust.material.uniforms.uTime.value = simT * 0.8 + 3;
      r.dust.material.uniforms.uGlow.value = glow;
    });
  }

  function aim(still) {
    ptr.x += (ptr.tx - ptr.x) * 0.045;
    ptr.y += (ptr.ty - ptr.y) * 0.045;
    const s = still ? 0 : 1;
    const shake = s * (0.012 + 0.2 * Math.exp(-sinceBlast * 2.1));
    const n = (a, b) => Math.sin(wall * a) * 0.6 + Math.sin(wall * b) * 0.4;
    camera.position.set(
      cam.pos.x + s * ptr.x * 1.1 + n(31, 47) * shake,
      cam.pos.y - s * ptr.y * 0.4 + s * scroll * 2.4 + n(37, 53) * shake,
      cam.pos.z - s * scroll * 3 + (still ? 0 : 1.6 * Math.exp(-wall * 0.8)),
    );
    camera.lookAt(cam.look.x + s * ptr.x * 0.3, cam.look.y + s * scroll * 1.6 + n(29, 43) * shake * 0.5, cam.look.z);
    camera.rotation.z += n(23, 41) * shake * 0.05;
    ridges.position.x = s * ptr.x * 3;
  }

  const draw = () => (composer ? composer.render() : renderer.render(scene, camera));

  function frame(now) {
    raf = 0;
    if (!running || !visible) return;
    const raw = (now - last) / 1000;
    const dt = Math.min(raw, 0.05);
    last = now;
    wall += dt;
    sinceBlast += dt;
    const speed = 0.3 + 1.6 * Math.exp(-sinceBlast * 1.7);
    simT += dt * speed;
    const cycle = Math.floor(simT / CYCLE);
    if (cycle !== lastCycle) {
      lastCycle = cycle;
      sinceBlast = 0;
      onBlast?.();
    }
    rigs.forEach((r) => r.truck.spin(dt * (8 + speed * 9)));
    resize();
    pose(false);
    aim(false);
    draw();
    // Drop resolution if the device can't keep up
    if (wall > 2 && raw < 0.25) {
      acc += raw;
      if (++frames === 50) {
        if (acc / frames > 0.027 && dpr > 0.7) dpr = Math.max(0.7, dpr * 0.8);
        frames = acc = 0;
      }
    }
    raf = requestAnimationFrame(frame);
  }
  const kickLoop = () => {
    if (running && visible && !raf) {
      last = performance.now();
      raf = requestAnimationFrame(frame);
    }
  };
  function still() {
    simT = 0.85;
    wall = 4;
    resize();
    pose(true);
    aim(true);
    draw();
  }
  const onResize = () => {
    if (reduced) still();
  };
  window.addEventListener('resize', onResize);

  return {
    async prepare() {
      resize(true);
      simT = 0.6;
      pose(true);
      aim(true);
      await renderer.compileAsync(scene, camera);
      draw(); // uploads textures and geometry before the reveal
      simT = 0.04;
    },
    start() {
      if (reduced) return still();
      running = true;
      wall = sinceBlast = 0;
      onBlast?.();
      kickLoop();
    },
    setVisible(v) {
      visible = v;
      if (!reduced) kickLoop();
    },
    setScroll(v) { scroll = v; },
    setPointer(x, y) { ptr.tx = x; ptr.ty = y; },
    /** Dev only: renders a still for the gallery */
    capture({ w = 1600, h = 1000, t = 0.85, pos, look, fov = 40, a, b, hide = [] }) {
      running = false;
      renderer.setPixelRatio(1);
      renderer.setSize(w, h, false);
      composer?.setPixelRatio(1);
      composer?.setSize(w, h);
      layout(w / h);
      if (a) { rigs[0].base.set(...a.p); rigs[0].rot = a.r; }
      if (b) { rigs[1].base.set(...b.p); rigs[1].rot = b.r; }
      rigs.forEach((r, i) => { r.truck.root.visible = !hide.includes(i); });
      simT = t + CYCLE * 2;
      wall = 4;
      pose(true);
      camera.fov = fov;
      camera.aspect = w / h;
      camera.position.set(...(pos || cam.pos.toArray()));
      camera.lookAt(...(look || cam.look.toArray()));
      camera.updateProjectionMatrix();
      draw();
      const url = canvas.toDataURL('image/webp', 0.84);
      sized = '';
      return url;
    },
    dispose() {
      running = false;
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      rigs.forEach((r) => r.truck.dispose());
      env.dispose();
      composer?.dispose();
      renderer.dispose();
    },
  };
}
