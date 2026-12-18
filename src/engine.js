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
    custom: { label: 'Egne vekter', pve: null, pvp: null },
    meta: { label: 'Meta (topspillere)', pve: 0.60, pvp: 0.55 }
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
  // Fairy bonus (o.fairy = the fairy you have on, {name, level}; G.FAIRIES has the formulas). Tira: Damage % per 10 %
  // Health, so it is worked out from the build being evaluated. Lora: damage on every 5th attack.
  function fairyBonus(f, s) {
    const F = (G.FAIRIES || {})[f && f.name], out = { d: 0, fifth: 0 };
    if (!F) return out;
    const e = F.effect, lv = Math.max(1, Math.min(F.maxLevel || 20, +f.level || 1)), per = e.base + e.perLevel * (lv - 1);
    let v = e.source ? Math.floor(((s && s[e.source]) || 0) / e.step + 1e-9) * per : per;
    if (e.cap != null) v = Math.min(v, e.cap);
    if (e.stat in out) out[e.stat] = v;
    return out;
  }
  function anchor(eq, o) {
    const s = stats(eq); s.d += fairyBonus(o.fairy, s).d;
    return { d: o.dmg / (1 + s.d / 100) / (1 + s[o.kind] / 100) - sum(eq, 'd'), h: o.hp / (1 + s.h / 100) - sum(eq, 'h') };
  }

  function evaluate(eq, o, base, kind = o.kind, skills = o.skills || []) {
    const s = stats(eq), fNow = fairyBonus(o.fairy, s), fEval = o.fairyTest !== undefined ? fairyBonus(o.fairyTest, s) : fNow;
    s.d += fEval.d;
    const fifth = (o.fifth ?? 60) - fairyBonus(o.fairy, null).fifth + fEval.fifth; // the 5th-attack total from the game already has the fairy you wear
    const d = Math.max(1, base.d + sum(eq, 'd')) * (1 + s.d / 100) * (1 + s[kind] / 100);
    const h = Math.max(1, base.h + sum(eq, 'h')) * (1 + s.h / 100);
    const cc = chance(s.cc), dc = chance(s.dc), iv = interval(s.as), crit = 1 + cc * (s.cd + (o.extra ?? 20)) / 100;
    const rate = crit * (1 + dc) * (1 + fifth / 500) / iv;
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
  // With o.meta = { target: {stat: %}, mix: 0..1 } the swap is also valued as if the build already had the meta
  // substat totals (what is missing up to the target is added to both sides). total then mixes the two:
  // (1 - mix) x the gain now + mix x the gain in the meta build. r.now and r.meta keep both numbers.
  function compareSwap(eq, slot, item, o, kind = o.kind, base = anchor(eq, o)) {
    const next = eq.slice(); next[slot] = item;
    return mixedDelta(eq, eq, next, o, base, kind);
  }
  const metaOn = o => !!(o.meta && o.meta.target);
  // Share of the meta build in the mix: default 0.75, clamped to 0..1, NaN -> default.
  function metaMix(o) { const mx = +(o.meta.mix ?? 0.75); return Math.min(1, Math.max(0, Number.isFinite(mx) ? mx : 0.75)); }
  // Stats missing from ref up to the meta target. o.meta.gap (optional) fixes it, e.g. to compare teams on different gear.
  function metaGap(ref, o) {
    if (o.meta.gap && typeof o.meta.gap === 'object') return o.meta.gap;
    const s = stats(ref), gap = {};
    for (const k of KEYS) { const t = +o.meta.target[k] || 0; if (t > s[k]) gap[k] = t - s[k]; }
    return gap;
  }
  // Build a -> build b. With o.meta the meta-build delta (gap item from ref) is mixed into total like compareSwap.
  function mixedDelta(ref, a, b, o, base, kind = o.kind) {
    const r = delta(evaluate(a, o, base), evaluate(b, o, base, kind));
    if (!metaOn(o)) return r;
    // the virtual item goes at a fixed index past the pet slots, the same on both sides
    const v = { stats: metaGap(ref, o) }, at = Math.max(12, a.length, b.length), add = x => { const y = x.slice(); y[at] = v; return y; };
    const m = delta(evaluate(add(a), o, base), evaluate(add(b), o, base, kind)), mix = metaMix(o);
    return { ...r, now: r.total, meta: m.total, total: (1 - mix) * r.total + mix * m.total };
  }
  // Ranking function for whole builds. value(g) -> {rank, sc, ms}: sc = real evaluation, ms = meta-build evaluation.
  // Without o.meta: rank = sc.score (raw score, exactly as before) and ms = null.
  // With o.meta: rank = (1-mix)*score(g)/score(ref) + mix*scoreMeta(g)/scoreMeta(ref), where the gap item is computed
  // once from ref (the equipped build), so every candidate is compared on the same footing. rank(ref) = 1.
  function metaValue(ref, o, base = anchor(ref, o), kind = o.kind) {
    if (!metaOn(o)) return (g, k = kind) => { const sc = evaluate(g, o, base, k); return { rank: sc.score, sc, ms: null }; };
    const v = { stats: metaGap(ref, o) }, at = Math.max(12, ref.length), mix = metaMix(o);
    const add = x => { const y = x.slice(); y[at] = v; return y; };
    const s0 = evaluate(ref, o, base, kind).score, m0 = evaluate(add(ref), o, base, kind).score;
    const value = (g, k = kind) => {
      const sc = evaluate(g, o, base, k), ms = evaluate(add(g), o, base, k);
      return { rank: (1 - mix) * sc.score / s0 + mix * ms.score / m0, sc, ms };
    };
    value.ref = { score: s0, meta: m0, mix };
    return value;
  }
  // Score change from wearing fairy `name` at `level` instead of the current one (o.fairy). With o.meta the
  // meta-build value is mixed in like for gear.
  function fairyGain(eq, o, name, level, base = anchor(eq, o)) {
    const test = { ...o, fairyTest: name ? { name, level } : null }, bonus = fairyBonus({ name, level }, stats(eq));
    const r = delta(evaluate(eq, o, base), evaluate(eq, test, base)), out = { ...r, bonus: bonus.d || bonus.fifth };
    if (!metaOn(o)) return out;
    const v = { stats: metaGap(eq, o) }, y = eq.slice(); y[Math.max(12, eq.length)] = v;
    const m = delta(evaluate(y, o, base), evaluate(y, test, base)), mix = metaMix(o);
    return { ...out, now: r.total, meta: m.total, total: (1 - mix) * r.total + mix * m.total };
  }
  // Which equipped companion to level first. Pets and mounts level only with XP from merging (pets/eggs into pets,
  // mounts into mounts), so each gets its own list: score gain per XP. steps = how many level-ups to hand out; each goes to the
  // companion with the best gain per cost at that moment (greedy). With o.meta the gains are meta-mixed (mixedDelta).
  const TIE = 0.03;
  function upgradePlan(eq, o, { steps = 10, cost } = {}, base = anchor(eq, o)) {
    const costOf = cost || ((it, L) => companionKind(it) === 'pet' ? (G.PET_XP_BASE[it.rarity] ? petXpToNext(it.rarity, L) : 1)
      : (G.MOUNT_XP_BASE && G.MOUNT_XP_BASE[it.rarity] ? Math.round(G.MOUNT_XP_BASE[it.rarity] * Math.pow(G.MOUNT_XP_GROWTH(it.rarity), L)) : 1));
    const plan = { pet: [], mount: [] }, now = {};
    for (const kind of ['pet', 'mount']) {
      const slots = kind === 'pet' ? PET_SLOTS : [MOUNT_SLOT];
      let cur = eq.slice();
      const one = i => { const it = cur[i]; if (!it || !(it.level >= 1) || it.level >= (G.MAX_LEVEL || 100)) return null;
        const up = atLevel(it, it.level + 1), nx = cur.slice(); nx[i] = { ...up, hypothetical: false };
        const g = mixedDelta(eq, cur, nx, o, base).total, c = costOf(it, it.level);
        return { slot: i, item: it, from: it.level, gain: g, cost: c, perCost: g / c, next: nx }; };
      // keep: how much the team loses without this companion. Breaks ties (same pet, same level gain the same per level):
      // level the one the team needs most first, since it is the last one you would replace.
      const keep = {};
      for (const i of slots) if (eq[i]) { const nx = eq.slice(); nx[i] = null; keep[i] = -mixedDelta(eq, eq, nx, o, base).total; }
      const better = (a, b) => { const m = Math.max(Math.abs(a.perCost), Math.abs(b.perCost));
        return m > 0 && Math.abs(a.perCost - b.perCost) / m < TIE ? (keep[b.slot] || 0) - (keep[a.slot] || 0) : b.perCost - a.perCost; };
      for (const i of slots) { const r = one(i); if (r) now[i] = { gain: r.gain, cost: r.cost, perCost: r.perCost, keep: keep[i] || 0 }; }
      const first = slots.map(one).filter(Boolean).sort(better)[0];
      if (first) plan.tie = plan.tie || {}, plan.tie[kind] = slots.map(one).filter(r => r && r.slot !== first.slot && Math.abs(r.perCost - first.perCost) / Math.max(1e-12, Math.abs(first.perCost)) < TIE).map(r => r.slot);
      for (let n = 0; n < steps; n++) {
        const best = slots.map(one).filter(Boolean).sort(better)[0];
        if (!best || !(best.gain > 0)) break;
        plan[kind].push({ slot: best.slot, name: best.item.name, from: best.from, to: best.from + 1, gain: best.gain, cost: best.cost });
        cur = best.next;
      }
    }
    // the levels each companion reaches after the plan, and the total gain of the plan
    const levels = {}; for (const k of ['pet', 'mount']) for (const s of plan[k]) levels[s.slot] = s.to;
    return { pet: plan.pet, mount: plan.mount, now, levels, tie: (plan.tie && plan.tie.pet) || [] };
  }
  // Meta target from the #1 player: the substat totals of the strongest player (highest Power) with the same weapon type.
  function metaTop(players, kind) {
    const best = players.filter(p => p.k === kind && p.p > 0).sort((a, b) => b.p - a.p)[0];
    if (!best) return { target: {}, players: [], power: [] };
    const target = {};
    for (const k of KEYS) { const v = +(best.st || {})[k] || 0; if (v > 0) target[k] = Math.round(v * 10) / 10; }
    // the site's Damage total includes Tira's bonus; take it out so the target is what gear, pets and mount give
    const fairy = best.f && best.f[0] ? { name: best.f[0], level: best.f[1] } : null, fb = fairyBonus(fairy, target);
    if (fb.d && target.d) { target.d = Math.round(Math.max(0, target.d - fb.d) * 10) / 10; if (!target.d) delete target.d; }
    return { target, players: [best.s], power: [best.p], fl: best.fl, fairy };
  }
  // Meta target: the median substat totals of the n top players closest to your Power with the same weapon type.
  function metaTarget(players, kind, power, n = 8) {
    const same = players.filter(p => p.k === kind && p.p > 0);
    power = Number.isFinite(+power) && +power > 0 ? +power : 1;
    const near = same.map(p => ({ p, dist: Math.abs(Math.log10(p.p) - Math.log10(Math.max(1, power))) })).sort((a, b) => a.dist - b.dist).slice(0, n).map(x => x.p);
    const target = {};
    for (const k of KEYS) {
      const v = near.map(p => +(p.st || {})[k] || 0).sort((a, b) => a - b);
      const med = v.length ? (v.length % 2 ? v[v.length >> 1] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2) : 0;
      if (med > 0) target[k] = Math.round(med * 10) / 10;
    }
    return { target, players: near.map(p => p.s), power: near.map(p => p.p) };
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
  // value is always the REAL score of the chosen team (so change(value, x) stays a real gain).
  // With o.meta the team is chosen by the mixed rank of metaValue(eq) instead of the raw score, and the result also
  // has rank, metaValue (score of the team in the meta build), now / meta (real and meta-build gain vs eq) and
  // gain = (1-mix)*now + mix*meta (same meaning as compareSwap's total).
  function optimizeTeam(eq, owned, o, base = anchor(eq, o), kind = o.kind, limit = 400000) {
    const pets = PET_SLOTS.map(i => eq[i]).filter(Boolean).concat(owned.filter(z => companionKind(z) === 'pet'));
    const mounts = [eq[MOUNT_SLOT], ...owned.filter(z => companionKind(z) === 'mount')].filter(Boolean);
    const nPets = Math.min(3, pets.length), meta = metaOn(o), value = metaValue(eq, o, base, kind);
    const best = { value: -1, count: 0, gear: null, score: null, truncated: false };
    let rank = -Infinity, ms = null;
    for (const mount of mounts.length ? mounts : [null]) for (const trio of combos(pets, nPets)) {
      if (best.count >= limit) { best.truncated = true; break; }
      const gear = [...eq.slice(0, 8), mount, ...trio, ...Array(3 - trio.length).fill(null)];
      best.count++;
      if (!meta) { const sc = evaluate(gear, o, base, kind); if (sc.score > best.value) { best.value = sc.score; best.gear = gear; best.score = sc; } continue; }
      const x = value(gear);
      if (x.rank > rank) { rank = x.rank; ms = x.ms; best.value = x.sc.score; best.gear = gear; best.score = x.sc; }
    }
    if (meta && best.gear) {
      const r = value.ref, mix = r.mix;
      Object.assign(best, { rank, metaValue: ms.score, now: change(best.value, r.score), meta: change(ms.score, r.meta), mix });
      best.gain = (1 - mix) * best.now + mix * best.meta;
    }
    return best;
  }
  // Gain from team a to team b (both from optimizeTeam on the same eq): real, or meta-mixed when both carry metaValue.
  function teamGain(b, a) {
    if (b.metaValue == null || a.metaValue == null) return { gain: change(b.value, a.value) };
    const now = change(b.value, a.value), meta = change(b.metaValue, a.metaValue);
    return { gain: (1 - b.mix) * now + b.mix * meta, now, meta };
  }

  // ---- Companion (pet / mount) recommendation -----------------------------
  // opts: {targetLevel, owned, pending}
  // Returns {verdict: 'BYTT'|'SELG'|'USIKKER'|'I BRUK', ...}. Never changes eq.
  // With o.meta every delta (now, potential at equal level, merges, team gain) is meta-mixed like compareSwap:
  // .total is the mixed gain, .now / .meta the two parts. The meta gap is always taken from eq.
  function analyzeCompanion(eq, cand, o, opts = {}) {
    const kind = companionKind(cand);
    const slots = kind === 'mount' ? [MOUNT_SLOT] : PET_SLOTS;
    const base = anchor(eq, o), cur = evaluate(eq, o, base), meta = metaOn(o);
    const out = { kind, candidate: cand, options: [], reasons: [], verdict: 'USIKKER', profile: (PROFILES[o.profile] || PROFILES.balanced).label, merges: [] };
    if (!kind) { out.reasons.push('Ukjent om kortet er pet eller mount.'); return out; }
    if (slots.some(i => eq[i] && cand.id && eq[i].id === cand.id)) { out.verdict = 'I BRUK'; return out; }
    for (const slot of slots) {
      const inc = eq[slot];
      const now = meta ? mixedDelta(eq, eq, Object.assign(eq.slice(), { [slot]: cand }), o, base) : delta(cur, evaluate(Object.assign(eq.slice(), { [slot]: cand }), o, base));
      let cmpLevel = null, potential = null;
      if (!inc) potential = now;
      else if (cand.level >= 1 && inc.level >= 1) {
        cmpLevel = opts.targetLevel || Math.max(cand.level, inc.level);
        const ia = atLevel(inc, cmpLevel), cb = atLevel(cand, cmpLevel);
        if (ia && cb) potential = mixedDelta(eq, Object.assign(eq.slice(), { [slot]: ia }), Object.assign(eq.slice(), { [slot]: cb }), o, base);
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
          merges.push({ slot: best.slot, into: cand, fodder: best.incumbent, ...m, delta: meta ? mixedDelta(eq, eq, next, o, base) : delta(cur, evaluate(next, o, base)) });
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
      out.team = { before, after, ...teamGain(after, before), uses: after.gear.includes(cand) };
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
      gain: best.gain ?? change(best.value, cur.score), team: best.gear.slice(8),
      removePets: PET_SLOTS.map(i => eq[i]).filter(a => a && !newPets.includes(a.id)),
      addPets: best.gear.slice(9).filter(a => a && !nowPets.includes(a.id)),
      mount: (best.gear[8] && eq[MOUNT_SLOT] && best.gear[8].id !== eq[MOUNT_SLOT].id) || (best.gear[8] && !eq[MOUNT_SLOT]) ? { from: eq[MOUNT_SLOT], to: best.gear[8] } : null
    };
    plan.changes = plan.addPets.length + (plan.mount ? 1 : 0);
    if (best.gain != null) { plan.now = best.now; plan.meta = best.meta; } // gain is then meta-mixed, now is the real gain
    return plan;
  }

  // Forge (gear) recommendation: same model, gear has no level normalisation.
  function analyzeGear(eq, slot, item, o, kind = o.kind) {
    const r = compareSwap(eq, slot, item, o, kind);
    return { verdict: r.total > 1e-6 ? 'BYTT' : 'SELG', slot, incumbent: eq[slot], candidate: item, now: r, profile: (PROFILES[o.profile] || PROFILES.balanced).label };
  }

  const Engine = { KEYS, PET_SLOTS, MOUNT_SLOT, PROFILES, weights, stats, interval, change, anchor, evaluate, delta, compareSwap, mixedDelta, metaValue, metaGap, teamGain, fairyBonus, fairyGain, upgradePlan, atLevel, companionKind, shownRange, inferLevel, petXpToNext, petXpValue, levelAfterXp, mergePets, optimizeTeam, analyzeCompanion, analyzeGear, topRarities, planTeam, metaTarget, metaTop };
  root.ForgeEngine = Engine;
  if (typeof module !== 'undefined' && module.exports) module.exports = Engine;
})(typeof window !== 'undefined' ? window : globalThis);
