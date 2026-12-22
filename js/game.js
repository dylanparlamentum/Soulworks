import { CONFIG, RARITIES, RARITY_ORDER, ENEMY_TYPES, BOSSES } from './config.js';
import { clamp, lerp, rand, randInt, choice, dist, angleTo, fractalNoise, hash2, pickWeighted } from './utils.js';
import { createWorld, moveWithCollision, inTownSafeZone, nearestTown, getZone, findOpenSpot, TILE, TILE_INFO } from './world.js';
import { makeItem, makeStarterLoadout, itemStatsLines } from './items.js';

const T = CONFIG.TILE;

export class Game {
  constructor() {
    this.canvas = document.getElementById('game');
    this.ctx = this.canvas.getContext('2d');
    this.minimap = document.getElementById('minimap');
    this.mctx = this.minimap.getContext('2d');
    this.bigmap = document.getElementById('bigmap');
    this.bctx = this.bigmap.getContext('2d');

    this.state = {
      mode: 'title', // title | playing | dead
      world: null,
      camera: { x: 0, y: 0, shake: 0, shakeMag: 0 },
      player: null,
      enemies: [],
      projectiles: [],
      particles: [],
      loot: [],
      floatTexts: [],
      npcs: [],
      time: 0,
      lastSpawn: 0,
      killCount: 0,
      bossActive: null,
      discoveredTowns: new Set(),
      input: { keys: new Set(), mouse: { x: 0, y: 0, down: false, right: false } },
      ui: {
        dialogue: null,
        menuOpen: false,
        menuTab: 'inventory',
        selectedItemUid: null,
        toastTimer: 0,
        bannerTimer: 0,
        bigMap: false,
      },
      lastTime: 0,
    };

    this._onResize = () => this.resize();
    this._loop = (t) => this.loop(t);
  }

  boot() {
    this.resize();
    window.addEventListener('resize', this._onResize);
    this.bindInput();
    this.bindUI();
    this.initTitleScreen();
    requestAnimationFrame(this._loop);
  }

