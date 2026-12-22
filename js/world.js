import { CONFIG, ZONES, BOSSES } from './config.js';
import { clamp, fractalNoise, hash2, rand, randInt, choice } from './utils.js';

const T = CONFIG.TILE;

export const TILE = {
  GRASS: 0,
  DARK_GRASS: 1,
  DIRT: 2,
  STONE: 3,
  WATER: 4,
  SAND: 5,
  FLOOR: 6,
  WALL: 7,
  PATH: 8,
  TREE: 9,
  ROCK: 10,
  RUIN: 11,
  BOG: 12,
};

export const TILE_INFO = {
  [TILE.GRASS]:      { walkable: true,  color: '#3f5a3a' },
  [TILE.DARK_GRASS]: { walkable: true,  color: '#2f4a32' },
  [TILE.DIRT]:       { walkable: true,  color: '#5a4a3a' },
  [TILE.STONE]:      { walkable: true,  color: '#5a5a5f' },
  [TILE.WATER]:      { walkable: false, color: '#2a4a66' },
  [TILE.SAND]:       { walkable: true,  color: '#7a6a52' },
  [TILE.FLOOR]:      { walkable: true,  color: '#5a514a' },
  [TILE.WALL]:       { walkable: false, color: '#3a363a' },
  [TILE.PATH]:       { walkable: true,  color: '#6a5a48' },
  [TILE.TREE]:       { walkable: false, color: '#2a3f2a' },
  [TILE.ROCK]:       { walkable: false, color: '#6a6768' },
  [TILE.RUIN]:       { walkable: false, color: '#5a5558' },
  [TILE.BOG]:        { walkable: true,  color: '#3f4a3a' },
};

