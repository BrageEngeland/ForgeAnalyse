// Tests for the meta build target (forgemaster.pro snapshot) and meta-weighted swap valuation.
// Run: node tests/meta.test.js   (or node --test tests/)
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../src/engine.js');
const G = require('../src/gamedata.js');

const close = (a, b, eps = 1e-12) => assert.ok(Math.abs(a - b) <= eps * Math.max(1, Math.abs(a), Math.abs(b)), a + ' !~ ' + b);

// A melee build with no crit chance anywhere (so crit damage is worth exactly nothing).
const gear = [
  { d: 0, h: 92900, stats: { dc: 16.1, as: 27.4 } }, { d: 0, h: 43600, stats: { h: 10, as: 34.6 } },
  { d: 1190, h: 0, stats: { d: 8, me: 49.5 } }, { d: 13500, h: 0, stats: { me: 47, ls: 11 } },
  { d: 12800, h: 0, stats: { dc: 19.6, as: 25 } }, { d: 21700, h: 0, stats: { ls: 15.5, cd: 40.7 } },
  { d: 0, h: 84900, stats: { as: 38.3, d: 14.5 } }, { d: 0, h: 40700, stats: { me: 40.4, dc: 7.79 } },
  { id: 'droid', kind: 'mount', level: 1, d: 3.92e6, h: 31.3e6, stats: { as: 9.39, rg: 2 } },
  { id: 'elk', kind: 'pet', level: 1, d: 855e3, h: 6.96e6, stats: { ls: 19.6, dc: 14.8 } },
  { id: 'tiger', kind: 'pet', level: 1, d: 2.73e6, h: 7.42e6, stats: { h: 11.8, me: 38.6 } },
  { id: 'genie', kind: 'pet', level: 1, d: 912e3, h: 22.2e6, stats: { cd: 32.2, as: 32.3 } }
];
const opt = { kind: 'me', extra: 20, dmg: 31.2e6, hp: 95.6e6, weight: 50, te: 15, tp: 12, uptime: 80, usable: 55, fifth: 60, enemy: 5, skills: [], profile: 'balanced' };
const frozen = JSON.stringify(gear);
// Replacement for slot 3 (Hals): same flat damage, different second line.
const neck = st => ({ d: 13500, h: 0, stats: { me: 47, ...st } });
const metaTargetMelee = { me: 250, as: 170, ls: 60, dc: 55, d: 90, h: 60 }; // high AS / LS, no crit

test('without o.meta compareSwap is exactly the old delta (no now/meta keys)', () => {
  const item = neck({ ls: 20 });
  const base = E.anchor(gear, opt), next = gear.slice(); next[3] = item;
  const old = E.delta(E.evaluate(gear, opt, base), E.evaluate(next, opt, base));
  for (const o of [opt, { ...opt, meta: null }, { ...opt, meta: {} }, { ...opt, meta: { mix: 1 } }]) {
    const r = E.compareSwap(gear, 3, item, o);
    assert.deepEqual(r, old);
    assert.ok(!('now' in r) && !('meta' in r));
  }
  assert.equal(JSON.stringify(gear), frozen);
});

test('an empty meta target values the swap exactly like no meta (gear, mount and pet slots)', () => {
  const cases = [[3, neck({ ls: 20 })], [8, { kind: 'mount', level: 1, d: 4e6, h: 30e6, stats: { as: 12 } }], [10, { kind: 'pet', level: 1, d: 3e6, h: 8e6, stats: { ls: 10 } }]];
  for (const [slot, item] of cases) {
    const real = E.compareSwap(gear, slot, item, opt);
    const m = E.compareSwap(gear, slot, item, { ...opt, meta: { target: {}, mix: 0.75 } });
    assert.equal(m.now, real.total); assert.equal(m.meta, real.total); close(m.total, real.total);
    assert.equal(m.dps, real.dps); assert.equal(m.health, real.health); // the real parts are untouched
  }
  // Removing a pet (empty slot) must also be unaffected by the virtual item at index 12.
  const real = E.compareSwap(gear, 11, null, opt), m = E.compareSwap(gear, 11, null, { ...opt, meta: { target: {}, mix: 1 } });
  assert.equal(m.meta, real.total);
  assert.equal(JSON.stringify(gear), frozen);
});