  // --------------------------
  // Setup
  // --------------------------
  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.canvas.width = Math.floor(w * dpr);
    this.canvas.height = Math.floor(h * dpr);
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.ctx.imageSmoothingEnabled = false;
  }
  W() { return window.innerWidth; }
  H() { return window.innerHeight; }

  bindInput() {
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      const key = e.key.toLowerCase();
      this.state.input.keys.add(key);

      if (this.state.mode === 'playing') {
        if (key === 'e') this.handleInteract();
        if (key === 'tab' || key === 'i') { e.preventDefault(); this.toggleMenu(); }
        if (key === 'm') { this.toggleBigMap(); }
        if (key === 'escape') {
          if (this.state.ui.dialogue) this.closeDialogue();
          else if (this.state.ui.menuOpen) this.closeMenu();
          else this.toggleMenu();
        }
        if (this.state.ui.menuOpen && (key === '1' || key === '2' || key === '3')) {
          this.equipSelectedSlot(['sword','shield','bow'][Number(key)-1]);
        }
        if (this.state.ui.menuOpen && key === 'f') this.dropSelectedItem();
      }
    });
    window.addEventListener('keyup', (e) => {
      this.state.input.keys.delete(e.key.toLowerCase());
    });
    window.addEventListener('mousemove', (e) => {
      this.state.input.mouse.x = e.clientX;
      this.state.input.mouse.y = e.clientY;
    });
    window.addEventListener('mousedown', (e) => {
      if (e.button === 0) this.state.input.mouse.down = true;
      if (e.button === 2) this.state.input.mouse.right = true;
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.state.input.mouse.down = false;
      if (e.button === 2) this.state.input.mouse.right = false;
    });
    window.addEventListener('contextmenu', (e) => e.preventDefault());
    // prevent space scrolling
    window.addEventListener('keydown', (e) => {
      if ([' ', 'ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key)) e.preventDefault();
    }, { passive: false });
  }

  bindUI() {
    document.getElementById('btn-new-game').addEventListener('click', () => this.startNewGame());
    document.getElementById('btn-continue').addEventListener('click', () => this.continueGame());
    document.getElementById('btn-how').addEventListener('click', () => {
      document.getElementById('how-modal').classList.remove('hidden');
    });
    document.getElementById('btn-how-close').addEventListener('click', () => {
      document.getElementById('how-modal').classList.add('hidden');
    });
    document.getElementById('btn-respawn').addEventListener('click', () => this.respawn());

    // Menu tabs
    document.querySelectorAll('.menu-tab').forEach(btn => {
      btn.addEventListener('click', () => {
        this.state.ui.menuTab = btn.dataset.tab;
        document.querySelectorAll('.menu-tab').forEach(b => b.classList.toggle('active', b === btn));
        document.getElementById('page-inventory').classList.toggle('hidden', this.state.ui.menuTab !== 'inventory');
        document.getElementById('page-stats').classList.toggle('hidden', this.state.ui.menuTab !== 'stats');
        document.getElementById('page-map').classList.toggle('hidden', this.state.ui.menuTab !== 'map');
        if (this.state.ui.menuTab === 'map') this.drawBigMap();
        if (this.state.ui.menuTab === 'stats') this.renderStatsPage();
      });
    });
    document.getElementById('menu-close').addEventListener('click', () => this.closeMenu());
  }

  // --------------------------
  // Title screen
  // --------------------------
  initTitleScreen() {
    this.titleAnim = { t: 0, particles: [] };
    for (let i = 0; i < 70; i++) {
      this.titleAnim.particles.push({
        x: Math.random() * window.innerWidth,
        y: Math.random() * window.innerHeight,
        r: Math.random() * 2 + 0.5,
        s: Math.random() * 0.4 + 0.1,
        a: Math.random() * Math.PI * 2,
      });
    }
    const hasSave = !!localStorage.getItem(CONFIG.SAVE_KEY);
    document.getElementById('btn-continue').style.opacity = hasSave ? '1' : '0.45';
    this.renderTitle(0);
  }

  renderTitle(t) {
    if (this.state.mode !== 'title') return;
    const c = document.getElementById('title-canvas');
    const g = c.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth, h = window.innerHeight;
    c.width = Math.floor(w * dpr);
    c.height = Math.floor(h * dpr);
    c.style.width = w + 'px';
    c.style.height = h + 'px';
    g.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Background gradient
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#0a0b10');
    grad.addColorStop(0.4, '#14141a');
    grad.addColorStop(0.7, '#0f100f');
    grad.addColorStop(1, '#050506');
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);

    // Distant mountains (parallax layers)
    this.drawMountainLayer(g, w, h, 0.55, '#12141a', '#0a0b10', 0.002, t, 120);
    this.drawMountainLayer(g, w, h, 0.62, '#17181d', '#0d0e12', 0.003, t, 80);
    this.drawMountainLayer(g, w, h, 0.72, '#1b1d1f', '#101112', 0.004, t, 40);

    // Ground
    g.fillStyle = '#0b0c0b';
    g.fillRect(0, h * 0.82, w, h * 0.2);

    // Ruins silhouettes
    g.fillStyle = '#0f100f';
    this.drawRuinSilhouette(g, w * 0.15, h * 0.82, 120, 160);
    this.drawRuinSilhouette(g, w * 0.78, h * 0.82, 100, 190);
    this.drawRuinSilhouette(g, w * 0.52, h * 0.82, 60, 100);

    // Foreground dead trees
    this.drawTreeSilhouette(g, w * 0.08, h * 0.86, 1.1, '#070808');
    this.drawTreeSilhouette(g, w * 0.9, h * 0.88, 1.3, '#070808');
    this.drawTreeSilhouette(g, w * 0.28, h * 0.9, 0.7, '#090a0a');

    // Mist
    for (let i = 0; i < 5; i++) {
      const y = h * (0.6 + i * 0.07);
      const x = Math.sin(t * 0.00015 + i) * 80;
      const rg = g.createLinearGradient(0, y - 40, 0, y + 60);
      rg.addColorStop(0, 'rgba(120,130,140,0)');
      rg.addColorStop(0.5, `rgba(120,130,140,${0.025 - i * 0.003})`);
      rg.addColorStop(1, 'rgba(120,130,140,0)');
      g.fillStyle = rg;
      g.fillRect(x - 100, y - 40, w + 200, 100);
    }

    // Embers / motes
    for (const p of this.titleAnim.particles) {
      p.y -= p.s;
      p.x += Math.sin(t * 0.001 + p.a) * 0.2;
      if (p.y < -10) { p.y = h + 10; p.x = Math.random() * w; }
      g.fillStyle = `rgba(215,180,120,${0.15 + Math.sin(t * 0.002 + p.a) * 0.1})`;
      g.beginPath();
      g.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      g.fill();
    }

    // Moon/glow
    const gx = w * 0.72;
    const gy = h * 0.28;
    const rg2 = g.createRadialGradient(gx, gy, 10, gx, gy, 180);
    rg2.addColorStop(0, 'rgba(210,225,240,0.12)');
    rg2.addColorStop(0.4, 'rgba(140,170,200,0.05)');
    rg2.addColorStop(1, 'rgba(140,170,200,0)');
    g.fillStyle = rg2;
    g.fillRect(gx - 200, gy - 200, 400, 400);
    g.fillStyle = 'rgba(225,235,245,0.18)';
    g.beginPath(); g.arc(gx, gy, 28, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(225,235,245,0.35)';
    g.beginPath(); g.arc(gx, gy, 18, 0, Math.PI * 2); g.fill();
  }

  drawMountainLayer(g, w, h, baseYRatio, color1, color2, par, t, amp) {
    const baseY = h * baseYRatio;
    g.beginPath();
    g.moveTo(0, h);
    g.lineTo(0, baseY);
    for (let x = 0; x <= w; x += 20) {
      const nx = x * 0.004 + t * par;
      const y = baseY - (Math.sin(nx) * 0.5 + Math.sin(nx * 2.3 + 1) * 0.3 + Math.sin(nx * 0.7 + 2) * 0.2) * amp - amp * 0.2;
      g.lineTo(x, y);
    }
    g.lineTo(w, h);
    g.closePath();
    const grad = g.createLinearGradient(0, baseY - amp, 0, h);
    grad.addColorStop(0, color1);
    grad.addColorStop(1, color2);
    g.fillStyle = grad;
    g.fill();
  }

  drawRuinSilhouette(g, x, groundY, w, h) {
    g.fillStyle = '#0e0f10';
    g.fillRect(x - w/2, groundY - h, w * 0.25, h);
    g.fillRect(x - w*0.1, groundY - h * 0.75, w * 0.5, h * 0.75);
    g.fillRect(x + w*0.25, groundY - h * 0.9, w * 0.2, h * 0.9);
    // broken top
    g.fillRect(x - w/2, groundY - h, w * 0.08, h * 0.2);
    g.fillRect(x + w*0.35, groundY - h * 0.9, w * 0.05, h * 0.15);
    // window holes
    g.fillStyle = 'rgba(180,140,80,0.06)';
    g.fillRect(x - w*0.05, groundY - h * 0.5, w * 0.08, h * 0.12);
    g.fillRect(x + w*0.15, groundY - h * 0.45, w * 0.07, h * 0.1);
  }

  drawTreeSilhouette(g, x, groundY, s, color) {
    g.save();
    g.translate(x, groundY);
    g.scale(s, s);
    g.strokeStyle = color;
    g.lineWidth = 10;
    g.lineCap = 'round';
    const branch = (x1,y1,x2,y2,w) => {
      g.lineWidth = w;
      g.beginPath(); g.moveTo(x1,y1); g.lineTo(x2,y2); g.stroke();
    };
    branch(0,0,0,-120,12);
    branch(0,-50,-40,-100,6);
    branch(0,-70,35,-120,5);
    branch(0,-95,-25,-145,4);
    branch(0,-30,30,-55,4);
    branch(-40,-100,-60,-130,3);
    branch(-40,-100,-25,-135,3);
    branch(35,-120,60,-145,3);
    branch(35,-120,50,-90,2);
    g.restore();
  }

  // --------------------------
  // Game start / save / load
  // --------------------------
  startNewGame() {
    this.state.world = createWorld();
    this.state.player = this.createPlayer();
    this.state.enemies = [];
    this.state.projectiles = [];
    this.state.particles = [];
    this.state.loot = [];
    this.state.floatTexts = [];
    this.state.npcs = this.buildNPCs();
    this.state.time = 0;
    this.state.lastSpawn = 0;
    this.state.killCount = 0;
    this.state.bossActive = null;
    this.state.discoveredTowns = new Set([this.state.world.towns[0].id]);
    this.state.ui.dialogue = null;
    this.state.ui.menuOpen = false;
    this.closeMenu();
    this.closeDialogue();
    this.state.mode = 'playing';
    document.getElementById('title-screen').classList.add('hidden');
    document.getElementById('death-screen').classList.add('hidden');
    document.getElementById('hud').classList.remove('hidden');
    this.centerCameraOnPlayer();
    this.showBanner('THE DESCENT BEGINS', 'Find the towns. Slay what hunts you.', 3200);
    this.syncHUD();
    this.saveGame();
  }

  continueGame() {
    const raw = localStorage.getItem(CONFIG.SAVE_KEY);
    if (!raw) { this.startNewGame(); return; }
    try {
      const data = JSON.parse(raw);
      this.loadGame(data);
    } catch (e) {
      console.error('Save load failed', e);
      this.startNewGame();
    }
  }

  saveGame() {
    if (!this.state.player || !this.state.world) return;
    const p = this.state.player;
    const data = {
      v: 1,
      player: {
        name: p.name, x: p.x, y: p.y, hp: p.hp, maxHp: p.maxHp,
        level: p.level, xp: p.xp, xpToNext: p.xpToNext, souls: p.souls, kills: p.kills,
        stats: p.stats,
        equipment: p.equipment,
        inventory: p.inventory,
      },
      killCount: this.state.killCount,
      discoveredTowns: Array.from(this.state.discoveredTowns),
      bossDefeated: this.state.world.bossSites.filter(b => b.defeated).map(b => b.bossId),
      brokenChests: this.state.world.chests.filter(c => c.broken).map(c => c.id),
    };
    localStorage.setItem(CONFIG.SAVE_KEY, JSON.stringify(data));
  }

  loadGame(data) {
    this.state.world = createWorld();
    this.state.player = this.createPlayer();
    const p = this.state.player;
    const dp = data.player || {};
    Object.assign(p, {
      name: dp.name || p.name,
      x: dp.x ?? p.x,
      y: dp.y ?? p.y,
      hp: dp.hp ?? p.hp,
      maxHp: dp.maxHp ?? p.maxHp,
      level: dp.level ?? p.level,
      xp: dp.xp ?? p.xp,
      xpToNext: dp.xpToNext ?? p.xpToNext,
      souls: dp.souls ?? p.souls,
      kills: dp.kills ?? p.kills,
      stats: { ...p.stats, ...(dp.stats || {}) },
      equipment: dp.equipment || p.equipment,
      inventory: dp.inventory || p.inventory,
    });
    // ensure equipped flags line up
    for (const it of p.inventory) it.equipped = false;
    for (const slot of ['sword','shield','bow']) {
      const eq = p.equipment[slot];
      if (eq) {
        const found = p.inventory.find(i => i.uid === eq.uid);
        if (found) { p.equipment[slot] = found; found.equipped = true; }
        else { p.inventory.push(eq); eq.equipped = true; }
      }
    }
    this.recalcPlayerStats(p);
    p.hp = clamp(p.hp, 1, p.maxHp);

    this.state.killCount = data.killCount || p.kills || 0;
    this.state.discoveredTowns = new Set(data.discoveredTowns || [this.state.world.towns[0].id]);
    const defeated = new Set(data.bossDefeated || []);
    for (const bs of this.state.world.bossSites) {
      if (defeated.has(bs.bossId)) bs.defeated = true;
    }
    const brokenChests = new Set(data.brokenChests || []);
    for (const chest of this.state.world.chests) {
      if (brokenChests.has(chest.id)) { chest.broken = true; chest.hp = 0; }
    }

    this.state.enemies = [];
    this.state.projectiles = [];
    this.state.particles = [];
    this.state.loot = [];
    this.state.floatTexts = [];
    this.state.npcs = this.buildNPCs();
    this.state.bossActive = null;
    this.state.ui.dialogue = null;
    this.state.ui.menuOpen = false;
    this.closeMenu();
    this.closeDialogue();
    this.state.mode = 'playing';
    document.getElementById('title-screen').classList.add('hidden');
    document.getElementById('death-screen').classList.add('hidden');
    document.getElementById('hud').classList.remove('hidden');
    this.centerCameraOnPlayer();
    this.showBanner('WELCOME BACK', 'The wilds remember you.', 2200);
    this.syncHUD();
  }

  // --------------------------
  // Player
  // --------------------------
  createPlayer() {
    const starter = makeStarterLoadout();
    const town = this.state.world.towns[0];
    const p = {
      type: 'player',
      name: 'The Wanderer',
      x: town.spawn.x,
      y: town.spawn.y,
      radius: CONFIG.PLAYER_RADIUS,
      speed: CONFIG.PLAYER_SPEED,
      hp: CONFIG.PLAYER_MAX_HP,
      maxHp: CONFIG.PLAYER_MAX_HP,
      level: 1,
      xp: 0,
      xpToNext: 100,
      souls: 0,
      kills: 0,
      facing: 0,
      dirX: 1,
      dirY: 0,
      invuln: 0,
      dashTime: 0,
      dashCooldown: 0,
      attackCooldown: 0,
      bowCooldown: 0,
      guardCooldown: 0,
      guarding: false,
      moving: false,
      animTime: 0,
      equipment: { sword: starter.sword, shield: starter.shield, bow: starter.bow },
      inventory: [starter.sword, starter.shield, starter.bow],
      stats: { bonusDamage: 0, bonusDefense: 0, luck: 0, bossesSlain: 0, damageDealt: 0, damageTaken: 0 },
    };
    p.equipment.sword.equipped = true;
    p.equipment.shield.equipped = true;
    p.equipment.bow.equipped = true;
    this.recalcPlayerStats(p);
    p.hp = p.maxHp;
    return p;
  }

  recalcPlayerStats(p) {
    const baseMax = CONFIG.PLAYER_MAX_HP + (p.level - 1) * 12;
    const shieldHp = p.equipment.shield ? (p.equipment.shield.bonusHp || 0) : 0;
    p.maxHp = baseMax + shieldHp;
    p.hp = clamp(p.hp, 0, p.maxHp);
  }
  playerDamage(p) {
    const sword = p.equipment.sword;
    const base = sword ? sword.damage : 6;
    return Math.round(base * (1 + (p.level - 1) * 0.04) + p.stats.bonusDamage);
  }
  playerBowDamage(p) {
    const bow = p.equipment.bow;
    const base = bow ? bow.damage : 4;
    return Math.round(base * (1 + (p.level - 1) * 0.035) + p.stats.bonusDamage * 0.6);
  }
  playerDefense(p) {
    const shield = p.equipment.shield;
    const base = shield ? shield.defense : 0;
    return base + p.stats.bonusDefense + (p.level - 1) * 0.5;
  }
  playerAttackCooldown(p) {
    const sword = p.equipment.sword;
    const spd = sword ? sword.speed : 1;
    return CONFIG.PLAYER_ATTACK_COOLDOWN / spd;
  }
  playerBowCooldown(p) {
    const bow = p.equipment.bow;
    const spd = bow ? bow.speed : 1;
    return CONFIG.PLAYER_BOW_COOLDOWN / spd;
  }

  giveXp(amount) {
    const p = this.state.player;
    p.xp += amount;
    let leveled = false;
    while (p.xp >= p.xpToNext) {
      p.xp -= p.xpToNext;
      p.level++;
      p.xpToNext = Math.round(p.xpToNext * 1.28 + 20);
      this.recalcPlayerStats(p);
      p.hp = p.maxHp;
      p.stats.bonusDamage += 0.5;
      leveled = true;
    }
    if (leveled) {
      this.showBanner('SOUL DEEPENS', `You have reached level ${p.level}`, 2200);
      this.burst(p.x, p.y, '#7fd9c8', 18, 80, 2.5);
    }
  }

  // --------------------------
  // NPCs and dialogue
  // --------------------------
  buildNPCs() {
    const npcs = [];
    const add = (def) => npcs.push(this.makeNPC(def));
    // Ashen Rest
    add({ id:'elder_mira', name:'Elder Mira', townId:'ashen_rest', xOff:-40,yOff:-20, sigil:'☗', color:'#d7b46a',
      lines:[{text:"You woke in the ash like the rest of us. The wilds don't sleep, child — but these walls still remember safety."},{text:"Keep your blade close. When the night thickens, even the stones seem to breathe."}],
      options:[
        {label:'Ask about the realm', action:(g)=>g.say("Elder Mira","This land is split and stitched by ruin. Three towns still cling to life. Beyond them, bosses keep their old grudges. Slay them, and the realm loosens its grip... a little.")},
        {label:'Rest (restore vitality)', action:(g)=>{g.healPlayer(); g.say("Elder Mira","Rest. Even a broken soul needs mending. Your vitality is restored.");}},
        {label:'Farewell', action:(g)=>g.end()},
      ]});
    add({ id:'blacksmith_ronan', name:'Blacksmith Ronan', townId:'ashen_rest', xOff:120,yOff:40, sigil:'⚒', color:'#ffb07a',
      lines:[{text:"Hah. Another wanderer with dust in their lungs. If you've got souls, I've got steel. Not free, mind you."}],
      options:[
        {label:'Forge a sword (120 souls)', action:(g)=>g.buy('sword',120)},
        {label:'Forge a shield (120 souls)', action:(g)=>g.buy('shield',120)},
        {label:'Forge a bow (120 souls)', action:(g)=>g.buy('bow',120)},
        {label:'Farewell', action:(g)=>g.end()},
      ]});
    add({ id:'scout_lysa', name:'Scout Lysa', townId:'ashen_rest', xOff:-140,yOff:70, sigil:'➤', color:'#9fd7c8',
      lines:[{text:"I track the movements beyond the walls. The Gloom Warden stirs to the east. If you mean to hunt bosses, follow the dirt roads."}],
      options:[
        {label:'Any tips?', action:(g)=>g.say('Scout Lysa',"Minions never stop coming. Don't get greedy. Dash through trouble, guard when you must, and use your bow to thin the pack before they swarm you.")},
        {label:'Farewell', action:(g)=>g.end()},
      ]});
    // Mosslight
    add({ id:'herbalist_noma', name:'Herbalist Noma', townId:'mosslight', xOff:-30,yOff:-30, sigil:'❧', color:'#8fd48a',
      lines:[{text:"Mosslight still grows, somehow. The swamp hates us, but moss is stubborn. Like you, I suspect."}],
      options:[
        {label:'Rest (restore vitality)', action:(g)=>{g.healPlayer(); g.say('Herbalist Noma','Breathe in. The moss mends what it can. You are restored.');}},
        {label:'Ask about bosses', action:(g)=>g.say('Herbalist Noma','Bone Colossus rattles in the wilds north-east of here. The Witch of Cinders burns far to the south-west. Both are... unkind.')},
        {label:'Farewell', action:(g)=>g.end()},
      ]});
    add({ id:'trader_voss', name:'Trader Voss', townId:'mosslight', xOff:130,yOff:30, sigil:'◆', color:'#c8a0ff',
      lines:[{text:"Rare finds, stranger. I pull them from the mud and the dead. Souls talk, and I listen."}],
      options:[
        {label:'Buy a rare random weapon (260 souls)', action:(g)=>g.buyRandom(260,2)},
        {label:'Buy an epic random weapon (520 souls)', action:(g)=>g.buyRandom(520,3)},
        {label:'Farewell', action:(g)=>g.end()},
      ]});
    // Hollow Watch
    add({ id:'captain_thorne', name:'Captain Thorne', townId:'hollow_watch', xOff:-20,yOff:-10, sigil:'♜', color:'#f0c98a',
      lines:[{text:"Hollow Watch was the last bastion before the king fell. Now we just watch the hollow eat the world."}],
      options:[
        {label:'Ask about the Hollow King', action:(g)=>g.say('Captain Thorne',"He rules from the eastern ruins. A crown of nothing on a head full of echoes. Bring your best steel... and don't go alone in spirit.")},
        {label:'Rest (restore vitality)', action:(g)=>{g.healPlayer(); g.say('Captain Thorne','Hold fast. Your wounds are bound. The Watch stands with you.');}},
        {label:'Farewell', action:(g)=>g.end()},
      ]});
    add({ id:'mystic_iora', name:'Mystic Iora', townId:'hollow_watch', xOff:150,yOff:50, sigil:'✶', color:'#7fd9ff',
      lines:[{text:"I can feel the shape of your soul. It grows heavier with every kill. Spend it wisely, or it will spend you."}],
      options:[
        {label:'Empower me (+damage, 300 souls)', action:(g)=>g.buyStat('damage')},
        {label:'Harden me (+defense, 300 souls)', action:(g)=>g.buyStat('defense')},
        {label:'Bless my luck (better drops, 350 souls)', action:(g)=>g.buyStat('luck')},
        {label:'Farewell', action:(g)=>g.end()},
      ]});

    for (const npc of npcs) {
      const town = this.state.world.towns.find(t => t.id === npc.townId);
      if (town) { npc.x = town.x + npc.xOff; npc.y = town.y + npc.yOff; npc.homeX = npc.x; npc.homeY = npc.y; }
    }
    return npcs;
  }
  makeNPC(def) { return { ...def, radius: 14, bob: Math.random()*Math.PI*2 }; }

  getNearbyNPC() {
    const p = this.state.player;
    let best = null, bestD = 70;
    for (const npc of this.state.npcs) {
      const d = dist(p, npc);
      if (d < bestD) { bestD = d; best = npc; }
    }
    return best;
  }

  openDialogue(npc) {
    this.state.ui.dialogue = {
      npc,
      name: npc.name,
      sigil: npc.sigil || '☗',
      text: npc.lines && npc.lines.length ? choice(npc.lines).text : '...',
      options: npc.options || [{ label: 'Farewell', action: (g) => g.end() }],
    };
    this.renderDialogue();
    document.getElementById('dialogue').classList.remove('hidden');
  }
  renderDialogue() {
    const d = this.state.ui.dialogue;
    if (!d) return;
    document.getElementById('dialogue-name').textContent = d.name;
    document.getElementById('dialogue-text').textContent = d.text;
    document.getElementById('portrait-sigil').textContent = d.sigil || '☗';
    const choices = document.getElementById('dialogue-choices');
    choices.innerHTML = '';
    d.options.forEach((opt, i) => {
      const btn = document.createElement('button');
      btn.className = 'dialogue-choice';
      btn.textContent = opt.label;
      btn.addEventListener('click', () => this.chooseDialogue(i));
      choices.appendChild(btn);
    });
  }
  dialogueAPI() {
    const self = this;
    return {
      say(name, text, options=null) {
        const d = self.state.ui.dialogue; if (!d) return;
        d.name = name; d.text = text;
        d.options = options || [{ label: 'Continue', action: (g) => g.end() }];
        self.renderDialogue();
      },
      end() { self.closeDialogue(); },
      healPlayer() {
        const p = self.state.player; p.hp = p.maxHp;
        self.burst(p.x, p.y, '#7fd9c8', 14, 60, 2); self.syncHUD();
      },
      buy(type, cost) {
        const p = self.state.player;
        if (p.souls < cost) { this.say('Merchant', "You don't have enough souls for that."); return; }
        p.souls -= cost;
        const item = makeItem(type, null, p.stats.luck, Math.floor(p.level / 4));
        self.addItemToInventory(item);
        self.showLootToast(item, 'Forged');
        this.say('Merchant', `A fine ${item.name}. May it serve you better than the last owner.`);
      },
      buyRandom(cost, minRarityTier) {
        const p = self.state.player;
        if (p.souls < cost) { this.say('Trader Voss', "Not enough souls, wanderer. The dead don't bargain."); return; }
        p.souls -= cost;
        const type = choice(['sword','shield','bow']);
        const tier = clamp(minRarityTier + (Math.random() < 0.2 ? 1 : 0), 0, RARITY_ORDER.length-1);
        const rarity = RARITY_ORDER[Math.max(minRarityTier, tier)];
        const item = makeItem(type, rarity, p.stats.luck, minRarityTier);
        self.addItemToInventory(item);
        self.showLootToast(item, 'Purchased');
        this.say('Trader Voss', `A ${item.rarityName.toLowerCase()} beauty. Try not to die holding it.`);
      },
      buyStat(kind) {
        const p = self.state.player;
        const cost = kind === 'luck' ? 350 : 300;
        if (p.souls < cost) { this.say('Mystic Iora', "Your souls are too thin. Return when you have more."); return; }
        p.souls -= cost;
        if (kind === 'damage') { p.stats.bonusDamage += 4; this.say('Mystic Iora', 'Your strikes will bite deeper. (+4 damage)'); }
        if (kind === 'defense') { p.stats.bonusDefense += 3; this.say('Mystic Iora', 'Your guard hardens. (+3 defense)'); }
        if (kind === 'luck') { p.stats.luck += 8; this.say('Mystic Iora', 'Fate loosens its knots around you. (luck increased)'); }
        self.burst(p.x, p.y, '#c88bff', 16, 70, 2.2);
        self.syncHUD();
      }
    };
  }
  chooseDialogue(index) {
    const d = this.state.ui.dialogue; if (!d) return;
    const opt = d.options[index];
    if (opt && opt.action) opt.action(this.dialogueAPI());
  }
  closeDialogue() {
    this.state.ui.dialogue = null;
    document.getElementById('dialogue').classList.add('hidden');
  }

  handleInteract() {
    if (this.state.ui.dialogue) { this.closeDialogue(); return; }
    if (this.state.ui.menuOpen) return;
    const npc = this.getNearbyNPC();
    if (npc) this.openDialogue(npc);
  }

  // --------------------------
  // Inventory / equipment
  // --------------------------
  addItemToInventory(item) {
    this.state.player.inventory.push(item);
    this.syncHUD();
    this.saveGame();
  }
  equipItem(item) {
    const p = this.state.player;
    if (!item) return;
    const slot = item.type;
    const old = p.equipment[slot];
    if (old) old.equipped = false;
    item.equipped = true;
    p.equipment[slot] = item;
    this.recalcPlayerStats(p);
    this.syncHUD();
    this.renderInventory();
    this.showBanner(item.name, `${item.rarityName.toUpperCase()} ${slot.toUpperCase()} EQUIPPED`, 1400);
    this.saveGame();
  }
  equipSelectedSlot(slot) {
    const p = this.state.player;
    const item = p.inventory.find(i => i.uid === this.state.ui.selectedItemUid);
    if (!item) return;
    if (item.type !== slot) return;
    this.equipItem(item);
  }
  dropSelectedItem() {
    const p = this.state.player;
    const uid = this.state.ui.selectedItemUid;
    const item = p.inventory.find(i => i.uid === uid);
    if (!item || item.equipped) return;
    p.inventory = p.inventory.filter(i => i.uid !== uid);
    this.state.ui.selectedItemUid = null;
    this.renderInventory();
    this.saveGame();
  }

  toggleMenu() {
    if (this.state.ui.menuOpen) this.closeMenu();
    else this.openMenu();
  }
  openMenu() {
    if (this.state.ui.dialogue) this.closeDialogue();
    this.state.ui.menuOpen = true;
    document.getElementById('menu').classList.remove('hidden');
    this.renderInventory();
    this.renderStatsPage();
    if (this.state.ui.menuTab === 'map') this.drawBigMap();
  }
  closeMenu() {
    this.state.ui.menuOpen = false;
    document.getElementById('menu').classList.add('hidden');
  }
  toggleBigMap() {
    if (this.state.ui.menuOpen && this.state.ui.menuTab === 'map') { this.closeMenu(); return; }
    this.openMenu();
    this.state.ui.menuTab = 'map';
    document.querySelectorAll('.menu-tab').forEach(b => b.classList.toggle('active', b.dataset.tab === 'map'));
    document.getElementById('page-inventory').classList.toggle('hidden', true);
    document.getElementById('page-stats').classList.toggle('hidden', true);
    document.getElementById('page-map').classList.toggle('hidden', false);
    this.drawBigMap();
  }

  renderInventory() {
    const p = this.state.player;
    const grid = document.getElementById('inv-grid');
    grid.innerHTML = '';
    const items = [...p.inventory].sort((a,b) => {
      if (a.equipped !== b.equipped) return a.equipped ? -1 : 1;
      if (a.type !== b.type) return a.type.localeCompare(b.type);
      return (RARITY_ORDER.indexOf(b.rarity) - RARITY_ORDER.indexOf(a.rarity)) || (b.power - a.power);
    });
    for (const item of items) {
      const el = document.createElement('div');
      el.className = 'inv-item' + (item.equipped ? ' equipped' : '') + (this.state.ui.selectedItemUid === item.uid ? ' selected' : '');
      el.innerHTML = `
        <div class="inv-item-type">${item.type.toUpperCase()}</div>
        <div class="inv-item-name ${item.rarity}">${this.escapeHtml(item.name)}</div>
        <div class="inv-item-rarity ${item.rarity}">${item.rarityName.toUpperCase()}</div>
        ${item.equipped ? '<div class="inv-item-badge">EQUIPPED</div>' : ''}
      `;
      el.addEventListener('click', () => {
        this.state.ui.selectedItemUid = item.uid;
        this.renderInventory();
        this.renderItemDetail(item);
      });
      grid.appendChild(el);
    }
    const selected = p.inventory.find(i => i.uid === this.state.ui.selectedItemUid);
    this.renderItemDetail(selected || null);
  }

  renderItemDetail(item) {
    const panel = document.getElementById('inv-detail');
    if (!item) {
      panel.innerHTML = '<div class="inv-detail-empty">Select an item to inspect it.</div>';
      return;
    }
    const lines = itemStatsLines(item);
    const p = this.state.player;
    const equipped = p.equipment[item.type];
    const compare = equipped && equipped.uid !== item.uid ? equipped : null;
    let cmpHtml = '';
    if (compare) {
      const diff = item.power - compare.power;
      const sign = diff > 0 ? '+' : '';
      const color = diff > 0 ? '#7fd47a' : (diff < 0 ? '#e07a6a' : '#b8b2a6');
      cmpHtml = `<div class="detail-stat"><span>vs Equipped</span><span style="color:${color}">${sign}${diff} power</span></div>`;
    }
    panel.innerHTML = `
      <div class="detail-type">${item.type.toUpperCase()}</div>
      <div class="detail-name ${item.rarity}">${this.escapeHtml(item.name)}</div>
      <div class="detail-rarity ${item.rarity}">${item.rarityName.toUpperCase()}</div>
      <div class="detail-desc">"${this.escapeHtml(item.desc)}"</div>
      <div class="detail-stats">
        ${lines.map(([k,v]) => `<div class="detail-stat"><span>${this.escapeHtml(k)}</span><span>${this.escapeHtml(String(v))}</span></div>`).join('')}
        ${cmpHtml}
      </div>
      <div class="detail-actions">
        ${!item.equipped ? `<button class="detail-btn" id="btn-equip">EQUIP</button>` : `<span class="detail-btn muted">EQUIPPED</span>`}
        ${!item.equipped ? `<button class="detail-btn muted" id="btn-drop">DROP</button>` : ''}
      </div>
    `;
    const eqBtn = panel.querySelector('#btn-equip');
    if (eqBtn) eqBtn.addEventListener('click', () => this.equipItem(item));
    const dropBtn = panel.querySelector('#btn-drop');
    if (dropBtn) dropBtn.addEventListener('click', () => this.dropSelectedItem());
  }

  renderStatsPage() {
    const p = this.state.player;
    const el = document.getElementById('stats-page');
    const sword = p.equipment.sword;
    const shield = p.equipment.shield;
    const bow = p.equipment.bow;
    el.innerHTML = `
      <div class="stats-card">
        <div class="stats-card-title">WANDERER</div>
        <div class="stat-line"><span>Name</span><span class="v">${this.escapeHtml(p.name)}</span></div>
        <div class="stat-line"><span>Level</span><span class="v">${p.level}</span></div>
        <div class="stat-line"><span>Vitality</span><span class="v">${Math.floor(p.hp)} / ${p.maxHp}</span></div>
        <div class="stat-line"><span>Souls</span><span class="v">${p.souls}</span></div>
        <div class="stat-line"><span>Experience</span><span class="v">${p.xp} / ${p.xpToNext}</span></div>
        <div class="stat-line"><span>Enemies Slain</span><span class="v">${p.kills}</span></div>
        <div class="stat-line"><span>Bosses Slain</span><span class="v">${p.stats.bossesSlain}</span></div>
      </div>
      <div class="stats-card">
        <div class="stats-card-title">ATTRIBUTES</div>
        <div class="stat-line"><span>Sword Damage</span><span class="v">${this.playerDamage(p)}</span></div>
        <div class="stat-line"><span>Bow Damage</span><span class="v">${this.playerBowDamage(p)}</span></div>
        <div class="stat-line"><span>Defense</span><span class="v">${Math.round(this.playerDefense(p))}</span></div>
        <div class="stat-line"><span>Luck</span><span class="v">${p.stats.luck}</span></div>
        <div class="stat-line"><span>Bonus Damage</span><span class="v">+${p.stats.bonusDamage.toFixed(1)}</span></div>
        <div class="stat-line"><span>Bonus Defense</span><span class="v">+${p.stats.bonusDefense.toFixed(1)}</span></div>
      </div>
      <div class="stats-card">
        <div class="stats-card-title">EQUIPPED ARMS</div>
        <div class="stat-line"><span>Sword</span><span class="v ${sword?.rarity||'common'}">${this.escapeHtml(sword?.name||'None')}</span></div>
        <div class="stat-line"><span>Shield</span><span class="v ${shield?.rarity||'common'}">${this.escapeHtml(shield?.name||'None')}</span></div>
        <div class="stat-line"><span>Bow</span><span class="v ${bow?.rarity||'common'}">${this.escapeHtml(bow?.name||'None')}</span></div>
      </div>
      <div class="stats-card">
        <div class="stats-card-title">RECORD</div>
        <div class="stat-line"><span>Damage Dealt</span><span class="v">${Math.floor(p.stats.damageDealt)}</span></div>
        <div class="stat-line"><span>Damage Taken</span><span class="v">${Math.floor(p.stats.damageTaken)}</span></div>
        <div class="stat-line"><span>Towns Discovered</span><span class="v">${this.state.discoveredTowns.size} / ${this.state.world.towns.length}</span></div>
        <div class="stat-line"><span>Bosses Remaining</span><span class="v">${this.state.world.bossSites.filter(b=>!b.defeated).length}</span></div>
      </div>
    `;
  }

  // --------------------------
  // Combat / spawning
  // --------------------------
  spawnEnemy(forceType = null, pos = null) {
    if (this.state.enemies.length >= CONFIG.ENEMY_CAP) return null;
    const p = this.state.player;
    const spot = pos || findOpenSpot(this.state.world, p.x, p.y, CONFIG.SPAWN_RADIUS_MIN, CONFIG.SPAWN_RADIUS_MAX);
    if (!spot) return null;
    if (inTownSafeZone(this.state.world, spot.x, spot.y)) return null;

    const zone = getZone(this.state.world, spot.x, spot.y);
    const danger = zone.danger;
    // pick type based on danger
    let pool = ENEMY_TYPES.filter(t => {
      if (t.id === 'brute') return danger >= 2;
      if (t.id === 'spitter') return danger >= 2;
      if (t.id === 'wraith') return danger >= 2;
      return true;
    });
    if (typeof forceType === 'string') forceType = ENEMY_TYPES.find(t => t.id === forceType) || null;
    const type = forceType || choice(pool);
    const tier = 1 + (danger - 1) * 0.25 + (p.level - 1) * 0.06;
    const e = {
      id: Math.random().toString(36).slice(2),
      kind: type.id,
      name: type.name,
      isBoss: false,
      x: spot.x, y: spot.y,
      radius: type.radius,
      hp: Math.round(type.hp * tier),
      maxHp: Math.round(type.hp * tier),
      dmg: Math.round(type.dmg * (1 + (danger - 1) * 0.18 + (p.level - 1) * 0.03)),
      speed: type.speed * (1 + Math.random() * 0.08),
      souls: Math.round(type.souls * (1 + (danger - 1) * 0.2)),
      xp: Math.round(type.xp * (1 + (danger - 1) * 0.2)),
      color: type.color,
      aggro: type.aggro || 320,
      ranged: !!type.ranged,
      hitFlash: 0,
      attackCd: rand(0.3, 1.2),
      windup: 0,
      lungeTime: 0,
      vx: 0, vy: 0,
      facing: Math.random() * Math.PI * 2,
      anim: Math.random() * Math.PI * 2,
      dead: false,
    };
    this.state.enemies.push(e);
    return e;
  }

  spawnBoss(site) {
    const def = BOSSES.find(b => b.id === site.bossId);
    if (!def || site.defeated) return null;
    // clear existing boss of same type
    this.state.enemies = this.state.enemies.filter(e => !(e.isBoss && e.bossId === def.id));
    const e = {
      id: 'boss_' + def.id,
      kind: def.id,
      bossId: def.id,
      name: def.name,
      title: def.title,
      isBoss: true,
      x: site.x,
      y: site.y,
      radius: def.radius,
      hp: def.hp,
      maxHp: def.hp,
      dmg: def.dmg,
      speed: def.speed,
      souls: def.souls,
      xp: def.xp,
      color: def.color,
      aggro: 800,
      ranged: def.id === 'witch_of_cinders',
      hitFlash: 0,
      attackCd: 1.2,
      windup: 0,
      lungeTime: 0,
      vx: 0, vy: 0,
      facing: 0,
      anim: 0,
      dead: false,
      slamCd: 3.5,
      phase: 1,
    };
    this.state.enemies.push(e);
    this.state.bossActive = e;
    site.awakened = true;
    this.showBanner(def.name.toUpperCase(), def.title, 3200);
    return e;
  }

  checkBossAwaken() {
    const p = this.state.player;
    for (const site of this.state.world.bossSites) {
      if (site.defeated || site.awakened) continue;
      const d = dist(p, site);
      if (d < site.radius + 160) {
        this.spawnBoss(site);
      }
    }
    // if boss active but far away, keep it; if dead handled elsewhere
    if (this.state.bossActive && this.state.bossActive.dead) this.state.bossActive = null;
  }

  updateSpawning(dt) {
    this.state.lastSpawn -= dt;
    const p = this.state.player;
    const safe = inTownSafeZone(this.state.world, p.x, p.y);
    if (safe) return; // no spawns in town
    // scale with level a bit
    const target = Math.min(CONFIG.ENEMY_CAP, 28 + p.level * 2);
    if (this.state.lastSpawn <= 0 && this.state.enemies.filter(e => !e.isBoss).length < target) {
      // spawn a small pack sometimes
      const count = Math.random() < 0.25 ? 2 : 1;
      for (let i = 0; i < count; i++) this.spawnEnemy();
      this.state.lastSpawn = clamp(CONFIG.SPAWN_INTERVAL - p.level * 0.02, 0.45, 1.2);
    }
  }

  // --------------------------
  // Combat
  // --------------------------
  playerAttack() {
    const p = this.state.player;
    if (p.attackCooldown > 0 || p.dashTime > 0) return;
    p.attackCooldown = this.playerAttackCooldown(p);
    p.guarding = false;
    const range = 52;
    const arc = Math.PI * 0.7;
    const dmg = this.playerDamage(p);
    let hitAny = false;
    for (const e of this.state.enemies) {
      if (e.dead) continue;
      const d = dist(p, e);
      if (d > range + e.radius) continue;
      const a = angleTo(p, e);
      let diff = Math.atan2(Math.sin(a - p.facing), Math.cos(a - p.facing));
      if (Math.abs(diff) <= arc / 2) {
        this.damageEnemy(e, dmg, a, 180);
        hitAny = true;
      }
    }
    // slash particles
    for (let i = 0; i < 7; i++) {
      const a = p.facing + (Math.random() - 0.5) * arc;
      const r = 20 + Math.random() * 30;
      this.state.particles.push({
        x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r,
        vx: Math.cos(a) * 40, vy: Math.sin(a) * 40,
        life: 0.18 + Math.random() * 0.1, maxLife: 0.28, size: 2 + Math.random() * 2,
        color: '#e8dfc9'
      });
    }
    // chests can be smashed for souls
    for (const chest of this.state.world.chests) {
      if (chest.broken) continue;
      const d = dist(p, chest);
      if (d > range + 22) continue;
      const a = angleTo(p, chest);
      let diff = Math.atan2(Math.sin(a - p.facing), Math.cos(a - p.facing));
      if (Math.abs(diff) <= arc / 2 + 0.35) {
        this.damageChest(chest, dmg);
        hitAny = true;
      }
    }

    // small lunge
    moveWithCollision(this.state.world, p, Math.cos(p.facing) * 6, Math.sin(p.facing) * 6);
    if (!hitAny) {
      // whiff soundless feedback: tiny puff
      this.state.particles.push({x:p.x+Math.cos(p.facing)*26,y:p.y+Math.sin(p.facing)*26,vx:0,vy:0,life:0.12,maxLife:0.12,size:3,color:'#999'});
    }
  }

  damageChest(chest, amount) {
    if (chest.broken) return;
    chest.hp -= amount;
    chest.hitFlash = 0.12;
    this.spawnFloatText(chest.x, chest.y - 22, `${Math.round(amount)}`, '#f0d8b0');
    for (let i = 0; i < 4; i++) {
      const a = Math.random() * Math.PI * 2;
      this.state.particles.push({
        x: chest.x, y: chest.y - 4,
        vx: Math.cos(a) * 60, vy: Math.sin(a) * 60 - 30,
        life: 0.3, maxLife: 0.3, size: 2, color: '#b08a5a',
      });
    }
    if (chest.hp <= 0) this.breakChest(chest);
  }

  breakChest(chest) {
    if (chest.broken) return;
    chest.broken = true;
    chest.hp = 0;
    const p = this.state.player;
    const souls = chest.souls;
    p.souls += souls;
    this.giveXp(Math.round(souls * 0.35));
    this.spawnFloatText(chest.x, chest.y - 26, `+${souls} souls`, '#7fd9c8');
    this.state.camera.shake = 0.12;
    this.state.camera.shakeMag = 4;
    // splinter burst + golden coins
    this.burst(chest.x, chest.y - 4, '#a07a4a', 16, 110, 2.5);
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2;
      this.state.particles.push({
        x: chest.x, y: chest.y - 4,
        vx: Math.cos(a) * (40 + Math.random() * 90),
        vy: Math.sin(a) * (40 + Math.random() * 60) - 60,
        life: 0.5 + Math.random() * 0.3, maxLife: 0.8,
        size: 2 + Math.random() * 2, color: '#f4d98a',
      });
    }
    const el = document.getElementById('pickup-toast');
    if (el) {
      el.innerHTML = `<span class="loot-sub">CHEST PLUNDERED</span><span class="loot-name legendary">+${souls} Souls</span><span class="loot-sub">BROKEN OPEN</span>`;
      el.classList.remove('hidden');
      this.state.ui.toastTimer = 2600;
    }
    this.syncHUD();
    this.saveGame();
  }

  playerShoot() {
    const p = this.state.player;
    if (p.bowCooldown > 0 || p.dashTime > 0) return;
    p.bowCooldown = this.playerBowCooldown(p);
    p.guarding = false;

    // Auto-aim: snap to the best nearby enemy (prefers close targets in front)
    let aim = p.facing;
    let bestScore = Infinity;
    for (const e of this.state.enemies) {
      if (e.dead) continue;
      const d = dist(p, e);
      if (d > 620) continue;
      const a = angleTo(p, e);
      const diff = Math.abs(Math.atan2(Math.sin(a - p.facing), Math.cos(a - p.facing)));
      const score = d + diff * 110;
      if (score < bestScore) { bestScore = score; aim = a; }
    }
    p.facing = aim;
    p.dirX = Math.cos(aim);
    p.dirY = Math.sin(aim);

    const speed = 620;
    const dmg = this.playerBowDamage(p);
    this.state.projectiles.push({
      owner: 'player',
      x: p.x + Math.cos(aim) * 18,
      y: p.y + Math.sin(aim) * 18,
      vx: Math.cos(aim) * speed,
      vy: Math.sin(aim) * speed,
      radius: 4,
      dmg,
      life: 1.6,
      color: '#d8d2c0',
      pierce: 0,
    });
  }

  playerDash() {
    const p = this.state.player;
    if (p.dashCooldown > 0 || p.dashTime > 0) return;
    let dx = 0, dy = 0;
    const keys = this.state.input.keys;
    if (keys.has('w') || keys.has('arrowup')) dy -= 1;
    if (keys.has('s') || keys.has('arrowdown')) dy += 1;
    if (keys.has('a') || keys.has('arrowleft')) dx -= 1;
    if (keys.has('d') || keys.has('arrowright')) dx += 1;
    if (dx === 0 && dy === 0) { dx = Math.cos(p.facing); dy = Math.sin(p.facing); }
    const len = Math.hypot(dx, dy) || 1;
    p.dashDirX = dx / len; p.dashDirY = dy / len;
    p.dashTime = CONFIG.PLAYER_DASH_TIME;
    p.dashCooldown = CONFIG.PLAYER_DASH_COOLDOWN;
    p.invuln = Math.max(p.invuln, 0.18);
    p.guarding = false;
    this.burst(p.x, p.y, '#9fd7c8', 8, 40, 1.2);
  }

  damageEnemy(e, amount, angle, knock = 120) {
    if (e.dead) return;
    e.hp -= amount;
    e.hitFlash = 0.12;
    this.state.player.stats.damageDealt += amount;
    // knockback
    const k = knock / Math.max(40, e.radius * 2);
    e.x += Math.cos(angle) * k;
    e.y += Math.sin(angle) * k;
    // float text
    this.spawnFloatText(e.x, e.y - e.radius, `${Math.round(amount)}`, '#f0d8b0');
    // blood/ash particles
    for (let i = 0; i < 5; i++) {
      const a = angle + (Math.random() - 0.5) * 1.2;
      const sp = 30 + Math.random() * 80;
      this.state.particles.push({ x:e.x, y:e.y, vx:Math.cos(a)*sp, vy:Math.sin(a)*sp, life:0.25+Math.random()*0.2, maxLife:0.45, size:2+Math.random()*2.5, color: e.isBoss ? '#d8a090' : '#b89a8a' });
    }
    if (e.hp <= 0) this.killEnemy(e);
  }

  killEnemy(e) {
    if (e.dead) return;
    e.dead = true;
    e.hp = 0;
    const p = this.state.player;
    p.kills++;
    this.state.killCount++;
    p.souls += e.souls;
    this.giveXp(e.xp);
    this.spawnFloatText(e.x, e.y - 20, `+${e.souls} souls`, '#7fd9c8');

    // particles
    this.burst(e.x, e.y, e.color, e.isBoss ? 28 : 12, e.isBoss ? 140 : 70, e.isBoss ? 3 : 2);

    // drops
    this.dropLoot(e);

    if (e.isBoss) {
      p.stats.bossesSlain++;
      const site = this.state.world.bossSites.find(s => s.bossId === e.bossId);
      if (site) { site.defeated = true; site.awakened = false; }
      if (this.state.bossActive && this.state.bossActive.id === e.id) this.state.bossActive = null;
      this.showBanner('GREAT FOE SLAIN', `${e.name} has fallen`, 3200);
      // extra loot burst
      for (let i = 0; i < 2; i++) this.dropLoot(e, true);
      this.saveGame();
    }

    // remove from list later
  }

  dropLoot(e, bonus = false) {
    const p = this.state.player;
    const luck = p.stats.luck + (e.isBoss ? 15 : 0) + (bonus ? 10 : 0);
    const tierBonus = e.isBoss ? 2 : 0;
    // souls already given; drop equipment sometimes
    const dropChance = e.isBoss ? 1 : (0.18 + Math.min(0.18, p.level * 0.005));
    if (Math.random() > dropChance && !bonus) return;
    const type = choice(['sword','shield','bow']);
    // guarantee at least uncommon for bosses
    let rarity = null;
    if (e.isBoss) {
      const roll = Math.random();
      if (roll < 0.10) rarity = 'mythical';
      else if (roll < 0.28) rarity = 'legendary';
      else if (roll < 0.55) rarity = 'epic';
      else rarity = 'rare';
    }
    const item = makeItem(type, rarity, luck, tierBonus);
    this.state.loot.push({
      item,
      x: e.x + rand(-12, 12),
      y: e.y + rand(-12, 12),
      bob: Math.random() * Math.PI * 2,
      age: 0,
      ttl: 90,
    });
  }

  pickupLoot() {
    const p = this.state.player;
    for (const drop of this.state.loot) {
      if (drop.picked) continue;
      if (dist(p, drop) < 28) {
        drop.picked = true;
        this.addItemToInventory(drop.item);
        this.showLootToast(drop.item, 'Found');
        this.burst(drop.x, drop.y, drop.item.color, 10, 50, 1.5);
      }
    }
    this.state.loot = this.state.loot.filter(d => !d.picked && d.age < d.ttl);
  }

  damagePlayer(amount, sourceX, sourceY) {
    const p = this.state.player;
    if (p.invuln > 0 || this.state.mode !== 'playing') return;
    let final = amount;
    // guarding
    if (p.guarding) {
      const def = this.playerDefense(p);
      const blocked = Math.min(0.75, 0.35 + def * 0.006);
      final = Math.max(1, Math.round(amount * (1 - blocked)));
      this.spawnFloatText(p.x, p.y - 20, 'GUARDED', '#d7d2c0');
      // stamina-like guard cooldown penalty on big hit
      if (amount > 20) p.guardCooldown = Math.max(p.guardCooldown, 0.4);
    } else {
      const def = this.playerDefense(p);
      final = Math.max(1, Math.round(amount - def * 0.35));
    }
    p.hp -= final;
    p.stats.damageTaken += final;
    p.invuln = 0.35;
    this.state.camera.shake = 0.18;
    this.state.camera.shakeMag = 6;
    this.flashDamage();
    this.spawnFloatText(p.x, p.y - 24, `-${final}`, '#ff8a7a');
    this.burst(p.x, p.y, '#b05040', 8, 60, 1.8);
    // knockback
    if (sourceX !== undefined) {
      const a = Math.atan2(p.y - sourceY, p.x - sourceX);
      moveWithCollision(this.state.world, p, Math.cos(a) * 18, Math.sin(a) * 18);
    }
    if (p.hp <= 0) {
      p.hp = 0;
      this.die();
    }
    this.syncHUD();
  }

  die() {
    this.state.mode = 'dead';
    this.saveGame();
    const p = this.state.player;
    document.getElementById('death-stats').innerHTML = `
      <div>Level reached <span>${p.level}</span></div>
      <div>Enemies slain <span>${p.kills}</span></div>
      <div>Souls carried <span>${p.souls}</span></div>
      <div>Bosses slain <span>${p.stats.bossesSlain}</span></div>
    `;
    const quotes = [
      '"Even in ruin, the will endures."',
      '"The dark takes much, but not everything."',
      '"Rise. The realm is not finished with you."',
      '"A fallen soul is not a lost one."',
    ];
    document.getElementById('death-quote').textContent = choice(quotes);
    document.getElementById('death-screen').classList.remove('hidden');
  }

  respawn() {
    const p = this.state.player;
    // respawn at nearest discovered town, or first town
    let town = this.state.world.towns[0];
    let bestD = Infinity;
    for (const t of this.state.world.towns) {
      if (!this.state.discoveredTowns.has(t.id)) continue;
      const d = dist(p, t);
      if (d < bestD) { bestD = d; town = t; }
    }
    p.x = town.spawn.x; p.y = town.spawn.y;
    p.hp = Math.max(1, Math.floor(p.maxHp * 0.6));
    p.invuln = 1.5;
    // lose a bit of souls (souls-like penalty, gentle)
    const lost = Math.floor(p.souls * 0.15);
    p.souls -= lost;
    this.state.enemies = this.state.enemies.filter(e => e.isBoss && dist(e, p) < 1200); // clear nearby mobs
    this.state.projectiles = [];
    this.state.mode = 'playing';
    document.getElementById('death-screen').classList.add('hidden');
    this.showBanner('YOU RISE AGAIN', lost > 0 ? `${lost} souls were lost to the dark` : 'The town keeps you whole', 2200);
    this.syncHUD();
    this.saveGame();
  }

  // --------------------------
  // Effects
  // --------------------------
  burst(x, y, color, count, speed, size) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = Math.random() * speed;
      this.state.particles.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: 0.25 + Math.random() * 0.4,
        maxLife: 0.65,
        size: (Math.random() * size) + 1,
        color,
      });
    }
  }
  spawnFloatText(x, y, text, color) {
    this.state.floatTexts.push({ x, y, text, color, life: 0.9, maxLife: 0.9, vy: -28 });
  }
  showLootToast(item, verb='Found') {
    const el = document.getElementById('pickup-toast');
    el.innerHTML = `<span class="loot-sub">${verb.toUpperCase()}</span><span class="loot-name ${item.rarity}">${this.escapeHtml(item.name)}</span><span class="loot-sub ${item.rarity}">${item.rarityName.toUpperCase()} ${item.type.toUpperCase()}</span>`;
    el.classList.remove('hidden');
    this.state.ui.toastTimer = 2600;
  }
  showBanner(text, sub='', ms=2600) {
    const el = document.getElementById('wave-banner');
    el.innerHTML = `${this.escapeHtml(text)}${sub ? `<span class="sub">${this.escapeHtml(sub)}</span>` : ''}`;
    el.classList.remove('hidden');
    el.style.animation = 'none'; void el.offsetHeight; el.style.animation = '';
    this.state.ui.bannerTimer = ms;
  }
  flashDamage() {
    const el = document.getElementById('damage-flash');
    el.classList.add('active');
    setTimeout(() => el.classList.remove('active'), 90);
  }
  escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

  // --------------------------
  // Update
  // --------------------------
  update(dt) {
    if (this.state.mode !== 'playing') return;
    const p = this.state.player;
    this.state.time += dt;

    // UI timers (always tick)
    if (this.state.ui.toastTimer > 0) {
      this.state.ui.toastTimer -= dt * 1000;
      if (this.state.ui.toastTimer <= 0) document.getElementById('pickup-toast').classList.add('hidden');
    }
    if (this.state.ui.bannerTimer > 0) {
      this.state.ui.bannerTimer -= dt * 1000;
      if (this.state.ui.bannerTimer <= 0) document.getElementById('wave-banner').classList.add('hidden');
    }

    // Timers
    p.invuln = Math.max(0, p.invuln - dt);
    p.dashTime = Math.max(0, p.dashTime - dt);
    p.dashCooldown = Math.max(0, p.dashCooldown - dt);
    p.attackCooldown = Math.max(0, p.attackCooldown - dt);
    p.bowCooldown = Math.max(0, p.bowCooldown - dt);
    p.guardCooldown = Math.max(0, p.guardCooldown - dt);
    p.animTime += dt;

    // Pause world simulation while menu/dialogue is open
    const paused = this.state.ui.menuOpen || !!this.state.ui.dialogue;
    if (!paused) {
      this.handlePlayerInput(dt);
    } else {
      p.moving = false;
      p.guarding = false;
    }

    // Particles/float texts still animate for polish
    for (const part of this.state.particles) {
      part.x += part.vx * dt;
      part.y += part.vy * dt;
      part.vx *= 0.92;
      part.vy *= 0.92;
      part.life -= dt;
    }
    this.state.particles = this.state.particles.filter(p => p.life > 0);
    for (const ft of this.state.floatTexts) { ft.y += ft.vy * dt; ft.life -= dt; }
    this.state.floatTexts = this.state.floatTexts.filter(ft => ft.life > 0);

    // Chests settle after being struck
    for (const chest of this.state.world.chests) {
      chest.hitFlash = Math.max(0, (chest.hitFlash || 0) - dt);
    }

    // Camera
    this.updateCamera(dt);

    if (!paused) {
      // Enemies
      for (const e of this.state.enemies) this.updateEnemy(e, dt);
      this.state.enemies = this.state.enemies.filter(e => !e.dead);

      // Projectiles
      this.updateProjectiles(dt);

      // Loot pickup
      this.pickupLoot();
      for (const d of this.state.loot) d.age += dt;
      this.state.loot = this.state.loot.filter(d => d.age < d.ttl && !d.picked);

      // Spawning & bosses
      this.updateSpawning(dt);
      this.checkBossAwaken();

      // Town discovery
      for (const t of this.state.world.towns) {
        if (dist(p, t) < t.radius + 80 && !this.state.discoveredTowns.has(t.id)) {
          this.state.discoveredTowns.add(t.id);
          this.showBanner(t.name.toUpperCase(), 'A haven in the dark', 2600);
          this.saveGame();
        }
      }

      // periodic save
      this._saveAcc = (this._saveAcc || 0) + dt;
      if (this._saveAcc > 10) { this._saveAcc = 0; this.saveGame(); }
    }

    // HUD
    this.syncHUD();
  }

  handlePlayerInput(dt) {
    const p = this.state.player;
    const keys = this.state.input.keys;
    const mouse = this.state.input.mouse;

    // Facing toward mouse
    const mx = mouse.x + this.state.camera.x;
    const my = mouse.y + this.state.camera.y;
    p.facing = Math.atan2(my - p.y, mx - p.x);
    p.dirX = Math.cos(p.facing);
    p.dirY = Math.sin(p.facing);

    // Movement
    let dx = 0, dy = 0;
    if (keys.has('w') || keys.has('arrowup')) dy -= 1;
    if (keys.has('s') || keys.has('arrowdown')) dy += 1;
    if (keys.has('a') || keys.has('arrowleft')) dx -= 1;
    if (keys.has('d') || keys.has('arrowright')) dx += 1;
    p.moving = (dx !== 0 || dy !== 0);

    // Dash
    if (keys.has('shift') && p.dashCooldown <= 0 && p.dashTime <= 0) {
      this.playerDash();
    }

    if (p.dashTime > 0) {
      const sp = CONFIG.PLAYER_DASH_SPEED * dt;
      moveWithCollision(this.state.world, p, p.dashDirX * sp, p.dashDirY * sp);
      // trail
      if (Math.random() < 0.6) {
        this.state.particles.push({ x:p.x+rand(-6,6), y:p.y+rand(-6,6), vx:0,vy:0, life:0.2,maxLife:0.2, size:2+Math.random()*2, color:'#9fd7c8' });
      }
    } else {
      const len = Math.hypot(dx, dy) || 1;
      if (dx !== 0 || dy !== 0) {
        const sp = p.speed * dt;
        moveWithCollision(this.state.world, p, (dx / len) * sp, (dy / len) * sp);
      }
    }

    // Guard (space)
    p.guarding = (keys.has(' ') && p.guardCooldown <= 0 && p.dashTime <= 0);

    // Attacks
    if ((mouse.down || keys.has('j')) && !p.guarding) {
      this.playerAttack();
    }
    if ((mouse.right || keys.has('k')) && !p.guarding) {
      this.playerShoot();
    }
  }

  updateEnemy(e, dt) {
    e.anim += dt;
    e.hitFlash = Math.max(0, e.hitFlash - dt);
    e.attackCd = Math.max(0, e.attackCd - dt);
    e.windup = Math.max(0, e.windup - dt);
    e.lungeTime = Math.max(0, e.lungeTime - dt);

    const p = this.state.player;
    const d = dist(e, p);
    const safe = inTownSafeZone(this.state.world, e.x, e.y);

    // Don't chase into town too aggressively; but if player is outside, they still lurk at edge
    if (safe) {
      // wander away from town center
      const town = safe;
      const a = Math.atan2(e.y - town.y, e.x - town.x);
      moveWithCollision(this.state.world, e, Math.cos(a) * e.speed * 0.4 * dt, Math.sin(a) * e.speed * 0.4 * dt);
      return;
    }

    const aggro = e.aggro * (e.isBoss ? 1.5 : 1);
    if (d < aggro || e.isBoss) {
      e.facing = angleTo(e, p);

      // Bosses should be able to close distance and also pressure at range
      if (e.isBoss) {
        if (e.ranged && d > 160 && e.attackCd <= 0) {
          this.enemyShoot(e, p);
          e.attackCd = 1.0;
        }
        if (d > (e.radius + p.radius + 18)) {
          const sp = (e.lungeTime > 0 ? e.speed * 2.1 : e.speed) * dt;
          moveWithCollision(this.state.world, e, Math.cos(e.facing) * sp, Math.sin(e.facing) * sp);
        } else if (e.attackCd <= 0) {
          this.enemyMelee(e, p);
          e.attackCd = 0.9;
        }
      } else if (e.ranged && d < 340 && d > 140) {
        // keep distance and shoot
        if (e.attackCd <= 0) {
          this.enemyShoot(e, p);
          e.attackCd = 1.8;
        }
        // strafe
        const strafe = Math.sin(e.anim * 1.5) * e.speed * 0.4 * dt;
        moveWithCollision(this.state.world, e, Math.cos(e.facing + Math.PI/2) * strafe, Math.sin(e.facing + Math.PI/2) * strafe);
      } else if (d > (e.radius + p.radius + 18)) {
        const sp = (e.lungeTime > 0 ? e.speed * 2.2 : e.speed) * dt;
        moveWithCollision(this.state.world, e, Math.cos(e.facing) * sp, Math.sin(e.facing) * sp);
      } else {
        // attack
        if (e.attackCd <= 0) {
          this.enemyMelee(e, p);
          e.attackCd = 1.1;
        }
      }

      // boss special
      if (e.isBoss) {
        e.slamCd = Math.max(0, (e.slamCd || 0) - dt);
        if (e.slamCd <= 0 && d < 160) {
          // slam attack
          e.slamCd = 3.5;
          this.bossSlam(e);
        }
        // phase 2 at half hp
        if (e.hp < e.maxHp * 0.5 && e.phase === 1) {
          e.phase = 2;
          e.speed *= 1.2;
          e.attackCd = 0.2;
          this.showBanner(e.name.toUpperCase(), 'Its fury awakens', 1800);
        }
      }
    } else {
      // idle wander
      if (Math.random() < 0.01) e.wanderA = Math.random() * Math.PI * 2;
      if (e.wanderA !== undefined) {
        moveWithCollision(this.state.world, e, Math.cos(e.wanderA) * e.speed * 0.25 * dt, Math.sin(e.wanderA) * e.speed * 0.25 * dt);
      }
    }
  }

  enemyMelee(e, p) {
    const d = dist(e, p);
    if (d > e.radius + p.radius + 26) return;
    this.damagePlayer(e.dmg, e.x, e.y);
    // lunge feel
    e.lungeTime = 0.08;
  }

  enemyShoot(e, p) {
    const a = angleTo(e, p);
    const speed = e.isBoss ? 260 : 210;
    this.state.projectiles.push({
      owner: 'enemy',
      x: e.x + Math.cos(a) * (e.radius + 6),
      y: e.y + Math.sin(a) * (e.radius + 6),
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed,
      radius: e.isBoss ? 7 : 5,
      dmg: Math.round(e.dmg * 0.85),
      life: 2.5,
      color: e.isBoss ? '#ff9a7a' : '#9ad08a',
    });
  }

  bossSlam(e) {
    // AoE ring
    this.burst(e.x, e.y, '#d8b090', 20, 120, 3);
    this.state.camera.shake = 0.25; this.state.camera.shakeMag = 8;
    const p = this.state.player;
    const d = dist(e, p);
    if (d < 120) {
      this.damagePlayer(Math.round(e.dmg * 1.2), e.x, e.y);
    }
    // spawn a couple of adds
    if (this.state.enemies.filter(x=>!x.isBoss).length < CONFIG.ENEMY_CAP - 2) {
      for (let i = 0; i < 2; i++) {
        const a = Math.random() * Math.PI * 2;
        this.spawnEnemy(null, { x: e.x + Math.cos(a)*80, y: e.y + Math.sin(a)*80 });
      }
    }
  }

  updateProjectiles(dt) {
    const p = this.state.player;
    for (const pr of this.state.projectiles) {
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      pr.life -= dt;

      // hit walls
      const tx = Math.floor(pr.x / T);
      const ty = Math.floor(pr.y / T);
      if (!this.state.world.inBounds(tx, ty)) { pr.life = 0; continue; }
      const tile = this.state.world.get(tx, ty);
      const info = TILE_INFO[tile];
      if (!info || !info.walkable) {
        pr.life = 0;
        this.burst(pr.x, pr.y, '#aaa08a', 4, 40, 1.5);
        continue;
      }

      if (pr.owner === 'player') {
        let hitSomething = false;
        for (const e of this.state.enemies) {
          if (e.dead) continue;
          if (dist(pr, e) < pr.radius + e.radius) {
            this.damageEnemy(e, pr.dmg, Math.atan2(pr.vy, pr.vx), 120);
            pr.life = 0;
            hitSomething = true;
            break;
          }
        }
        if (!hitSomething) {
          for (const chest of this.state.world.chests) {
            if (chest.broken) continue;
            if (dist(pr, chest) < pr.radius + 18) {
              this.damageChest(chest, pr.dmg);
              pr.life = 0;
              break;
            }
          }
        }
      } else if (pr.owner === 'enemy') {
        if (dist(pr, p) < pr.radius + p.radius) {
          this.damagePlayer(pr.dmg, pr.x, pr.y);
          pr.life = 0;
        }
      }
    }
    this.state.projectiles = this.state.projectiles.filter(pr => pr.life > 0);
  }

  // --------------------------
  // Camera
  // --------------------------
  centerCameraOnPlayer() {
    const p = this.state.player;
    this.state.camera.x = p.x - this.W() / 2;
    this.state.camera.y = p.y - this.H() / 2;
    this.clampCamera();
  }
  clampCamera() {
    const cam = this.state.camera;
    const world = this.state.world;
    cam.x = clamp(cam.x, 0, Math.max(0, world.widthPx - this.W()));
    cam.y = clamp(cam.y, 0, Math.max(0, world.heightPx - this.H()));
  }
  updateCamera(dt) {
    const p = this.state.player;
    const cam = this.state.camera;
    const targetX = p.x - this.W() / 2;
    const targetY = p.y - this.H() / 2;
    cam.x = lerp(cam.x, targetX, 0.1);
    cam.y = lerp(cam.y, targetY, 0.1);
    cam.shake = Math.max(0, cam.shake - dt);
    this.clampCamera();
  }

  // --------------------------
  // Rendering
  // --------------------------
  draw() {
    const ctx = this.ctx;
    const w = this.W(), h = this.H();
    ctx.clearRect(0, 0, w, h);

    if (this.state.mode === 'title') {
      this.renderTitle(performance.now());
      return;
    }

    const world = this.state.world;
    const cam = this.state.camera;
    let shakeX = 0, shakeY = 0;
    if (cam.shake > 0) {
      shakeX = (Math.random() - 0.5) * cam.shakeMag;
      shakeY = (Math.random() - 0.5) * cam.shakeMag;
    }

    ctx.save();
    ctx.translate(-Math.floor(cam.x + shakeX), -Math.floor(cam.y + shakeY));

    this.drawTiles(ctx, cam, w, h);
    this.drawGroundDetails(ctx, cam, w, h);
    this.drawLoot(ctx);
    this.drawTowns(ctx);
    this.drawChests(ctx);
    this.drawNPCs(ctx);
    this.drawShadowsAndEntities(ctx);
    this.drawProjectiles(ctx);
    this.drawParticles(ctx);
    this.drawFloatTexts(ctx);
    this.drawBossArenaFX(ctx);

    ctx.restore();

    this.drawMinimap();
  }

  drawTiles(ctx, cam, w, h) {
    const world = this.state.world;
    const startX = clamp(Math.floor(cam.x / T) - 1, 0, world.w - 1);
    const startY = clamp(Math.floor(cam.y / T) - 1, 0, world.h - 1);
    const endX = clamp(Math.floor((cam.x + w) / T) + 2, 0, world.w - 1);
    const endY = clamp(Math.floor((cam.y + h) / T) + 2, 0, world.h - 1);

    for (let y = startY; y <= endY; y++) {
      for (let x = startX; x <= endX; x++) {
        const tile = world.get(x, y);
        const px = x * T;
        const py = y * T;
        let color = this.tileColor(tile, x, y);
        ctx.fillStyle = color;
        ctx.fillRect(px, py, T, T);

        // subtle texture
        const n = hash2(x * 13.7, y * 9.3);
        if (tile === TILE.GRASS || tile === TILE.DARK_GRASS || tile === TILE.BOG) {
          // grass blades
          ctx.fillStyle = n > 0.5 ? 'rgba(20,35,18,0.22)' : 'rgba(120,160,100,0.06)';
          ctx.fillRect(px + ((n * 40) % 40) + 4, py + ((n * 70) % 36) + 4, 2, 2);
          if (n > 0.8) ctx.fillRect(px + 10 + (n*20)%20, py + 8 + (n*15)%20, 2, 5);
        } else if (tile === TILE.DIRT || tile === TILE.PATH) {
          ctx.fillStyle = 'rgba(0,0,0,0.08)';
          if (n > 0.7) ctx.fillRect(px + (n*30)%30, py + (n*20)%30, 3, 2);
          if (n < 0.15) ctx.fillStyle = 'rgba(255,220,170,0.05)';
          if (n < 0.15) ctx.fillRect(px + (n*50)%30, py + (n*40)%30, 4, 3);
        } else if (tile === TILE.STONE) {
          ctx.fillStyle = 'rgba(0,0,0,0.12)';
          ctx.fillRect(px, py + T - 2, T, 2);
          ctx.fillStyle = 'rgba(255,255,255,0.04)';
          ctx.fillRect(px + 2, py + 2, T - 10, 2);
        } else if (tile === TILE.WATER) {
          const wave = Math.sin(this.state.time * 1.2 + x * 0.6 + y * 0.3) * 0.5 + 0.5;
          ctx.fillStyle = `rgba(120,180,220,${0.05 + wave * 0.06})`;
          ctx.fillRect(px + 4, py + 10 + wave * 6, 18, 2);
          ctx.fillRect(px + 20, py + 26 - wave * 4, 14, 2);
        } else if (tile === TILE.FLOOR) {
          ctx.fillStyle = 'rgba(0,0,0,0.12)';
          ctx.fillRect(px, py, T-1, 1);
          ctx.fillRect(px, py, 1, T-1);
          if (n > 0.85) { ctx.fillStyle = 'rgba(255,255,255,0.03)'; ctx.fillRect(px+6, py+6, 10, 10); }
        } else if (tile === TILE.WALL) {
          ctx.fillStyle = '#2f2b2f';
          ctx.fillRect(px, py, T, T);
          ctx.fillStyle = '#4a4548';
          ctx.fillRect(px + 1, py + 1, T - 2, T - 8);
          ctx.fillStyle = 'rgba(0,0,0,0.25)';
          ctx.fillRect(px, py + T - 6, T, 6);
          ctx.fillStyle = 'rgba(255,255,255,0.04)';
          ctx.fillRect(px + 3, py + 3, T - 6, 3);
        } else if (tile === TILE.SAND) {
          ctx.fillStyle = 'rgba(0,0,0,0.05)';
          if (n > 0.6) ctx.fillRect(px + (n*30)%30, py + (n*25)%25, 2, 2);
        }

        // tree / rock / ruin as solid blockers drawn on tile layer for base
        if (tile === TILE.TREE) {
          // ground under tree
          ctx.fillStyle = '#2f4a32';
          ctx.fillRect(px, py, T, T);
        } else if (tile === TILE.ROCK) {
          ctx.fillStyle = '#5a5658';
          ctx.fillRect(px, py, T, T);
        } else if (tile === TILE.RUIN) {
          ctx.fillStyle = '#4f4a4d';
          ctx.fillRect(px, py, T, T);
        }
      }
    }
  }

  tileColor(tile, x, y) {
    const n = hash2(x * 0.9, y * 1.3);
    switch (tile) {
      case TILE.GRASS: return n > 0.6 ? '#425f3d' : (n > 0.3 ? '#3d5838' : '#3a5436');
      case TILE.DARK_GRASS: return n > 0.5 ? '#2f4a32' : '#2a422d';
      case TILE.DIRT: return n > 0.5 ? '#5a4a3a' : '#544536';
      case TILE.STONE: return n > 0.5 ? '#5f5f64' : '#57575c';
      case TILE.WATER: return '#264a66';
      case TILE.SAND: return n > 0.5 ? '#7a6a52' : '#74644d';
      case TILE.FLOOR: return n > 0.5 ? '#5a514a' : '#554c46';
      case TILE.WALL: return '#3a363a';
      case TILE.PATH: return n > 0.5 ? '#6a5a48' : '#645544';
      case TILE.TREE: return '#2f4a32';
      case TILE.ROCK: return '#676467';
      case TILE.RUIN: return '#5a5558';
      case TILE.BOG: return n > 0.5 ? '#3f4a3a' : '#3a4536';
      default: return '#333';
    }
  }

  drawGroundDetails(ctx, cam, w, h) {
    // Draw tree/rock/ruin sprites on top of ground tiles (simple painterly pixel style)
    const world = this.state.world;
    const startX = clamp(Math.floor(cam.x / T) - 2, 0, world.w - 1);
    const startY = clamp(Math.floor(cam.y / T) - 2, 0, world.h - 1);
    const endX = clamp(Math.floor((cam.x + w) / T) + 2, 0, world.w - 1);
    const endY = clamp(Math.floor((cam.y + h) / T) + 2, 0, world.h - 1);

    // Collect decor-like tiles to draw in y-order
    const items = [];
    for (let y = startY; y <= endY; y++) {
      for (let x = startX; x <= endX; x++) {
        const tile = world.get(x, y);
        if (tile === TILE.TREE || tile === TILE.ROCK || tile === TILE.RUIN) {
          items.push({ x, y, tile });
        }
      }
    }
    // sort by y for simple depth
    items.sort((a,b) => a.y - b.y);

    for (const it of items) {
      const px = it.x * T + T/2;
      const py = it.y * T + T/2;
      if (it.tile === TILE.TREE) this.drawTree(ctx, px, py, it.x, it.y);
      else if (it.tile === TILE.ROCK) this.drawRock(ctx, px, py, it.x, it.y);
      else if (it.tile === TILE.RUIN) this.drawRuin(ctx, px, py, it.x, it.y);
    }
  }

  drawTree(ctx, x, y, tx, ty) {
    const n = hash2(tx * 3.1, ty * 5.7);
    const sway = Math.sin(this.state.time * 0.8 + n * 6) * 2;
    // shadow
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.ellipse(x + 4, y + 16, 18, 8, 0, 0, Math.PI*2);
    ctx.fill();
    // trunk
    ctx.fillStyle = '#3a2a22';
    ctx.fillRect(x - 5, y - 6, 10, 24);
    ctx.fillStyle = '#2a1e18';
    ctx.fillRect(x - 2, y - 4, 4, 20);
    // canopy layers (dark hollow-knight-ish silhouette with highlights)
    const leaf = n > 0.5 ? '#223a24' : '#1e3322';
    const leaf2 = n > 0.5 ? '#2f5233' : '#29472d';
    ctx.fillStyle = leaf;
    this.blob(ctx, x + sway, y - 26, 26, 20);
    this.blob(ctx, x - 14 + sway*0.7, y - 14, 18, 16);
    this.blob(ctx, x + 14 + sway*0.7, y - 12, 18, 16);
    ctx.fillStyle = leaf2;
    this.blob(ctx, x + sway*1.1, y - 32, 18, 14);
    this.blob(ctx, x - 10 + sway, y - 20, 12, 10);
    // top highlight
    ctx.fillStyle = 'rgba(120,170,110,0.12)';
    this.blob(ctx, x + sway*1.2 - 4, y - 36, 10, 7);
  }

  blob(ctx, x, y, rx, ry) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI*2);
    ctx.fill();
  }

  drawRock(ctx, x, y, tx, ty) {
    const n = hash2(tx * 2.2, ty * 4.4);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath(); ctx.ellipse(x+3, y+10, 18, 8, 0, 0, Math.PI*2); ctx.fill();
    ctx.fillStyle = '#5a575a';
    ctx.beginPath();
    ctx.moveTo(x - 16, y + 10);
    ctx.lineTo(x - 10, y - 6 - n*6);
    ctx.lineTo(x + 2, y - 12 - n*4);
    ctx.lineTo(x + 16, y - 2);
    ctx.lineTo(x + 18, y + 10);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#767276';
    ctx.beginPath();
    ctx.moveTo(x - 8, y + 8);
    ctx.lineTo(x - 4, y - 4 - n*4);
    ctx.lineTo(x + 8, y - 6);
    ctx.lineTo(x + 14, y + 8);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.25)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  drawRuin(ctx, x, y) {
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.fillRect(x - 14, y + 4, 28, 10);
    ctx.fillStyle = '#5a5558';
    ctx.fillRect(x - 14, y - 14, 10, 28);
    ctx.fillRect(x + 2, y - 8, 12, 22);
    ctx.fillStyle = '#6a6568';
    ctx.fillRect(x - 12, y - 12, 6, 8);
    ctx.fillRect(x + 4, y - 6, 8, 6);
    ctx.fillStyle = '#3e3a3d';
    ctx.fillRect(x - 6, y + 2, 10, 4);
  }

  drawTowns(ctx) {
    // Draw town signs/ambient glows
    for (const town of this.state.world.towns) {
      // warm lantern glow in center
      const g = ctx.createRadialGradient(town.x, town.y, 10, town.x, town.y, 140);
      g.addColorStop(0, 'rgba(255,190,120,0.10)');
      g.addColorStop(0.5, 'rgba(255,160,90,0.04)');
      g.addColorStop(1, 'rgba(255,160,90,0)');
      ctx.fillStyle = g;
      ctx.fillRect(town.x - 150, town.y - 150, 300, 300);

      // small lantern posts
      for (const off of [[-60,-40],[60,-40],[-60,50],[60,50],[0,-70]]) {
        const lx = town.x + off[0];
        const ly = town.y + off[1];
        ctx.fillStyle = '#2a2522';
        ctx.fillRect(lx-2, ly-10, 4, 26);
        const flicker = 0.7 + Math.sin(this.state.time * 3 + lx) * 0.15;
        ctx.fillStyle = `rgba(255,180,100,${0.25 * flicker})`;
        ctx.beginPath(); ctx.arc(lx, ly-14, 12, 0, Math.PI*2); ctx.fill();
        ctx.fillStyle = '#ffcc88';
        ctx.fillRect(lx-3, ly-16, 6, 6);
      }

      // name banner when nearby
      const d = dist(this.state.player, town);
      if (d < 420) {
        ctx.save();
        ctx.globalAlpha = clamp(1 - (d - 220) / 200, 0, 1) * 0.9;
        ctx.font = '14px Cinzel, serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#d7c8a0';
        ctx.fillText(town.name, town.x, town.y - 110);
        ctx.restore();
      }
    }
  }

  drawChests(ctx) {
    for (const chest of this.state.world.chests) {
      const bob = chest.broken ? 0 : Math.sin(this.state.time * 2 + chest.bob) * 1.5;
      const x = chest.x;
      const y = chest.y + bob;

      // shadow
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.beginPath();
      ctx.ellipse(x, chest.y + 12, 15, 6, 0, 0, Math.PI * 2);
      ctx.fill();

      if (chest.broken) {
        // splintered remains
        ctx.fillStyle = '#3a2c22';
        ctx.fillRect(x - 14, y - 2, 28, 10);
        ctx.fillStyle = '#241a14';
        ctx.fillRect(x - 11, y - 4, 22, 5);
        ctx.fillStyle = '#5a4632';
        ctx.fillRect(x - 16, y + 6, 8, 4);
        ctx.fillRect(x + 9, y + 5, 7, 4);
        ctx.strokeStyle = 'rgba(215,180,106,0.25)';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(x - 10, y + 2); ctx.lineTo(x + 10, y + 5); ctx.stroke();
        continue;
      }

      // golden glow around intact chest
      const glow = 0.16 + Math.sin(this.state.time * 2.4 + chest.bob) * 0.05;
      ctx.save();
      ctx.globalAlpha = glow;
      ctx.fillStyle = '#f4d98a';
      ctx.beginPath(); ctx.arc(x, y - 2, 26, 0, Math.PI * 2); ctx.fill();
      ctx.restore();

      if (chest.hitFlash > 0) ctx.filter = 'brightness(1.7)';

      // body
      ctx.fillStyle = '#6a4a2c';
      this.roundRect(ctx, x - 14, y - 8, 28, 18, 3); ctx.fill();
      // lid
      ctx.fillStyle = '#7a5836';
      this.roundRect(ctx, x - 14, y - 13, 28, 9, 4); ctx.fill();
      // dark banding
      ctx.fillStyle = '#3a2a1c';
      ctx.fillRect(x - 14, y - 5, 28, 3);
      ctx.fillRect(x - 15, y - 12, 3, 21);
      ctx.fillRect(x + 12, y - 12, 3, 21);
      // gold trim
      ctx.strokeStyle = '#c8a050';
      ctx.lineWidth = 1.5;
      this.roundRect(ctx, x - 14, y - 13, 28, 22, 4); ctx.stroke();
      // lock
      ctx.fillStyle = '#e8c060';
      ctx.fillRect(x - 3, y - 6, 6, 7);
      ctx.fillStyle = '#7a5a20';
      ctx.fillRect(x - 1, y - 3, 2, 3);
      // tiny sparkle
      const sp = Math.sin(this.state.time * 3 + chest.bob);
      if (sp > 0.6) {
        ctx.fillStyle = 'rgba(255,240,200,0.8)';
        ctx.fillRect(x + 8, y - 14, 2, 2);
        ctx.fillRect(x + 10, y - 16, 1, 1);
      }

      ctx.filter = 'none';

      // damage bar
      if (chest.hp < chest.maxHp) {
        ctx.fillStyle = 'rgba(0,0,0,0.7)';
        ctx.fillRect(x - 16, y - 22, 32, 4);
        ctx.fillStyle = '#c8a050';
        ctx.fillRect(x - 16, y - 22, 32 * clamp(chest.hp / chest.maxHp, 0, 1), 4);
      }

      // hint when close
      const d = dist(this.state.player, chest);
      if (d < 90) {
        ctx.save();
        ctx.globalAlpha = clamp(1 - (d - 60) / 30, 0.25, 1);
        ctx.font = '9px Cinzel, serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#e8d8b0';
        ctx.fillText('STRIKE TO BREAK', x, y - 30);
        ctx.restore();
      }
    }
  }

  drawNPCs(ctx) {
    for (const npc of this.state.npcs) {
      const bob = Math.sin(this.state.time * 1.8 + npc.bob) * 2;
      // shadow
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.beginPath(); ctx.ellipse(npc.x, npc.y + 14, 12, 5, 0, 0, Math.PI*2); ctx.fill();

      // cloak/body
      ctx.fillStyle = '#2a262d';
      this.roundRect(ctx, npc.x - 10, npc.y - 12 + bob, 20, 24, 6);
      ctx.fill();
      // cloak highlight
      ctx.fillStyle = '#3a3440';
      this.roundRect(ctx, npc.x - 8, npc.y - 10 + bob, 10, 20, 5);
      ctx.fill();
      // hood
      ctx.fillStyle = '#1f1c22';
      ctx.beginPath();
      ctx.arc(npc.x, npc.y - 16 + bob, 9, Math.PI, 0);
      ctx.lineTo(npc.x + 9, npc.y - 8 + bob);
      ctx.lineTo(npc.x - 9, npc.y - 8 + bob);
      ctx.closePath();
      ctx.fill();
      // face glow
      ctx.fillStyle = npc.color || '#d7b46a';
      ctx.globalAlpha = 0.18;
      ctx.beginPath(); ctx.arc(npc.x, npc.y - 14 + bob, 8, 0, Math.PI*2); ctx.fill();
      ctx.globalAlpha = 1;
      // eyes
      ctx.fillStyle = '#f2e6c8';
      ctx.fillRect(npc.x - 3, npc.y - 16 + bob, 2, 2);
      ctx.fillRect(npc.x + 2, npc.y - 16 + bob, 2, 2);

      // name
      const d = dist(this.state.player, npc);
      if (d < 140) {
        ctx.save();
        ctx.globalAlpha = clamp(1 - (d - 80) / 60, 0.2, 1);
        ctx.font = '10px Cinzel, serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#d7c8a0';
        ctx.fillText(npc.name, npc.x, npc.y - 34 + bob);
        ctx.restore();
      }
    }
  }

  drawLoot(ctx) {
    for (const drop of this.state.loot) {
      if (drop.picked) continue;
      const bob = Math.sin(this.state.time * 3 + drop.bob) * 3;
      const c = drop.item.color || '#d7b46a';
      // glow
      ctx.save();
      ctx.globalAlpha = 0.25 + Math.sin(this.state.time * 3 + drop.bob) * 0.08;
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.arc(drop.x, drop.y - 6 + bob, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // shadow
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.beginPath();
      ctx.ellipse(drop.x, drop.y + 9, 9, 4, 0, 0, Math.PI * 2);
      ctx.fill();

      // item glyph
      ctx.save();
      ctx.translate(drop.x, drop.y - 6 + bob);
      ctx.strokeStyle = c;
      ctx.fillStyle = c;
      ctx.lineWidth = 2;
      if (drop.item.type === 'sword') {
        ctx.beginPath(); ctx.moveTo(-5, 6); ctx.lineTo(6, -8); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-7, 4); ctx.lineTo(-3, 8); ctx.stroke();
      } else if (drop.item.type === 'shield') {
        ctx.beginPath();
        ctx.moveTo(0, -8); ctx.lineTo(7, -5); ctx.lineTo(6, 4);
        ctx.quadraticCurveTo(0, 9, -6, 4); ctx.lineTo(-7, -5);
        ctx.closePath(); ctx.stroke();
      } else {
        ctx.beginPath(); ctx.arc(-3, 0, 7, -1.1, 1.1); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(3, -7); ctx.lineTo(3, 7); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(3, 0); ctx.lineTo(9, 0); ctx.stroke();
      }
      ctx.restore();
    }
  }

  drawShadowsAndEntities(ctx) {
    // gather entities for y-sorting
    const list = [];
    list.push({ type: 'player', y: this.state.player.y, ref: this.state.player });
    for (const e of this.state.enemies) list.push({ type: 'enemy', y: e.y, ref: e });
    list.sort((a,b) => a.y - b.y);

    for (const item of list) {
      if (item.type === 'player') this.drawPlayer(ctx, item.ref);
      else this.drawEnemy(ctx, item.ref);
    }
  }

  drawPlayer(ctx, p) {
    const bob = p.moving ? Math.sin(p.animTime * 10) * 2 : Math.sin(p.animTime * 2) * 1;
    const dir = Math.cos(p.facing) >= 0 ? 1 : -1;

    // shadow
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.ellipse(p.x, p.y + 14, 13, 5, 0, 0, Math.PI*2); ctx.fill();

    // dash ghost
    if (p.dashTime > 0) {
      ctx.globalAlpha = 0.25;
      ctx.fillStyle = '#7fd9c8';
      ctx.beginPath(); ctx.ellipse(p.x - p.dashDirX*12, p.y - p.dashDirY*12 + bob, 10, 14, 0, 0, Math.PI*2); ctx.fill();
      ctx.globalAlpha = 1;
    }

    // cloak
    ctx.save();
    ctx.translate(p.x, p.y + bob);
    if (dir < 0) ctx.scale(-1, 1);

    // back cloak
    ctx.fillStyle = '#1e1a24';
    this.roundRect(ctx, -10, -10, 20, 24, 6); ctx.fill();
    // body
    ctx.fillStyle = '#3a3442';
    this.roundRect(ctx, -8, -10, 16, 20, 5); ctx.fill();
    // chest highlight
    ctx.fillStyle = '#4a4255';
    this.roundRect(ctx, -6, -8, 8, 10, 4); ctx.fill();
    // belt
    ctx.fillStyle = '#8a6f3a';
    ctx.fillRect(-8, 4, 16, 3);
    // legs
    ctx.fillStyle = '#2a2630';
    const leg = p.moving ? Math.sin(p.animTime * 10) * 3 : 0;
    ctx.fillRect(-6, 8, 4, 8 + leg);
    ctx.fillRect(2, 8, 4, 8 - leg);

    // head/hood
    ctx.fillStyle = '#1a1820';
    ctx.beginPath();
    ctx.arc(0, -16, 8, Math.PI, 0);
    ctx.lineTo(8, -8);
    ctx.lineTo(-8, -8);
    ctx.closePath(); ctx.fill();
    // face
    ctx.fillStyle = '#1f1d24';
    ctx.beginPath(); ctx.ellipse(0, -14, 5, 5, 0, 0, Math.PI*2); ctx.fill();
    // eyes
    ctx.fillStyle = '#e8dfc9';
    ctx.fillRect(-3, -15, 2, 1.5);
    ctx.fillRect(1, -15, 2, 1.5);

    // shield (when guarding or just equipped)
    const shield = p.equipment.shield;
    if (p.guarding) {
      ctx.fillStyle = '#6a665f';
      ctx.beginPath();
      ctx.moveTo(10, -14); ctx.lineTo(18, -8); ctx.lineTo(18, 6); ctx.lineTo(10, 12); ctx.lineTo(6, 0); ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = shield ? shield.color : '#b8b2a6';
      ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = 'rgba(127,217,200,0.12)';
      ctx.fill();
    } else if (shield) {
      // shield on back
      ctx.fillStyle = '#5a5658';
      ctx.beginPath();
      ctx.moveTo(-12, -10); ctx.lineTo(-6, -14); ctx.lineTo(-4, -2); ctx.lineTo(-6, 8); ctx.lineTo(-12, 4); ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(215,180,106,0.3)';
      ctx.lineWidth = 1; ctx.stroke();
    }

    // sword / attack swing
    const sword = p.equipment.sword;
    const atkT = 1 - clamp(p.attackCooldown / Math.max(0.01, this.playerAttackCooldown(p)), 0, 1);
    if (p.attackCooldown > 0 && atkT < 0.5) {
      // swing arc
      const swing = -0.8 + atkT * 4;
      ctx.save();
      ctx.rotate(swing * 0.5);
      ctx.strokeStyle = sword ? sword.color : '#d8d2c0';
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(6, -4); ctx.lineTo(30, -18); ctx.stroke();
      ctx.strokeStyle = '#f0e8d8';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(7, -3); ctx.lineTo(28, -16); ctx.stroke();
      // hilt
      ctx.strokeStyle = '#8a6f3a'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(4, -2); ctx.lineTo(8, -6); ctx.stroke();
      ctx.restore();
    } else if (sword) {
      // sword at rest
      ctx.strokeStyle = sword.color || '#b8b2a6';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(8, 6); ctx.lineTo(18, -10); ctx.stroke();
      ctx.strokeStyle = '#8a6f3a'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(7, 4); ctx.lineTo(11, 2); ctx.stroke();
    }

    ctx.restore();

    // player name (small)
    // hit flash
    if (p.invuln > 0 && Math.floor(p.invuln * 20) % 2 === 0) {
      ctx.save();
      ctx.globalAlpha = 0.15;
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(p.x, p.y - 2 + bob, 18, 0, Math.PI*2); ctx.fill();
      ctx.restore();
    }
  }

  drawEnemy(ctx, e) {
    const bob = Math.sin(e.anim * (e.isBoss ? 2 : 4)) * (e.isBoss ? 3 : 2);
    const dir = Math.cos(e.facing) >= 0 ? 1 : -1;

    // shadow
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath(); ctx.ellipse(e.x, e.y + e.radius * 0.9, e.radius * 1.1, e.radius * 0.45, 0, 0, Math.PI*2); ctx.fill();

    ctx.save();
    ctx.translate(e.x, e.y + bob);
    if (dir < 0) ctx.scale(-1, 1);

    if (e.hitFlash > 0) ctx.filter = 'brightness(1.8)';

    if (e.isBoss) {
      this.drawBossBody(ctx, e);
    } else {
      this.drawMinionBody(ctx, e);
    }

    ctx.filter = 'none';
    ctx.restore();

    // HP bar for damaged enemies / bosses
    if (e.isBoss || e.hp < e.maxHp) {
      const bw = e.isBoss ? 90 : 34;
      const bh = e.isBoss ? 6 : 4;
      const yy = e.y - e.radius - (e.isBoss ? 22 : 14) + bob;
      ctx.fillStyle = 'rgba(0,0,0,0.7)';
      ctx.fillRect(e.x - bw/2 - 1, yy - 1, bw + 2, bh + 2);
      ctx.fillStyle = '#5a1e1e';
      ctx.fillRect(e.x - bw/2, yy, bw, bh);
      ctx.fillStyle = e.isBoss ? '#e06050' : '#c85a4a';
      ctx.fillRect(e.x - bw/2, yy, bw * clamp(e.hp / e.maxHp, 0, 1), bh);
      if (e.isBoss) {
        ctx.font = '9px Cinzel, serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#e8d8c8';
        ctx.fillText(e.name, e.x, yy - 6);
      }
    }
  }

  drawMinionBody(ctx, e) {
    const c = e.color;
    const r = e.radius;
    // body
    ctx.fillStyle = this.shade(c, -25);
    this.roundRect(ctx, -r*0.8, -r*0.4, r*1.6, r*1.5, 5); ctx.fill();
    // torso
    ctx.fillStyle = c;
    this.roundRect(ctx, -r*0.7, -r*0.6, r*1.4, r*1.2, 4); ctx.fill();
    // head
    ctx.fillStyle = this.shade(c, -15);
    ctx.beginPath();
    ctx.arc(0, -r*0.95, r*0.65, Math.PI, 0);
    ctx.lineTo(r*0.65, -r*0.35);
    ctx.quadraticCurveTo(0, -r*0.1, -r*0.65, -r*0.35);
    ctx.closePath(); ctx.fill();
    // eyes
    ctx.fillStyle = '#f2d8b0';
    if (e.kind === 'wraith') ctx.fillStyle = '#a8d8ff';
    if (e.kind === 'spitter') ctx.fillStyle = '#b8f0a0';
    ctx.fillRect(-r*0.32, -r*1.0, r*0.18, r*0.14);
    ctx.fillRect(r*0.14, -r*1.0, r*0.18, r*0.14);
    // weapon/limb detail
    ctx.strokeStyle = this.shade(c, 20);
    ctx.lineWidth = 2;
    if (e.kind === 'crawler') {
      // claws
      ctx.beginPath(); ctx.moveTo(r*0.5, -r*0.1); ctx.lineTo(r*1.1, r*0.2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-r*0.5, -r*0.1); ctx.lineTo(-r*1.1, r*0.2); ctx.stroke();
    } else if (e.kind === 'brute') {
      // big arm
      ctx.fillStyle = this.shade(c, -35);
      ctx.fillRect(r*0.4, -r*0.3, r*0.9, r*0.7);
      ctx.strokeStyle = '#6a5a52';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(r*0.9, -r*0.6); ctx.lineTo(r*1.4, r*0.5); ctx.stroke();
    } else if (e.kind === 'wraith') {
      // wispy tail
      ctx.fillStyle = this.shade(c, -30);
      ctx.beginPath();
      ctx.moveTo(-r*0.6, r*0.6);
      ctx.quadraticCurveTo(-r*0.2, r*1.4, r*0.5, r*0.7);
      ctx.lineTo(r*0.5, r*0.2);
      ctx.closePath(); ctx.fill();
    } else if (e.kind === 'spitter') {
      // sac
      ctx.fillStyle = '#6fa06a';
      ctx.beginPath(); ctx.arc(-r*0.1, r*0.1, r*0.45, 0, Math.PI*2); ctx.fill();
    } else {
      // husk sword
      ctx.strokeStyle = '#8a8278';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(r*0.5, r*0.1); ctx.lineTo(r*1.3, -r*0.8); ctx.stroke();
    }
  }

  drawBossBody(ctx, e) {
    const c = e.color;
    const r = e.radius;
    // aura
    ctx.save();
    ctx.globalAlpha = 0.12 + Math.sin(this.state.time * 2) * 0.04;
    ctx.fillStyle = c;
    ctx.beginPath(); ctx.arc(0, 0, r * 1.6, 0, Math.PI*2); ctx.fill();
    ctx.restore();

    // legs/base
    ctx.fillStyle = this.shade(c, -40);
    ctx.fillRect(-r*0.7, r*0.1, r*0.5, r*0.9);
    ctx.fillRect(r*0.2, r*0.1, r*0.5, r*0.9);

    // torso
    ctx.fillStyle = this.shade(c, -20);
    this.roundRect(ctx, -r*0.95, -r*0.4, r*1.9, r*1.1, 8); ctx.fill();
    ctx.fillStyle = c;
    this.roundRect(ctx, -r*0.85, -r*0.55, r*1.7, r*1.0, 8); ctx.fill();

    // shoulder plates
    ctx.fillStyle = this.shade(c, -30);
    this.roundRect(ctx, -r*1.2, -r*0.6, r*0.5, r*0.7, 4); ctx.fill();
    this.roundRect(ctx, r*0.7, -r*0.6, r*0.5, r*0.7, 4); ctx.fill();

    // head/crown
    ctx.fillStyle = this.shade(c, -25);
    ctx.beginPath();
    ctx.moveTo(-r*0.6, -r*0.45);
    ctx.lineTo(-r*0.45, -r*1.25);
    ctx.lineTo(-r*0.15, -r*0.85);
    ctx.lineTo(0, -r*1.35);
    ctx.lineTo(r*0.15, -r*0.85);
    ctx.lineTo(r*0.45, -r*1.25);
    ctx.lineTo(r*0.6, -r*0.45);
    ctx.closePath(); ctx.fill();

    // face
    ctx.fillStyle = '#1a1618';
    ctx.beginPath(); ctx.ellipse(0, -r*0.72, r*0.35, r*0.28, 0, 0, Math.PI*2); ctx.fill();
    // eyes
    ctx.fillStyle = '#ffd8a0';
    ctx.shadowColor = '#ffb060';
    ctx.shadowBlur = 10;
    ctx.fillRect(-r*0.22, -r*0.78, r*0.14, r*0.08);
    ctx.fillRect(r*0.08, -r*0.78, r*0.14, r*0.08);
    ctx.shadowBlur = 0;

    // weapon
    ctx.strokeStyle = this.shade(c, 30);
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(r*0.8, -r*0.2); ctx.lineTo(r*1.7, -r*1.3); ctx.stroke();
    ctx.strokeStyle = '#e8dcc8';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(r*0.85, -r*0.25); ctx.lineTo(r*1.6, -r*1.2); ctx.stroke();
    ctx.strokeStyle = '#8a6f3a';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(r*0.7, -r*0.05); ctx.lineTo(r*0.95, -r*0.35); ctx.stroke();
  }

  drawProjectiles(ctx) {
    for (const pr of this.state.projectiles) {
      if (pr.owner === 'player') {
        // arrow
        const a = Math.atan2(pr.vy, pr.vx);
        ctx.save();
        ctx.translate(pr.x, pr.y);
        ctx.rotate(a);
        ctx.strokeStyle = '#d8d2c0';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(10, 0); ctx.stroke();
        ctx.fillStyle = '#f0e8d8';
        ctx.beginPath(); ctx.moveTo(10,0); ctx.lineTo(5,-3); ctx.lineTo(5,3); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = '#8a7a6a';
        ctx.beginPath(); ctx.moveTo(-10,0); ctx.lineTo(-13,-3); ctx.moveTo(-10,0); ctx.lineTo(-13,3); ctx.stroke();
        ctx.restore();
      } else {
        // enemy bolt
        ctx.fillStyle = pr.color || '#9ad08a';
        ctx.beginPath(); ctx.arc(pr.x, pr.y, pr.radius, 0, Math.PI*2); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.beginPath(); ctx.arc(pr.x-1, pr.y-1, pr.radius*0.4, 0, Math.PI*2); ctx.fill();
      }
    }
  }

  drawParticles(ctx) {
    for (const p of this.state.particles) {
      const a = clamp(p.life / p.maxLife, 0, 1);
      ctx.globalAlpha = a * 0.8;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size/2, p.y - p.size/2, p.size, p.size);
    }
    ctx.globalAlpha = 1;
  }

  drawFloatTexts(ctx) {
    for (const ft of this.state.floatTexts) {
      const a = clamp(ft.life / ft.maxLife, 0, 1);
      ctx.globalAlpha = a;
      ctx.font = 'bold 12px Cinzel, serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.globalAlpha = 1;
  }

  drawBossArenaFX(ctx) {
    for (const site of this.state.world.bossSites) {
      if (site.defeated) continue;
      const d = dist(this.state.player, site);
      if (d > 700) continue;
      ctx.save();
      ctx.globalAlpha = 0.08 + Math.sin(this.state.time * 1.5) * 0.03;
      ctx.strokeStyle = '#d8a090';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(site.x, site.y, site.radius + 20 + Math.sin(this.state.time)*5, 0, Math.PI*2);
      ctx.stroke();
      ctx.restore();

      if (!site.awakened && d < 500) {
        ctx.save();
        ctx.globalAlpha = clamp(1 - d/500, 0, 1) * 0.7;
        ctx.font = '11px Cinzel, serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#d8a090';
        ctx.fillText('A great foe stirs here...', site.x, site.y - site.radius - 20);
        ctx.restore();
      }
    }
  }

  // --------------------------
  // Minimap / big map
  // --------------------------
  drawMinimap() {
    const m = this.mctx;
    const mw = this.minimap.width;
    const mh = this.minimap.height;
    const world = this.state.world;
    const p = this.state.player;
    m.clearRect(0,0,mw,mh);
    m.fillStyle = '#0a0a0c';
    m.fillRect(0,0,mw,mh);

    const scale = mw / world.widthPx;
    // draw simplified tiles (sample)
    const step = 4; // tile step
    for (let ty = 0; ty < world.h; ty += step) {
      for (let tx = 0; tx < world.w; tx += step) {
        const tile = world.get(tx, ty);
        let c = '#2f3a2a';
        if (tile === TILE.WATER) c = '#24445e';
        else if (tile === TILE.WALL) c = '#4a4448';
        else if (tile === TILE.FLOOR || tile === TILE.PATH) c = '#6a5a4a';
        else if (tile === TILE.DARK_GRASS || tile === TILE.BOG) c = '#263526';
        else if (tile === TILE.DIRT) c = '#4a3f32';
        else if (tile === TILE.STONE) c = '#55555a';
        else if (tile === TILE.SAND) c = '#6a5e4a';
        m.fillStyle = c;
        m.fillRect(tx * T * scale, ty * T * scale, Math.max(1, step*T*scale), Math.max(1, step*T*scale));
      }
    }

    // towns
    for (const t of world.towns) {
      m.fillStyle = '#7fd9c8';
      m.beginPath(); m.arc(t.x * scale, t.y * scale, 3, 0, Math.PI*2); m.fill();
    }
    // bosses
    for (const b of world.bossSites) {
      if (b.defeated) continue;
      m.fillStyle = '#ff6a5a';
      m.beginPath(); m.arc(b.x * scale, b.y * scale, 2.5, 0, Math.PI*2); m.fill();
    }
    // player
    m.fillStyle = '#f4d98a';
    m.beginPath(); m.arc(p.x * scale, p.y * scale, 2.5, 0, Math.PI*2); m.fill();

    // view rect
    const vw = this.W() * scale;
    const vh = this.H() * scale;
    m.strokeStyle = 'rgba(255,255,255,0.35)';
    m.lineWidth = 1;
    m.strokeRect(this.state.camera.x * scale, this.state.camera.y * scale, vw, vh);
  }

  drawBigMap() {
    const c = this.bigmap;
    const g = this.bctx;
    const world = this.state.world;
    const p = this.state.player;
    const w = c.width, h = c.height;
    g.clearRect(0,0,w,h);
    g.fillStyle = '#0a0a0c';
    g.fillRect(0,0,w,h);

    const scale = Math.min(w / world.widthPx, h / world.heightPx);
    const ox = (w - world.widthPx * scale) / 2;
    const oy = (h - world.heightPx * scale) / 2;
    const step = 2;
    for (let ty = 0; ty < world.h; ty += step) {
      for (let tx = 0; tx < world.w; tx += step) {
        const tile = world.get(tx, ty);
        let col = '#2f3a2a';
        if (tile === TILE.WATER) col = '#24445e';
        else if (tile === TILE.WALL) col = '#4a4448';
        else if (tile === TILE.FLOOR || tile === TILE.PATH) col = '#7a6a58';
        else if (tile === TILE.DARK_GRASS || tile === TILE.BOG) col = '#263526';
        else if (tile === TILE.DIRT) col = '#4a3f32';
        else if (tile === TILE.STONE) col = '#5a5a60';
        else if (tile === TILE.SAND) col = '#6a5e4a';
        else if (tile === TILE.TREE) col = '#223322';
        g.fillStyle = col;
        g.fillRect(ox + tx*T*scale, oy + ty*T*scale, Math.max(1, step*T*scale), Math.max(1, step*T*scale));
      }
    }

    // roads/poi labels
    g.font = '12px Cinzel, serif';
    g.textAlign = 'center';

    for (const t of world.towns) {
      const x = ox + t.x * scale;
      const y = oy + t.y * scale;
      g.fillStyle = 'rgba(127,217,200,0.15)';
      g.beginPath(); g.arc(x,y,18,0,Math.PI*2); g.fill();
      g.fillStyle = '#7fd9c8';
      g.beginPath(); g.arc(x,y,4,0,Math.PI*2); g.fill();
      g.fillStyle = '#d8efe8';
      g.fillText(t.name, x, y - 10);
    }
    for (const b of world.bossSites) {
      const x = ox + b.x * scale;
      const y = oy + b.y * scale;
      g.fillStyle = b.defeated ? '#666' : '#ff6a5a';
      g.beginPath(); g.arc(x,y, b.defeated ? 3 : 4, 0, Math.PI*2); g.fill();
      if (!b.defeated) {
        const def = BOSSES.find(bb => bb.id === b.bossId);
        g.fillStyle = '#f0c0b0';
        g.font = '9px Cinzel, serif';
        g.fillText(def ? def.name : 'Boss', x, y - 8);
        g.font = '12px Cinzel, serif';
      }
    }
    // player
    const px = ox + p.x * scale;
    const py = oy + p.y * scale;
    g.fillStyle = '#f4d98a';
    g.beginPath(); g.arc(px,py,4,0,Math.PI*2); g.fill();
    g.strokeStyle = '#f4d98a';
    g.lineWidth = 1;
    g.beginPath(); g.arc(px,py,8,0,Math.PI*2); g.stroke();
  }

  // --------------------------
  // HUD
  // --------------------------
  syncHUD() {
    const p = this.state.player;
    if (!p) return;
    const hpPct = clamp((p.hp / p.maxHp) * 100, 0, 100);
    const xpPct = clamp((p.xp / p.xpToNext) * 100, 0, 100);
    document.getElementById('hp-fill').style.width = hpPct + '%';
    document.getElementById('xp-fill').style.width = xpPct + '%';
    document.getElementById('hp-text').textContent = `${Math.ceil(p.hp)} / ${p.maxHp}`;
    document.getElementById('xp-text').textContent = `${p.xp} / ${p.xpToNext}`;
    document.getElementById('stat-level').textContent = p.level;
    document.getElementById('stat-souls').textContent = p.souls;
    document.getElementById('stat-kills').textContent = p.kills;

    // equipment
    this.syncSlot('sword', p.equipment.sword);
    this.syncSlot('shield', p.equipment.shield);
    this.syncSlot('bow', p.equipment.bow);

    // zone
    const zone = getZone(this.state.world, p.x, p.y);
    document.getElementById('zone-name').textContent = zone.name;
    document.getElementById('zone-danger').textContent = `DANGER: ${'I'.repeat(zone.danger)}`;

    // boss panel
    const boss = this.state.bossActive && !this.state.bossActive.dead ? this.state.bossActive : null;
    const bossPanel = document.getElementById('boss-panel');
    if (boss) {
      bossPanel.classList.remove('hidden');
      document.getElementById('boss-name').textContent = boss.name.toUpperCase();
      document.getElementById('boss-sub').textContent = boss.title || '';
      document.getElementById('boss-hp-fill').style.width = clamp((boss.hp / boss.maxHp) * 100, 0, 100) + '%';
    } else {
      bossPanel.classList.add('hidden');
    }

    // interact prompt
    const npc = (!this.state.ui.menuOpen && !this.state.ui.dialogue) ? this.getNearbyNPC() : null;
    const prompt = document.getElementById('interact-prompt');
    if (npc) {
      prompt.classList.remove('hidden');
      document.getElementById('interact-text').textContent = `Speak with ${npc.name}`;
    } else {
      prompt.classList.add('hidden');
    }

    // cooldown indicators
    this.setCooldown('cd-attack', p.attackCooldown, this.playerAttackCooldown(p));
    this.setCooldown('cd-bow', p.bowCooldown, this.playerBowCooldown(p));
    this.setCooldown('cd-shield', p.guarding ? 0 : 0, 1); // guard is hold
    this.setCooldown('cd-dash', p.dashCooldown, CONFIG.PLAYER_DASH_COOLDOWN);

    // ability ready states
    document.getElementById('ab-attack').classList.toggle('ready', p.attackCooldown <= 0);
    document.getElementById('ab-bow').classList.toggle('ready', p.bowCooldown <= 0);
    document.getElementById('ab-dash').classList.toggle('ready', p.dashCooldown <= 0);
  }

  syncSlot(type, item) {
    const nameEl = document.getElementById(`name-${type}`);
    const rarEl = document.getElementById(`rarity-${type}`);
    const iconEl = document.getElementById(`icon-${type}`);
    if (!item) {
      nameEl.textContent = 'None';
      nameEl.className = 'slot-name';
      rarEl.textContent = '—';
      rarEl.className = 'slot-rarity common';
      iconEl.style.color = '#888';
      return;
    }
    nameEl.textContent = item.name;
    nameEl.className = `slot-name ${item.rarity}`;
    rarEl.textContent = item.rarityName.toUpperCase();
    rarEl.className = `slot-rarity ${item.rarity}`;
    iconEl.style.color = item.color;
  }

  setCooldown(id, remaining, total) {
    const el = document.getElementById(id);
    if (!el) return;
    const pct = total > 0 ? clamp(remaining / total, 0, 1) : 0;
    el.style.width = (pct * 100) + '%';
  }

  // --------------------------
  // Helpers
  // --------------------------
  roundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, w/2, h/2);
    ctx.beginPath();
    ctx.moveTo(x+r, y);
    ctx.arcTo(x+w, y, x+w, y+h, r);
    ctx.arcTo(x+w, y+h, x, y+h, r);
    ctx.arcTo(x, y+h, x, y, r);
    ctx.arcTo(x, y, x+w, y, r);
    ctx.closePath();
  }
  shade(hex, percent) {
    // simple hex shade
    if (typeof hex !== 'string' || !hex.startsWith('#') || hex.length < 7) hex = '#777777';
    const f = parseInt(hex.slice(1),16);
    const t = percent < 0 ? 0 : 255;
    const p = Math.abs(percent)/100;
    const R = f>>16, G = (f>>8)&0xFF, B = f&0xFF;
    const nR = Math.round((t-R)*p)+R;
    const nG = Math.round((t-G)*p)+G;
    const nB = Math.round((t-B)*p)+B;
    return `rgb(${nR},${nG},${nB})`;
  }

  // --------------------------
  // Loop
  // --------------------------
  loop(ts) {
    requestAnimationFrame(this._loop);
    const dt = Math.min(0.05, (ts - (this.state.lastTime || ts)) / 1000);
    this.state.lastTime = ts;

    if (this.state.mode === 'title') {
      this.renderTitle(ts);
      return;
    }

    this.update(dt);
    this.draw();
  }
}
