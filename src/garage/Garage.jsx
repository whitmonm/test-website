import { useEffect, useMemo, useRef, useState } from 'react';
import { CATEGORIES, OPTIONS, VEHICLES, VEHICLE_BY_ID, defaultConfig, stockConfig } from '../vehicles/catalog.js';
import { createEngineSim } from '../audio/engineSim.js';
import { setTruckIdleMuted } from '../audio.js';
import { simulate } from '../sim/performance.js';
import { cleanName, loadBuilds, makeBuild, MAX_BUILDS, saveBuilds } from './storage.js';

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const low = window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 760 || (navigator.hardwareConcurrency || 8) <= 4;
const MPH = 0.44704;
const PRESETS = [['three-quarter', '3/4'], ['side', 'Side'], ['rear', 'Rear'], ['front', 'Front'], ['engine', 'Engine bay'], ['wheel', 'Wheel']];
const TABS = [['customise', 'Customise'], ['performance', 'Performance'], ['test', 'Test'], ['garage', 'Garage']];
const METRICS = [
  ['Peak power', 'hp', 'hp', 'higher'],
  ['Peak torque', 'torqueLbft', 'lb-ft', 'higher'],
  ['Weight', 'weightLb', 'lb', 'lower'],
  ['Power to weight', 'hpPerTonne', 'hp/t', 'higher'],
  ['0 to 60 mph', 'zeroTo60s', 's', 'lower'],
  ['0 to 100 km/h', 'zeroTo100kmhS', 's', 'lower'],
  ['Top speed', 'topSpeedMph', 'mph', 'higher'],
  ['Braking, 60 mph to 0', 'brake60To0Ft', 'ft', 'lower'],
  ['Lateral grip', 'lateralG', 'g', 'higher'],
  ['Downforce at 100 mph', 'downforceLbAt100Mph', 'lbf', 'higher'],
  ['Turbo spool time', 'turboLagS', 's', 'lower'],
];

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const num = (v, digits = 0) => (v == null ? 'â€”' : Number(v).toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: digits }));
const dateLabel = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

/** SVG point on the gauge face. Angle 0 points up, and angles run clockwise. */
function gaugePoint(deg, r) {
  const a = (deg * Math.PI) / 180;
  return [100 + r * Math.sin(a), 100 - r * Math.cos(a)];
}

/** Round tachometer and digital read-outs. The sweep runs from -135 to +135 degrees. */
function Cluster({ rpm, idle, redline, gear, mph, label }) {
  const sweep = (r) => -135 + clamp(r / redline, 0, 1) * 270;
  const step = redline > 12000 ? 2000 : 1000;
  const ticks = [];
  for (let r = 0; r <= redline; r += step) {
    const [x1, y1] = gaugePoint(sweep(r), 80);
    const [x2, y2] = gaugePoint(sweep(r), 70);
    const [tx, ty] = gaugePoint(sweep(r), 56);
    ticks.push(
      <g key={r}>
        <line x1={x1} y1={y1} x2={x2} y2={y2} className="gx-tick" />
        <text x={tx} y={ty} className="gx-tick-label" textAnchor="middle" dominantBaseline="middle">{r / 1000}</text>
      </g>,
    );
  }
  const zoneStart = sweep(redline * 0.9);
  const zoneEnd = sweep(redline);
  const [zx1, zy1] = gaugePoint(zoneStart, 86);
  const [zx2, zy2] = gaugePoint(zoneEnd, 86);
  const needle = sweep(rpm);
  return (
    <svg className="gx-cluster" viewBox="0 0 200 200" role="img" aria-label={`Tachometer: ${Math.round(rpm)} rpm, gear ${label.gear}, ${Math.round(mph)} mph (simulated)`}>
      <circle cx="100" cy="100" r="96" className="gx-dial" />
      {ticks}
      <path d={`M ${zx1} ${zy1} A 86 86 0 0 1 ${zx2} ${zy2}`} className="gx-redzone" />
      <line x1="100" y1="100" x2="100" y2="26" className="gx-needle" transform={`rotate(${needle} 100 100)`} />
      <circle cx="100" cy="100" r="6" className="gx-hub" />
      <text x="100" y="128" className="gx-digits" textAnchor="middle">{Math.round(rpm).toLocaleString('en-US')}</text>
      <text x="100" y="146" className="gx-unit" textAnchor="middle">rpm</text>
      <text x="62" y="174" className="gx-small" textAnchor="middle">GEAR {label.gear}</text>
      <text x="138" y="174" className="gx-small" textAnchor="middle">{Math.round(mph)} MPH</text>
    </svg>
  );
}

