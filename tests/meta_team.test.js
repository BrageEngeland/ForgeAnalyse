// Tests for meta-aware companion choice: optimizeTeam / planTeam / analyzeCompanion with o.meta.
// Run: node tests/meta_team.test.js   (or node --test tests/)
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../src/engine.js');

const close = (a, b, eps = 1e-12) => assert.ok(Math.abs(a - b) <= eps * Math.max(1, Math.abs(a), Math.abs(b)), a + ' !~ ' + b);

// Melee build with no crit chance anywhere (crit damage is worth exactly 0). Pet slot 11 is free.
const gear = [
  { d: 0, h: 92900, stats: { dc: 16.1, as: 27.4 } }, { d: 0, h: 43600, stats: { h: 10, as: 34.6 } },
  { d: 1190, h: 0, stats: { d: 8, me: 49.5 } }, { d: 13500, h: 0, stats: { me: 47, ls: 11 } },
  { d: 12800, h: 0, stats: { dc: 19.6, as: 25 } }, { d: 21700, h: 0, stats: { ls: 15.5, cd: 40.7 } },
  { d: 0, h: 84900, stats: { as: 38.3, d: 14.5 } }, { d: 0, h: 40700, stats: { me: 40.4, dc: 7.79 } },
  { id: 'droid', kind: 'mount', rarity: 'Ultimate', level: 1, d: 3.92e6, h: 31.3e6, stats: { as: 9.39, rg: 2 } },
  { id: 'elk', kind: 'pet', rarity: 'Ultimate', level: 1, d: 855e3, h: 6.96e6, stats: { ls: 19.6, dc: 14.8 } },
  { id: 'tiger', kind: 'pet', rarity: 'Mythic', level: 1, d: 2.73e6, h: 7.42e6, stats: { h: 11.8, me: 38.6 } },
  null
];
const opt = { kind: 'me', extra: 20, dmg: 31.2e6, hp: 95.6e6, weight: 50, te: 15, tp: 12, uptime: 80, usable: 55, fifth: 60, enemy: 5, skills: [], profile: 'balanced' };
const frozen = JSON.stringify(gear);
// Meta target heavy in attack speed and lifesteal, no crit chance.
const T = { me: 250, as: 260, ls: 60, d: 90 };
const withMeta = (mix, target = T) => ({ ...opt, meta: { target, mix } });
// Two candidates whose real values are within 0.1 %: the crit pet has more flat Damage/Health, the other AS + LS.
const asls = { id: 'asls', kind: 'pet', rarity: 'Mythic', level: 1, d: 900e3, h: 8e6, stats: { as: 12, ls: 12 } };
const crit = { id: 'crit', kind: 'pet', rarity: 'Mythic', level: 1, d: 1.35e6, h: 12e6, stats: { cd: 60 } };
const ids = g => g.filter(Boolean).map(a => a.id).sort();

// The optimizeTeam loop as it was before meta support, for the parity check.
function oldOptimize(eq, owned, o) {
  const base = E.anchor(eq, o), pets = [9, 10, 11].map(i => eq[i]).filter(Boolean).concat(owned.filter(z => z.kind === 'pet'));
  const mounts = [eq[8], ...owned.filter(z => z.kind === 'mount')].filter(Boolean);
  const best = { value: -1, count: 0, gear: null };
  const combos = function* (l, n, s = 0, acc = []) { if (acc.length === n) { yield acc.slice(); return; } for (let i = s; i <= l.length - (n - acc.length); i++) { acc.push(l[i]); yield* combos(l, n, i + 1, acc); acc.pop(); } };
  for (const m of mounts) for (const trio of combos(pets, Math.min(3, pets.length))) {
    const g = [...eq.slice(0, 8), m, ...trio, ...Array(3 - trio.length).fill(null)], sc = E.evaluate(g, o, base);
    best.count++; if (sc.score > best.value) { best.value = sc.score; best.gear = g; }
  }
  return best;
}