test('mix 0 gives total = now, mix 1 gives total = meta, default 0.75, out-of-range mix is clamped', () => {
  const item = neck({ ls: 20 }), o = m => ({ ...opt, meta: { target: metaTargetMelee, mix: m } });
  const r0 = E.compareSwap(gear, 3, item, o(0)), r1 = E.compareSwap(gear, 3, item, o(1));
  assert.notEqual(r0.now, r0.meta); // the target actually changes the valuation
  assert.equal(r0.total, r0.now); assert.equal(r1.total, r1.meta);
  assert.equal(r0.now, E.compareSwap(gear, 3, item, opt).total);
  const def = E.compareSwap(gear, 3, item, o(undefined));
  close(def.total, 0.25 * def.now + 0.75 * def.meta);
  assert.equal(E.compareSwap(gear, 3, item, o(5)).total, r1.meta);
  assert.equal(E.compareSwap(gear, 3, item, o(-2)).total, r0.now);
  const half = E.compareSwap(gear, 3, item, o(0.5));
  close(half.total, (half.now + half.meta) / 2);
});

test('a target the build already exceeds changes nothing (meta == now)', () => {
  const s = E.stats(gear), below = {};
  for (const k of E.KEYS) if (s[k] > 0) below[k] = s[k] * 0.9;
  const item = neck({ cd: 30 });
  const r = E.compareSwap(gear, 3, item, { ...opt, meta: { target: below, mix: 0.6 } });
  assert.equal(r.meta, r.now); close(r.total, r.now);
});

test('melee meta with high AS/LS and no crit: crit damage stays worthless, LS/Melee lines keep their value', () => {
  assert.equal(E.stats(gear).cc, 0);
  const o = { ...opt, meta: { target: metaTargetMelee, mix: 1 } };
  // Same neck (me 47, ls 11) plus one extra line each.
  const plus = st => E.compareSwap(gear, 3, { d: 13500, h: 0, stats: { me: 47, ls: 11, ...st } }, o);
  const cd = plus({ cd: 80 }), ls = plus({ ls: 31 }), me = plus({ me: 97 });
  close(cd.now, 0); close(cd.meta, 0); close(cd.total, 0); // 0 % crit chance: crit damage is worth exactly 0
  assert.ok(ls.now > 0 && ls.meta > 0 && me.now > 0 && me.meta > 0);
  assert.ok(ls.meta > cd.meta && me.meta > cd.meta);
  // The high-AS meta build hits more often, so lifesteal gains relative to raw Melee %.
  assert.ok(ls.meta / me.meta > ls.now / me.now);
  // Trading the lifesteal line away for crit damage is a loss both now and in the meta build.
  const trade = E.compareSwap(gear, 3, { d: 13500, h: 0, stats: { me: 47, cd: 80 } }, o);
  assert.ok(trade.now < 0 && trade.meta < 0 && trade.total < 0);
});

test('snapshot-derived melee target has ~0 crit chance near a mid-game Power, and crit damage stays ~0 there', () => {
  const t = E.metaTarget(G.META_SNAPSHOT.players, 'me', 1e16).target;
  assert.ok(!(t.cc > 5), 'median crit chance should be low: ' + t.cc);
  assert.ok(t.as > 50 && t.me > 100 && t.ls > 10);
  const o = { ...opt, meta: { target: t, mix: 1 } };
  const cdOnly = E.compareSwap(gear, 3, { d: 13500, h: 0, stats: { me: 47, ls: 11, cd: 80 } }, o);
  const extraLs = E.compareSwap(gear, 3, { d: 13500, h: 0, stats: { me: 47, ls: 31 } }, o);
  assert.ok(Math.abs(cdOnly.meta) < Math.abs(extraLs.meta) * 0.25);
});

test('ranged build: a melee-only target gap is ignored by the ranged evaluation', () => {
  const o = { ...opt, kind: 'ra', meta: { target: { me: 500 }, mix: 1 } };
  const r = E.compareSwap(gear, 3, neck({ ls: 20 }), o);
  close(r.meta, r.now);
  const r2 = E.compareSwap(gear, 3, neck({ ls: 20 }), { ...o, meta: { target: { ra: 80, as: 200 }, mix: 1 } });
  assert.ok(Number.isFinite(r2.meta) && r2.meta !== r2.now);
});

const P = [
  { s: 1, k: 'me', p: 1e10, st: { as: 10, cc: 5 } }, { s: 2, k: 'me', p: 1e11, st: { as: 20 } },
  { s: 3, k: 'me', p: 1e12, st: { as: 30, cc: 1 } }, { s: 4, k: 'me', p: 1e13, st: { as: 40 } },
  { s: 5, k: 'me', p: 1e14, st: { as: 50.04 } }, { s: 6, k: 'ra', p: 1e12, st: { as: 999, ra: 50 } },
  { s: 7, k: 'ra', p: 1e11, st: { as: 888 } }, { s: 8, k: 'me', p: 0, st: { as: 777 } }
];

