# Soulworks

**Soulworks** is a browser-based action RPG with Hollow Knight-inspired dark atmosphere, Minecraft Dungeons-style roaming combat, and an epic ornate UI. Fight endless minions in the wilds, challenge bosses, collect loot, and find refuge in towns.

## Features

- **Large handcrafted-feeling procedural world** (tile-based, big map with multiple regions)
- **Non-stop minion combat** in the wilds, with safe havens in towns
- **4 boss encounters** with unique names, arena moments, and stronger loot
- **Loot & upgrades** for **Sword**, **Shield**, and **Bow**
- **Bow auto-aim** — arrows snap to the nearest enemy in range
- **Soul chests** hidden inside every house in each town — smash them with your sword (or arrows) for souls
- **Rarity tiers:** Common, Uncommon, Rare, Epic, Legendary, Mythical
- **NPC interactions** (dialogue, resting/healing, forging, trading, stat blessings)
- **Towns** as safe zones with NPCs and services
- **Epic UI:** ornate HUD, inventory/ledger, minimap, big map, title screen, death screen
- **Save system** (localStorage) with Continue support
- **No build step** — plain HTML/CSS/JS (ES modules)

## Controls

- **WASD / Arrow Keys** — Move
- **Left Mouse / J** — Sword strike
- **Right Mouse / K** — Shoot bow
- **Space** — Guard with shield
- **Shift** — Dash
- **E** — Interact / talk to NPC
- **Tab / I** — Open Soul Ledger (inventory, stats, map)
- **M** — Open map
- **1 / 2 / 3** — Equip selected sword/shield/bow from the ledger
- **F** — Drop selected (unequipped) item
- **Esc** — Close menus/dialogue

## How to Run

Because the game uses ES modules, run it from a local web server (recommended):

### Option 1: Python
```bash
python -m http.server 8000
```
Then open: `http://localhost:8000`

### Option 2: Node
```bash
npx serve .
```

### Option 3: VS Code
Use the **Live Server** extension and open `index.html`.

You can also upload this repo to GitHub and enable **GitHub Pages** to play it online.

## Gameplay Tips

- Minions spawn continuously outside towns. Use towns to recover and regroup.
- Watch enemy telegraphs and use **Dash** and **Guard** to survive.
- Boss arenas are marked on the map — prepare before entering.
- Higher rarities roll more often with luck and progression.
- Talk to NPCs:
  - **Elder Mira / Herbalist Noma / Captain Thorne**: lore + healing
  - **Blacksmith Ronan**: forge weapons
  - **Trader Voss**: buy rare/epic random gear
  - **Mystic Iora**: spend souls on permanent stat upgrades

## Project Structure

```text
.
├── index.html      # Game page and UI layout
├── style.css       # Epic dark UI styling
├── js/
│   ├── main.js     # Entry point
│   ├── game.js     # Main game loop, rendering, combat, UI logic
│   ├── world.js    # World generation, tiles, towns, bosses, collision
│   ├── items.js    # Loot generation and rarity system
│   ├── config.js   # Game balance/config/constants
│   └── utils.js    # Utility helpers
└── README.md
```

## GitHub Upload

This project is ready to upload as-is:

```bash
git init
git add .
git commit -m "Initial commit: Soulworks"
git branch -M main
git remote add origin <your-repo-url>
git push -u origin main
```

## Notes

- Save data is stored in browser `localStorage` under `soulworks_save_v1`.
- The game is designed to run in modern desktop browsers.

Enjoy the descent.
