export const CONFIG = {
  TILE: 48,
  WORLD_COLS: 260,
  WORLD_ROWS: 180,
  VIEW_ZOOM: 1, // pixels are drawn at 1:1, camera handles scale
  PLAYER_SPEED: 210,
  PLAYER_RADIUS: 14,
  PLAYER_MAX_HP: 100,
  PLAYER_DASH_SPEED: 720,
  PLAYER_DASH_TIME: 0.16,
  PLAYER_DASH_COOLDOWN: 0.9,
  PLAYER_ATTACK_COOLDOWN: 0.42,
  PLAYER_BOW_COOLDOWN: 0.65,
  PLAYER_GUARD_COOLDOWN: 0.35,

  ENEMY_CAP: 55,
  SPAWN_INTERVAL: 1.1,
  SPAWN_RADIUS_MIN: 420,
  SPAWN_RADIUS_MAX: 780,

  TOWN_SAFE_RADIUS: 520,
  CAMERA_LERP: 0.12,

  SAVE_KEY: 'soulworks_save_v1',
};

export const RARITIES = {
  common:    { key: 'common',    name: 'Common',    color: '#b8b2a6', glow: 'rgba(184,178,166,0.15)', weight: 60,  statMult: 1.0,  dropLevel: 1 },
  uncommon:  { key: 'uncommon',  name: 'Uncommon',  color: '#7fd47a', glow: 'rgba(127,212,122,0.25)', weight: 24,  statMult: 1.25, dropLevel: 1 },
  rare:      { key: 'rare',      name: 'Rare',      color: '#6fb6ff', glow: 'rgba(111,182,255,0.30)', weight: 10,  statMult: 1.6,  dropLevel: 2 },
  epic:      { key: 'epic',      name: 'Epic',      color: '#c88bff', glow: 'rgba(200,139,255,0.35)', weight: 4.2, statMult: 2.1,  dropLevel: 3 },
  legendary: { key: 'legendary', name: 'Legendary', color: '#ffb04a', glow: 'rgba(255,176,74,0.45)',  weight: 1.5, statMult: 2.9,  dropLevel: 4 },
  mythical:  { key: 'mythical',  name: 'Mythical',  color: '#ff6a8a', glow: 'rgba(255,106,138,0.55)', weight: 0.3, statMult: 4.0,  dropLevel: 5 },
};

export const RARITY_ORDER = ['common','uncommon','rare','epic','legendary','mythical'];

export const ITEM_BASES = {
  sword: [
    { id: 'rusty_blade',     name: 'Rusty Blade',      dmg: 10, spd: 1.0,  desc: 'A pitted shard that has tasted better days.' },
    { id: 'iron_sword',      name: 'Iron Sword',       dmg: 14, spd: 1.0,  desc: 'Honest iron, steady in the hand.' },
    { id: 'fang_saber',      name: 'Fang Saber',       dmg: 18, spd: 1.08, desc: 'Curved like the tooth of a great beast.' },
    { id: 'moon_cleaver',    name: 'Moon Cleaver',     dmg: 24, spd: 0.98, desc: 'A heavy crescent that drinks the night.' },
    { id: 'soul_render',     name: 'Soul Render',      dmg: 32, spd: 1.05, desc: 'It hums when something nearby is about to die.' },
    { id: 'kings_oath',      name: "King's Oath",      dmg: 42, spd: 1.1,  desc: 'A vow forged in steel, never broken.' },
  ],
  shield: [
    { id: 'splintered_buckler', name: 'Splintered Buckler', def: 8,  hp: 10, desc: 'Barely holds together, but it holds.' },
    { id: 'oak_targe',          name: 'Oak Targe',          def: 12, hp: 20, desc: 'Stout wood banded with iron.' },
    { id: 'bone_ward',          name: 'Bone Ward',          def: 18, hp: 30, desc: 'Carved from something that refused to stay dead.' },
    { id: 'rune_kite',          name: 'Rune Kite',          def: 26, hp: 45, desc: 'Old runes crawl across its face when struck.' },
    { id: 'dawn_bulwark',       name: 'Dawn Bulwark',       def: 36, hp: 65, desc: 'It catches the light like a promise.' },
    { id: 'aegis_of_the_lost',  name: 'Aegis of the Lost',  def: 48, hp: 90, desc: 'The last shield of a forgotten order.' },
  ],
  bow: [
    { id: 'frayed_shortbow',  name: 'Frayed Shortbow',  dmg: 8,  spd: 1.0,  desc: 'The string frays, but the aim is true.' },
    { id: 'ash_longbow',      name: 'Ash Longbow',      dmg: 12, spd: 1.0,  desc: 'Flexible ash, quiet and deadly.' },
    { id: 'thorn_recurve',    name: 'Thorn Recurve',    dmg: 16, spd: 1.1,  desc: 'Barbed limbs that bite the wind.' },
    { id: 'gloomshot',        name: 'Gloomshot',        dmg: 22, spd: 1.05, desc: 'Arrows loosed from it vanish into shadow.' },
    { id: 'wyrmspine_bow',    name: 'Wyrmspine Bow',    dmg: 30, spd: 1.12, desc: 'Strung with a sinew that never slackens.' },
    { id: 'starfall',         name: 'Starfall',         dmg: 40, spd: 1.15, desc: 'Each shot leaves a faint trail of light.' },
  ],
};

