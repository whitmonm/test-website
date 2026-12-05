// Smoke tests for the 3D models and the engine simulator, run in Node without a browser.
// They build every model, apply every option value, and open and close every moving part.
// WebGL is not used. Only geometry and the model API are checked. Run with: npm test
// Browser-only behaviour (drawing, sound, layout) is NOT covered here.

// Minimal browser stubs. The modules read these at import time.
globalThis.window = {
  matchMedia: () => ({ matches: false }),
  innerWidth: 1280,
  localStorage: undefined,
};
// Any canvas method is a no-op. The textures are only drawn, never shown, in Node.
const permissiveContext = () => new Proxy({}, { get: (_, k) => (k === 'measureText' ? () => ({ width: 0 }) : k === 'createLinearGradient' || k === 'createRadialGradient' || k === 'createPattern' ? () => ({ addColorStop() {} }) : () => undefined), set: () => true });
globalThis.document = {
  addEventListener() {},
  createElement() {
    return { width: 0, height: 0, getContext: () => permissiveContext() };
  },
};

const { default: assert } = await import('node:assert/strict');
const { VEHICLES, OPTIONS, defaultConfig, stockConfig } = await import('../src/vehicles/catalog.js');
const { buildModel } = await import('../src/three/models.js');
const { createEngineSim } = await import('../src/audio/engineSim.js');
const { ENGINE_PROFILES } = await import('../src/audio/engineProfiles.js');
const { simulate } = await import('../src/sim/performance.js');

let failed = 0;
const check = (name, fn) => {
  try {
    fn();
    console.log(`ok   ${name}`);
  } catch (err) {
    failed += 1;
    console.log(`FAIL ${name}\n     ${err.stack?.split('\n').slice(0, 3).join('\n     ')}`);
  }
};

const countMeshes = (root) => {
  let n = 0;
  root.traverse((o) => {
    if (o.isMesh || o.isInstancedMesh) n += 1;
  });
  return n;
};

// Every option value a vehicle offers, as one config per value
function variantsFor(vehicle) {
  const base = defaultConfig(vehicle);
  const out = [base, stockConfig(vehicle)];
  for (const key of vehicle.options) {
    const opt = OPTIONS[key];
    if (!opt) continue;
    if (opt.values) for (const v of opt.values) out.push({ ...base, [key]: v.value ?? v });
    if (opt.type === 'toggle') out.push({ ...base, [key]: true }, { ...base, [key]: false });
    if (opt.type === 'range') {
      for (const x of [opt.min, opt.max]) out.push({ ...base, [key]: x });
    }
  }
  if (vehicle.variants) for (const v of vehicle.variants) out.push({ ...base, variant: v.index });
  return out;
}

for (const vehicle of VEHICLES) {
  check(`${vehicle.id}: model builds and reports a size and focus points`, () => {
    const m = buildModel(vehicle.id, defaultConfig(vehicle));
    assert.ok(m.root, 'root');
    assert.ok(countMeshes(m.root) > 5, `mesh count ${countMeshes(m.root)}`);
    assert.ok(m.size.length > 0 && m.size.height > 0 && m.size.width > 0);
    for (const k of ['three', 'engine', 'wheel']) assert.ok(m.focus[k], `focus ${k}`);
    m.dispose();
  });

  check(`${vehicle.id}: every option value applies without error`, () => {
    const configs = variantsFor(vehicle);
    const m = buildModel(vehicle.id, defaultConfig(vehicle));
    for (const cfg of configs) {
      m.applyConfig(cfg);
      assert.ok(Number.isFinite(m.root.children.length));
    }
    m.dispose();
  });

  check(`${vehicle.id}: moving parts open, close and spin`, () => {
    const m = buildModel(vehicle.id, defaultConfig(vehicle));
    for (const name of ['hood', 'cover', 'doorL', 'doorR']) {
      m.setDoor(name, 1);
      m.setDoor(name, 0);
      m.setDoor(name, 0.5);
    }
    m.setLights({ head: true, brake: true });
    m.setLights({ head: false, brake: false });
    m.spin(0.5);
    m.setRideHeight?.(20);
    m.dispose();
  });

  check(`${vehicle.id}: rebuilding is stable across many config changes`, () => {
    const m = buildModel(vehicle.id, defaultConfig(vehicle));
    m.applyConfig(defaultConfig(vehicle));
    const before = countMeshes(m.root);
    for (let i = 0; i < 25; i++) {
      const cfg = { ...defaultConfig(vehicle), suspensionMm: (i % 7) * 5 - 10 };
      if (vehicle.options.includes('wheelSize')) cfg.wheelSize = ['18', '19', '20', '21'][i % 4];
      if (vehicle.options.includes('exhaust')) cfg.exhaust = ['factory', 'slipon', 'titanium', 'race'][i % 4];
      if (vehicle.options.includes('sprocket')) cfg.sprocket = String(40 + (i % 7));
      m.applyConfig(cfg);
    }
    const after = countMeshes(m.root);
    // Rebuilt parts replace old ones, so the count should not climb without limit
    assert.ok(after < before * 3, `meshes grew from ${before} to ${after}`);
    m.dispose();
  });
}

check('engine profiles: every vehicle engine has a profile with distinct redlines', () => {
  const redlines = VEHICLES.map((v) => ENGINE_PROFILES[v.engine.profile]?.redline);
  assert.ok(redlines.every((r) => r > 0), `redlines ${redlines}`);
  assert.equal(new Set(redlines).size, VEHICLES.length, `redlines ${redlines}`);
});

check('engine sim: rpm rises with throttle, falls on overrun, and stays within limits (silent path)', () => {
  // No AudioContext in Node, so the sim runs silently. The rpm model is what is tested here.
  for (const [id, p] of Object.entries(ENGINE_PROFILES)) {
    const sim = createEngineSim(id, { exhaust: 'factory' });
    sim.start();
    for (let i = 0; i < 200; i++) sim.update(0.02, 1);
    const high = sim.getState().rpm;
    assert.ok(high > p.idle + (p.redline - p.idle) * 0.9, `${id} high rpm ${high}`);
    assert.ok(high <= p.redline + 1e-6, `${id} over redline ${high}`);
    for (let i = 0; i < 200; i++) sim.update(0.02, 0);
    const low = sim.getState().rpm;
    assert.ok(low < high && low >= p.idle - 1, `${id} low rpm ${low}`);
    sim.shift('up', { quick: true });
    sim.shift('down');
    sim.stop();
    sim.dispose();
  }
});

check('engine sim: turbo engines take longer to reach revs than the naturally aspirated V10', () => {
  const rise = (id) => {
    const sim = createEngineSim(id, { exhaust: 'factory' });
    sim.start();
    let t = 0;
    while (sim.getState().rpm < ENGINE_PROFILES[id].redline * 0.8 && t < 10) {
      sim.update(0.01, 1);
      t += 0.01;
    }
    sim.dispose();
    return t;
  };
  assert.ok(rise('bigblock-tt') > rise('v10-na'));
});

check('simulated numbers exist for every vehicle and build', () => {
  for (const v of VEHICLES) {
    const r = simulate(v.id, defaultConfig(v));
    assert.equal(r.simulated, true);
    assert.ok(r.dyno.length > 10);
  }
});

if (failed) {
  console.log(`\n${failed} model test(s) failed.`);
  process.exit(1);
}
console.log('\nAll model and engine smoke tests passed.');


