// ForgeAnalyse calculation engine. Pure functions, no DOM, no storage.
// Shared by the forge, pet, mount, egg and tech tree views and by the tests.
//
// Equipped layout (12 entries): 0-7 gear (Hode, Rustning, Hansker, Hals, Ring,
// Våpen, Støvler, Belte), 8 mount, 9-11 pets. Items: {d, h, stats:{key:%}} plus
// optional {id, kind, name, species, rarity, level}.
(function (root) {
  'use strict';
  const G = root.GameData || (typeof require !== 'undefined' ? require('./gamedata.js') : null);
  const KEYS = Object.keys(G.STAT_LABELS);
  const PET_SLOTS = [9, 10, 11], MOUNT_SLOT = 8;

  // Attack weight in the score per profile: score = DPS^a * sustain^(1-a).
  const PROFILES = {
    balanced: { label: 'Balansert', pve: 0.60, pvp: 0.55 },
    dps: { label: 'Maks DPS', pve: 1, pvp: 1 },
    survival: { label: 'Maks overlevelse', pve: 0, pvp: 0 },
    custom: { label: 'Egne vekter', pve: null, pvp: null }
  };
  function weights(o) {
    const p = PROFILES[o.profile] || PROFILES.balanced;
    if (p.pve === null) { const a = Math.min(1, Math.max(0, (o.customAttack ?? 60) / 100)); return { pve: a, pvp: a }; }
    return p;
  }

  function stats(items) {
    const r = Object.fromEntries(KEYS.map(k => [k, 0]));
    for (const a of items) if (a) for (const [k, v] of Object.entries(a.stats || {})) if (k in r) r[k] += +v || 0;
    return r;
  }
  const sum = (items, k) => items.reduce((t, a) => t + ((a && +a[k]) || 0), 0);
  // Attack interval in seconds: 0.1 s ticks, floor(15/(1+AS))+2 tenths. Matches every breakpoint the wiki lists.
  function interval(as) { return (Math.floor(15 / (1 + as / 100) + 1e-8) + 2) / 10; }
  const chance = v => Math.min(1, Math.max(0, v / 100));
  const change = (b, a) => (a ? b / a - 1 : b ? Infinity : 0);

  // Base values that are not on the equipped cards (hero, skills, other bonuses).
  // Derived from the totals shown in the game so nothing is counted twice.
  function anchor(eq, o) {
    const s = stats(eq);
    return { d: o.dmg / (1 + s.d / 100) / (1 + s[o.kind] / 100) - sum(eq, 'd'), h: o.hp / (1 + s.h / 100) - sum(eq, 'h') };
  }

  function evaluate(eq, o, base, kind = o.kind, skills = o.skills || []) {
    const s = stats(eq);
    const d = Math.max(1, base.d + sum(eq, 'd')) * (1 + s.d / 100) * (1 + s[kind] / 100);
    const h = Math.max(1, base.h + sum(eq, 'h')) * (1 + s.h / 100);
    const cc = chance(s.cc), dc = chance(s.dc), iv = interval(s.as), crit = 1 + cc * (s.cd + (o.extra ?? 20)) / 100;
    const rate = crit * (1 + dc) * (1 + (o.fifth ?? 60) / 500) / iv;
    const ss = 1 + s.sd / 100, sd = ss * (1 + s.d / 100) * 1e6, sh = ss * (1 + s.h / 100) * 1e6;
    const pets = PET_SLOTS.filter(i => eq[i]).length, mount = eq[MOUNT_SLOT] ? 1 : 0;
    const arenaHp = 1 + 0.5 * pets + 0.5 * (o.skillCount ?? 3) + 2 * mount;
    const w = weights(o);
    function fight(arena) {
      const t = arena ? (o.tp ?? 12) : (o.te ?? 15), block = arena ? 1 - (o.enemy ?? 5) / 100 : 1;
      let buff = 0, boost = 0, sk = 0;
      for (const k of skills) {
        const cycle = k.dur + k.cd * Math.max(.01, 1 - s.sc / 100);
        const cycles = Math.floor(t / cycle), left = t - cycles * cycle, casts = cycles + (left > 1e-8 ? 1 : 0);
        const active = (cycles * k.dur + Math.min(k.dur, left)) / t;
        if (k.dur && k.hits === 0) buff += sd * k.damage * active; else sk += sd * k.damage * (k.dur ? k.hits * active / k.dur : casts / t);
        boost += sh * k.life * (k.dur ? active : casts);
      }
      const weapon = (d + buff) * rate * (o.uptime ?? 80) / 100 * block;
      const ls = weapon * s.ls / 100, rg = Math.floor(t) * h * s.rg / 100 / t;
      const mit = Math.max(.01, 1 - s.bl / 100);
      const healing = ls + rg, health = (h * (arena ? arenaHp : 1) + boost) / mit;
      const sustain = health + healing * t * (o.usable ?? 55) / 100 / mit;
      const dps = weapon + sk, a = arena ? w.pvp : w.pve;
      const score = Math.pow(Math.max(1, dps), a) * Math.pow(Math.max(1, sustain), 1 - a);
      return { score, dps, weapon, sk, health, sustain, healing, ls, rg };
    }
    const e = fight(false), p = fight(true), pw = (o.weight ?? 50) / 100;
    return { s, d, h, e, p, interval: iv, score: Math.pow(e.score, 1 - pw) * Math.pow(p.score, pw) };
  }

  function delta(a, b) {
    return {
      a, b, pre: a.s, post: b.s,
      damage: change(b.d, a.d), health: change(b.h, a.h),
      dps: change(b.e.dps, a.e.dps), ehp: change(b.e.health, a.e.health), heal: change(b.e.healing, a.e.healing),
      pve: change(b.e.score, a.e.score), pvp: change(b.p.score, a.p.score), total: change(b.score, a.score)
    };
  }
  // Hypothetical swap. Never mutates eq.
  function compareSwap(eq, slot, item, o, kind = o.kind, base = anchor(eq, o)) {
    const next = eq.slice(); next[slot] = item;
    return delta(evaluate(eq, o, base), evaluate(next, o, base, kind));
  }

  // ---- Levels -------------------------------------------------------------
  function companionKind(item) {
    if (!item) return null;
    if (item.kind === 'pet' || item.kind === 'mount') return item.kind;
    if (item.role === 'pet' || item.role === 'mount') return item.role;
    return null;
  }
  // Damage/Health at another level. Substats unchanged. Returns null if the level is unknown.
  function atLevel(item, level) {
    const k = companionKind(item);
    if (!k || !(item.level >= 1) || !(level >= 1)) return null;
    const f = Math.pow(G.GROWTH[k], level - item.level);
    return { ...item, d: item.d * f, h: item.h * f, level, hypothetical: true };
  }
  // The game truncates to three significant digits (1.399m shows as "1.39m"; 41.04m as "41m").
  function shownRange(v) {
    if (!(v > 0)) return null;
    const step = Math.max(1, Math.pow(10, Math.floor(Math.log10(v) + 1e-9) - 2)); // values under 1000 are shown as whole numbers
    return [v, v + step];
  }
  // Level from the shown Damage/Health of a known species.
  // mastery: {d, h} in % from the Tech Tree (Pet/Mount Damage and Health Mastery).
  // Returns {level, candidates, range} or null when the numbers do not fit any level.
  function inferLevel(kind, species, d, h, mastery) {
    const cat = kind === 'mount' ? G.MOUNTS : G.PETS, ref = cat[species];
    if (!ref || !mastery) return null;
    const g = Math.log(G.GROWTH[kind]);
    const span = (v, v1, m) => { const r = shownRange(v); if (!r) return [1, G.MAX_LEVEL + 50]; const k = v1 * (1 + m / 100); return [1 + Math.log(r[0] / k) / g, 1 + Math.log(r[1] / k) / g]; };
    const a = span(d, ref.d1, mastery.d || 0), b = span(h, ref.h1, mastery.h || 0);
    const lo = Math.max(a[0], b[0]) - 1e-6, hi = Math.min(a[1], b[1]) + 1e-6;
    const candidates = [];
    for (let l = Math.max(1, Math.ceil(lo)); l <= Math.min(G.MAX_LEVEL, Math.floor(hi)); l++) candidates.push(l);
    if (!candidates.length) return null;
    return { level: candidates[0], candidates, range: [lo, hi] };
  }

  function petXpToNext(rarity, level) { return G.PET_XP_BASE[rarity] * Math.pow(G.PET_XP_GROWTH(rarity), level); }
  // All XP a pet gives when merged: its base XP plus everything spent on levels.
  function petXpValue(rarity, level) {
    let x = G.PET_XP_BASE[rarity];
    for (let l = 1; l < level; l++) x += petXpToNext(rarity, l);
    return x;
  }
  function levelAfterXp(rarity, level, xp) {
    let l = level;
    while (l < G.MAX_LEVEL && xp >= petXpToNext(rarity, l)) { xp -= petXpToNext(rarity, l); l++; }
    return { level: l, rest: xp, progress: l < G.MAX_LEVEL ? xp / petXpToNext(rarity, l) : 0 };
  }
  // Merge fodder into target (pets only). Requires rarity and level on both.
  function mergePets(target, fodder) {
    if (!target?.rarity || !fodder?.rarity || !(target.level >= 1) || !(fodder.level >= 1)) return null;
    if (!(target.rarity in G.PET_XP_BASE) || !(fodder.rarity in G.PET_XP_BASE)) return null;
    const xp = petXpValue(fodder.rarity, fodder.level), r = levelAfterXp(target.rarity, target.level, xp);
    return { xp, ...r, item: atLevel(target, r.level) };
  }

  // ---- Team optimisation --------------------------------------------------
  function* combos(list, n, start = 0, acc = []) {
    if (acc.length === n) { yield acc.slice(); return; }
    for (let i = start; i <= list.length - (n - acc.length); i++) { acc.push(list[i]); yield* combos(list, n, i + 1, acc); acc.pop(); }
  }
  // Best mount + 3 pets from equipped + owned. Items are compared by identity, so copies with
  // the same name stay separate.
  function optimizeTeam(eq, owned, o, base = anchor(eq, o), kind = o.kind, limit = 400000) {
    const pets = PET_SLOTS.map(i => eq[i]).filter(Boolean).concat(owned.filter(z => companionKind(z) === 'pet'));
    const mounts = [eq[MOUNT_SLOT], ...owned.filter(z => companionKind(z) === 'mount')].filter(Boolean);
    const nPets = Math.min(3, pets.length);
    const best = { value: -1, count: 0, gear: null, score: null, truncated: false };
    for (const mount of mounts.length ? mounts : [null]) for (const trio of combos(pets, nPets)) {
      if (best.count >= limit) { best.truncated = true; break; }
      const gear = [...eq.slice(0, 8), mount, ...trio, ...Array(3 - trio.length).fill(null)];
      const sc = evaluate(gear, o, base, kind);
      best.count++;
      if (sc.score > best.value) { best.value = sc.score; best.gear = gear; best.score = sc; }
    }
    return best;
  }

  // ---- Companion (pet / mount) recommendation -----------------------------
  // opts: {targetLevel, owned, pending}
  // Returns {verdict: 'BYTT'|'SELG'|'USIKKER'|'I BRUK', ...}. Never changes eq.
  function analyzeCompanion(eq, cand, o, opts = {}) {
    const kind = companionKind(cand);
    const slots = kind === 'mount' ? [MOUNT_SLOT] : PET_SLOTS;
    const base = anchor(eq, o), cur = evaluate(eq, o, base);
    const out = { kind, candidate: cand, options: [], reasons: [], verdict: 'USIKKER', profile: (PROFILES[o.profile] || PROFILES.balanced).label, merges: [] };
    if (!kind) { out.reasons.push('Ukjent om kortet er pet eller mount.'); return out; }
    if (slots.some(i => eq[i] && cand.id && eq[i].id === cand.id)) { out.verdict = 'I BRUK'; return out; }
    for (const slot of slots) {
      const inc = eq[slot];
      const now = delta(cur, evaluate(Object.assign(eq.slice(), { [slot]: cand }), o, base));
      let cmpLevel = null, potential = null;
      if (!inc) potential = now;
      else if (cand.level >= 1 && inc.level >= 1) {
        cmpLevel = opts.targetLevel || Math.max(cand.level, inc.level);
        const ia = atLevel(inc, cmpLevel), cb = atLevel(cand, cmpLevel);
        if (ia && cb) potential = delta(evaluate(Object.assign(eq.slice(), { [slot]: ia }), o, base), evaluate(Object.assign(eq.slice(), { [slot]: cb }), o, base));
      }
      out.options.push({ slot, incumbent: inc, now, potential, cmpLevel });
    }
    const known = out.options.filter(x => x.potential);
    const rank = x => (x.potential ? x.potential.total : -Infinity);
    out.options.sort((x, y) => rank(y) - rank(x) || y.now.total - x.now.total);
    const best = out.options[0];
    out.best = best;
    if (!known.length) {
      out.verdict = 'USIKKER';
      out.reasons.push('Level mangler for nytt eller aktivt kort. Legg inn level for å sammenligne likt.');
    } else if (known.length < out.options.length && best.potential.total <= 1e-6) {
      out.verdict = 'USIKKER';
      out.reasons.push('Et aktivt kort mangler level, så det kan ikke sammenlignes likt. Legg inn level under Inventar.');
    } else if (best.potential.total > 1e-6) {
      out.verdict = 'BYTT';
      out.replace = best.incumbent;
      out.reasons.push(best.cmpLevel ? 'Bedre ved samme level (' + best.cmpLevel + ').' : 'Fyller en tom plass.');
      if (best.now.total < 0) out.reasons.push('Akkurat nå svakere fordi levelen er lavere. Oppgrader eller slå inn det gamle kortet etter byttet.');
    } else {
      out.verdict = 'SELG';
      out.reasons.push('Ingen aktiv plass blir bedre ved samme level.');
    }
    if (best && Math.abs((best.potential || best.now).total) < 0.005 && out.verdict !== 'USIKKER') out.reasons.push('Liten forskjell (under 0,5 %). Avrunding kan snu rådet.');

    // Merge advice (pets): feed the weaker card into the better one.
    if (kind === 'pet') {
      const merges = [];
      if (out.verdict === 'SELG') for (const slot of slots) {
        const m = mergePets(eq[slot], cand);
        if (m && m.level > eq[slot].level) merges.push({ slot, into: eq[slot], fodder: cand, ...m, delta: compareSwap(eq, slot, m.item, o, o.kind, base) });
      } else if (out.verdict === 'BYTT' && best.incumbent) {
        const m = mergePets(cand, best.incumbent);
        if (m && m.level > cand.level) {
          const next = Object.assign(eq.slice(), { [best.slot]: m.item });
          merges.push({ slot: best.slot, into: cand, fodder: best.incumbent, ...m, delta: delta(cur, evaluate(next, o, base)) });
        }
      }
      merges.sort((x, y) => y.delta.total - x.delta.total);
      out.merges = merges.filter(m => m.delta.total > 1e-6);
      if (out.merges.length) out.merge = out.merges[0];
    }

    // Whole-team check with everything owned (current levels).
    if (opts.owned) {
      const owned = opts.owned.filter(z => z !== cand && !(cand.id && z.id === cand.id));
      const before = optimizeTeam(eq, owned, o, base), after = optimizeTeam(eq, owned.concat([cand]), o, base);
      out.team = { before, after, gain: change(after.value, before.value), uses: after.gear.includes(cand) };
    }
    return out;
  }


  // ---- Team plan for automatic equipping ----------------------------------
  // The two highest rarities present among owned cards of one kind (e.g. Mythic + Ultimate).
  function topRarities(items, kind, depth = 2) {
    const idx = items.filter(a => a && companionKind(a) === kind && a.rarity).map(a => G.RARITIES.indexOf(a.rarity)).filter(i => i >= 0);
    if (!idx.length) return [];
    const top = Math.max(...idx);
    return G.RARITIES.slice(Math.max(0, top - depth + 1), top + 1);
  }
  // Best pets and mount among the equipped cards plus owned cards of the top two rarities.
  // Returns the target team and the exact changes: which ids come off and which go on.
  function planTeam(eq, owned, o, opts = {}) {
    const all = eq.filter(Boolean).concat(owned);
    const petR = opts.petRarities || topRarities(all, 'pet'), mountR = opts.mountRarities || topRarities(all, 'mount');
    const pool = owned.filter(a => { const k = companionKind(a); return (k === 'pet' && petR.includes(a.rarity)) || (k === 'mount' && mountR.includes(a.rarity)); })
      .filter(a => a.level >= 1 && a.d > 0 && a.h > 0);
    const base = anchor(eq, o), cur = evaluate(eq, o, base), best = optimizeTeam(eq, pool, o, base);
    const ids = l => l.filter(Boolean).map(a => a.id);
    const nowPets = ids(PET_SLOTS.map(i => eq[i])), newPets = ids(best.gear.slice(9));
    const plan = {
      petRarities: petR, mountRarities: mountR, considered: pool.length, tested: best.count,
      gain: change(best.value, cur.score), team: best.gear.slice(8),
      removePets: PET_SLOTS.map(i => eq[i]).filter(a => a && !newPets.includes(a.id)),
      addPets: best.gear.slice(9).filter(a => a && !nowPets.includes(a.id)),
      mount: (best.gear[8] && eq[MOUNT_SLOT] && best.gear[8].id !== eq[MOUNT_SLOT].id) || (best.gear[8] && !eq[MOUNT_SLOT]) ? { from: eq[MOUNT_SLOT], to: best.gear[8] } : null
    };
    plan.changes = plan.addPets.length + (plan.mount ? 1 : 0);
    return plan;
  }

  // Forge (gear) recommendation: same model, gear has no level normalisation.
  function analyzeGear(eq, slot, item, o, kind = o.kind) {
    const r = compareSwap(eq, slot, item, o, kind);
    return { verdict: r.total > 1e-6 ? 'BYTT' : 'SELG', slot, incumbent: eq[slot], candidate: item, now: r, profile: (PROFILES[o.profile] || PROFILES.balanced).label };
  }

  const Engine = { KEYS, PET_SLOTS, MOUNT_SLOT, PROFILES, weights, stats, interval, change, anchor, evaluate, delta, compareSwap, atLevel, companionKind, shownRange, inferLevel, petXpToNext, petXpValue, levelAfterXp, mergePets, optimizeTeam, analyzeCompanion, analyzeGear, topRarities, planTeam };
  root.ForgeEngine = Engine;
  if (typeof module !== 'undefined' && module.exports) module.exports = Engine;
})(typeof window !== 'undefined' ? window : globalThis);
