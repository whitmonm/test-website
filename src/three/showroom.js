import * as THREE from 'three';
import { createTruck } from './truck.js';
import { emberEnvironment } from './environment.js';
import { SITE, TRUCKS } from '../config.js';

export function createShowroom(canvas, { low = false, reduced = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.shadowMap.enabled = true;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, low ? 1.5 : 2));

  const scene = new THREE.Scene();
  const env = emberEnvironment(renderer);
  scene.environment = env.texture;
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);

  const key = new THREE.DirectionalLight(0xfff0e0, 3);
  key.position.set(4, 8, 6);
  key.castShadow = true;
  key.shadow.mapSize.set(low ? 1024 : 2048, low ? 1024 : 2048);
  Object.assign(key.shadow.camera, { left: -4.5, right: 4.5, top: 4.5, bottom: -4.5, near: 1, far: 22 });
  key.shadow.normalBias = 0.03;
  key.shadow.radius = 5;
  const rim = new THREE.DirectionalLight(0xff6a1c, 4);
  rim.position.set(-6, 3, -7);
  scene.add(key, rim, new THREE.HemisphereLight(0x8fa4c8, 0x40200f, 0.8));

  const floor = new THREE.Mesh(new THREE.CircleGeometry(3.5, 72).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.65 }));
  floor.receiveShadow = true;
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(3.5, 72).rotateX(-Math.PI / 2).translate(0, -0.01, 0),
    new THREE.MeshBasicMaterial({ color: 0x1d1e22 }),
  );
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(3.47, 3.5, 96).rotateX(-Math.PI / 2).translate(0, 0.004, 0),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff5a0a).multiplyScalar(1.6) }),
  );
  scene.add(floor, disc, ring);

  const turn = new THREE.Group();
  scene.add(turn);
  const trucks = new Map();
  let current = null;
  let travel = 0.5, travelTo = 0.5;
  let yaw = -0.7, vel = 0, dragging = false, enter = 1;
  let visible = false, raf = 0, last = 0, size = '';

  function place() {
    if (!current) return;
    current.setTravel(travel);
    // Keep the tyres on the floor as the suspension moves
    const hub = THREE.MathUtils.lerp(-0.42, 0.22, travel);
    current.root.position.set(0.1, 0.5 - hub, 0);
  }

  function render() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    if (size !== `${w}x${h}`) {
      size = `${w}x${h}`;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      const d = Math.max(11, 16 / camera.aspect);
      camera.position.set(0, 1 + d * 0.2, d);
      camera.lookAt(0, 0.65, 0);
      camera.updateProjectionMatrix();
    }
    turn.rotation.y = yaw - (1 - enter) * 0.9;
    renderer.render(scene, camera);
  }

  function frame(now) {
    raf = 0;
    if (!visible) return;
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    if (!dragging) {
      yaw += vel * dt + (reduced ? 0 : 0.16 * dt);
      vel *= Math.exp(-3 * dt);
    }
    const k = reduced ? 1 : 1 - Math.exp(-7 * dt);
    travel += (travelTo - travel) * k;
    enter += (1 - enter) * (reduced ? 1 : 1 - Math.exp(-4 * dt));
    place();
    render();
    // With reduced motion the scene only redraws when something is changed
    if (!reduced) raf = requestAnimationFrame(frame);
  }
  const wake = () => {
    if (visible && !raf) {
      last = performance.now();
      raf = requestAnimationFrame(frame);
    }
  };

  let px = 0;
  const down = (e) => {
    dragging = true;
    px = e.clientX;
    vel = 0;
    canvas.setPointerCapture(e.pointerId);
  };
  const move = (e) => {
    if (!dragging) return;
    const d = (e.clientX - px) * 0.008;
    px = e.clientX;
    yaw += d;
    vel = reduced ? 0 : d * 40;
    wake();
  };
  const up = () => { dragging = false; };
  const keydown = (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    yaw += e.key === 'ArrowLeft' ? -0.2 : 0.2;
    wake();
  };
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('keydown', keydown);
  window.addEventListener('resize', wake);

  return {
    select(index) {
      if (!trucks.has(index)) {
        const t = createTruck(TRUCKS[index].livery, SITE.brand, { castShadow: true });
        t.setGlow(0.32);
        trucks.set(index, t);
        turn.add(t.root);
      }
      trucks.forEach((t, i) => { t.root.visible = i === index; });
      current = trucks.get(index);
      enter = reduced ? 1 : 0;
      place();
      wake();
    },
    setTravel(v) {
      travelTo = v;
      wake();
    },
    setVisible(v) {
      visible = v;
      wake();
    },
    dispose() {
      visible = false;
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', wake);
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointercancel', up);
      canvas.removeEventListener('keydown', keydown);
      trucks.forEach((t) => t.dispose());
      env.dispose();
      renderer.dispose();
    },
  };
}