export function createWorld() {
  const w = CONFIG.WORLD_COLS;
  const h = CONFIG.WORLD_ROWS;
  const tiles = new Uint8Array(w * h);
  const decor = []; // {x,y,type,seed}
  const towns = [];
  const bossSites = [];
  const poi = [];
  const chests = [];

  const idx = (x, y) => y * w + x;
  const inBounds = (x, y) => x >= 0 && y >= 0 && x < w && y < h;
  const get = (x, y) => inBounds(x, y) ? tiles[idx(x, y)] : TILE.WATER;
  const set = (x, y, v) => { if (inBounds(x, y)) tiles[idx(x, y)] = v; };

  // Base terrain
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const nx = x / w, ny = y / h;
      const e = fractalNoise(x * 0.03, y * 0.03, 4, 10);
      const m = fractalNoise(x * 0.02 + 100, y * 0.02 + 100, 3, 20);
      const edge = Math.min(nx, ny, 1 - nx, 1 - ny);
      let t = TILE.GRASS;
      if (edge < 0.03) t = TILE.WATER;
      else if (edge < 0.055) t = TILE.SAND;
      else if (e < 0.28) t = TILE.DARK_GRASS;
      else if (e < 0.62) t = TILE.GRASS;
      else if (e < 0.74) t = TILE.DIRT;
      else t = TILE.STONE;
      if (m < 0.25 && t !== TILE.WATER && t !== TILE.SAND) t = TILE.BOG;
      // sparse lakes
      const lake = fractalNoise(x * 0.05 + 200, y * 0.05 + 200, 3, 33);
      if (lake < 0.18 && edge > 0.08) t = TILE.WATER;
      tiles[idx(x, y)] = t;
    }
  }

  // Carve paths helper
  function carvePath(x1, y1, x2, y2, width = 2, tile = TILE.PATH) {
    let x = x1, y = y1;
    let steps = 0;
    while ((x !== x2 || y !== y2) && steps++ < 5000) {
      for (let oy = -width; oy <= width; oy++) {
        for (let ox = -width; ox <= width; ox++) {
          const tx = x + ox, ty = y + oy;
          if (!inBounds(tx, ty)) continue;
          if (Math.abs(ox) + Math.abs(oy) > width + 1) continue;
          const cur = get(tx, ty);
          if (cur !== TILE.WATER && cur !== TILE.WALL && cur !== TILE.FLOOR) set(tx, ty, tile);
        }
      }
      const dx = x2 - x, dy = y2 - y;
      if (Math.abs(dx) > Math.abs(dy)) x += Math.sign(dx);
      else if (dy !== 0) y += Math.sign(dy);
      else x += Math.sign(dx);
      // small wobble
      if (steps % 7 === 0) {
        if (Math.abs(dx) > Math.abs(dy)) y += choice([-1, 0, 0, 1]);
        else x += choice([-1, 0, 0, 1]);
      }
      x = clamp(x, 2, w - 3);
      y = clamp(y, 2, h - 3);
    }
  }

  function clearArea(cx, cy, rw, rh, floorTile = TILE.FLOOR) {
    for (let y = cy - rh; y <= cy + rh; y++) {
      for (let x = cx - rw; x <= cx + rw; x++) {
        if (!inBounds(x, y)) continue;
        set(x, y, floorTile);
      }
    }
  }

  function placeTown(def) {
    const { cx, cy, name } = def;
    const rw = 18, rh = 14;
    clearArea(cx, cy, rw + 2, rh + 2, TILE.DIRT);
    clearArea(cx, cy, rw, rh, TILE.FLOOR);

    // outer wall ring (broken)
    for (let x = cx - rw; x <= cx + rw; x++) {
      for (let y = cy - rh; y <= cy + rh; y++) {
        const border = x === cx - rw || x === cx + rw || y === cy - rh || y === cy + rh;
        if (!border) continue;
        // gates
        const gate = (Math.abs(x - cx) < 2 && (y === cy - rh || y === cy + rh))
                  || (Math.abs(y - cy) < 2 && (x === cx - rw || x === cx + rw));
        if (gate) { set(x, y, TILE.PATH); continue; }
        // broken segments
        if (hash2(x * 3.1, y * 7.7) < 0.12) { set(x, y, TILE.FLOOR); continue; }
        set(x, y, TILE.WALL);
      }
    }

    // internal structures (houses/ruins)
    const buildings = [
      { ox: -10, oy: -7, bw: 5, bh: 4 },
      { ox: -2,  oy: -8, bw: 6, bh: 4 },
      { ox: 8,   oy: -6, bw: 5, bh: 4 },
      { ox: -11, oy: 2,  bw: 5, bh: 5 },
      { ox: 7,   oy: 3,  bw: 6, bh: 5 },
      { ox: -1,  oy: 3,  bw: 4, bh: 4 },
    ];
    for (const b of buildings) {
      for (let yy = 0; yy < b.bh; yy++) {
        for (let xx = 0; xx < b.bw; xx++) {
          const tx = cx + b.ox + xx;
          const ty = cy + b.oy + yy;
          const border = xx === 0 || yy === 0 || xx === b.bw - 1 || yy === b.bh - 1;
          if (border) {
            // door
            if (yy === b.bh - 1 && xx === Math.floor(b.bw / 2)) set(tx, ty, TILE.FLOOR);
            else set(tx, ty, TILE.WALL);
          } else {
            set(tx, ty, TILE.FLOOR);
          }
        }
      }
    }

    // a soul chest inside each house
    buildings.forEach((b, i) => {
      const tx = cx + b.ox + Math.floor(b.bw / 2);
      const ty = cy + b.oy + Math.floor(b.bh / 2);
      chests.push({
        id: `${def.id}_chest_${i}`,
        x: tx * T + T / 2,
        y: ty * T + T / 2,
        hp: 30,
        maxHp: 30,
        broken: false,
        hitFlash: 0,
        souls: 45 + Math.floor(Math.random() * 55),
        bob: Math.random() * Math.PI * 2,
      });
    });

    // central plaza marker (path)
    for (let y = cy - 1; y <= cy + 1; y++) {
      for (let x = cx - 1; x <= cx + 1; x++) set(x, y, TILE.PATH);
    }

    // scatter some floor details
    for (let i = 0; i < 40; i++) {
      const tx = cx + randInt(-rw + 2, rw - 2);
      const ty = cy + randInt(-rh + 2, rh - 2);
      if (get(tx, ty) === TILE.FLOOR && hash2(tx, ty) > 0.7) set(tx, ty, TILE.PATH);
    }

    const town = {
      id: def.id,
      name,
      cx, cy,
      x: cx * T, y: cy * T,
      radius: CONFIG.TOWN_SAFE_RADIUS,
      spawn: { x: cx * T, y: cy * T },
      npcs: def.npcs || [],
      shrine: { x: (cx + 3) * T, y: (cy - 2) * T },
    };
    towns.push(town);
    return town;
  }

  function placeBossSite(def) {
    const { cx, cy, bossId } = def;
    const radius = 9;
    clearArea(cx, cy, radius + 2, radius + 2, TILE.DIRT);
    // circular arena
    for (let y = cy - radius; y <= cy + radius; y++) {
      for (let x = cx - radius; x <= cx + radius; x++) {
        const d = Math.hypot(x - cx, y - cy);
        if (d <= radius) set(x, y, d > radius - 1.2 ? TILE.STONE : TILE.DIRT);
        if (d > radius - 1.2 && d <= radius && hash2(x * 5.3, y * 2.1) < 0.18) set(x, y, TILE.RUIN);
      }
    }
    // inner rune-ish markings
    for (let y = cy - 2; y <= cy + 2; y++) for (let x = cx - 2; x <= cx + 2; x++) set(x, y, TILE.STONE);
    bossSites.push({
      bossId,
      cx, cy,
      x: cx * T,
      y: cy * T,
      radius: radius * T,
      awakened: false,
      defeated: false,
    });
    // add some ruins around
    for (let i = 0; i < 18; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = (radius + 2 + Math.random() * 8) * T;
      poi.push({ x: cx * T + Math.cos(a) * r, y: cy * T + Math.sin(a) * r, type: 'ruin' });
    }
  }

  // Town definitions (spread across the huge map)
  const townDefs = [
    { id: 'ashen_rest', name: 'Ashen Rest', cx: 45, cy: 45, npcs: [] },
    { id: 'mosslight',  name: 'Mosslight',  cx: 140, cy: 55, npcs: [] },
    { id: 'hollow_watch', name: 'Hollow Watch', cx: 210, cy: 120, npcs: [] },
  ];

  for (const def of townDefs) placeTown(def);

  // Roads between towns
  carvePath(townDefs[0].cx, townDefs[0].cy, townDefs[1].cx, townDefs[1].cy, 2, TILE.PATH);
  carvePath(townDefs[1].cx, townDefs[1].cy, townDefs[2].cx, townDefs[2].cy, 2, TILE.PATH);
  carvePath(townDefs[0].cx, townDefs[0].cy, 90, 110, 1, TILE.PATH);
  carvePath(90, 110, townDefs[2].cx, townDefs[2].cy, 1, TILE.PATH);

  // Boss sites
  const bossDefs = [
    { bossId: 'gloom_warden',     cx: 85,  cy: 40 },
    { bossId: 'bone_colossus',    cx: 190, cy: 35 },
    { bossId: 'witch_of_cinders', cx: 60,  cy: 130 },
    { bossId: 'hollow_king',      cx: 210, cy: 145 },
  ];
  for (const def of bossDefs) placeBossSite(def);

  // Connect some boss sites with paths
  carvePath(townDefs[0].cx, townDefs[0].cy, bossDefs[0].cx, bossDefs[0].cy, 1, TILE.DIRT);
  carvePath(townDefs[1].cx, townDefs[1].cy, bossDefs[1].cx, bossDefs[1].cy, 1, TILE.DIRT);
  carvePath(townDefs[0].cx, townDefs[0].cy, bossDefs[2].cx, bossDefs[2].cy, 1, TILE.DIRT);
  carvePath(townDefs[2].cx, townDefs[2].cy, bossDefs[3].cx, bossDefs[3].cy, 1, TILE.DIRT);

  // Decor: trees and rocks
  for (let y = 2; y < h - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      const t = get(x, y);
      if (t === TILE.WALL || t === TILE.FLOOR || t === TILE.PATH || t === TILE.WATER || t === TILE.SAND) continue;
      // keep towns clear
      let nearTown = false;
      for (const town of towns) {
        if (Math.hypot(x - town.cx, y - town.cy) < 24) { nearTown = true; break; }
      }
      if (nearTown) continue;
      // keep boss arenas clear
      let nearBoss = false;
      for (const bs of bossSites) {
        if (Math.hypot(x - bs.cx, y - bs.cy) < 14) { nearBoss = true; break; }
      }
      if (nearBoss) continue;

      const n = hash2(x * 1.7, y * 2.3);
      if ((t === TILE.GRASS || t === TILE.DARK_GRASS || t === TILE.BOG) && n < 0.10) {
        set(x, y, TILE.TREE);
        decor.push({ x: x * T + T / 2, y: y * T + T / 2, type: 'tree', seed: n });
      } else if ((t === TILE.DIRT || t === TILE.STONE || t === TILE.GRASS) && n > 0.985) {
        set(x, y, TILE.ROCK);
        decor.push({ x: x * T + T / 2, y: y * T + T / 2, type: 'rock', seed: n });
      } else if (t === TILE.DIRT && n > 0.97 && n <= 0.985) {
        set(x, y, TILE.RUIN);
        decor.push({ x: x * T + T / 2, y: y * T + T / 2, type: 'ruin', seed: n });
      }
    }
  }

  // Points of interest (shrines/campfires/ruin markers)
  const poiSpots = [
    { x: 70 * T, y: 90 * T, type: 'camp' },
    { x: 120 * T, y: 130 * T, type: 'camp' },
    { x: 170 * T, y: 90 * T, type: 'shrine' },
    { x: 35 * T, y: 150 * T, type: 'ruin' },
    { x: 230 * T, y: 60 * T, type: 'shrine' },
    { x: 150 * T, y: 150 * T, type: 'camp' },
  ];
  for (const p of poiSpots) poi.push(p);

  return {
    w, h, tiles, decor, towns, bossSites, poi, chests,
    idx, inBounds, get, set,
    widthPx: w * T,
    heightPx: h * T,
  };
}