/** Dyno chart: horizontal rpm axis, hp and torque curves. Hover to read values. */
function DynoChart({ curve, redline, idle, trace }) {
  const [hover, setHover] = useState(null);
  const W = 640, H = 280, P = { l: 52, r: 52, t: 16, b: 34 };
  const maxHp = Math.max(...curve.map((c) => c.hp)) * 1.1;
  const maxTq = Math.max(...curve.map((c) => c.torque)) * 1.1;
  const x = (rpm) => P.l + ((rpm - idle) / (redline - idle)) * (W - P.l - P.r);
  const yHp = (hp) => H - P.b - (hp / maxHp) * (H - P.t - P.b);
  const yTq = (tq) => H - P.b - (tq / maxTq) * (H - P.t - P.b);
  const hpPath = curve.map((c, i) => `${i ? 'L' : 'M'}${x(c.rpm).toFixed(1)},${yHp(c.hp).toFixed(1)}`).join(' ');
  const tqPath = curve.map((c, i) => `${i ? 'L' : 'M'}${x(c.rpm).toFixed(1)},${yTq(c.torque).toFixed(1)}`).join(' ');
  const tracePath = trace.length > 1 ? trace.map((c, i) => `${i ? 'L' : 'M'}${x(c.rpm).toFixed(1)},${yHp(c.hp).toFixed(1)}`).join(' ') : '';

  const onMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * W;
    const rpm = idle + ((px - P.l) / (W - P.l - P.r)) * (redline - idle);
    const nearest = curve.reduce((a, b) => (Math.abs(b.rpm - rpm) < Math.abs(a.rpm - rpm) ? b : a));
    setHover(nearest);
  };
  return (
    <figure className="gx-dyno">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Simulated dyno graph of horsepower and torque against rpm" onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
        {[0.25, 0.5, 0.75, 1].map((f) => (
          <line key={f} x1={P.l} x2={W - P.r} y1={H - P.b - f * (H - P.t - P.b)} y2={H - P.b - f * (H - P.t - P.b)} className="gx-dyno-grid" />
        ))}
        <path d={hpPath} className="gx-line-hp" />
        <path d={tqPath} className="gx-line-tq" />
        {tracePath && <path d={tracePath} className="gx-line-trace" />}
        <line x1={x(redline)} x2={x(redline)} y1={P.t} y2={H - P.b} className="gx-redline-mark" />
        <text x={P.l} y={H - 8} className="gx-axis">{idle.toLocaleString('en-US')}</text>
        <text x={W - P.r} y={H - 8} textAnchor="end" className="gx-axis">{redline.toLocaleString('en-US')} rpm</text>
        <text x={P.l - 8} y={P.t + 8} textAnchor="end" className="gx-axis gx-axis-hp">{Math.round(maxHp / 1.1)} hp</text>
        <text x={W - P.r + 8} y={P.t + 8} className="gx-axis gx-axis-tq">{Math.round(maxTq / 1.1)} lb-ft</text>
        {hover && (
          <g>
            <line x1={x(hover.rpm)} x2={x(hover.rpm)} y1={P.t} y2={H - P.b} className="gx-cursor" />
            <circle cx={x(hover.rpm)} cy={yHp(hover.hp)} r="4" className="gx-dot-hp" />
            <circle cx={x(hover.rpm)} cy={yTq(hover.torque)} r="4" className="gx-dot-tq" />
          </g>
        )}
      </svg>
      <figcaption className="gx-dyno-read" aria-live="polite">
        {hover
          ? `${hover.rpm.toLocaleString('en-US')} rpm: ${Math.round(hover.hp)} hp, ${Math.round(hover.torque)} lb-ft (simulated)`
          : 'Hover the graph to read values. Simulated crank output.'}
      </figcaption>
    </figure>
  );
}

