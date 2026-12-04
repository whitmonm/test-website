import * as THREE from 'three';

// Small studio of glowing panels, baked into a reflection map for the metal and paint.
export function emberEnvironment(renderer) {
  const s = new THREE.Scene();
  s.add(new THREE.Mesh(new THREE.SphereGeometry(20, 24, 16), new THREE.MeshBasicMaterial({ color: 0x0d0e12, side: THREE.BackSide })));
  const panel = (color, k, w, h, x, y, z) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide }),
    );
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    s.add(m);
  };
  panel(0xff5a14, 9, 18, 7, 0, 2, -13);
  panel(0xffe6cf, 5, 12, 3, -5, 11, 7);
  panel(0xaac4ff, 2.2, 5, 9, -13, 3, 5);
  panel(0xffb070, 3, 4, 7, 13, 3, 5);
  panel(0x7a3a16, 1.2, 26, 26, 0, -11, 0);
  const gen = new THREE.PMREMGenerator(renderer);
  const rt = gen.fromScene(s, 0.03);
  gen.dispose();
  s.traverse((o) => {
    o.geometry?.dispose();
    o.material?.dispose();
  });
  return rt;
}
