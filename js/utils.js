export const TAU = Math.PI * 2;

export function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function rand(a = 1, b = 0) { return Math.random() * (b - a) + a; }
export function randInt(a, b) { return Math.floor(rand(a, b + 1)); }
export function choice(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
export function chance(p) { return Math.random() < p; }
export function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
export function distSq(a, b) { const dx = a.x - b.x, dy = a.y - b.y; return dx * dx + dy * dy; }
export function angleTo(a, b) { return Math.atan2(b.y - a.y, b.x - a.x); }
export function now() { return performance.now(); }

export function uid() { return Math.random().toString(36).slice(2, 10); }

export function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function pickWeighted(items) {
  const total = items.reduce((s, it) => s + it.weight, 0);
  let r = Math.random() * total;
  for (const it of items) {
    r -= it.weight;
    if (r <= 0) return it.item ?? it;
  }
  return (items[items.length - 1].item ?? items[items.length - 1]);
}

export function hash2(x, y) {
  let n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

export function valueNoise(x, y, seed = 0) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi + seed, yi + seed);
  const b = hash2(xi + 1 + seed, yi + seed);
  const c = hash2(xi + seed, yi + 1 + seed);
  const d = hash2(xi + 1 + seed, yi + 1 + seed);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}

export function fractalNoise(x, y, oct = 4, seed = 0) {
  let val = 0, amp = 0.5, freq = 1, sum = 0;
  for (let i = 0; i < oct; i++) {
    val += amp * valueNoise(x * freq, y * freq, seed + i * 100);
    sum += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return val / sum;
}

export function pointInRect(px, py, r) {
  return px >= r.x && py >= r.y && px < r.x + r.w && py < r.y + r.h;
}

export function rectsOverlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export function circleHitsRect(cx, cy, cr, r) {
  const nx = clamp(cx, r.x, r.x + r.w);
  const ny = clamp(cy, r.y, r.y + r.h);
  const dx = cx - nx, dy = cy - ny;
  return dx * dx + dy * dy < cr * cr;
}

export function easeOutQuad(t) { return 1 - (1 - t) * (1 - t); }
export function easeOutBack(t) { const c = 1.70158; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); }
export function formatNum(n) { return Math.floor(n).toLocaleString(); }

export function rgba(hex, a) {
  // hex like #rrggbb
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r},${g},${b},${a})`;
}
