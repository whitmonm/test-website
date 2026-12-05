// Vehicle viewer: one canvas that shows whichever vehicle model is loaded.
// It handles lighting, the floor, camera presets, drag and arrow-key rotation, a cinematic
// showcase, and day and night. It knows nothing about a specific vehicle: it only uses the model API
// (root, size, focus, applyConfig, setDoor, setLights, spin, dispose).
import * as THREE from 'three';
import { emberEnvironment } from './environment.js';

/** Camera presets. `dir` is the direction from the focus point to the camera. */
export const CAMERA_PRESETS = {
  'three-quarter': { label: '3/4 view', dir: [0.75, 0.32, 0.95], focus: 'three', k: 1.0 },
  side: { label: 'Side', dir: [0, 0.18, 1], focus: 'three', k: 1.0 },
  rear: { label: 'Rear', dir: [-1, 0.22, 0.45], focus: 'three', k: 1.0 },
  front: { label: 'Front', dir: [1, 0.2, 0.35], focus: 'three', k: 1.0 },
  engine: { label: 'Engine bay', dir: [0.5, 0.75, 0.9], focus: 'engine', k: 0.55 },
  wheel: { label: 'Wheel', dir: [0.4, 0.2, 1.0], focus: 'wheel', k: 0.45 },
};
const SHOWCASE_ORDER = ['three-quarter', 'side', 'rear', 'front'];

