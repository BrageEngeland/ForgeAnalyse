// Unit tests for the calculation engine. Run: node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../src/engine.js');
const G = require('../src/gamedata.js');

// The build read from the game on 2026-12-17 (all numbers from screenshots).
const gear = [
  { d: 0, h: 92900, stats: { dc: 16.1, as: 27.4 } }, { d: 0, h: 43600, stats: { cd: 47.9, as: 34.6 } },
  { d: 1190, h: 0, stats: { cc: 6.31, me: 49.5 } }, { d: 13500, h: 0, stats: { me: 47, ls: 11 } },
  { d: 12800, h: 0, stats: { dc: 19.6, as: 25 } }, { d: 21700, h: 0, stats: { ls: 15.5, cd: 40.7 } },
  { d: 0, h: 84900, stats: { as: 38.3, d: 14.5 } }, { d: 0, h: 40700, stats: { me: 40.4, dc: 7.79 } },
  { id: 'droid', kind: 'mount', name: 'Droid', species: 'Droid', rarity: 'Ultimate', level: 1, d: 3.92e6, h: 31.3e6, stats: { as: 9.39, cc: 10.5 } },
  { id: 'elk', kind: 'pet', name: 'Enchanted Elk', species: 'Enchanted Elk', rarity: 'Ultimate', level: 1, d: 855e3, h: 6.96e6, stats: { ls: 19.6, dc: 14.8 } },
  { id: 'tiger', kind: 'pet', name: 'Spectral Tiger', species: 'Spectral Tiger', rarity: 'Mythic', level: 1, d: 2.73e6, h: 7.42e6, stats: { h: 11.8, me: 38.6 } },
  { id: 'genie1', kind: 'pet', name: 'Genie', species: 'Genie', rarity: 'Mythic', level: 1, d: 912e3, h: 22.2e6, stats: { cd: 32.2, as: 32.3 } }
];
const opt = { kind: 'me', extra: 20, dmg: 31.2e6, hp: 95.6e6, weight: 50, te: 15, tp: 12, uptime: 80, usable: 55, fifth: 60, enemy: 5, skills: [], profile: 'balanced' };
const genie44 = { id: 'genie44', kind: 'pet', name: 'Genie', species: 'Genie', rarity: 'Mythic', level: 44, d: 1.39e6, h: 34.1e6, stats: { as: 24.4, h: 3.66 } };
const frozen = JSON.stringify(gear);

test('substats add up exactly like the in-game stat panel', () => {
  const s = E.stats(gear);
  // Panel: +16.8% CC, +121% CD, +46.1% LS, +58.3% DC, +14.5% Damage, +176% Melee, +167% AS, +11.8% Health
  assert.equal(+s.cc.toFixed(1), 16.8); assert.equal(Math.round(s.cd), 121); assert.equal(+s.ls.toFixed(1), 46.1);
  assert.equal(+s.dc.toFixed(1), 58.3); assert.equal(s.d, 14.5); assert.equal(Math.round(s.me), 176);
  assert.equal(Math.round(s.as), 167); assert.equal(s.h, 11.8);
});

test('anchor reproduces the shown totals (no double counting)', () => {
  const base = E.anchor(gear, opt), r = E.evaluate(gear, opt, base);
  assert.ok(Math.abs(r.d / opt.dmg - 1) < 1e-12);
  assert.ok(Math.abs(r.h / opt.hp - 1) < 1e-12);
});

test('attack interval matches every breakpoint on the wiki', () => {
  assert.equal(E.interval(0), 1.7);
  assert.equal(E.interval(7.15), 1.5); assert.equal(E.interval(15.39), 1.4); assert.equal(E.interval(36.37), 1.2);
  assert.equal(E.interval(66.67), 1.0); assert.equal(E.interval(114.29), 0.8);
  assert.equal(E.interval(7.1), 1.6); // between steps nothing changes
});

test('additive vs multiplicative: Damage % and Melee % multiply, flat values add first', () => {
  const o = { ...opt, dmg: 1000, hp: 8000 }, eq = [{ d: 100, h: 0, stats: { d: 10 } }, { d: 0, h: 0, stats: { me: 50 } }];
  const base = E.anchor(eq, o);
  const plusD = E.evaluate([{ d: 100, h: 0, stats: { d: 20 } }, eq[1]], o, base).d;
  const plusMe = E.evaluate([eq[0], { d: 0, h: 0, stats: { me: 60 } }], o, base).d;
  assert.ok(Math.abs(plusD / 1000 - 1.2 / 1.1) < 1e-12);   // +10 points Damage % on 10 %
  assert.ok(Math.abs(plusMe / 1000 - 1.6 / 1.5) < 1e-12);  // +10 points Melee % on 50 %
});

