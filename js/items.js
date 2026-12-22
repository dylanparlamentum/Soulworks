import { RARITIES, RARITY_ORDER, ITEM_BASES, PREFIXES } from './config.js';
import { rand, choice, pickWeighted, uid, clamp } from './utils.js';

export function rollRarity(luck = 0, bonusTier = 0) {
  // luck slightly shifts weights toward higher rarities
  const weights = RARITY_ORDER.map((k, i) => {
    const r = RARITIES[k];
    let w = r.weight;
    if (i >= 2) w *= (1 + luck * 0.015 + bonusTier * 0.08);
    if (i <= 1) w *= Math.max(0.25, 1 - luck * 0.01 - bonusTier * 0.05);
    return { item: k, weight: Math.max(0.05, w) };
  });
  return RARITIES[pickWeighted(weights)];
}

export function makeItem(type, rarityKey = null, luck = 0, bonusTier = 0) {
  const rarity = rarityKey ? RARITIES[rarityKey] : rollRarity(luck, bonusTier);
  const bases = ITEM_BASES[type];
  // higher rarities bias toward better bases
  const tierBias = RARITY_ORDER.indexOf(rarity.key);
  const maxIndex = clamp(1 + tierBias + Math.floor(rand(0, 2)), 0, bases.length - 1);
  const minIndex = clamp(maxIndex - 2, 0, bases.length - 1);
  const base = bases[Math.floor(rand(minIndex, maxIndex + 1))];
  const prefix = choice(PREFIXES[rarity.key]);
  const name = `${prefix} ${base.name}`;

  const mult = rarity.statMult * (0.95 + Math.random() * 0.1);
  const item = {
    uid: uid(),
    type,
    baseId: base.id,
    baseName: base.name,
    name,
    rarity: rarity.key,
    rarityName: rarity.name,
    color: rarity.color,
    desc: base.desc,
    equipped: false,
  };

  if (type === 'sword') {
    item.damage = Math.round(base.dmg * mult);
    item.speed = +(base.spd * (1 + (mult - 1) * 0.15)).toFixed(2);
    item.power = Math.round(item.damage * (0.9 + item.speed * 0.2));
  } else if (type === 'shield') {
    item.defense = Math.round(base.def * mult);
    item.bonusHp = Math.round(base.hp * mult);
    item.power = Math.round(item.defense * 1.2 + item.bonusHp * 0.4);
  } else if (type === 'bow') {
    item.damage = Math.round(base.dmg * mult);
    item.speed = +(base.spd * (1 + (mult - 1) * 0.12)).toFixed(2);
    item.power = Math.round(item.damage * (0.9 + item.speed * 0.2));
  }

  item.value = Math.round(item.power * (2 + RARITY_ORDER.indexOf(rarity.key) * 1.5));
  return item;
}

export function makeStarterLoadout() {
  return {
    sword: makeItem('sword', 'common'),
    shield: makeItem('shield', 'common'),
    bow: makeItem('bow', 'common'),
  };
}

export function itemStatsLines(item) {
  const lines = [];
  if (item.type === 'sword' || item.type === 'bow') {
    lines.push(['Damage', item.damage]);
    lines.push(['Speed', item.speed.toFixed(2) + 'x']);
  }
  if (item.type === 'shield') {
    lines.push(['Guard', item.defense]);
    lines.push(['Vitality Bonus', '+' + item.bonusHp + ' HP']);
  }
  lines.push(['Power', item.power]);
  lines.push(['Value', item.value + ' souls']);
  return lines;
}

export function rarityIndex(key) { return RARITY_ORDER.indexOf(key); }
export function isBetter(a, b) {
  if (!b) return true;
  return (a.power || 0) > (b.power || 0);
}
