// upgradePlan: which equipped pet/mount to level first.
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../src/engine.js');

const team = () => { const g = Array(12).fill(null);
  g[5] = { d: 21700, h: 0, stats: { ls: 15.5 } }; g[0] = { d: 0, h: 92900, stats: { as: 27.4 } };
  g[8] = { kind: 'mount', name: 'Droid', rarity: 'Mythic', level: 1, d: 400000, h: 1200000, stats: { d: 5 } };
  g[9] = { kind: 'pet', name: 'Big', rarity: 'Mythic', level: 1, d: 3e6, h: 8e6, stats: { ls: 10 } };
  g[10] = { kind: 'pet', name: 'Small', rarity: 'Mythic', level: 1, d: 3e5, h: 8e5, stats: { ls: 10 } };
  g[11] = { kind: 'pet', name: 'Cheap', rarity: 'Rare', level: 1, d: 2e5, h: 5e5, stats: {} }; return g; };
const o = { dmg: 31.2e6, hp: 95.6e6, kind: 'me', profile: 'balanced' };

test('first pick is the best gain per XP, and the plan never changes eq', () => {
  const g = team(), copy = JSON.stringify(g), p = E.upgradePlan(g, o, { steps: 5 });
  assert.equal(JSON.stringify(g), copy);
  const per = [9, 10, 11].map(i => [i, p.now[i].perCost]).sort((a, b) => b[1] - a[1]);
  assert.equal(p.pet[0].slot, per[0][0]);
  assert.equal(p.pet.length, 5);
  assert.ok(p.pet.every(s => s.to === s.from + 1 && s.gain > 0));
});

test('a bigger pet of the same rarity gains more per level', () => {
  const p = E.upgradePlan(team(), o, { steps: 1 });
  assert.ok(p.now[9].gain > p.now[10].gain);
});

test('mount has its own list; max level stops', () => {
  const g = team(); g[8].level = 100;
  const p = E.upgradePlan(g, o, { steps: 3 });
  assert.equal(p.mount.length, 0);
  assert.equal(p.now[8], undefined);
});

test('custom cost function is used', () => {
  const p = E.upgradePlan(team(), o, { steps: 1, cost: it => (it.name === 'Small' ? 1e-9 : 1e9) });
  assert.equal(p.pet[0].name, 'Small');
});

test('three of the same pet: the one the team needs most goes first, others are reported as a tie', () => {
  const g = team();
  g[9] = { kind: 'pet', name: 'Spectral Tiger', rarity: 'Mythic', level: 1, d: 3e6, h: 8e6, stats: { rg: 3.3 } };
  g[10] = { kind: 'pet', name: 'Spectral Tiger', rarity: 'Mythic', level: 1, d: 3e6, h: 8e6, stats: { ls: 19.5 } };
  g[11] = { kind: 'pet', name: 'Spectral Tiger', rarity: 'Mythic', level: 1, d: 3e6, h: 8e6, stats: { bl: 1 } };
  const p = E.upgradePlan(g, o, { steps: 10 });
  assert.equal(p.pet[0].slot, 10);
  assert.deepEqual(p.tie.slice().sort((a, b) => a - b), [9, 11]);
  assert.ok(p.now[10].keep > p.now[9].keep && p.now[10].keep > p.now[11].keep);
});
