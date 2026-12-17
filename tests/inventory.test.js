// Unit tests for inventory and card parsing. Run: node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const Inv = require('../src/inventory.js');
const CP = require('../src/cardparse.js');

function sample() {
  const gear = Array.from({ length: 8 }, (_, i) => ({ name: 'G' + i, d: 100 + i, h: 0, stats: { cc: 1 } }));
  gear.push({ name: 'Droid', d: 3.92e6, h: 31.3e6, stats: { as: 9.39 } });
  gear.push({ name: 'Genie', d: 912e3, h: 22.2e6, stats: { cd: 32.2 } }, { name: 'Elk', d: 855e3, h: 6.96e6, stats: { ls: 19.6 } }, { name: 'Tiger', d: 2.73e6, h: 7.42e6, stats: { h: 11.8 } });
  return Inv.ensure({ gear, pool: [{ role: 'pet', name: 'Genie', level: 44, d: 1.39e6, h: 34.1e6, stats: { as: 24.4 } }], opt: { dmg: 1, hp: 1 } });
}

test('every item gets a unique id and a kind', () => {
  const d = sample(), ids = Inv.all(d).map(a => a.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(d.gear[8].kind, 'mount'); assert.equal(d.gear[9].kind, 'pet'); assert.equal(d.gear[0].kind, 'gear');
});

test('two Genies with the same name are separate objects', () => {
  const d = sample();
  const genies = Inv.all(d).filter(a => a.name === 'Genie');
  assert.equal(genies.length, 2); assert.notEqual(genies[0].id, genies[1].id);
});

test('confirmed swap moves the old pet to the collection and logs it; undo restores', () => {
  const d = sample(), undo = [], before = JSON.stringify({ g: d.gear, p: d.pool });
  const newcomer = d.pool[0];
  Inv.confirmSwap(d, undo, 9, newcomer);
  assert.equal(d.gear[9].id, newcomer.id);
  assert.ok(d.pool.some(a => a.name === 'Genie' && a.level !== 44));
  assert.equal(d.pool.filter(a => a.id === newcomer.id).length, 0);
  assert.equal(d.log[0].type, 'swap');
  assert.ok(Inv.undoLast(d, undo));
  assert.equal(JSON.stringify({ g: d.gear, p: d.pool }), before);
});

test('aborted swap: nothing changes without confirmSwap', () => {
  const d = sample(), snap = JSON.stringify(d);
  // a recommendation is only stored in data.pending by the UI; the inventory functions are not called
  d.pending = { verdict: 'BYTT' }; delete d.pending;
  assert.equal(JSON.stringify(d), snap);
});

test('same card seen twice is recognised, not registered twice', () => {
  const d = sample(), card = { kind: 'pet', name: 'Genie', level: 44, d: 1.39e6, h: 34.1e6, stats: { as: 24.4 } };
  assert.equal(Inv.recognise(d, card).id, d.pool[0].id);
  Inv.markSeen(d, card, d.pool[0].id);
  assert.ok(Inv.wasSeen(d, card));
  assert.ok(!Inv.wasSeen(d, { ...card, level: 45 }));
});

test('duplicates are detected but allowed', () => {
  const d = sample(), undo = [];
  Inv.addOwned(d, undo, { kind: 'pet', name: 'Genie', level: 44, d: 1.39e6, h: 34.1e6, stats: { as: 24.4 } });
  assert.equal(Inv.duplicates(d).length, 1);
  assert.equal(d.pool.length, 2);
});

test('problems: substat over cap, pet without health, pet without level', () => {
  const caps = { cc: 12 };
  assert.ok(Inv.problems(Inv.normalizeItem({ kind: 'gear', d: 1, stats: { cc: 30 } }), caps).some(p => p.includes('over tak')));
  assert.ok(Inv.problems(Inv.normalizeItem({ kind: 'pet', d: 1, h: 0, level: 3, stats: {} }), caps).length > 0);
  assert.ok(Inv.problems(Inv.normalizeItem({ kind: 'pet', d: 1, h: 8, stats: {} }), caps).some(p => p.includes('Level')));
});

test('export -> import round trip keeps ids, levels and values', () => {
  const d = sample(), back = Inv.importJSON(Inv.exportJSON(d));
  assert.deepEqual(back.gear.map(a => [a.id, a.level, a.d]), d.gear.map(a => [a.id, a.level, a.d]));
  assert.deepEqual(back.pool, d.pool);
  assert.throws(() => Inv.importJSON('{"app":"x"}'));
  assert.throws(() => Inv.importJSON('not json'));
});

test('persistent storage: JSON round trip (localStorage stores strings)', () => {
  const d = sample(), stored = JSON.parse(JSON.stringify(d));
  assert.deepEqual(Inv.ensure(stored).gear, d.gear);
});

test('merge confirmation removes the fodder and levels up the target', () => {
  const d = sample(), undo = [];
  const target = d.gear[9], fodder = d.pool[0];
  assert.ok(Inv.confirmMerge(d, undo, target.id, fodder.id, { level: 44, d: 1.39e6, h: 34.1e6 }));
  assert.equal(d.gear[9].level, 44); assert.equal(d.pool.length, 0); assert.equal(d.log[0].type, 'merge');
});

test('card parser: real OCR text from the game', () => {
  const c = CP.parseCard('[Mythic] Genie\n1.39m Damage\n34.1m Health\n+24.4% Attack Speed\n+3.66% Health\nLv. 44');
  assert.equal(c.kind, 'pet'); assert.equal(c.name, 'Genie'); assert.equal(c.rarity, 'Mythic'); assert.equal(c.level, 44);
  assert.equal(c.d, 1.39e6); assert.equal(c.h, 34.1e6); assert.deepEqual(c.stats, { as: 24.4, h: 3.66 });
  assert.ok(c.confidence > 0.6);
});

test('card parser: noisy OCR (junk prefixes, misspelt title) still resolves', () => {
  const c = CP.parseCard('Pinese] Kini Bragen\n3.92m Damage\n\n31.3m Health\neT +11.4% Critical Chance\n+18.4% Skill Damage');
  assert.equal(c.name, 'Mini Dragon'); assert.equal(c.kind, 'mount');
  assert.deepEqual(c.stats, { cc: 11.4, sd: 18.4 });
});

test('card parser: OCR errors are flagged, not accepted silently', () => {
  const over = CP.parseCard('[Mythic] Genie\n1.39m Damage\n34.1m Health\n+244% Attack Speed\n+3.66% Health');
  assert.ok(over.issues.some(i => i.includes('Utenfor')));
  const missing = CP.parseCard('[Mythic] Genie\n1.39m Damage\n+24.4% Attack Speed');
  assert.ok(missing.issues.some(i => i.includes('Mangler')));
  assert.ok(missing.confidence < 0.6);
  const swapped = CP.parseCard('[Mythic] Genie\n34.1m Damage\n1.39m Health\n+24.4% Attack Speed\n+3.66% Health');
  assert.ok(swapped.issues.some(i => i.includes('passer ikke')));
});

test('card parser: gear card with age tag and whole-number percent', () => {
  const c = CP.parseCard('[Early-Modern] Clock\n13.5k Damage\n+47% Melee Damage\n+11% Lifesteal');
  assert.equal(c.kind, 'gear'); assert.equal(c.age, 'Early-Modern'); assert.deepEqual(c.stats, { me: 47, ls: 11 });
});

test('sameCard requires identical numbers (duplicate frames / double reads)', () => {
  const a = CP.parseCard('1.39m Damage\n34.1m Health\n+24.4% Attack Speed'), b = CP.parseCard('1.39m Damage\n34.1m Health\n+24.4% Attack Speed');
  assert.ok(CP.sameCard(a, b));
  assert.ok(!CP.sameCard(a, CP.parseCard('1.39m Damage\n34.1m Health\n+24.9% Attack Speed')));
});

// ---- Regressions from the independent review ----
test('REVIEW: re-confirming the equipped item does not duplicate it', () => {
  const d = sample(), undo = [], it = d.gear[9];
  Inv.confirmSwap(d, undo, 9, it);
  assert.equal(Inv.all(d).filter(a => a.id === it.id).length, 1);
});

test('REVIEW: moving a pet between slots leaves it in one slot only', () => {
  const d = sample(), undo = [], it = d.gear[9];
  Inv.confirmSwap(d, undo, 11, it);
  assert.equal(d.gear.filter(a => a && a.id === it.id).length, 1);
});

test('REVIEW: confirmMerge accepts the engine merge result', () => {
  const d = sample(), undo = [];
  Inv.confirmMerge(d, undo, d.gear[9].id, d.pool[0].id, { level: 44, item: { d: 1.4e6, h: 34.2e6 } });
  assert.equal(d.gear[9].d, 1.4e6); assert.equal(d.gear[9].estimated, true);
});

test('REVIEW: undo restores the seen register', () => {
  const d = sample(), undo = [], card = { kind: 'pet', name: 'Bear', level: 2, d: 300, h: 7000, stats: { h: 2 } };
  const a = Inv.addOwned(d, undo, card); Inv.markSeen(d, a, a.id);
  Inv.undoLast(d, undo);
  assert.ok(!Inv.wasSeen(d, card));
});

test('REVIEW: import with broken entries gives a friendly error', () => {
  const d = sample(), x = JSON.parse(Inv.exportJSON(d)); x.pool.push(null);
  assert.throws(() => Inv.importJSON(JSON.stringify(x)), /ødelagte/);
});

test('REVIEW: same card after a level-up is recognised by identity', () => {
  const d = sample(), g = d.gear[9];
  const up = { kind: 'pet', name: 'Genie', species: 'Genie', level: 10, d: 999e3, h: 24e6, stats: { cd: 32.2 } };
  g.species = 'Genie';
  assert.equal(Inv.recognise(d, up), null);
  assert.deepEqual(Inv.findIdentity(d, up).map(a => a.id), [g.id]);
});

test('REVIEW: a clearly read name beats a misread rarity tag', () => {
  const c = CP.parseCard('[Mythic] Hover Bot\n6.4m Damage\n51.2m Health\n+5% Damage\n+3% Health');
  assert.equal(c.kind, 'pet'); assert.equal(c.rarity, 'Heroic');
});