test('crit chance and crit damage raise DPS; crit chance caps at 100 %', () => {
  const base = E.anchor(gear, opt), a = E.evaluate(gear, opt, base);
  const more = gear.slice(); more[2] = { ...gear[2], stats: { cc: 12, me: 49.5 } };
  assert.ok(E.evaluate(more, opt, base).e.dps > a.e.dps);
  const cap = gear.slice(); cap[0] = { ...gear[0], stats: { cc: 200 } }; const cap2 = gear.slice(); cap2[0] = { ...gear[0], stats: { cc: 400 } };
  assert.equal(E.evaluate(cap, opt, base).e.weapon, E.evaluate(cap2, opt, base).e.weapon);
});

test('health bonus raises health and effective health, not DPS', () => {
  const r = E.compareSwap(gear, 0, { ...gear[0], stats: { dc: 16.1, as: 27.4, h: 10 } }, opt);
  // replaces nothing on the damage side: adding Health % (gear 0 had none)
  assert.ok(r.health > 0 && r.ehp > 0); assert.equal(r.dps, 0);
});

test('profiles: max DPS and max survival pick opposite sides', () => {
  const dmgPet = { ...genie44, id: 'x', stats: { me: 50, cd: 80 }, d: 2.4e6 * 1.14, h: 6.4e6 * 1.16 };
  const hpPet = { ...genie44, id: 'y', stats: { h: 15, bl: 5 }, level: 1, d: 0.8e6 * 1.14, h: 19.2e6 * 1.16 };
  const dps = { ...opt, profile: 'dps' }, sur = { ...opt, profile: 'survival' };
  const a = E.compareSwap(gear, 11, dmgPet, dps).total, b = E.compareSwap(gear, 11, hpPet, dps).total;
  const c = E.compareSwap(gear, 11, dmgPet, sur).total, d = E.compareSwap(gear, 11, hpPet, sur).total;
  assert.ok(a > b, 'max DPS prefers the damage pet');
  assert.ok(d - c > b - a, 'max survival moves the choice towards health');
  // With 46 % Lifesteal more damage also means more healing, so the damage pet can win survival too.
  // Without lifesteal and regen, survival must prefer the health pet.
  const dry = gear.map(g => ({ ...g, stats: Object.fromEntries(Object.entries(g.stats).filter(([k]) => k !== 'ls' && k !== 'rg')) }));
  assert.ok(E.compareSwap(dry, 11, hpPet, sur).total > E.compareSwap(dry, 11, dmgPet, sur).total);
});

test('level scaling: pets x1.01 and mounts x1.006 per level, substats unchanged', () => {
  const g44 = E.atLevel(gear[11], 44);
  assert.ok(Math.abs(g44.d / 912e3 - Math.pow(1.01, 43)) < 1e-12);
  assert.deepEqual(g44.stats, gear[11].stats);
  assert.equal(E.atLevel({ d: 1, h: 1, stats: {} }, 10), null); // unknown kind -> no guess
  const m46 = E.atLevel(gear[8], 46);
  assert.ok(Math.abs(m46.d / 3.92e6 - Math.pow(1.006, 45)) < 1e-12);
});

test('level inference recovers the level of every real card', () => {
  const P = { d: 14, h: 16 }, M = { d: 12, h: 12 };
  const cases = [['pet', 'Genie', 1.39e6, 34.1e6, P, 44], ['pet', 'Genie', 912e3, 22.2e6, P, 1], ['pet', 'Spectral Tiger', 2.73e6, 7.42e6, P, 1],
    ['pet', 'Enchanted Elk', 855e3, 6.96e6, P, 1], ['mount', 'Droid', 3.92e6, 31.3e6, M, 1], ['mount', 'Mini Dragon', 5.13e6, 41e6, M, 46]];
  for (const [k, s, d, h, m, lv] of cases) assert.deepEqual(E.inferLevel(k, s, d, h, m).candidates, [lv], s + ' ' + lv);
  assert.equal(E.inferLevel('pet', 'Genie', 5e6, 1e6, P), null); // numbers that fit no level
});

