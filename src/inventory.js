// Inventory: the authoritative record of what the player owns and wears.
// Pure functions on a plain `data` object so the UI, the tests and storage share them.
//
// data.gear  : 12 equipped items (0-7 gear, 8 mount, 9-11 pets)   -> actual, equipped
// data.pool  : owned, not equipped pets and mounts                  -> actual, unequipped
// data.pending: last recommendation (never changes gear/pool)       -> recommended
// data.log   : confirmed changes, newest first                      -> confirmed history
// Hypothetical upgrades live only inside the engine (copies, flagged `hypothetical`).
(function (root) {
  'use strict';
  const SCHEMA = 4, LOG_MAX = 300, UNDO_MAX = 25, SEEN_MAX = 600;
  const SLOT_NAMES = ['Hode', 'Rustning', 'Hansker', 'Hals', 'Ring', 'Våpen', 'Støvler', 'Belte', 'Mount', 'Pet 1', 'Pet 2', 'Pet 3'];
  let counter = 0;
  const uid = () => 'it_' + Date.now().toString(36) + '_' + (counter++).toString(36) + Math.random().toString(36).slice(2, 6);
  const clone = x => JSON.parse(JSON.stringify(x));
  const round = v => Math.round(+v * 1000) / 1000;

  function kindForSlot(i) { return i < 8 ? 'gear' : i === 8 ? 'mount' : 'pet'; }

  function normalizeItem(raw, kind) {
    const a = { ...raw };
    a.id = a.id || uid();
    a.kind = a.kind || kind || a.role || 'gear';
    if (a.kind !== 'gear') a.role = a.kind; // legacy field used by older code paths
    a.name = String(a.name || '').slice(0, 60);
    a.level = a.level >= 1 ? Math.min(100, Math.round(a.level)) : null;
    a.rarity = a.rarity || null;
    a.d = Math.max(0, +a.d || 0); a.h = Math.max(0, +a.h || 0);
    const st = {};
    for (const [k, v] of Object.entries(a.stats || {})) if (+v > 0) st[k] = +v;
    a.stats = st;
    return a;
  }

  // Same visible card: name, level and every number. Used to catch double registration.
  function signature(a) {
    if (!a) return '';
    const st = Object.entries(a.stats || {}).filter(([, v]) => v > 0).map(([k, v]) => [k, round(v)]).sort();
    return JSON.stringify([String(a.name || '').toLowerCase(), a.level || null, round(a.d), round(a.h), st]);
  }
  // Numbers only (older entries have no name/level).
  function statSignature(a) {
    if (!a) return '';
    return JSON.stringify([round(a.d), round(a.h), Object.entries(a.stats || {}).filter(([, v]) => v > 0).map(([k, v]) => [k, round(v)]).sort()]);
  }

  function ensure(data) {
    data.gear = (data.gear || []).map((a, i) => (a ? normalizeItem(a, kindForSlot(i)) : null));
    while (data.gear.length < 12) data.gear.push(null);
    data.pool = (data.pool || []).map(a => normalizeItem(a, a.role || a.kind || 'pet')).filter(a => a.kind !== 'gear');
    data.log = data.log || [];
    data.seen = data.seen || {};
    data.schema = SCHEMA;
    return data;
  }

  function all(data) { return data.gear.filter(Boolean).concat(data.pool); }
  function find(data, id) {
    const i = data.gear.findIndex(a => a && a.id === id);
    if (i >= 0) return { where: 'gear', index: i, item: data.gear[i] };
    const j = data.pool.findIndex(a => a.id === id);
    return j >= 0 ? { where: 'pool', index: j, item: data.pool[j] } : null;
  }

  // Groups of items that show the same card. Several real copies are allowed, so this only warns.
  function duplicates(data) {
    const groups = {};
    for (const a of all(data)) (groups[signature(a)] = groups[signature(a)] || []).push(a);
    return Object.values(groups).filter(g => g.length > 1);
  }
  // Values that cannot come from a real card.
  function problems(item, caps) {
    const out = [];
    if (!(item.d > 0 || item.h > 0)) out.push('Mangler Damage/Health');
    if (item.kind !== 'gear' && !(item.d > 0 && item.h > 0)) out.push('Pets og mounts har både Damage og Health');
    for (const [k, v] of Object.entries(item.stats)) if (caps && caps[k] && v > caps[k] + 1e-9) out.push(k + ' over tak (' + v + ' > ' + caps[k] + ')');
    if (item.kind !== 'gear' && !item.level) out.push('Level mangler');
    return out;
  }

  // ---- Changes: all go through here so they are logged and can be undone ----
  function snapshot(data) { return clone({ gear: data.gear, pool: data.pool, opt: data.opt, seen: data.seen }); }
  function commit(data, undo, type, text, extra) {
    undo.push(snapshot(data));
    if (undo.length > UNDO_MAX) undo.shift();
    return (mutate) => {
      mutate();
      data.log.unshift({ ts: new Date().toISOString(), type, text, ...(extra || {}) });
      if (data.log.length > LOG_MAX) data.log.length = LOG_MAX;
    };
  }
  function undoLast(data, undo) {
    const s = undo.pop();
    if (!s) return false;
    data.gear = s.gear; data.pool = s.pool; data.opt = s.opt; data.seen = s.seen || {};
    data.log.unshift({ ts: new Date().toISOString(), type: 'undo', text: 'Angret siste endring' });
    return true;
  }

  // Confirmed swap in the game. Pets/mounts that leave a slot go back to the collection;
  // gear that leaves is sold in the game, so it is dropped.
  function confirmSwap(data, undo, slot, item, opts = {}) {
    const old = data.gear[slot], neo = normalizeItem({ ...item, hypothetical: undefined }, kindForSlot(slot));
    if (old && old.id === neo.id) return old; // already equipped there
    commit(data, undo, 'swap', SLOT_NAMES[slot] + ': ' + (old?.name || 'tom') + ' → ' + (neo.name || 'nytt kort'), { slot, from: old?.id, to: neo.id })(() => {
      const j = data.pool.findIndex(a => a.id === neo.id);
      if (j >= 0) data.pool.splice(j, 1);
      data.gear.forEach((a, i) => { if (a && a.id === neo.id && i !== slot) data.gear[i] = null; }); // moved from another slot
      if (old && slot >= 8 && opts.keepOld !== false) data.pool.push(old);
      data.gear[slot] = neo;
      if (opts.totals) Object.assign(data.opt, opts.totals);
    });
    return neo;
  }
  function addOwned(data, undo, item) {
    const a = normalizeItem(item, item.kind || item.role || 'pet');
    commit(data, undo, 'add', 'La til ' + (a.name || a.kind) + (a.level ? ' Lv ' + a.level : ''), { id: a.id })(() => data.pool.push(a));
    return a;
  }
  function removeOwned(data, undo, id, why = 'Fjernet') {
    const j = data.pool.findIndex(a => a.id === id);
    if (j < 0) return false;
    const a = data.pool[j];
    commit(data, undo, 'remove', why + ' ' + (a.name || a.kind) + (a.level ? ' Lv ' + a.level : ''), { id })(() => data.pool.splice(j, 1));
    return true;
  }
  function updateItem(data, undo, id, patch, why = 'Endret') {
    const f = find(data, id);
    if (!f) return false;
    const next = normalizeItem({ ...f.item, ...patch, id }, f.item.kind);
    commit(data, undo, 'edit', why + ' ' + (next.name || next.kind), { id })(() => { (f.where === 'gear' ? data.gear : data.pool)[f.index] = next; });
    return next;
  }
  // Confirmed merge in the game: fodder disappears, target gets the new level and values.
  function confirmMerge(data, undo, targetId, fodderId, result) {
    const t = find(data, targetId), f = find(data, fodderId);
    if (!t || !f || f.where !== 'pool') return false;
    commit(data, undo, 'merge', 'Slo ' + (f.item.name || 'kort') + ' Lv ' + f.item.level + ' inn i ' + (t.item.name || 'kort') + ' → Lv ' + result.level, { targetId, fodderId })(() => {
      const v = result.item || result, next = { ...t.item, level: result.level, d: v.d, h: v.h, estimated: true };
      (t.where === 'gear' ? data.gear : data.pool)[t.index] = next;
      data.pool.splice(data.pool.findIndex(a => a.id === fodderId), 1);
    });
    return true;
  }

  // ---- Observations from the screen: one card is registered once ----------
  function observationKey(item) { return signature(item); }
  // Is this card already known? Returns the stored item if so.
  function recognise(data, item) {
    const sig = signature(item);
    return all(data).find(a => signature(a) === sig) || (item.name ? null : all(data).find(a => statSignature(a) === statSignature(item))) || null;
  }
  // Same physical card after a level-up: same kind and species/name and identical substats.
  function sameIdentity(a, b) {
    if (!a || !b || a.kind !== b.kind || a.kind === 'gear') return false;
    const na = String(a.species || a.name || '').toLowerCase(), nb = String(b.species || b.name || '').toLowerCase();
    if (!na || na !== nb) return false;
    const sa = Object.entries(a.stats || {}).filter(([, v]) => v > 0).map(([k, v]) => [k, round(v)]).sort(), sb = Object.entries(b.stats || {}).filter(([, v]) => v > 0).map(([k, v]) => [k, round(v)]).sort();
    return sa.length > 0 && JSON.stringify(sa) === JSON.stringify(sb);
  }
  function findIdentity(data, item) { return all(data).filter(a => sameIdentity(a, item)); }
  function markSeen(data, item, itemId) {
    data.seen[observationKey(item)] = { ts: Date.now(), id: itemId || null };
    const keys = Object.keys(data.seen);
    if (keys.length > SEEN_MAX) keys.sort((a, b) => data.seen[a].ts - data.seen[b].ts).slice(0, keys.length - SEEN_MAX).forEach(k => delete data.seen[k]);
  }
  function wasSeen(data, item) { return !!data.seen[observationKey(item)]; }

  // ---- Export / import ----------------------------------------------------
  function exportJSON(data) {
    return JSON.stringify({ app: 'ForgeAnalyse', schema: SCHEMA, exported: new Date().toISOString(), gear: data.gear, pool: data.pool, opt: data.opt, log: data.log.slice(0, 100) }, null, 1);
  }
  function importJSON(text) {
    let x;
    try { x = JSON.parse(text); } catch { throw new Error('Filen er ikke gyldig JSON.'); }
    if (!x || x.app !== 'ForgeAnalyse' || !Array.isArray(x.gear) || x.gear.length !== 12 || !Array.isArray(x.pool)) throw new Error('Filen er ikke en ForgeAnalyse-eksport.');
    if (x.pool.some(a => !a || typeof a !== 'object') || x.gear.slice(0, 8).some(a => !a || typeof a !== 'object')) throw new Error('Eksporten har tomme eller ødelagte kort.');
    if (!(x.opt && x.opt.dmg > 0 && x.opt.hp > 0)) throw new Error('Eksporten mangler totaler for Damage og Health.');
    return ensure({ gear: x.gear, pool: x.pool, opt: x.opt, log: x.log || [] });
  }

  const Inventory = { SCHEMA, SLOT_NAMES, uid, kindForSlot, normalizeItem, signature, statSignature, ensure, all, find, duplicates, problems, snapshot, undoLast, confirmSwap, addOwned, removeOwned, updateItem, confirmMerge, recognise, sameIdentity, findIdentity, markSeen, wasSeen, observationKey, exportJSON, importJSON };
  root.Inventory = Inventory;
  if (typeof module !== 'undefined' && module.exports) module.exports = Inventory;
})(typeof window !== 'undefined' ? window : globalThis);
