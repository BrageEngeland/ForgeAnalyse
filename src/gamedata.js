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

  const SOURCES = [
    { topic: 'Substat-tak og additive bonuser', url: 'https://forgemaster.pro/stats/substats.html', status: 'verifisert mot profilpanelet i spillet (summene stemmer)' },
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
  const GameData = { WEAPONS, STAT_LABELS, STAT_CAPS, RARITIES, PETS, MOUNTS, PET_TYPES, GROWTH, MAX_LEVEL, PET_XP_BASE, PET_XP_GROWTH, SOURCES, ASSUMPTIONS };
  root.GameData = GameData;
  if (typeof module !== 'undefined' && module.exports) module.exports = GameData;
})(typeof window !== 'undefined' ? window : globalThis);