test('REGRESSION Genie: Lv 1 Genie (32.2 % CD / 32.3 % AS) beats the Lv 44 Genie at equal level', () => {
  const r = E.analyzeCompanion(gear, genie44, opt, { owned: [] });
  assert.equal(r.verdict, 'SELG');
  const vsGenie = r.options.find(o => o.slot === 11);
  assert.equal(vsGenie.cmpLevel, 44);
  assert.ok(vsGenie.potential.total < -0.015 && vsGenie.potential.total > -0.045, 'expected about -2.7 %, got ' + vsGenie.potential.total);
  assert.ok(vsGenie.now.total > 0, 'raw comparison (the old bug) prefers the higher level');
  assert.ok(r.merge && r.merge.delta.total > 0, 'should suggest using the Lv 44 Genie as XP');
  assert.equal(JSON.stringify(gear), frozen, 'analysis must not change the inventory');
});

test('Lv 1 vs Lv 44: a new Lv 1 pet with better substats is not rejected for its level', () => {
  const better = { ...genie44, id: 'g1b', level: 1, d: 912e3, h: 22.2e6, stats: { cd: 40, as: 35 } };
  const eq = gear.slice(); eq[11] = { ...genie44, id: 'g44eq' };
  const r = E.analyzeCompanion(eq, better, opt);
  assert.equal(r.verdict, 'BYTT');
  assert.equal(r.best.incumbent.id, 'g44eq');
  assert.ok(r.best.now.total < 0, 'weaker right now');
  assert.ok(r.merge, 'suggests merging the old one into the new');
});

test('better base stats but worse build is SELG', () => {
  const bigBad = { id: 'big', kind: 'pet', name: 'Genie', species: 'Genie', rarity: 'Mythic', level: 1, d: 912e3, h: 22.2e6, stats: { bl: 1, rg: 1 } };
  assert.equal(E.analyzeCompanion(gear, bigBad, opt).verdict, 'SELG');
});

test('missing level gives USIKKER, never a guess', () => {
  const noLevel = { ...genie44, id: 'nl', level: null };
  assert.equal(E.analyzeCompanion(gear, noLevel, opt).verdict, 'USIKKER');
});

test('equipped card is reported as I BRUK', () => {
  assert.equal(E.analyzeCompanion(gear, gear[10], opt).verdict, 'I BRUK');
});

test('identical pets are separate items in team optimisation', () => {
  const twin = { ...gear[11], id: 'genie1-copy' };
  const best = E.optimizeTeam(gear, [twin], opt);
  const genies = best.gear.slice(9).filter(p => p && p.name === 'Genie');
  assert.ok(genies.length >= 1 && new Set(genies.map(g => g.id)).size === genies.length);
});

test('whole-team optimisation can find a better combination than single swaps', () => {
  const owned = [genie44, { id: 'dragon46', kind: 'mount', name: 'Mini Dragon', species: 'Mini Dragon', rarity: 'Ultimate', level: 46, d: 5.13e6, h: 41e6, stats: { me: 4.73, d: 2.24 } }];
  const before = E.evaluate(gear, opt, E.anchor(gear, opt)).score, best = E.optimizeTeam(gear, owned, opt);
  assert.ok(best.value >= before);
  assert.ok(best.count >= 8);
});

test('mount analysis uses the same engine (synergy: lower base can still win)', () => {
  const synergy = { id: 'm2', kind: 'mount', name: 'Droid', species: 'Droid', rarity: 'Ultimate', level: 1, d: 3.92e6, h: 31.3e6, stats: { cd: 80, cc: 12 } };
  const r = E.analyzeCompanion(gear, synergy, opt);
  assert.equal(r.kind, 'mount'); assert.equal(r.best.slot, 8); assert.equal(r.verdict, 'BYTT');
});

test('pet XP: merged pet gives all its XP; a Lv 44 Mythic lifts a Lv 1 Mythic to about Lv 44', () => {
  const m = E.mergePets(gear[11], genie44);
  assert.ok(m.level >= 44 && m.level <= 45, 'got ' + m.level);
  assert.ok(Math.abs(E.petXpToNext('Mythic', 1) / 1.6e6 - 1.01) < 1e-12);
});

test('shown values are truncated to 3 significant digits', () => {
  assert.deepEqual(E.shownRange(1.39e6).map(v => Math.round(v)), [1390000, 1400000]);
  assert.deepEqual(E.shownRange(41e6).map(v => Math.round(v)), [41000000, 41100000]);
});

