// Tests for the simulated performance model. Run with: npm test
// These check that the model is internally consistent and moves in the right direction.
import assert from 'node:assert/strict';
import { VEHICLES, defaultConfig, stockConfig } from '../src/vehicles/catalog.js';
import { simulate } from '../src/sim/performance.js';

let failed = 0;
function check(name, fn) {
  try {
    fn();
    console.log(`ok   ${name}`);
  } catch (err) {
    failed += 1;
    console.log(`FAIL ${name}\n     ${err.message}`);
  }
}

const stock = (v) => simulate(v.id, stockConfig(v));

for (const v of VEHICLES) {
  check(`${v.id}: stock report is finite and complete`, () => {
    const r = stock(v);
    assert.equal(r.simulated, true);
    for (const k of ['hp', 'torqueLbft', 'weightLb', 'topSpeedMph', 'brake60To0Ft', 'lateralG']) {
      assert.ok(Number.isFinite(r[k]) && r[k] > 0, `${k} = ${r[k]}`);
    }
    assert.ok(r.zeroTo60s === null || (r.zeroTo60s > 1 && r.zeroTo60s < 40), `0-60 = ${r.zeroTo60s}`);
  });

  check(`${v.id}: peak hp is within 12% of the stock spec`, () => {
    const spec = v.variants ? v.variants[0].specs.power : v.base.hp;
    const r = stock(v);
    const diff = Math.abs(r.hp - spec) / spec;
    assert.ok(diff < 0.12, `sim ${r.hp} vs spec ${spec} (${(diff * 100).toFixed(1)}% off)`);
  });

  check(`${v.id}: default build simulates without errors`, () => {
    const r = simulate(v.id, defaultConfig(v));
    assert.ok(r.hp > 0 && Number.isFinite(r.topSpeedMph));
  });
}

const car = VEHICLES.find((v) => v.id === 'strato-v10');
const bike = VEHICLES.find((v) => v.id === 'kora-v4');
const boxer = VEHICLES.find((v) => v.id === 'boxer-rally');

check('forced induction: twin-turbo adds power and cuts 0-60 on the V10', () => {
  const na = simulate(car.id, { ...stockConfig(car), induction: 'NA' });
  const tt = simulate(car.id, { ...stockConfig(car), induction: 'TT' });
  assert.ok(tt.hp > na.hp * 1.3, `hp ${na.hp} -> ${tt.hp}`);
  assert.ok(tt.zeroTo60s < na.zeroTo60s, `0-60 ${na.zeroTo60s} -> ${tt.zeroTo60s}`);
});

check('carbon finish reduces weight', () => {
  const base = { ...stockConfig(car), carbon: false };
  const carbon = { ...base, carbon: true };
  assert.ok(simulate(car.id, carbon).weightLb < simulate(car.id, base).weightLb);
});

check('engine tune adds power', () => {
  const s0 = simulate(car.id, { ...stockConfig(car), tune: 0 });
  const s3 = simulate(car.id, { ...stockConfig(car), tune: 3 });
  assert.ok(s3.hp > s0.hp);
});

check('a bigger wing adds downforce and drag, costing top speed', () => {
  const low = simulate(car.id, { ...stockConfig(car), wing: 'low' });
  const gt = simulate(car.id, { ...stockConfig(car), wing: 'gt' });
  assert.ok(gt.downforceLbAt100Mph > low.downforceLbAt100Mph);
  assert.ok(gt.topSpeedMph <= low.topSpeedMph, `top ${low.topSpeedMph} -> ${gt.topSpeedMph}`);
});

check('slick tyres improve lateral grip and braking', () => {
  const street = simulate(car.id, { ...stockConfig(car), tires: 'street' });
  const slick = simulate(car.id, { ...stockConfig(car), tires: 'slick' });
  assert.ok(slick.lateralG > street.lateralG);
  assert.ok(slick.brake60To0Ft <= street.brake60To0Ft);
});

check('a bigger rear sprocket helps acceleration and lowers top speed', () => {
  const s43 = simulate(bike.id, { ...stockConfig(bike), sprocket: '43' });
  const s46 = simulate(bike.id, { ...stockConfig(bike), sprocket: '46' });
  assert.ok(s46.topSpeedMph < s43.topSpeedMph, `top ${s43.topSpeedMph} -> ${s46.topSpeedMph}`);
  assert.ok(s46.zeroTo100kmhS <= s43.zeroTo100kmhS, `0-100 ${s43.zeroTo100kmhS} -> ${s46.zeroTo100kmhS}`);
});

check('large winglets add downforce to the superbike', () => {
  const none = simulate(bike.id, { ...stockConfig(bike), winglets: 'none' });
  const large = simulate(bike.id, { ...stockConfig(bike), winglets: 'large' });
  assert.ok(large.downforceLbAt100Mph > none.downforceLbAt100Mph);
});

check('raising the truck ride height reduces grip slightly', () => {
  const low = simulate(boxer.id, { ...stockConfig(boxer), suspensionMm: 0 });
  const high = simulate(boxer.id, { ...stockConfig(boxer), suspensionMm: 60 });
  assert.ok(high.lateralG < low.lateralG);
});

check('the V10, boxer and V4 have distinct redlines and torque peaks', () => {
  const rl = new Set([car.engine.profile, boxer.engine.profile, bike.engine.profile]);
  assert.equal(rl.size, 3);
  const redlines = [car.base.redline, boxer.base.redline, bike.base.redline];
  assert.equal(new Set(redlines).size, 3, `redlines ${redlines}`);
});

if (failed) {
  console.log(`\n${failed} test(s) failed.`);
  process.exit(1);
}
console.log('\nAll simulation tests passed.');