export function isWalkable(world, tx, ty) {
  if (!world.inBounds(tx, ty)) return false;
  const t = world.get(tx, ty);
  return !!TILE_INFO[t] && TILE_INFO[t].walkable;
}

export function worldToTile(px, py) {
  return { tx: Math.floor(px / T), ty: Math.floor(py / T) };
}

export function canOccupy(world, px, py, radius) {
  // check four corners + center
  const pts = [
    [px, py],
    [px - radius, py - radius],
    [px + radius, py - radius],
    [px - radius, py + radius],
    [px + radius, py + radius],
  ];
  for (const [x, y] of pts) {
    const tx = Math.floor(x / T);
    const ty = Math.floor(y / T);
    if (!isWalkable(world, tx, ty)) return false;
  }
  return true;
}

export function moveWithCollision(world, ent, dx, dy) {
  const r = ent.radius || 12;
  let nx = ent.x + dx;
  let ny = ent.y + dy;
  // X axis
  if (canOccupy(world, nx, ent.y, r)) {
    ent.x = nx;
  } else {
    // slide
    const step = Math.sign(dx) * 2;
    while (dx !== 0 && canOccupy(world, ent.x + step, ent.y, r) && Math.abs(step) <= Math.abs(dx)) {
      ent.x += step;
      dx -= step;
    }
  }
  // Y axis
  if (canOccupy(world, ent.x, ny, r)) {
    ent.y = ny;
  } else {
    const step = Math.sign(dy) * 2;
    while (dy !== 0 && canOccupy(world, ent.x, ent.y + step, r) && Math.abs(step) <= Math.abs(dy)) {
      ent.y += step;
      dy -= step;
    }
  }
  // clamp to bounds
  ent.x = clamp(ent.x, r + 2, world.widthPx - r - 2);
  ent.y = clamp(ent.y, r + 2, world.heightPx - r - 2);
}

