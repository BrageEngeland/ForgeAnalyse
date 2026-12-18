// Fairy bonus (forgemaster.pro formula) and its effect on evaluations.
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../src/engine.js');
const G = require('../src/gamedata.js');

const gear = () => { const g = Array(12).fill(null);
  g[5] = { d: 21700, h: 0, stats: { ls: 15.5, cd: 40.7 } }; g[0] = { d: 0, h: 92900, stats: { dc: 16.1, as: 27.4 } };
  g[3] = { d: 13500, h: 0, stats: { me: 47, ls: 11 } }; g[2] = { d: 0, h: 40000, stats: { h: 12 } }; return g; };
const o = { dmg: 31.2e6, hp: 95.6e6, kind: 'me', profile: 'balanced' };

test('fairyBonus matches the top builds (Tira Lv20, Lora levels)', () => {
  assert.equal(E.fairyBonus({ name: 'Tira', level: 20 }, { h: 143.9 }).d, 210);   // HappyFrog: 14 steps x 15
  assert.equal(E.fairyBonus({ name: 'Tira', level: 20 }, { h: 37.2 }).d, 45);     // RollingDaddy
  assert.equal(E.fairyBonus({ name: 'Tira', level: 20 }, { h: 90.9 }).d, 135);    // CuteFrog
  assert.equal(E.fairyBonus({ name: 'Lora', level: 10 }, null).fifth, 120);
  assert.equal(E.fairyBonus({ name: 'Lora', level: 1 }, null).fifth, 30);
  assert.deepEqual(E.fairyBonus(null, { h: 100 }), { d: 0, fifth: 0 });
  assert.equal(E.fairyBonus({ name: 'Tira', level: 99 }, { h: 10 }).d, 15);      // level capped at 20
});

test('no fairy: evaluations are exactly as before', () => {
  const g = gear(), it = { d: 0, h: 41000, stats: { h: 15 } };
  assert.deepEqual(E.compareSwap(g, 2, it, o), E.compareSwap(g, 2, it, { ...o, fairy: null }));
});

test('the fairy you wear is part of the anchor: swapping a card for itself changes nothing', () => {
  const g = gear(), of = { ...o, fairy: { name: 'Tira', level: 20 } };
  assert.equal(E.compareSwap(g, 5, g[5], of).total, 0);
  const ol = { ...o, fairy: { name: 'Lora', level: 20 }, fifth: 280 };
  assert.equal(E.compareSwap(g, 5, g[5], ol).total, 0);
});

test('with Tira, Health % lines are worth more', () => {
  const g = gear(), it = { d: 0, h: 40000, stats: { h: 22 } };
  const plain = E.compareSwap(g, 2, it, o).total, tira = E.compareSwap(g, 2, it, { ...o, fairy: { name: 'Tira', level: 20 } }).total;
  assert.ok(tira > plain * 2, `${tira} vs ${plain}`);
});

test('fairyGain: wearing the same fairy is 0, Mira counts as nothing, Lora/Tira positive from none', () => {
  const g = gear();
  assert.equal(E.fairyGain(g, { ...o, fairy: { name: 'Tira', level: 20 } }, 'Tira', 20).total, 0);
  assert.equal(E.fairyGain(g, o, 'Mira', 20).total, 0);
  assert.ok(E.fairyGain(g, o, 'Tira', 20).total > 0);
  assert.ok(E.fairyGain(g, o, 'Lora', 20).total > 0);
  // switching away from Lora loses its 5th-attack bonus
  assert.ok(E.fairyGain(g, { ...o, fairy: { name: 'Lora', level: 20 }, fifth: 280 }, null, 1).total < 0);
});

test('metaTop takes Tira out of the #1 target Damage', () => {
  const t = E.metaTop(G.META_SNAPSHOT.players, 'me');
  assert.deepEqual(t.fairy, { name: 'Tira', level: 20 });
  assert.equal(t.target.d, undefined);   // 210 % Damage was all Tira (14 x 15)
  assert.equal(t.target.h, 143.9);
});
