# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Running the Games

No build process required. Open files directly in a browser:

```bash
open shooter/index.html   # Pixel Assault top-down shooter
open tictactoe.html       # Tic Tac Toe
```

## Project Structure

- `shooter/` — Pixel Assault: canvas-based top-down shooter
  - `game.js` — All game logic (~1,043 lines, single file)
  - `index.html` — Entry point with `<canvas id="game" width="800" height="600">`
  - `style.css` — Full-screen centered layout, pixelated rendering, hidden cursor
- `tictactoe.html` — Self-contained Tic Tac Toe (HTML + CSS + JS in one file)

## Pixel Assault Architecture

**State machine**: `MENU → PLAYING → PAUSED / LEVEL_COMPLETE / GAME_OVER`

**Game loop**: `requestAnimationFrame` calling `update()` then `render()` each frame.

**Key global state objects** (top of `game.js`):
- `player` — position, HP, fire rate, score, current level
- `bullets` / `enemyBullets` — active projectile arrays
- `enemies` — active enemy entities
- `particles` — visual effects
- `camera` — screen shake state
- `waveState` — wave spawning progress

**Enemy types** (`ENEMY_STATS`): grunt, speeder, tank, shooter, boss — each with distinct hp, speed, fireRate, and score values.

**Level configuration** (`LEVELS` array): 5 levels, each specifying wave count, enemy type mix, and whether a boss spawns at the end.

**Upgrade system**: Between levels, the player chooses from 4 upgrade types (fire rate, max HP, bullet speed, move speed).

**Input**: WASD movement, mouse aim/fire, P/Escape pause, Enter for menu navigation.

**Rendering**: All drawing is done via Canvas 2D API. Sprites are drawn procedurally (no image assets). The crosshair is drawn in-game; the browser cursor is hidden via CSS.

## Git Workflow

After every meaningful change, commit and push to GitHub so work is never lost:

```bash
git add <files>
git commit -m "short description of what changed and why"
git push
```

Commit messages should be specific (e.g. `"add screen shake on boss death"`, not `"update game.js"`). Push after each logical unit of work — don't batch unrelated changes into one commit.

## Remote

GitHub remote: `https://github.com/mendygb/pixel-assault` (HTTPS)