/** One option control, rendered from its OPTIONS entry. */
function OptionControl({ optKey, value, onChange }) {
  const opt = OPTIONS[optKey];
  if (!opt) return null;
  if (opt.type === 'swatch') {
    return (
      <div className="gx-field">
        <span className="gx-label">{opt.label}</span>
        <div className="gx-swatches" role="group" aria-label={opt.label}>
          {opt.values.map((v) => (
            <button key={v.value} className="gx-swatch" style={{ '--c': v.value }} aria-pressed={value === v.value} aria-label={`${opt.label}: ${v.label}`} title={v.label} onClick={() => onChange(optKey, v.value)} />
          ))}
        </div>
      </div>
    );
  }
  if (opt.type === 'choice') {
    return (
      <div className="gx-field">
        <span className="gx-label">{opt.label}</span>
        <div className="gx-seg" role="group" aria-label={opt.label}>
          {opt.values.map((v) => (
            <button key={v.value} aria-pressed={String(value) === String(v.value)} onClick={() => onChange(optKey, v.value)}>{v.label}</button>
          ))}
        </div>
      </div>
    );
  }
  if (opt.type === 'toggle') {
    return (
      <div className="gx-field">
        <span className="gx-label">{opt.label}</span>
        <button className="gx-toggle" aria-pressed={!!value} onClick={() => onChange(optKey, !value)}>{value ? 'On' : 'Off'}</button>
        {opt.help && <small className="gx-help">{opt.help}</small>}
      </div>
    );
  }
  if (opt.type === 'range') {
    return (
      <label className="gx-field">
        <span className="gx-label">{opt.label}: <b>{value}{opt.unit ? ` ${opt.unit}` : ''}</b></span>
        <input type="range" min={opt.min} max={opt.max} step={opt.step} value={value} onChange={(e) => onChange(optKey, Number(e.target.value))} />
        {opt.help && <small className="gx-help">{opt.help}</small>}
      </label>
    );
  }
  return null;
}

