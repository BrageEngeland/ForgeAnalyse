// Parse OCR text from a Forge Master detail card into a structured item with a
// confidence per field. Pure text in, object out, so it can be tested without a browser.
//
// Card layout (English client):
//   [Mythic] Genie            <- rarity (pets/mounts) or age (gear) and name
//   1.39m Damage              <- one or two base values
//   34.1m Health
//   +24.4% Attack Speed       <- one or two substats
//   +3.66% Health
//   Lv. 44                    <- under the icon
(function (root) {
  'use strict';
  const G = root.GameData || (typeof require !== 'undefined' ? require('./gamedata.js') : null);
  const UNIT = { '': 1, k: 1e3, m: 1e6, b: 1e9, t: 1e12 };
  const AGES = ['Primitive', 'Medieval', 'Early-Modern', 'Modern', 'Space', 'Interstellar', 'Multiverse', 'Quantum', 'Underworld', 'Divine', 'Eternal'];
  const norm = s => String(s || '').toLowerCase().replace(/[^a-z]/g, '');
  function lev(a, b) {
    const m = a.length, n = b.length, d = Array.from({ length: m + 1 }, (_, i) => [i]);
    for (let j = 1; j <= n; j++) d[0][j] = j;
    for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[m][n];
  }
  // Best fuzzy match; returns {value, score 0..1}.
  function closest(word, list) {
    const w = norm(word);
    if (!w) return null;
    let best = null;
    for (const v of list) {
      const n = norm(v), dist = lev(w, n), score = 1 - dist / Math.max(n.length, w.length);
      if (!best || score > best.score) best = { value: v, score };
    }
    return best && best.score >= 0.6 ? best : null;
  }
  const STAT_NAMES = Object.entries(G.STAT_LABELS).map(([k, l]) => ({ k, n: norm(l) }));
  function statKey(text) {
    let t = norm(text).replace('critdamage', 'criticaldamage').replace('critchance', 'criticalchance').replace('healthregeneration', 'healthregen');
    const exact = STAT_NAMES.find(s => s.n === t);
    if (exact) return { k: exact.k, score: 1 };
    const c = closest(t, STAT_NAMES.map(s => s.n));
    return c ? { k: STAT_NAMES.find(s => s.n === c.value).k, score: c.score } : null;
  }
  const fixDigits = s => s.replace(/[Oo](?=[\d.,])|(?<=[\d.,])[Oo]/g, '0').replace(/(?<=\d)[lI|]|[lI|](?=\d)/g, '1').replace(/,/g, '.');

  function parseCard(text) {
    const lines = String(text || '').split(/\n+/).map(l => l.trim()).filter(Boolean);
    const out = { name: null, rarity: null, age: null, kind: null, level: null, d: 0, h: 0, stats: {}, equipped: false, conf: {}, issues: [] };
    for (const raw of lines) {
      const line = fixDigits(raw);
      if (/equipped/i.test(raw) && !/\]/.test(raw)) out.equipped = true;
      const title = raw.match(/^(?:.*?[[(|{])?\s*([A-Za-z-]{3,})\s*[\])|}]\s*([A-Za-z].+)$/);
      if (title && !out.name) {
        const tag = title[1], name = title[2].replace(/[^A-Za-z' -]/g, '').trim();
        const r = closest(tag, G.RARITIES), a = closest(tag, AGES);
        if (r && (!a || r.score >= a.score)) { out.rarity = r.value; out.conf.rarity = r.score; }
        else if (a) { out.age = a.value; out.conf.age = a.score; out.kind = 'gear'; }
        out.name = name; out.conf.name = 0.6;
        continue;
      }
      const lv = line.match(/\bL[vV]\s*[.,:]?\s*(\d{1,3})\b/);
      if (lv && !out.level) { const n = +lv[1]; if (n >= 1 && n <= 150) { out.level = n; out.conf.level = 0.9; } }
      const base = line.match(/([0-9]+(?:\.[0-9]+)?)\s*([kmbt]?)\s*(damage|health)\b/i);
      if (base && !/%/.test(line)) {
        const key = /health/i.test(base[3]) ? 'h' : 'd', v = +base[1] * UNIT[base[2].toLowerCase()];
        if (!out[key]) { out[key] = v; out.conf[key] = 0.95; }
        continue;
      }
      const sub = line.match(/([0-9]+(?:\.[0-9]+)?)\s*%\s*([A-Za-z][A-Za-z ]*)\s*$/); // tolerate junk before '+'
      if (sub) {
        const sk = statKey(sub[2]), v = +sub[1];
        if (!sk) { out.issues.push('Ukjent bonus: ' + raw); continue; }
        if (out.stats[sk.k]) { out.issues.push('Samme bonus to ganger: ' + raw); continue; }
        if (v > G.STAT_CAPS[sk.k] + 1e-9 || v < 1) { out.issues.push('Utenfor gyldig område: ' + raw); out.conf['s_' + sk.k] = 0.2; }
        out.stats[sk.k] = v; out.conf['s_' + sk.k] = Math.min(0.95, sk.score);
      }
    }
    // Name against the catalogs decides pet or mount.
    if (out.name && out.kind !== 'gear') {
      const pets = Object.keys(G.PETS), mounts = Object.keys(G.MOUNTS);
      const p = closest(out.name, pets), m = closest(out.name, mounts);
      let fitP = p && (!out.rarity || G.PETS[p.value].rarity === out.rarity) ? p.score : 0;
      let fitM = m && (!out.rarity || G.MOUNTS[m.value].rarity === out.rarity) ? m.score : 0;
      // A clearly read name wins over a misread rarity tag.
      if (p && p.score >= 0.9 && (!m || p.score > m.score)) { fitP = p.score; fitM = 0; }
      else if (m && m.score >= 0.9 && (!p || m.score > p.score)) { fitM = m.score; fitP = 0; }
      if (fitP || fitM) {
        const isPet = fitP >= fitM, hit = isPet ? p : m;
        out.kind = isPet ? 'pet' : 'mount'; out.name = hit.value; out.species = hit.value; out.conf.name = hit.score;
        const cr = (isPet ? G.PETS : G.MOUNTS)[hit.value].rarity; // the catalog decides the rarity
        if (out.rarity !== cr) { if (out.rarity) out.issues.push('Rarity lest som ' + out.rarity + ', men ' + hit.value + ' er ' + cr); out.rarity = cr; out.conf.rarity = 0.8; }
      }
    }
    if (!out.kind) out.kind = out.d > 0 && out.h > 0 ? 'pet' : out.d > 0 || out.h > 0 ? 'gear' : null;
    // Cross-check: Health/Damage ratio of a known species (tech mastery moves it only a few %).
    if (out.species && out.d > 0 && out.h > 0) {
      const ref = (out.kind === 'mount' ? G.MOUNTS : G.PETS)[out.species];
      const dev = Math.abs((out.h / out.d) / (ref.h1 / ref.d1) - 1);
      out.ratioDeviation = dev;
      if (dev > 0.08) { out.issues.push('Damage/Health passer ikke med ' + out.species + '. Sjekk tallene.'); out.conf.d = Math.min(out.conf.d, 0.4); out.conf.h = Math.min(out.conf.h, 0.4); }
    }
    const nStats = Object.keys(out.stats).length;
    if (!nStats) out.issues.push('Fant ingen bonuslinjer');
    if (out.kind === 'pet' || out.kind === 'mount') {
      if (!(out.d > 0 && out.h > 0)) out.issues.push('Mangler Damage eller Health');
      const want = out.rarity ? (G.RARITIES.indexOf(out.rarity) >= 3 ? 2 : 1) : null;
      if (want && nStats !== want) out.issues.push(out.rarity + ' skal ha ' + want + ' bonus' + (want > 1 ? 'er' : '') + ', fant ' + nStats);
      if (!out.level) out.issues.push('Level ikke lest');
    }
    const vals = Object.values(out.conf);
    out.confidence = vals.length ? Math.max(0, Math.min(...vals) - 0.15 * out.issues.length) : 0;
    return out;
  }

  // Two independent reads must agree on every number before we trust a card.
  function sameCard(a, b) {
    if (!a || !b) return false;
    const close = (x, y) => Math.abs(x - y) <= 1e-9 * Math.max(1, Math.abs(x));
    const ka = Object.keys(a.stats).sort(), kb = Object.keys(b.stats).sort();
    return close(a.d, b.d) && close(a.h, b.h) && ka.join() === kb.join() && ka.every(k => close(a.stats[k], b.stats[k])) && (a.level || null) === (b.level || null);
  }

  const CardParse = { parseCard, sameCard, closest, statKey, AGES };
  root.CardParse = CardParse;
  if (typeof module !== 'undefined' && module.exports) module.exports = CardParse;
})(typeof window !== 'undefined' ? window : globalThis);