test('real values of the two candidates are close, and crit damage is worth 0 at 0 % crit chance', () => {
  assert.equal(E.stats(gear).cc, 0);
  const a = E.compareSwap(gear, 11, asls, withMeta(1)), c = E.compareSwap(gear, 11, crit, withMeta(1));
  assert.ok(c.now > a.now && c.now - a.now < 0.001, 'real: crit slightly ahead ' + c.now + ' vs ' + a.now);
  assert.ok(a.meta > c.meta + 0.005, 'meta build: AS/LS ahead ' + a.meta + ' vs ' + c.meta);
});

test('without o.meta optimizeTeam is unchanged (same team, value, count; no extra keys)', () => {
  const owned = [asls, crit, { id: 'm2', kind: 'mount', level: 1, d: 4e6, h: 30e6, stats: { ls: 5 } }];
  const old = oldOptimize(gear, owned, opt);
  for (const o of [opt, { ...opt, meta: null }, { ...opt, meta: {} }, { ...opt, meta: { mix: 1 } }]) {
    const r = E.optimizeTeam(gear, owned, o);
    assert.equal(r.value, old.value); assert.equal(r.count, old.count); assert.deepEqual(r.gear, old.gear);
    for (const k of ['rank', 'gain', 'now', 'meta', 'metaValue']) assert.ok(!(k in r), k);
  }
  assert.equal(JSON.stringify(gear), frozen);
});

test('an empty meta target ranks teams exactly like no meta', () => {
  const owned = [asls, crit];
  const real = E.optimizeTeam(gear, owned, opt), m = E.optimizeTeam(gear, owned, withMeta(0.75, {}));
  assert.deepEqual(ids(m.gear), ids(real.gear)); assert.equal(m.value, real.value);
  close(m.now, m.meta); close(m.gain, m.now); close(m.gain, E.change(real.value, E.evaluate(gear, opt, E.anchor(gear, opt)).score));
});

test('optimizeTeam: real picks the crit pet, the AS/LS meta picks the AS/LS pet; value stays the real score', () => {
  const owned = [crit, asls];
  const real = E.optimizeTeam(gear, owned, opt), m = E.optimizeTeam(gear, owned, withMeta(0.75));
  assert.ok(real.gear.includes(crit) && !real.gear.includes(asls));
  assert.ok(m.gear.includes(asls) && !m.gear.includes(crit));
  assert.equal(m.value, m.score.score); // value = real score of the chosen team
  assert.ok(m.value < real.value);       // slightly weaker right now...
  assert.ok(m.meta > m.now && m.gain > 0); // ...but better toward the meta build
  close(m.gain, 0.25 * m.now + 0.75 * m.meta);
  // gain of the chosen single swap equals compareSwap's mixed total for the same change
  close(m.gain, E.compareSwap(gear, 11, asls, withMeta(0.75)).total, 1e-9);
  assert.equal(JSON.stringify(gear), frozen);
});

test('mix 0 gives the real choice and real gain; mix is clamped like compareSwap', () => {
  const owned = [crit, asls], real = E.optimizeTeam(gear, owned, opt);
  const base = E.anchor(gear, opt), cur = E.evaluate(gear, opt, base).score;
  for (const mix of [0, -3]) {
    const m = E.optimizeTeam(gear, owned, withMeta(mix));
    assert.deepEqual(ids(m.gear), ids(real.gear)); assert.equal(m.value, real.value);
    close(m.gain, E.change(real.value, cur)); assert.equal(m.mix, 0);
  }
  assert.equal(E.optimizeTeam(gear, owned, withMeta(7)).mix, 1);
  assert.equal(E.optimizeTeam(gear, owned, withMeta(NaN)).mix, 0.75);
});

test('planTeam follows the meta choice; gain is meta-mixed, now is the real gain', () => {
  const real = E.planTeam(gear, [crit, asls], opt), m = E.planTeam(gear, [crit, asls], withMeta(0.75));
  assert.deepEqual(real.addPets.map(a => a.id), ['crit']);
  assert.deepEqual(m.addPets.map(a => a.id), ['asls']);
  assert.ok(!('now' in real) && !('meta' in real));
  assert.ok(m.gain > 0 && m.meta > m.now);
  close(m.now, E.change(E.optimizeTeam(gear, [crit, asls], withMeta(0.75)).value, E.evaluate(gear, opt, E.anchor(gear, opt)).score));
  assert.equal(JSON.stringify(gear), frozen);
});