export default function Garage({ soundOn }) {
  const [catId, setCatId] = useState('cars');
  const [vehicleId, setVehicleId] = useState('strato-v10');
  const vehicle = VEHICLE_BY_ID[vehicleId];
  const [configs, setConfigs] = useState({});
  const config = configs[vehicleId] ?? defaultConfig(vehicle);
  const [tab, setTab] = useState('customise');
  const [preset, setPreset] = useState('three-quarter');
  const [night, setNight] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [showcase, setShowcase] = useState(false);
  const [viewerReady, setViewerReady] = useState(false);
  const [webglError, setWebglError] = useState(false);
  const [buildName, setBuildName] = useState('');
  const [builds, setBuilds] = useState(() => loadBuilds());
  const [compare, setCompare] = useState([]);
  const [message, setMessage] = useState('');

  // Engine state
  const [engineOn, setEngineOn] = useState(false);
  const [rpm, setRpm] = useState(0);
  const [mph, setMph] = useState(0);
  const [gear, setGear] = useState(1);
  const [quick, setQuick] = useState(false);
  const [runMode, setRunMode] = useState(null);
  const [result, setResult] = useState('');
  const [dynoTrace, setDynoTrace] = useState([]);

  const canvasRef = useRef(null);
  const viewerRef = useRef(null);
  const loadingRef = useRef(false);
  const simRef = useRef(null);
  const simKeyRef = useRef('');
  const throttleRef = useRef(0);
  const replayRef = useRef(null);
  const configRef = useRef(config);
  configRef.current = config;

  const configKey = JSON.stringify(config);
  const report = useMemo(() => simulate(vehicleId, config), [vehicleId, configKey]);
  const stock = useMemo(() => simulate(vehicleId, stockConfig(vehicle)), [vehicleId]);
  const modelKeyValue = vehicleId === 'trophy' ? `trophy|${config.variant}|${config.wheelColor}` : vehicleId;
  const [headOn, setHeadOn] = useState(false);
  const [brakeOn, setBrakeOn] = useState(false);

  // Set a config value for the current vehicle
  const setValue = (key, value) => setConfigs((c) => ({ ...c, [vehicleId]: { ...(c[vehicleId] ?? defaultConfig(vehicle)), [key]: value } }));
  const resetToStock = () => setConfigs((c) => ({ ...c, [vehicleId]: stockConfig(vehicle) }));

  // Lazy 3D: create the viewer when the section scrolls near
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    let dead = false;
    const start = async () => {
      if (viewerRef.current || loadingRef.current) return;
      loadingRef.current = true;
      try {
        const { createVehicleViewer } = await import('../three/vehicleViewer.js');
        if (dead) return;
        viewerRef.current = createVehicleViewer(canvas, { low, reduced });
        setViewerReady(true);
      } catch (err) {
        console.warn('Garage 3D view unavailable.', err);
        if (!dead) setWebglError(true);
      }
    };
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) start();
      viewerRef.current?.setVisible(e.isIntersecting);
    }, { rootMargin: '200px' });
    io.observe(canvas);
    return () => {
      dead = true;
      io.disconnect();
      viewerRef.current?.dispose();
      viewerRef.current = null;
      loadingRef.current = false;
    };
  }, []);

  // Build or swap the model when the vehicle or a build-level option changes
  useEffect(() => {
    const v = viewerRef.current;
    if (!v) return undefined;
    let cancelled = false;
    import('../three/models.js').then(({ buildModel }) => {
      if (cancelled) return;
      v.setModel(buildModel(vehicleId, configRef.current));
      v.applyConfig(configRef.current);
      v.setPreset(preset);
    }).catch((err) => {
      console.warn('Model failed to build.', err);
      setMessage(`Could not build the ${vehicle.name} model.`);
    });
    return () => {
      cancelled = true;
    };
  }, [modelKeyValue, viewerReady]);

  // Live style changes (paint, wheels, exhaust and so on) without rebuilding
  useEffect(() => {
    viewerRef.current?.applyConfig(config);
  }, [configKey]);

  useEffect(() => {
    viewerRef.current?.setPreset(preset);
  }, [preset]);

  useEffect(() => {
    viewerRef.current?.setNight(night);
  }, [night]);

  useEffect(() => {
    viewerRef.current?.setZoom(zoom);
  }, [zoom, viewerReady]);

  useEffect(() => {
    viewerRef.current?.setShowcase(showcase);
  }, [showcase]);

  useEffect(() => {
    viewerRef.current?.setLights({ head: headOn, brake: brakeOn });
  }, [headOn, brakeOn, modelKeyValue, viewerReady]);

  // Stop the engine and clear test results when the vehicle changes
  useEffect(() => {
    stopEngine();
    replayRef.current = null;
    setRunMode(null);
    setResult('');
    setDynoTrace([]);
    setGear(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vehicleId]);

  // A new exhaust or engine profile needs a new sound, applied straight away if the engine is running
  useEffect(() => {
    if (simRef.current) ensureSim();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.exhaust, vehicle.engine.profile]);

  // Engine lifecycle
  function ensureSim() {
    const key = `${vehicle.engine.profile}|${config.exhaust}`;
    if (!simRef.current || simKeyRef.current !== key) {
      const wasRunning = simRef.current?.isRunning() ?? false;
      simRef.current?.dispose();
      simRef.current = createEngineSim(vehicle.engine.profile, { exhaust: config.exhaust });
      simKeyRef.current = key;
      if (wasRunning) simRef.current.start();
    }
    return simRef.current;
  }

  function startEngine() {
    const sim = ensureSim();
    sim.start();
    setTruckIdleMuted(true);
    setEngineOn(true);
  }

  function stopEngine() {
    const sim = simRef.current;
    throttleRef.current = 0;
    if (sim) sim.stop();
    setTruckIdleMuted(false);
    setEngineOn(false);
  }

  function pulseRev(ms = 1600) {
    if (!simRef.current?.isRunning()) startEngine();
    throttleRef.current = 1;
    setTimeout(() => {
      throttleRef.current = 0;
    }, ms);
  }

  useEffect(() => () => {
    simRef.current?.dispose();
    simRef.current = null;
    setTruckIdleMuted(false);
  }, []);

  // Ticker: drives the engine model, the gauges and any replay. Runs only while needed.
  const active = engineOn || !!runMode || rpm > 1;
  useEffect(() => {
    if (!active) return undefined;
    let last = performance.now();
    const id = setInterval(() => {
      const now = performance.now();
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const sim = simRef.current;
      if (!sim) return;
      const rp = replayRef.current;
      if (rp) {
        const t = ((now - rp.start) / 1000) * rp.speed;
        let i = rp.i;
        while (i < rp.frames.length - 1 && rp.frames[i].t < t) i += 1;
        rp.i = i;
        const f = rp.frames[i];
        sim.setRpm(f.rpm);
        sim.update(0, 1);
        setRpm(f.rpm);
        setMph((f.v || 0) / MPH);
        setGear(f.gear);
        viewerRef.current?.spinBy(((f.v || 0) / vehicle.tyreRadiusM) * dt);
        rp.onFrame?.(f);
        if (i >= rp.frames.length - 1) {
          replayRef.current = null;
          setRunMode(null);
          setMph((f.v || 0) / MPH);
          rp.onDone?.(f);
        }
      } else {
        const st = sim.update(dt, throttleRef.current);
        setRpm(st.rpm);
        setMph(0);
      }
    }, 33);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, vehicleId, runMode]);

  // Replays

  function runDyno() {
    if (replayRef.current) return;
    startEngine();
    setResult('');
    setDynoTrace([]);
    const frames = [];
    const seconds = 6;
    const steps = 120;
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * seconds;
      const r = vehicle.base.idle + (vehicle.base.redline - vehicle.base.idle) * (i / steps);
      frames.push({ t, rpm: r, v: 0, gear: 1 });
    }
    replayRef.current = {
      frames, start: performance.now(), speed: 1, i: 0,
      onFrame: (f) => {
        const pt = report.dyno.reduce((a, b) => (Math.abs(b.rpm - f.rpm) < Math.abs(a.rpm - f.rpm) ? b : a));
        setDynoTrace((tr) => (tr.length && tr[tr.length - 1].rpm === pt.rpm ? tr : [...tr, pt]));
      },
      onDone: () => {
        const peak = report.dyno.reduce((a, b) => (b.hp > a.hp ? b : a));
        setResult(`Simulated dyno: peak ${Math.round(peak.hp)} hp at ${peak.rpm.toLocaleString('en-US')} rpm, ${Math.round(peak.torque)} lb-ft at the crank. Estimate only.`);
      },
    };
    setRunMode('dyno');
  }

  function runAccel() {
    if (replayRef.current) return;
    startEngine();
    setResult('');
    // Replay the simulated run, stopping at 100 mph or after 25 seconds
    const series = report.series.filter((s) => s.t <= 25);
    const cut = series.findIndex((s) => s.v >= 100 * MPH);
    const frames = cut >= 0 ? series.slice(0, cut + 1) : series;
    replayRef.current = {
      frames, start: performance.now(), speed: 1, i: 0,
      onDone: () => {
        const t60 = report.zeroTo60s;
        const t100 = report.zeroTo100kmhS;
        setResult(`Simulated acceleration: 0 to 60 mph in ${t60 ?? 'â€”'} s, 0 to 100 km/h in ${t100 ?? 'â€”'} s, top speed ${report.topSpeedMph} mph (all estimates).`);
      },
    };
    setRunMode('accel');
  }

  function shift(dir) {
    const sim = simRef.current;
    if (sim?.isRunning()) sim.shift(dir, { quick });
    setGear((g) => clamp(g + (dir === 'up' ? 1 : -1), 1, vehicle.gears.length));
  }

  // Garage
  function persist(next) {
    setBuilds(next);
    if (!saveBuilds(next)) setMessage('Could not save to this browser. Storage may be blocked.');
  }

  function saveCurrent() {
    if (builds.length >= MAX_BUILDS) {
      setMessage(`The garage is full (${MAX_BUILDS} builds). Delete one to save another.`);
      return;
    }
    const b = makeBuild({ name: buildName, vehicleId, config });
    persist([b, ...builds]);
    setBuildName('');
    setMessage(`Saved "${b.name}" to the garage.`);
  }

  function loadBuild(b) {
    const v = VEHICLE_BY_ID[b.vehicleId];
    if (!v) return;
    setCatId(v.category);
    setVehicleId(v.id);
    setConfigs((c) => ({ ...c, [v.id]: { ...defaultConfig(v), ...b.config } }));
    setBuildName(b.name);
    setTab('customise');
    setMessage(`Loaded "${b.name}".`);
  }

  const renameBuild = (b) => {
    const name = cleanName(window.prompt('New name for this build', b.name) ?? '');
    if (!name) return;
    persist(builds.map((x) => (x.id === b.id ? { ...x, name } : x)));
  };
  const duplicateBuild = (b) => {
    if (builds.length >= MAX_BUILDS) {
      setMessage(`The garage is full (${MAX_BUILDS} builds).`);
      return;
    }
    persist([{ ...makeBuild({ name: `${b.name} (copy)`, vehicleId: b.vehicleId, config: b.config }) }, ...builds]);
  };
  const deleteBuild = (b) => {
    if (!window.confirm(`Delete "${b.name}" from this browser?`)) return;
    persist(builds.filter((x) => x.id !== b.id));
    setCompare((c) => c.filter((id) => id !== b.id));
  };
  const toggleCompare = (id) => {
    setCompare((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c.slice(-1), id]));
  };

  const compareReports = compare.map((id) => builds.find((b) => b.id === id)).filter(Boolean).map((b) => ({ build: b, report: simulate(b.vehicleId, b.config) }));

  const cat = CATEGORIES.find((c) => c.id === catId);
  const vehiclesInCat = VEHICLES.filter((v) => v.category === catId);
  const selectCategory = (id) => {
    setCatId(id);
    const first = VEHICLES.find((v) => v.category === id);
    if (first && first.id !== vehicleId) setVehicleId(first.id);
  };

  const truckVariant = vehicle.variants ? vehicle.variants[config.variant ?? 0] : null;

  return (
    <section id="garage" className={`gx ${showcase ? 'is-showcase' : ''} ${night ? 'is-night' : ''}`} aria-labelledby="garage-title">
      <header className="gx-head">
        <p className="gx-kicker">Vehicle configurator and simulator</p>
        <h2 id="garage-title">Garage</h2>
        <div className="gx-cats" role="tablist" aria-label="Vehicle category">
          {CATEGORIES.map((c) => (
            <button key={c.id} role="tab" aria-selected={catId === c.id} onClick={() => selectCategory(c.id)}>{c.label}</button>
          ))}
        </div>
      </header>

      <div className="gx-grid">
        <div className="gx-stage">
          <div className="gx-canvas-wrap">
            {webglError
              ? <p className="gx-error">The 3D view needs WebGL, which is turned off in this browser. You can still use the configurator and the performance numbers.</p>
              : <canvas ref={canvasRef} className="gx-canvas" tabIndex={0} role="img" aria-label={`3D model of the ${vehicle.name}. Drag, or use the left and right arrow keys, to turn it.`} />}
            {!viewerReady && !webglError && <p className="gx-loading">Loading the 3D viewâ€¦</p>}
            <div className="gx-overlay-top">
              <div>
                <p className="gx-tag">{vehicle.subtitle}</p>
                <h3>{truckVariant ? truckVariant.name : vehicle.name}</h3>
              </div>
              <Cluster rpm={rpm} idle={vehicle.base.idle} redline={vehicle.base.redline} gear={gear} mph={mph} label={{ gear }} />
            </div>
            <div className="gx-stage-tools">
              {PRESETS.map(([id, label]) => (
                <button key={id} aria-pressed={preset === id} onClick={() => setPreset(id)}>{label}</button>
              ))}
              <div className="gx-zoom" role="group" aria-label="Zoom">
                <button aria-label="Zoom out" onClick={() => setZoom((z) => clamp(+(z - 0.25).toFixed(2), 0.5, 3))}>−</button>
                <button onClick={() => setZoom(1)}>{Math.round(zoom * 100)}%</button>
                <button aria-label="Zoom in" onClick={() => setZoom((z) => clamp(+(z + 0.25).toFixed(2), 0.5, 3))}>+</button>
              </div>
              <button aria-pressed={night} onClick={() => setNight((n) => !n)}>{night ? 'Night' : 'Day'}</button>
              <button aria-pressed={showcase} onClick={() => setShowcase((s) => !s)}>{showcase ? 'Exit showcase' : 'Showcase'}</button>
            </div>
          </div>
          <p className="gx-env"><b>Personality:</b> {vehicle.personality} <b>Setting:</b> {vehicle.environment}. <span className="gx-note">Gauges and numbers are simulated.</span></p>
        </div>

        <aside className="gx-panel">
          <div className="gx-vehicles" role="radiogroup" aria-label={`${cat.label} vehicles`}>
            {vehiclesInCat.map((v) => (
              <button key={v.id} role="radio" aria-checked={vehicleId === v.id} className="gx-card" onClick={() => setVehicleId(v.id)}>
                <b>{v.name}</b>
                <span>{v.subtitle}</span>
              </button>
            ))}
          </div>

          <div className="gx-tabs" role="tablist" aria-label="Garage panels">
            {TABS.map(([id, label]) => (
              <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{label}</button>
            ))}
          </div>

          {tab === 'customise' && (
            <div className="gx-pane" role="tabpanel">
              {vehicle.variants && (
                <div className="gx-field">
                  <span className="gx-label">Truck</span>
                  <div className="gx-seg" role="group" aria-label="Truck variant">
                    {vehicle.variants.map((v) => (
                      <button key={v.id} aria-pressed={(config.variant ?? 0) === v.index} onClick={() => setValue('variant', v.index)}>{v.name}</button>
                    ))}
                  </div>
                  <small className="gx-help">Each variant is one of the three existing concept trucks in this site.</small>
                </div>
              )}
              {vehicle.options.map((key) => (
                <OptionControl key={key} optKey={key} value={config[key]} onChange={setValue} />
              ))}
              <div className="gx-doors" role="group" aria-label="Doors and panels">
                <span className="gx-label">Open and close</span>
                {vehicleId === 'strato-v10' && <>
                  <button onClick={() => viewerRef.current?.setDoor('doorL', 1)}>Left door up</button>
                  <button onClick={() => viewerRef.current?.setDoor('doorR', 1)}>Right door up</button>
                </>}
                {vehicleId === 'boxer-rally' && <>
                  <button onClick={() => viewerRef.current?.setDoor('doorL', 1)}>Left door up</button>
                  <button onClick={() => viewerRef.current?.setDoor('doorR', 1)}>Right door up</button>
                </>}
                {(vehicleId === 'strato-v10' || vehicleId === 'boxer-rally') && <>
                  <button onClick={() => viewerRef.current?.setDoor('hood', 1)}>Open hood</button>
                  <button onClick={() => viewerRef.current?.setDoor('cover', 1)}>Open engine cover</button>
                  <button onClick={() => { ['doorL', 'doorR', 'hood', 'cover'].forEach((n) => viewerRef.current?.setDoor(n, 0)); }}>Close all</button>
                </>}
                {vehicleId === 'kora-v4' && <small className="gx-help">The superbike has no movable panels in this build. Its engine and chain are always visible.</small>}
                {vehicleId === 'trophy' && <small className="gx-help">The trophy truck's body does not open in this build.</small>}
              </div>
              <div className="gx-lights" role="group" aria-label="Lights">
                <span className="gx-label">Lights</span>
                <div className="gx-row gx-row-tight">
                  <button aria-pressed={headOn} onClick={() => setHeadOn((v) => !v)}>Headlights {headOn ? 'on' : 'off'}</button>
                  <button aria-pressed={brakeOn} onClick={() => setBrakeOn((v) => !v)}>Brake lights {brakeOn ? 'on' : 'off'}</button>
                </div>
              </div>
              <div className="gx-build">
                <label className="gx-field">
                  <span className="gx-label">Build name</span>
                  <input value={buildName} maxLength={40} placeholder={`${vehicle.name} build`} onChange={(e) => setBuildName(e.target.value)} />
                </label>
                <div className="gx-row">
                  <button className="gx-primary" onClick={saveCurrent}>Save to garage</button>
                  <button onClick={resetToStock}>Reset to stock</button>
                </div>
                {message && <p className="gx-message" role="status">{message}</p>}
              </div>
            </div>
          )}

          {tab === 'performance' && (
            <div className="gx-pane" role="tabpanel">
              <p className="gx-simbadge">SIMULATED. Estimates from a physics model, not measured on a real vehicle.</p>
              <table className="gx-table">
                <thead>
                  <tr><th scope="col">Metric</th><th scope="col">Stock</th><th scope="col">This build</th><th scope="col">Change</th></tr>
                </thead>
                <tbody>
                  {METRICS.map(([label, key, unit, better]) => {
                    const a = stock[key];
                    const b = report[key];
                    const d = a == null || b == null ? null : +(b - a).toFixed(2);
                    const improved = d == null || d === 0 ? '' : (better === 'higher' ? d > 0 : d < 0) ? 'is-good' : 'is-bad';
                    return (
                      <tr key={key}>
                        <th scope="row">{label}</th>
                        <td>{num(a)} {a != null && unit}</td>
                        <td>{num(b)} {b != null && unit}</td>
                        <td className={improved}>{d == null ? 'â€”' : `${d > 0 ? '+' : ''}${num(d, key === 'zeroTo60s' || key === 'zeroTo100kmhS' || key === 'lateralG' || key === 'turboLagS' ? 2 : 0)}`}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <DynoChart curve={report.dyno} redline={vehicle.base.redline} idle={vehicle.base.idle} trace={[]} />
              <p className="gx-help">Turbo lag: {vehicle.engine.label}. Torque builds from idle, and boost arrives after the spool time shown above. Gearing and tyres set the rest.</p>
            </div>
          )}

          {tab === 'test' && (
            <div className="gx-pane" role="tabpanel">
              <p className="gx-simbadge">SIMULATED tests. Audio is synthesised; sound plays only when Sound is on in the menu.</p>
              {!soundOn && <p className="gx-message" role="status">Sound is off. Turn it on in the menu to hear the engine.</p>}

              <div className="gx-test">
                <h4>Stationary revs</h4>
                <div className="gx-row">
                  <button className="gx-primary" aria-pressed={engineOn} onClick={() => (engineOn ? stopEngine() : startEngine())}>{engineOn ? 'Stop engine' : 'Start engine'}</button>
                  <button
                    onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); if (!engineOn) startEngine(); throttleRef.current = 1; }}
                    onPointerUp={() => { throttleRef.current = 0; }}
                    onPointerCancel={() => { throttleRef.current = 0; }}
                    onLostPointerCapture={() => { throttleRef.current = 0; }}
                    onKeyDown={(e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { if (!engineOn) startEngine(); throttleRef.current = 1; } }}
                    onKeyUp={(e) => { if (e.key === ' ' || e.key === 'Enter') throttleRef.current = 0; }}
                  >Hold to rev</button>
                  <label className="gx-inline">Throttle <input type="range" min="0" max="100" defaultValue="0" onChange={(e) => { throttleRef.current = Number(e.target.value) / 100; }} /></label>
                </div>
              </div>

              <div className="gx-test">
                <h4>Gears</h4>
                <div className="gx-row">
                  <button onClick={() => shift('down')} disabled={gear <= 1}>Downshift</button>
                  <button onClick={() => shift('up')} disabled={gear >= vehicle.gears.length}>Upshift</button>
                  <span className="gx-readout">Gear {gear} of {vehicle.gears.length}</span>
                  {vehicleId === 'kora-v4' && <button aria-pressed={quick} onClick={() => setQuick((q) => !q)}>Quickshifter {quick ? 'on' : 'off'}</button>}
                </div>
                <small className="gx-help">Downshifts blip the revs. Upshifts drop them, with a crisp cut if the quickshifter is on.</small>
              </div>

              <div className="gx-test">
                <h4>Simulated dyno run</h4>
                <div className="gx-row">
                  <button className="gx-primary" onClick={runDyno} disabled={!!runMode}>Run dyno</button>
                </div>
                <DynoChart curve={report.dyno} redline={vehicle.base.redline} idle={vehicle.base.idle} trace={dynoTrace} />
              </div>

              <div className="gx-test">
                <h4>Simulated acceleration</h4>
                <div className="gx-row">
                  <button className="gx-primary" onClick={runAccel} disabled={!!runMode}>Run acceleration test</button>
                </div>
                <p className="gx-help">The run uses the performance model, so it follows the gears, boost and grip for this build.</p>
              </div>

              <div className="gx-test">
                <h4>Exhaust sound</h4>
                <div className="gx-seg" role="group" aria-label="Exhaust for sound comparison">
                  {OPTIONS.exhaust.values.map((v) => (
                    <button key={v.value} aria-pressed={config.exhaust === v.value} onClick={() => { setValue('exhaust', v.value); pulseRev(); }}>{v.label}</button>
                  ))}
                </div>
                <small className="gx-help">Choosing an exhaust revs the engine so you can compare it with the others.</small>
              </div>

              {result && <p className="gx-result" role="status">{result}</p>}
              <div className="gx-test">
                <h4>Stock and modified</h4>
                <p className="gx-help">{stock.hp} hp stock, {report.hp} hp in this build. The full stock-versus-build comparison is on the Performance tab.</p>
              </div>
            </div>
          )}

          {tab === 'garage' && (
            <div className="gx-pane" role="tabpanel">
              <p className="gx-help">Builds are saved in this browser only ({builds.length} of {MAX_BUILDS}).</p>
              {builds.length === 0 && <p className="gx-help">No saved builds yet. Customise a vehicle and save it from the Customise tab.</p>}
              <ul className="gx-builds">
                {builds.map((b) => {
                  const v = VEHICLE_BY_ID[b.vehicleId];
                  return (
                    <li key={b.id} className="gx-build-row">
                      <label className="gx-inline"><input type="checkbox" checked={compare.includes(b.id)} onChange={() => toggleCompare(b.id)} aria-label={`Compare ${b.name}`} /></label>
                      <div>
                        <b>{b.name}</b>
                        <small>{v.name} Â· saved {dateLabel(b.savedAt)}</small>
                      </div>
                      <div className="gx-row gx-row-tight">
                        <button onClick={() => loadBuild(b)}>Load</button>
                        <button onClick={() => renameBuild(b)}>Rename</button>
                        <button onClick={() => duplicateBuild(b)}>Duplicate</button>
                        <button onClick={() => deleteBuild(b)}>Delete</button>
                      </div>
                    </li>
                  );
                })}
              </ul>
              {compareReports.length === 2 && (
                <table className="gx-table">
                  <caption>Compare (simulated)</caption>
                  <thead>
                    <tr><th scope="col">Metric</th><th scope="col">{compareReports[0].build.name}</th><th scope="col">{compareReports[1].build.name}</th></tr>
                  </thead>
                  <tbody>
                    {METRICS.map(([label, key, unit]) => (
                      <tr key={key}>
                        <th scope="row">{label}</th>
                        <td>{num(compareReports[0].report[key])} {compareReports[0].report[key] != null && unit}</td>
                        <td>{num(compareReports[1].report[key])} {compareReports[1].report[key] != null && unit}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {compare.length > 0 && compareReports.length < 2 && <p className="gx-help">Select one more build to compare.</p>}
              {message && <p className="gx-message" role="status">{message}</p>}
            </div>
          )}
        </aside>
      </div>
      <p className="gx-foot">Performance figures are simulated. Trucks, cars and motorcycles are fictional concepts. Engine sounds are synthesised, not recorded.</p>
    </section>
  );
}