export const PREFIXES = {
  common:    ['Worn','Dull','Old','Cracked'],
  uncommon:  ['Honed','Sturdy','Keen','Tempered'],
  rare:      ['Gleaming','Runed','Swift','Vengeful'],
  epic:      ['Exalted','Shadowed','Ancient','Blighted'],
  legendary: ['Sovereign','Dragonforged','Hallowed','Doomed'],
  mythical:  ['Godslain','Eternal','Abyssal','Starborn'],
};

export const ENEMY_TYPES = [
  { id: 'crawler',  name: 'Crawler',   hp: 28, dmg: 6,  speed: 70,  radius: 13, souls: 6,  color: '#7a8a6a', aggro: 320, xp: 12 },
  { id: 'husksword',name: 'Husk',      hp: 42, dmg: 9,  speed: 62,  radius: 14, souls: 10, color: '#9a8a7a', aggro: 360, xp: 18 },
  { id: 'wraith',   name: 'Wraith',    hp: 34, dmg: 12, speed: 95,  radius: 13, souls: 14, color: '#8aa0c8', aggro: 420, xp: 24 },
  { id: 'brute',    name: 'Brute',     hp: 90, dmg: 16, speed: 48,  radius: 20, souls: 22, color: '#a07a6a', aggro: 340, xp: 36 },
  { id: 'spitter',  name: 'Spitter',   hp: 30, dmg: 10, speed: 55,  radius: 12, souls: 12, color: '#7aaa7a', aggro: 460, xp: 20, ranged: true },
];

export const BOSSES = [
  { id: 'gloom_warden',    name: 'The Gloom Warden',      title: 'Keeper of the Forgotten Gate', hp: 520,  dmg: 18, speed: 58, radius: 34, souls: 180, xp: 220, color: '#7f8fb8', tier: 1 },
  { id: 'bone_colossus',   name: 'Bone Colossus',         title: 'Titan of the Ashen Pits',      hp: 900,  dmg: 26, speed: 44, radius: 42, souls: 320, xp: 380, color: '#c8b89a', tier: 2 },
  { id: 'witch_of_cinders',name: 'The Witch of Cinders',  title: 'She Who Burns Still',          hp: 760,  dmg: 24, speed: 72, radius: 30, souls: 360, xp: 420, color: '#e08a6a', tier: 2 },
  { id: 'hollow_king',     name: 'The Hollow King',       title: 'Ruler of Nothing',             hp: 1400, dmg: 32, speed: 52, radius: 40, souls: 600, xp: 700, color: '#b89ad0', tier: 3 },
];

export const ZONES = [
  { name: 'The Forgotten Expanse', danger: 1, tint: '#6a7a6a' },
  { name: 'Ashen Wilds',           danger: 2, tint: '#8a7a6a' },
  { name: 'Gloomwood',             danger: 2, tint: '#5f7a70' },
  { name: 'The Blighted March',    danger: 3, tint: '#7a6a6a' },
  { name: 'Hollowfen',             danger: 3, tint: '#6a7a7a' },
  { name: 'Crimson Verge',         danger: 4, tint: '#8a5f5f' },
];