test('analyzeCompanion: SELG in the real build flips to BYTT with the AS/LS meta (equal level)', () => {
  const eq = gear.slice(); eq[11] = crit;
  const real = E.analyzeCompanion(eq, asls, opt), m = E.analyzeCompanion(eq, asls, withMeta(0.75));
  assert.equal(real.verdict, 'SELG');
  assert.equal(m.verdict, 'BYTT'); assert.equal(m.replace.id, 'crit');
  const p = m.best.potential;
  assert.ok(p.now < 0 && p.meta > 0 && p.total > 0);
  close(p.total, 0.25 * p.now + 0.75 * p.meta);
  assert.equal(E.analyzeCompanion(eq, asls, withMeta(0)).verdict, 'SELG');
});

test('analyzeCompanion: level-normalised comparison is meta-mixed too; team gain is mixed', () => {
  // Incumbent crit pet at level 5, candidate at level 1: compared at level 5.
  const eq = gear.slice(); eq[11] = { ...crit, id: 'crit5', level: 5, d: crit.d * Math.pow(1.01, 4), h: crit.h * Math.pow(1.01, 4) };
  const o = withMeta(1), m = E.analyzeCompanion(eq, asls, o, { owned: [] });
  const opt11 = m.options.find(x => x.slot === 11);
  assert.equal(opt11.cmpLevel, 5);
  assert.ok(opt11.now.total < 0, 'weaker now: level 1 vs level 5');
  // potential = mixed delta between both cards at level 5, gap taken from eq
  const A = eq.slice(), B = eq.slice(); A[11] = E.atLevel(eq[11], 5); B[11] = E.atLevel(asls, 5);
  close(opt11.potential.total, E.mixedDelta(eq, A, B, o, E.anchor(eq, o)).total);
  assert.ok(opt11.potential.now < 0 && opt11.potential.meta > 0);
  assert.equal(m.verdict, 'BYTT');
  assert.equal(E.analyzeCompanion(eq, asls, opt).verdict, 'SELG');
  assert.equal(E.analyzeCompanion(eq, asls, withMeta(0)).verdict, 'SELG');
  assert.ok(m.team && 'now' in m.team && 'meta' in m.team);
  const owned = [crit, asls], t = E.analyzeCompanion(gear, asls, withMeta(0.75), { owned });
  close(t.team.gain, 0.25 * t.team.now + 0.75 * t.team.meta);
  assert.ok(!('now' in E.analyzeCompanion(gear, asls, opt, { owned }).team));
});

test('performance: ~30 pets + 6 mounts with meta runs well under 1 s', () => {
  const owned = [];
  const lines = [{ as: 10, ls: 8 }, { cd: 40 }, { me: 20 }, { h: 9 }, { dc: 12, ls: 6 }, { rg: 3, bl: 4 }];
  for (let i = 0; i < 30; i++) owned.push({ id: 'p' + i, kind: 'pet', rarity: 'Mythic', level: 1 + i, d: 8e5 * (1 + i / 40), h: 7e6 * (1 + i / 50), stats: lines[i % 6] });
  for (let i = 0; i < 6; i++) owned.push({ id: 'm' + i, kind: 'mount', rarity: 'Ultimate', level: 1 + i, d: 3.5e6 * (1 + i / 30), h: 3e7, stats: lines[(i + 2) % 6] });
  const t0 = process.hrtime.bigint(), r = E.optimizeTeam(gear, owned, withMeta(0.75)), ms = Number(process.hrtime.bigint() - t0) / 1e6;
  assert.equal(r.count, 7 * 4960); // (1 + 6) mounts x C(32, 3) pets
  assert.ok(!r.truncated && r.gain > 0);
  assert.ok(ms < 1000, 'took ' + ms.toFixed(0) + ' ms');
});
