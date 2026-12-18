// Game data for ForgeAnalyse. Pure data, no DOM.
// Every value carries its source in SOURCES/ASSUMPTIONS below. Values marked
// "verified" were checked against the user's own screenshots on 2026-12-17.
(function (root) {
  'use strict';
  const STAT_LABELS = {
    cc: 'Critical Chance', cd: 'Critical Damage', as: 'Attack Speed', dc: 'Double Chance',
    me: 'Melee Damage', ra: 'Ranged Damage', d: 'Damage', h: 'Health', ls: 'Lifesteal',
    bl: 'Block Chance', rg: 'Health Regen', sd: 'Skill Damage', sc: 'Skill Cooldown'
  };
  // Max roll per substat (forgemaster.pro/stats/substats.html).
  const STAT_CAPS = { cc: 12, cd: 80, as: 40, dc: 20, me: 50, ra: 15, d: 15, h: 15, ls: 20, bl: 5, rg: 4, sd: 30, sc: 7 };

  const RARITIES = ['Common', 'Rare', 'Epic', 'Legendary', 'Ultimate', 'Mythic', 'Heroic', 'Infinite', 'Eternal'];

  // Pets: Lv 1 Damage / Health before tech mastery (forgemaster.pro/pets/pets.html).
  const PET_TYPES = { Balanced: [1, 1], Damage: [1.5, 0.5], Health: [0.5, 1.5] };
  const PET_RARITY_BASE = { Common: 100, Rare: 500, Epic: 15000, Legendary: 150000, Ultimate: 750000, Mythic: 1600000, Heroic: 6400000, Infinite: 25600000, Eternal: 102400000 };
  const PET_LIST = [
    ['Chicken', 'Common', 'Balanced'], ['Dog', 'Common', 'Damage'], ['Cat', 'Common', 'Balanced'], ['Snail', 'Common', 'Health'], ['Mouse', 'Common', 'Balanced'], ['Turtle', 'Common', 'Health'],
    ['Hedgehog', 'Rare', 'Health'], ['Bear', 'Rare', 'Health'], ['Ostrich', 'Rare', 'Balanced'], ['Spider', 'Rare', 'Damage'], ['Scorpion', 'Rare', 'Damage'],
    ['Griffin', 'Epic', 'Health'], ['Saber Tooth', 'Epic', 'Damage'], ['Unicorn', 'Epic', 'Balanced'], ['Tiger', 'Epic', 'Damage'], ['Panda', 'Epic', 'Health'],
    ['Serpent', 'Legendary', 'Damage'], ['Cerberus', 'Legendary', 'Balanced'], ['Kitsune', 'Legendary', 'Damage'],
    ['Electry', 'Ultimate', 'Damage'], ['Treant', 'Ultimate', 'Health'], ['Enchanted Elk', 'Ultimate', 'Balanced'],
    ['Baby Dragon', 'Mythic', 'Balanced'], ['Genie', 'Mythic', 'Health'], ['Spectral Tiger', 'Mythic', 'Damage'],
    ['Hover Bot', 'Heroic', 'Balanced'], ['Crystal Golem', 'Heroic', 'Health'], ['White Lion Cub', 'Heroic', 'Damage'],
    ['Eclipse Mask', 'Infinite', 'Balanced'], ['Star Whale', 'Infinite', 'Health'], ['Ink Stag', 'Infinite', 'Damage'],
    ['Prism Crane', 'Eternal', 'Balanced'], ['Golden Wisp', 'Eternal', 'Health'], ['Cosmic Jellyfish', 'Eternal', 'Damage']
  ];
  const PETS = {};
  for (const [name, rarity, type] of PET_LIST) {
    const b = PET_RARITY_BASE[rarity], [fd, fh] = PET_TYPES[type];
    PETS[name] = { name, rarity, type, d1: b * fd, h1: b * 8 * fh };
  }

  // Mounts: Lv 1 Damage / Health before tech (forgemaster.pro/mounts/). Health = 8 x Damage.
  const MOUNT_RARITY_BASE = { Common: 300, Rare: 10000, Epic: 200000, Legendary: 1000000, Ultimate: 3500000, Mythic: 8000000, Heroic: 32000000, Infinite: 128000000, Eternal: 512000000 };
  const MOUNT_LIST = [
    ['Lily Pad', 'Common'], ['Lily Leaf', 'Common'], ['Brown Leaf', 'Common'],
    ['Brown Horse', 'Rare'], ['Dino', 'Rare'], ['Crab', 'Rare'], ['Turtle', 'Rare'],
    ['Pig', 'Epic'], ['Goat', 'Epic'], ['Bike', 'Legendary'], ['Giant Bee', 'Legendary'],
    ['Droid', 'Ultimate'], ['Mini Dragon', 'Ultimate'], ['Hover Disk', 'Mythic'], ['Hover Board', 'Mythic'],
    ['War Elephant', 'Heroic'], ['Iron Raptor', 'Heroic'], ['Celestial Throne', 'Infinite'], ['Skull Bear', 'Infinite'],
    ['Spectral Steed', 'Eternal'], ['Jade Serpent', 'Eternal']
  ];
  const MOUNTS = {};
  for (const [name, rarity] of MOUNT_LIST) MOUNTS[name] = { name, rarity, d1: MOUNT_RARITY_BASE[rarity], h1: MOUNT_RARITY_BASE[rarity] * 8 };

  // Per-level growth of Damage and Health.
  // Pets: x1.01 per level (derived from the site's Lv1/Lv100 tables, and verified:
  //   Genie Lv1 912k/22.2m and Lv44 1.39m/34.1m match 1.01^43 with 14 %/16 % mastery, truncated display).
  // Mounts: x1.006 per level (site Lv100/Lv1 = 1.808 = 1.006^99; verified on Mini Dragon Lv1 3.92m vs Lv46 5.13m).
  const GROWTH = { pet: 1.01, mount: 1.006 };
  const MAX_LEVEL = 100;

  // Pet XP (forgemaster.pro/pets/leveling.html): Lv L -> L+1 costs base * g^L,
  // g = 1.01 (Eternal 1.02). A merged pet gives all its XP (base + spent).
  const PET_XP_BASE = { Common: 100, Rare: 500, Epic: 7000, Legendary: 150000, Ultimate: 750000, Mythic: 1600000, Heroic: 4000000, Infinite: 10000000, Eternal: 25000000 };
  const PET_XP_GROWTH = r => (r === 'Eternal' ? 1.02 : 1.01);
  // Mount XP (merging other mounts; forgemaster.pro/mounts/leveling.html, checked against the Common and Eternal tables):
  // L -> L+1 costs round(base x growth^L).
  const MOUNT_XP_BASE = { Common: 100, Rare: 300, Epic: 900, Legendary: 2700, Ultimate: 8100, Mythic: 24300, Heroic: 72900, Infinite: 218700, Eternal: 656100 };
  const MOUNT_XP_GROWTH = r => (r === 'Eternal' ? 1.045 : 1.033);

  const SOURCES = [
    { topic: 'Substat-tak og additive bonuser', url: 'https://forgemaster.pro/stats/substats.html', status: 'verifisert mot profilpanelet i spillet (summene stemmer)' },
    { topic: 'Pet- og mount-XP', url: 'https://forgemaster.pro/pets/leveling.html', status: 'XP per level for pets og mounts, kontrollert mot tabellene 18.12.2026' },
    { topic: 'Fairies', url: 'https://forgemaster.pro/cosmetics/fairies.html', status: 'sesong til 28.12.2026, formel fra nettstedet (stemmer med toppbyggene)' },
    { topic: 'Meta (topspillere)', url: 'https://forgemaster.pro/live/top-builds.html', status: 'byggene til #1 på hver server, hentet 18.12.2026' },
    { topic: 'Våpen og melee/ranged', url: 'https://forgemaster.pro/equipment/weapons.html', status: 'liste hentet 17.12.2026' },
    { topic: 'Pet-grunnverdier og typer', url: 'https://forgemaster.pro/pets/pets.html', status: 'verifisert for Genie, Spectral Tiger og Enchanted Elk' },
    { topic: 'Pet-vekst 1,01 per nivå og XP', url: 'https://forgemaster.pro/pets/leveling.html', status: 'vekst verifisert (Genie Lv1/Lv44); XP er utledet, ikke verifisert' },
    { topic: 'Mount-grunnverdier og vekst', url: 'https://forgemaster.pro/mounts/', status: 'verifisert for Droid og Mini Dragon (Lv1/Lv46)' },
    { topic: 'Arena: HP-multiplikator og 60 s', url: 'https://forgemaster.pro/pvp/battles.html', status: 'kilde, ikke verifisert i spillet' },
    { topic: 'Angrepsintervall i 0,1 s-steg', url: 'https://forgemaster.pro/stats/substats.html', status: 'formelen gulv(15/(1+AS))+2 tideler treffer alle oppgitte brytpunkt' }
  ];
  const ASSUMPTIONS = [
    'Flate Damage/Health fra utstyr, pets og mount legges til grunnverdien før prosentbonusene (Damage % og Melee/Ranged Damage % multipliseres). Ikke bekreftet i spillet.',
    'Pet-substats endres ikke med level. Bekreftet for mounts av kilden, antatt for pets.',
    'Critical Damage har +20 % grunnbonus. Crit og Double Chance er uavhengige og har tak på 100 %.',
    'Ekstra skade hvert 5. angrep fordeles jevnt over tid.',
    'Poengsummen er et vektet geometrisk snitt av DPS og effektiv helse med nyttig heling. Vektene er valgt, ikke spillfakta.',
    'XP-kostnad per level er utledet fra tabeller (base x 1,01^L). Slå-sammen-råd bruker dette som estimat.'
  ];

  // Weapons by age and type (melee 'me' / ranged 'ra'), from forgemaster.pro/equipment/weapons.html (17.12.2026).
  const WEAPONS = {"Axe": ["Primitive", 'me'], "Blowgun": ["Primitive", 'ra'], "Branch": ["Primitive", 'me'], "Club": ["Primitive", 'me'], "Rock": ["Primitive", 'ra'], "Slinger": ["Primitive", 'ra'], "Bone": ["Primitive", 'me'], "Sword & Shield": ["Medieval", 'me'], "Spear & Shield": ["Medieval", 'me'], "Scythe": ["Medieval", 'me'], "War Hammer": ["Medieval", 'me'], "Bow": ["Medieval", 'ra'], "Katana": ["Medieval", 'me'], "Tomahawk": ["Medieval", 'ra'], "Crossbow": ["Early-Modern", 'ra'], "Musket": ["Early-Modern", 'ra'], "Executioner": ["Early-Modern", 'me'], "Dual Pistols": ["Early-Modern", 'ra'], "Pirate Sword": ["Early-Modern", 'me'], "Rapier": ["Early-Modern", 'me'], "AK": ["Modern", 'ra'], "Baton": ["Modern", 'me'], "Knuckle Dusters": ["Modern", 'me'], "M4": ["Modern", 'ra'], "Riot Shield": ["Modern", 'me'], "Sniper": ["Modern", 'ra'], "Uzi": ["Modern", 'ra'], "Wrench": ["Modern", 'me'], "Blaster": ["Space", 'ra'], "Robot Sword": ["Space", 'me'], "Saber": ["Space", 'me'], "Space Gun": ["Space", 'ra'], "Space Pistol": ["Space", 'ra'], "Double Saber": ["Interstellar", 'me'], "Ionic Blaster": ["Interstellar", 'ra'], "Isobaric Cutter": ["Interstellar", 'me'], "Light & Shield": ["Interstellar", 'me'], "Plasma Rifle": ["Interstellar", 'ra'], "Ray Gun": ["Interstellar", 'ra'], "Projected Cutlass": ["Multiverse", 'me'], "Spearsh": ["Multiverse", 'me'], "Trident": ["Multiverse", 'me'], "Virtual Bow": ["Multiverse", 'ra'], "Virtual Gun": ["Multiverse", 'ra'], "Virtual Sword": ["Multiverse", 'me'], "Black Bow": ["Quantum", 'ra'], "Black Gun": ["Quantum", 'ra'], "Black Hammer": ["Quantum", 'me'], "Black Spear": ["Quantum", 'me'], "Black Staff": ["Quantum", 'ra'], "Black Sword & Shield": ["Quantum", 'me'], "Infernal Trident": ["Underworld", 'ra'], "Abyssal Fork": ["Underworld", 'ra'], "Soulpiercer": ["Underworld", 'me'], "Doom Mace": ["Underworld", 'me'], "Shadow Scimitar": ["Underworld", 'me'], "Angelic Pitchfork": ["Divine", 'me'], "Dragon Dagger": ["Divine", 'me'], "Serpent Sword": ["Divine", 'me'], "Siren's Song": ["Divine", 'me'], "Staff": ["Divine", 'ra'], "Staff Of Wisdom": ["Divine", 'ra'], "Phoenix Blade": ["Heroic", 'me'], "Ember Axe": ["Heroic", 'me'], "Phoenix Bow": ["Heroic", 'ra'], "Ember Hammer": ["Heroic", 'me'], "Flamefang": ["Heroic", 'me'], "Torch of Rebirth": ["Heroic", 'ra'], "Astral Spear": ["Infinite", 'me'], "Starlight Sword": ["Infinite", 'me'], "Gravity Hammer": ["Infinite", 'me'], "Comet Bow": ["Infinite", 'ra'], "Orbit Scepter": ["Infinite", 'ra'], "Bloom Staff": ["Eternal", 'ra'], "Leafblade": ["Eternal", 'me'], "Sylvan Bow": ["Eternal", 'ra'], "Thorn Sickle": ["Eternal", 'me'], "Seedburst Mace": ["Eternal", 'me']};
  // Top player of each server (31 builds): weapon type, forge level, Power and substat totals in %.
  // From forgemaster.pro/live/top-builds.html, read 18.12.2026 (game 2.12.1). The helper can fetch a newer list.
  const META_SNAPSHOT = { source: 'https://forgemaster.pro/live/top-builds.html', date: '2026-12-18', players: [{"s":47,"k":"me","fl":50,"p":1.31e+17,"st":{"me":211.3,"as":172.3,"ls":16.7,"dc":38.1,"d":210.0,"h":143.9},"f":["Tira",20]},{"s":1,"k":"me","fl":50,"p":9.79e+16,"st":{"me":355.7,"as":114.3,"ls":73.2,"dc":49.5,"cd":6.7,"d":45.0,"h":37.2},"f":["Tira",20]},{"s":61,"k":"me","fl":48,"p":8.06e+16,"st":{"me":89.8,"ra":13.2,"as":89.3,"ls":9.6,"dc":49.8,"cc":22.2,"cd":106.7,"d":23.9,"h":14.2,"rg":4.4},"f":["Lora",20]},{"s":8,"k":"me","fl":50,"p":6.12e+16,"st":{"me":197.3,"as":90.8,"ls":86.3,"dc":52.2,"d":135.0,"h":90.9},"f":["Tira",20]},{"s":7,"k":"me","fl":49,"p":5.63e+16,"st":{"me":250.5,"as":194.8,"ls":16.3,"dc":64.2,"d":6.6,"h":4.6,"rg":1.2},"f":["Tira",20]},{"s":20,"k":"me","fl":50,"p":5.44e+16,"st":{"me":188.5,"as":122.5,"ls":57.2,"dc":41.4,"d":159.5,"h":102.8},"f":["Tira",20]},{"s":48,"k":"ra","fl":50,"p":5.44e+16,"st":{"as":94.0,"ls":46.8,"dc":64.0,"cc":7.1,"cd":56.8,"d":165.0,"h":117.9,"sd":11.5},"f":["Tira",20]},{"s":42,"k":"me","fl":49,"p":5.4e+16,"st":{"me":355.0,"as":64.8,"ls":68.4,"dc":55.8,"d":79.1,"h":57.2},"f":["Tira",20]},{"s":40,"k":"me","fl":50,"p":5.37e+16,"st":{"me":400.8,"as":26.3,"ls":39.4,"dc":6.8,"cd":68.5,"d":33.1,"h":13.3,"bl":1.1,"sd":14.9},"f":["Lora",20]},{"s":27,"k":"me","fl":49,"p":4.28e+16,"st":{"me":228.5,"as":180.9,"ls":38.1,"dc":70.8,"d":118.9,"h":74.2},"f":["Tira",20]},{"s":41,"k":"me","fl":48,"p":2.77e+16,"st":{"ra":12.0,"as":96.6,"ls":47.3,"cc":44.4,"cd":158.7,"d":15.0,"h":12.9,"rg":3.4,"sd":21.5,"sc":5.0},"f":["Tira",20]},{"s":9,"k":"me","fl":47,"p":2.11e+16,"st":{"me":314.0,"as":184.0,"ls":72.3,"dc":54.6,"cc":11.9,"d":74.4,"h":40.8},"f":["Tira",20]},{"s":32,"k":"me","fl":46,"p":2.03e+16,"st":{"me":70.8,"ra":6.3,"as":33.6,"dc":47.3,"cc":32.6,"cd":147.4,"d":41.2,"h":14.4,"bl":6.6,"sd":29.5},"f":["Tira",20]},{"s":54,"k":"ra","fl":48,"p":1.84e+16,"st":{"as":170.3,"ls":28.0,"dc":46.2,"cc":77.4,"cd":230.6,"d":10.1,"sd":20.2},"f":["Lora",20]},{"s":23,"k":"me","fl":45,"p":1.68e+16,"st":{"me":293.2,"as":211.4,"ls":29.3,"dc":70.5,"d":90.0,"h":69.1},"f":["Tira",20]},{"s":44,"k":"me","fl":43,"p":1.4e+16,"st":{"me":237.4,"as":143.1,"ls":38.0,"dc":27.1,"d":80.5,"h":44.6},"f":["Tira",20]},{"s":55,"k":"me","fl":46,"p":1.31e+16,"st":{"me":86.3,"as":62.0,"ls":53.5,"dc":40.2,"cc":7.3,"cd":45.6,"d":65.0,"h":21.3,"rg":1.2,"bl":6.6},"f":["Tira",20]},{"s":60,"k":"me","fl":43,"p":1.17e+16,"st":{"me":178.1,"as":229.2,"ls":51.3,"dc":63.7,"d":2.8,"sd":11.0},"f":["Lora",20]},{"s":49,"k":"me","fl":41,"p":6610000000000000.0,"st":{"me":282.3,"ra":14.3,"as":65.1,"ls":17.4,"dc":48.0,"d":107.0,"h":55.0,"sd":4.9},"f":["Tira",20]},{"s":56,"k":"me","fl":43,"p":6060000000000000.0,"st":{"me":160.2,"as":151.9,"ls":62.2,"dc":84.9,"d":90.0,"h":63.0,"sc":5.7},"f":["Tira",20]},{"s":46,"k":"me","fl":39,"p":3530000000000000.0,"st":{"me":302.7,"as":144.9,"ls":43.6,"dc":75.3,"h":9.8},"f":["Lora",20]},{"s":53,"k":"ra","fl":39,"p":1010000000000000.0,"st":{"me":17.2,"ra":3.9,"as":218.1,"ls":4.8,"dc":48.6,"cc":3.3,"cd":93.9,"d":14.7,"h":11.5,"rg":2.9,"bl":3.1,"sd":33.6},"f":["Lora",2]},{"s":59,"k":"ra","fl":22,"p":637000000000000.0,"st":{"me":47.3,"as":90.7,"ls":93.0,"dc":43.2,"cc":27.1,"cd":131.5,"rg":1.1,"sd":27.8},"f":["Lora",10]},{"s":58,"k":"me","fl":30,"p":492000000000000.0,"st":{"me":108.8,"as":246.9,"ls":70.5,"dc":55.2,"cd":69.4,"d":44.8,"h":27.7,"bl":2.3},"f":["Tira",20]},{"s":62,"k":"me","fl":22,"p":19300000000000.0,"st":{"me":71.6,"as":23.1,"ls":79.4,"dc":38.2,"cc":30.0,"cd":25.3,"d":2.5,"h":11.6,"sd":23.6,"sc":2.8},"f":["Lora",12]},{"s":64,"k":"ra","fl":22,"p":10700000000000.0,"st":{"me":60.7,"ra":10.2,"as":29.2,"ls":37.4,"dc":30.8,"cc":13.7,"cd":67.1,"d":38.6,"h":10.3,"rg":6.6,"sd":14.1,"sc":5.4},"f":["Lora",10]},{"s":66,"k":"ra","fl":22,"p":5230000000.0,"st":{"ra":3.4,"as":113.8,"ls":30.9,"dc":43.5,"cc":44.3,"cd":159.9,"d":26.2,"sc":6.0},"f":["Lora",1]},{"s":65,"k":"me","fl":32,"p":2210000000.0,"st":{"me":205.1,"as":114.5,"ls":13.4,"dc":43.1,"cc":9.6,"cd":63.5,"rg":9.0,"sc":2.0},"f":["Lora",1]},{"s":69,"k":"me","fl":26,"p":745000000.0,"st":{"me":162.0,"as":164.8,"ls":57.0,"dc":16.9,"cc":6.9,"d":7.5,"h":56.3,"rg":1.9,"sd":17.1},"f":["Lora",1]},{"s":67,"k":"me","fl":28,"p":388000000.0,"st":{"me":202.3,"as":105.0,"ls":28.1,"dc":70.1,"d":51.5,"h":57.3},"f":["Tira",1]},{"s":68,"k":"me","fl":20,"p":46200000.0,"st":{"me":101.2,"ra":1.7,"ls":25.8,"dc":16.3,"cc":9.5,"cd":166.0,"d":12.8,"h":6.8,"rg":7.7,"bl":3.9},"f":["Lora",1]}] };
  // Fairies (seasonal event 3.11.–28.12.2026, unlock at stage 10-1, one at a time, max level 20). From
  // forgemaster.pro/cosmetics/fairies.html and live/now.html (the site's reading of the formula, matches the top builds):
  // bonus = floor(source stat / step) x (base + perLevel x (level - 1)), capped. Values change per season.
  const FAIRIES = {
    season: { ends: '2026-12-28', source: 'https://forgemaster.pro/cosmetics/fairies.html' },
    Tira: { maxLevel: 20, effect: { stat: 'd', source: 'h', step: 10, base: 5.5, perLevel: 0.5 }, text: 'Damage for hver 10 % Health' },
    Lora: { maxLevel: 20, effect: { stat: 'fifth', base: 30, perLevel: 10 }, text: 'skade på hvert 5. angrep' },
    Mira: { maxLevel: 20, effect: { stat: 'critTaken', source: 'sc', step: 4, base: 4.5, perLevel: 0.5, cap: 70 }, text: 'mindre skade fra fiendens crit per 4 % Skill Cooldown' }
  };
  const GameData = { FAIRIES, META_SNAPSHOT, WEAPONS, STAT_LABELS, STAT_CAPS, RARITIES, PETS, MOUNTS, PET_TYPES, GROWTH, MAX_LEVEL, PET_XP_BASE, PET_XP_GROWTH, MOUNT_XP_BASE, MOUNT_XP_GROWTH, SOURCES, ASSUMPTIONS };
  root.GameData = GameData;
  if (typeof module !== 'undefined' && module.exports) module.exports = GameData;
})(typeof window !== 'undefined' ? window : globalThis);