test('metaTarget uses same-kind players nearest in log Power, median for odd and even n', () => {
  const odd = E.metaTarget(P, 'me', 1e12, 3); // 1e11, 1e12, 1e13
  assert.deepEqual(odd.players.slice().sort(), [2, 3, 4]);
  assert.equal(odd.target.as, 30);
  assert.ok(!('cc' in odd.target)); // cc values 0,1,0 -> median 0 -> omitted
  assert.ok(!('ra' in odd.target));
  const even = E.metaTarget(P, 'me', 1e12, 4); // tie between 1e10 and 1e14 for 4th: either way median of 4
  assert.equal(even.players.length, 4);
  assert.ok([25, 35].includes(even.target.as), String(even.target.as));
  const even2 = E.metaTarget(P, 'me', 3e10, 2); // 1e10 and 1e11
  assert.deepEqual(even2.players.slice().sort(), [1, 2]);
  assert.equal(even2.target.as, 15); assert.equal(even2.target.cc, 2.5);
  const ra = E.metaTarget(P, 'ra', 1e12);
  assert.deepEqual(ra.players.slice().sort(), [6, 7]);
  assert.equal(ra.target.as, (999 + 888) / 2); assert.equal(ra.target.ra, 25);
});

test('metaTarget edge cases: p=0 excluded, n larger than list, Power 0, unknown kind, rounding', () => {
  const all = E.metaTarget(P, 'me', 1e12, 50);
  assert.equal(all.players.length, 5); assert.ok(!all.players.includes(8));
  assert.equal(all.target.as, 30);
  const z = E.metaTarget(P, 'me', 0, 1);
  assert.deepEqual(z.players, [1]); assert.equal(z.target.as, 10);
  const top = E.metaTarget(P, 'me', 1e20, 1);
  assert.deepEqual(top.players, [5]); assert.equal(top.target.as, 50); // 50.04 rounded to 0.1
  assert.deepEqual(E.metaTarget(P, 'xx', 1e12).target, {});
  assert.deepEqual(E.metaTarget([], 'me', 1e12).target, {});
  assert.deepEqual(E.metaTarget(P, 'me', 1e12, 0).target, {});
});

test('META_SNAPSHOT: 31 players with sensible fields and stat keys', () => {
  const S = G.META_SNAPSHOT;
  assert.match(S.source, /forgemaster\.pro/); assert.match(S.date, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(S.players.length, 31);
  for (const p of S.players) {
    assert.ok(p.k === 'me' || p.k === 'ra', 'kind ' + p.k);
    assert.ok(p.p > 0 && Number.isFinite(p.p)); assert.ok(Number.isInteger(p.fl) && p.fl >= 1 && p.fl <= 60);
    assert.ok(Number.isInteger(p.s));
    for (const [k, v] of Object.entries(p.st)) { assert.ok(E.KEYS.includes(k), 'key ' + k); assert.ok(v >= 0 && v < 1000, k + '=' + v); }
  }
  assert.ok(S.players.some(p => p.k === 'me') && S.players.some(p => p.k === 'ra'));
  const t = E.metaTarget(S.players, 'me', 5e16);
  assert.equal(t.players.length, 8);
  for (const k of Object.keys(t.target)) assert.ok(E.KEYS.includes(k));
});

// Known issue: the virtual meta item is appended at eq.length, so with a gear array shorter than 12
// it lands in the mount (8) or a pet slot (9-11) and changes arena HP on one side only.
test('virtual meta item never counts as a pet or mount, even with a short gear array', () => {
  const eq8 = gear.slice(0, 8), pet = { kind: 'pet', level: 1, d: 1e6, h: 1e6, stats: {} };
  const real = E.compareSwap(eq8, 9, pet, opt), m = E.compareSwap(eq8, 9, pet, { ...opt, meta: { target: {}, mix: 1 } });
  close(m.meta, real.total);
});

test('metaTop: the #1 player (highest Power) of the same weapon type', () => {
  const E = require('../src/engine.js'), G = require('../src/gamedata.js');
  const me = E.metaTop(G.META_SNAPSHOT.players, 'me');
  assert.deepEqual(me.players, [47]);
  assert.equal(me.target.me, 211.3);
  assert.equal(me.target.cc, undefined);
  const ra = E.metaTop(G.META_SNAPSHOT.players, 'ra');
  assert.deepEqual(ra.players, [48]);
  assert.deepEqual(E.metaTop([], 'me').target, {});
  assert.deepEqual(E.metaTop([{ s: 1, k: 'me', p: 5, st: { as: 10 } }, { s: 2, k: 'me', p: 9, st: { ls: 3 } }, { s: 3, k: 'ra', p: 99, st: {} }], 'me').target, { ls: 3 });
});