export function createVehicleViewer(canvas, { low = false, reduced = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, low ? 1.5 : 2));

  const scene = new THREE.Scene();
  const env = emberEnvironment(renderer);
  scene.environment = env.texture;
  const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 100);

  const key = new THREE.DirectionalLight(0xfff0e0, 3);
  key.position.set(4, 8, 6);
  key.castShadow = true;
  key.shadow.mapSize.set(low ? 1024 : 2048, low ? 1024 : 2048);
  Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 22 });
  key.shadow.normalBias = 0.03;
  const rim = new THREE.DirectionalLight(0xff6a1c, 4);
  rim.position.set(-6, 3, -7);
  const hemi = new THREE.HemisphereLight(0x8fa4c8, 0x40200f, 0.8);
  const fill = new THREE.DirectionalLight(0x7fa6ff, 0); // night-only cool fill
  fill.position.set(-4, 5, -2);
  scene.add(key, rim, hemi, fill);

  // Floor: a shadow catcher, a dark disc and an orange ring
  const floor = new THREE.Mesh(new THREE.CircleGeometry(4.5, 72).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.6 }));
  floor.receiveShadow = true;
  const disc = new THREE.Mesh(new THREE.CircleGeometry(4.5, 72).rotateX(-Math.PI / 2).translate(0, -0.01, 0), new THREE.MeshBasicMaterial({ color: 0x1d1e22 }));
  const ring = new THREE.Mesh(new THREE.RingGeometry(4.47, 4.5, 96).rotateX(-Math.PI / 2).translate(0, 0.004, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff5a0a).multiplyScalar(1.6) }));
  scene.add(floor, disc, ring);

  const stage = new THREE.Group();
  scene.add(stage);

  const state = {
    model: null,
    visible: false,
    night: false,
    showcase: false,
    preset: 'three-quarter',
    yaw: -0.6,
    yawVel: 0,
    dragging: false,
    spinSpeed: 0,
    raf: 0,
    last: 0,
    size: '',
    showcaseClock: 0,
    zoom: 1,
  };
  const cam = { pos: new THREE.Vector3(0, 1, 8), target: new THREE.Vector3(0, 0.6, 0), ready: false };
  const goal = { pos: new THREE.Vector3(), target: new THREE.Vector3() };

  /** Recompute where the camera should be for the current preset and model size. */
  function computeGoal() {
    const m = state.model;
    if (!m) return;
    const p = CAMERA_PRESETS[state.preset] || CAMERA_PRESETS['three-quarter'];
    const focus = m.focus[p.focus] || m.focus.three;
    const { length, width, height } = m.size;
    const radius = Math.max(length, width * 1.5, height * 1.2) * 0.62;
    // Narrow screens need more distance to fit the whole vehicle
    const fit = Math.max(1, 1.5 / camera.aspect);
    const dir = new THREE.Vector3(...p.dir).normalize();
    goal.target.copy(focus);
    goal.pos.copy(focus).addScaledVector(dir, (radius * p.k * fit) / state.zoom);
  }

  function setLighting() {
    if (state.night) {
      renderer.toneMappingExposure = 0.85;
      key.intensity = 1.1;
      rim.intensity = 5.5;
      hemi.intensity = 0.25;
      fill.intensity = 1.6;
      scene.environmentIntensity = 0.6;
    } else {
      renderer.toneMappingExposure = 1.15;
      key.intensity = 3;
      rim.intensity = 4;
      hemi.intensity = 0.8;
      fill.intensity = 0;
      scene.environmentIntensity = 1;
    }
  }
  setLighting();

  function resize() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return false;
    const key2 = `${w}x${h}`;
    if (state.size !== key2) {
      state.size = key2;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      computeGoal();
      if (!cam.ready) snapCamera();
    }
    return true;
  }

  function snapCamera() {
    cam.pos.copy(goal.pos);
    cam.target.copy(goal.target);
    cam.ready = true;
  }

  function step(dt) {
    if (state.showcase) {
      state.showcaseClock += dt;
      if (state.showcaseClock > 6) {
        state.showcaseClock = 0;
        const i = SHOWCASE_ORDER.indexOf(state.preset);
        state.preset = SHOWCASE_ORDER[(i + 1) % SHOWCASE_ORDER.length];
        computeGoal();
      }
      if (!reduced) state.yaw += dt * 0.22;
    }
    if (!state.dragging) {
      state.yaw += state.yawVel * dt;
      state.yawVel *= Math.exp(-3 * dt);
    }
    stage.rotation.y = state.yaw;
    const k = reduced ? 1 : 1 - Math.exp(-dt * 5);
    cam.pos.lerp(goal.pos, k);
    cam.target.lerp(goal.target, k);
    camera.position.copy(cam.pos);
    camera.lookAt(cam.target);
    if (state.spinSpeed && state.model) state.model.spin(state.spinSpeed * dt);
  }

  function animating() {
    return state.dragging || state.showcase || Math.abs(state.yawVel) > 0.01 || state.spinSpeed !== 0 || cam.pos.distanceTo(goal.pos) > 0.002;
  }

  function frame(now) {
    state.raf = 0;
    if (!state.visible) return;
    const dt = Math.min((now - state.last) / 1000, 0.05);
    state.last = now;
    if (resize()) {
      step(dt);
      renderer.render(scene, camera);
    }
    if (animating()) state.raf = requestAnimationFrame(frame);
  }

  function wake() {
    if (state.visible && !state.raf) {
      state.last = performance.now();
      state.raf = requestAnimationFrame(frame);
    }
  }

  // Drag and arrow-key rotation
  let px = 0;
  const down = (e) => {
    state.dragging = true;
    px = e.clientX;
    state.yawVel = 0;
    canvas.setPointerCapture(e.pointerId);
    wake();
  };
  const move = (e) => {
    if (!state.dragging) return;
    const d = (e.clientX - px) * 0.008;
    px = e.clientX;
    state.yaw += d;
    state.yawVel = reduced ? 0 : d * 40;
    wake();
  };
  const up = () => {
    state.dragging = false;
    wake();
  };
  const keydown = (e) => {
    if (e.key === '+' || e.key === '=' || e.key === '-') {
      e.preventDefault();
      state.zoom = Math.min(3, Math.max(0.5, state.zoom * (e.key === '-' ? 0.8 : 1.25)));
      computeGoal();
      wake();
      return;
    }
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    state.yaw += e.key === 'ArrowLeft' ? -0.2 : 0.2;
    wake();
  };
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('keydown', keydown);
  window.addEventListener('resize', wake);

  return {
    /** Replace the model shown. The previous model is disposed. */
    setModel(model) {
      if (state.model) {
        stage.remove(state.model.root);
        state.model.dispose();
      }
      state.model = model;
      stage.add(model.root);
      state.spinSpeed = 0;
      computeGoal();
      snapCamera();
      wake();
    },
    applyConfig(cfg) {
      state.model?.applyConfig(cfg);
      wake();
    },
    setDoor(name, t) {
      state.model?.setDoor(name, t);
      wake();
    },
    setLights(opts) {
      state.model?.setLights(opts);
      wake();
    },
    setPreset(name) {
      if (!CAMERA_PRESETS[name]) return;
      state.preset = name;
      computeGoal();
      wake();
    },
    getPreset: () => state.preset,
    setZoom(z) {
      state.zoom = Math.min(3, Math.max(0.5, z));
      computeGoal();
      wake();
    },
    getZoom: () => state.zoom,
    setShowcase(on) {
      state.showcase = on;
      state.showcaseClock = 0;
      if (on) {
        state.preset = SHOWCASE_ORDER[0];
        computeGoal();
      }
      wake();
    },
    setNight(on) {
      state.night = on;
      setLighting();
      wake();
    },
    setWheelSpin(speed) {
      state.spinSpeed = speed;
      wake();
    },
    /** Spin the wheels by `d` radians (for replays). */
    spinBy(d) {
      state.model?.spin(d);
      wake();
    },
    setVisible(v) {
      state.visible = v;
      wake();
    },
    dispose() {
      state.visible = false;
      cancelAnimationFrame(state.raf);
      window.removeEventListener('resize', wake);
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointercancel', up);
      canvas.removeEventListener('keydown', keydown);
      if (state.model) state.model.dispose();
      env.dispose();
      renderer.dispose();
    },
  };
}