test('game data: 34 pets and 21 mounts, Health 8x Damage for balanced', () => {
  assert.equal(Object.keys(G.PETS).length, 34); assert.equal(Object.keys(G.MOUNTS).length, 21);
  assert.equal(G.PETS.Genie.d1, 800000); assert.equal(G.PETS.Genie.h1, 19200000);
});

// ---- Regressions from the independent review ----
test('REVIEW: an equipped pet without level makes the advice USIKKER, not SELG', () => {
  const eq = gear.slice(); eq[9] = { id: 'chick', kind: 'pet', name: 'Chicken', species: 'Chicken', level: null, d: 114, h: 928, stats: { cc: 1 } };
  const elk = { ...gear[9], id: 'elk2', level: 1 };
  assert.equal(E.analyzeCompanion(eq, elk, opt).verdict, 'USIKKER');
});

test('REVIEW: a candidate without kind is USIKKER', () => {
  const r = E.analyzeCompanion(gear, { d: 9e6, h: 9e7, level: 5, stats: { cd: 80 } }, opt);
  assert.equal(r.verdict, 'USIKKER');
});

test('REVIEW: small whole-number values still give a level (Common pets)', () => {
  // Chicken Lv 10: Damage 100*1.01^9*1.14 = 124.7 -> "124"; Health 800*1.01^9*1.16 = 1014.9 -> "1.01k"
  const r = E.inferLevel('pet', 'Chicken', 124, 1010, { d: 14, h: 16 });
  assert.ok(r && r.candidates.includes(10), JSON.stringify(r));
});

test('REVIEW: level inference never goes above max level 100', () => {
  const r = E.inferLevel('pet', 'Genie', 1e9, 2.4e10, { d: 14, h: 16 });
  assert.equal(r, null);
});

// ---- Team plan (automatic pet/mount equipping) ----
test('topRarities: highest rarity present and one below', () => {
  const items = [{ kind: 'pet', rarity: 'Mythic' }, { kind: 'pet', rarity: 'Epic' }, { kind: 'mount', rarity: 'Ultimate' }];
  assert.deepEqual(E.topRarities(items, 'pet'), ['Ultimate', 'Mythic']);
  assert.deepEqual(E.topRarities(items, 'mount'), ['Legendary', 'Ultimate']);
});

test('planTeam: picks the better mount and keeps pets, exact on/off lists', () => {
  const dragon46 = { id: 'dragon46', kind: 'mount', name: 'Mini Dragon', species: 'Mini Dragon', rarity: 'Ultimate', level: 46, d: 5.13e6, h: 41e6, stats: { me: 4.73, d: 2.24 } };
  const plan = E.planTeam(gear, [genie44, dragon46], opt);
  assert.equal(plan.mount && plan.mount.to.id, 'dragon46');
  assert.equal(plan.mount.from.id, 'droid');
  assert.equal(plan.addPets.length, 0, 'Lv 44 Genie is not better than the current trio');
  assert.ok(plan.gain > 0.03);
  assert.equal(JSON.stringify(gear), frozen);
});

test('planTeam: lower rarities than the top two are ignored', () => {
  const strongEpic = { id: 'epic', kind: 'pet', name: 'Tiger', species: 'Tiger', rarity: 'Epic', level: 100, d: 9e7, h: 9e8, stats: { cd: 80, me: 50 } };
  const plan = E.planTeam(gear, [strongEpic, genie44], opt);
  assert.ok(!plan.addPets.some(a => a.id === 'epic'));
  assert.deepEqual(plan.petRarities, ['Ultimate', 'Mythic']);
});

test('planTeam: swaps a pet when a better one of an allowed rarity exists', () => {
  const great = { id: 'great', kind: 'pet', name: 'Spectral Tiger', species: 'Spectral Tiger', rarity: 'Mythic', level: 1, d: 2.73e6, h: 7.42e6, stats: { cd: 80, me: 50 } };
  const plan = E.planTeam(gear, [great], opt);
  assert.deepEqual(plan.addPets.map(a => a.id), ['great']);
  assert.equal(plan.removePets.length, 1);
});

test('weapon list: melee/ranged for every age (forgemaster.pro)', () => {
  const W = require('../src/gamedata.js').WEAPONS;
  assert.equal(Object.keys(W).length, 78);
  assert.deepEqual(W.Rapier, ['Early-Modern', 'me']);
  assert.deepEqual(W.Musket, ['Early-Modern', 'ra']);
  assert.ok(Object.values(W).every(([, t]) => t === 'me' || t === 'ra'));
});