export function nearestTown(world, x, y) {
  let best = null, bestD = Infinity;
  for (const t of world.towns) {
    const d = Math.hypot(x - t.x, y - t.y);
    if (d < bestD) { bestD = d; best = t; }
  }
  return { town: best, dist: bestD };
}

export function inTownSafeZone(world, x, y) {
  for (const t of world.towns) {
    if (Math.hypot(x - t.x, y - t.y) < t.radius) return t;
  }
  return null;
}

export function getZone(world, x, y) {
  // zone based on position + a little noise
  const nx = x / world.widthPx;
  const ny = y / world.heightPx;
  const n = fractalNoise(nx * 6, ny * 6, 2, 77);
  let idxZone = Math.floor((nx * 0.55 + ny * 0.35 + n * 0.25) * ZONES.length);
  idxZone = clamp(idxZone, 0, ZONES.length - 1);
  return ZONES[idxZone];
}

export function findOpenSpot(world, cx, cy, minR, maxR, tries = 40) {
  for (let i = 0; i < tries; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = minR + Math.random() * (maxR - minR);
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    const tx = Math.floor(x / T), ty = Math.floor(y / T);
    if (isWalkable(world, tx, ty) && canOccupy(world, x, y, 16)) {
      if (!inTownSafeZone(world, x, y)) return { x, y };
    }
  }
  // fallback: scan outward
  for (let r = minR; r < maxR + 400; r += 40) {
    const a = Math.random() * Math.PI * 2;
    const x = clamp(cx + Math.cos(a) * r, 100, world.widthPx - 100);
    const y = clamp(cy + Math.sin(a) * r, 100, world.heightPx - 100);
    if (canOccupy(world, x, y, 16) && !inTownSafeZone(world, x, y)) return { x, y };
  }
  return { x: cx, y: cy };
}

export function tileColor(tile) {
  return (TILE_INFO[tile] && TILE_INFO[tile].color) || '#333';
}
