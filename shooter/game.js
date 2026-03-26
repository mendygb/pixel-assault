// ─────────────────────────────────────────────
//  PIXEL ASSAULT — Top-Down Shooter
// ─────────────────────────────────────────────

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
ctx.imageSmoothingEnabled = false;

// ── Constants ────────────────────────────────
const W = 800, H = 600;
const STATE = { MENU: 'menu', PLAYING: 'playing', PAUSED: 'paused', LEVEL_COMPLETE: 'levelComplete', GAME_OVER: 'gameOver' };

const PAL = {
  bg: '#0a0a1a', grid: '#111128',
  player: '#00e5ff', playerDark: '#007a8c',
  gun: '#cccccc', gunDark: '#888888',
  grunt: '#ff3333', gruntDark: '#8b0000',
  speeder: '#ff9900', speederDark: '#7a4700',
  tank: '#44ff44', tankDark: '#1a6b1a',
  shooter: '#dd00ff', shooterDark: '#6b007a',
  boss: '#ff0066', bossDark: '#7a0030',
  bullet: '#ffff00', bulletDim: '#aaaa00',
  enemyBullet: '#ff6600',
  hpGreen: '#00ff44', hpRed: '#ff3333', hpBg: '#333',
  uiBg: 'rgba(0,0,0,0.65)',
  gold: '#ffdd00', white: '#ffffff', cyan: '#00e5ff', purple: '#aaaaff',
};

// ── Level Config ─────────────────────────────
const LEVELS = [
  { waves: 3, enemiesPerWave: 5,  types: ['grunt'],                          spawnInterval: 120, boss: false },
  { waves: 4, enemiesPerWave: 7,  types: ['grunt','speeder'],                 spawnInterval: 100, boss: false },
  { waves: 4, enemiesPerWave: 8,  types: ['grunt','speeder','tank'],          spawnInterval: 90,  boss: false },
  { waves: 5, enemiesPerWave: 9,  types: ['grunt','speeder','tank','shooter'],spawnInterval: 80,  boss: false },
  { waves: 1, enemiesPerWave: 0,  types: [],                                  spawnInterval: 0,   boss: true  },
];

const UPGRADES = [
  { label: 'FIRE RATE +10%',   apply: p => { p.fireRate = Math.max(6, Math.floor(p.fireRate * 0.9)); } },
  { label: 'MAX HP +5',        apply: p => { p.maxHp += 5; p.hp = Math.min(p.hp + 5, p.maxHp); } },
  { label: 'BULLET SPEED +15%',apply: p => { p.bulletSpeed = Math.round(p.bulletSpeed * 1.15); } },
  { label: 'MOVE SPEED +10%',  apply: p => { p.speed = +(p.speed * 1.1).toFixed(2); } },
];

const ENEMY_STATS = {
  grunt:   { hp: 40,  speed: 1.2, radius: 12, damage: 10, score: 10, fireRate: 0   },
  speeder: { hp: 25,  speed: 2.8, radius: 10, damage: 8,  score: 15, fireRate: 0   },
  tank:    { hp: 140, speed: 0.7, radius: 18, damage: 20, score: 30, fireRate: 0   },
  shooter: { hp: 60,  speed: 0.9, radius: 12, damage: 5,  score: 25, fireRate: 90  },
  boss:    { hp: 600, speed: 1.1, radius: 35, damage: 25, score: 500,fireRate: 60  },
};

// ── Game State ───────────────────────────────
let gameState = STATE.MENU;
let frameCount = 0;
let menuTick = 0;
let levelCompleteTimer = 0;
let upgradeSlideIn = 0;
let levelScoreStart = 0;

function makePlayer() {
  return {
    x: W / 2, y: H / 2,
    speed: 3, angle: 0,
    hp: 100, maxHp: 100,
    fireCooldown: 0, fireRate: 12,
    bulletSpeed: 12,
    invincibleTimer: 0,
    score: 0, level: 1,
  };
}

let player = makePlayer();
let bullets = [];
let enemyBullets = [];
let enemies = [];
let particles = [];

const camera = { shakeX: 0, shakeY: 0, shakeMag: 0, shakeDuration: 0 };
const muzzleFlash = { active: false, timer: 0, duration: 4 };
let screenFlashAlpha = 0;

const waveState = {
  currentWave: 0,
  totalWaves: 0,
  spawnQueue: [],
  spawnTimer: 0,
  spawnInterval: 0,
  allSpawned: false,
  bossSpawned: false,
};

// ── Input ────────────────────────────────────
const keys = {};
const mouse = { x: W / 2, y: H / 2, leftDown: false };

window.addEventListener('keydown', e => {
  keys[e.key] = true;
  if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(e.key)) e.preventDefault();
  if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') {
    if (gameState === STATE.PLAYING) gameState = STATE.PAUSED;
    else if (gameState === STATE.PAUSED) gameState = STATE.PLAYING;
  }
  if (e.key === 'Enter') handleEnter();
});
window.addEventListener('keyup', e => { keys[e.key] = false; });

canvas.addEventListener('mousemove', e => {
  const r = canvas.getBoundingClientRect();
  mouse.x = (e.clientX - r.left) * (W / r.width);
  mouse.y = (e.clientY - r.top) * (H / r.height);
});
canvas.addEventListener('mousedown', e => { if (e.button === 0) mouse.leftDown = true; });
canvas.addEventListener('mouseup',   e => { if (e.button === 0) mouse.leftDown = false; });
canvas.addEventListener('contextmenu', e => e.preventDefault());

function handleEnter() {
  if (gameState === STATE.MENU) startGame();
  else if (gameState === STATE.LEVEL_COMPLETE) advanceLevel();
  else if (gameState === STATE.GAME_OVER) { gameState = STATE.MENU; }
}

// ── Game Init ────────────────────────────────
function startGame() {
  player = makePlayer();
  bullets = []; enemyBullets = []; enemies = []; particles = [];
  screenFlashAlpha = 0;
  camera.shakeMag = 0; camera.shakeDuration = 0;
  gameState = STATE.PLAYING;
  startLevel(0);
}

function startLevel(levelIdx) {
  const cfg = LEVELS[levelIdx];
  waveState.currentWave = 0;
  waveState.totalWaves = cfg.waves;
  waveState.spawnInterval = cfg.spawnInterval;
  waveState.bossSpawned = false;
  enemies = []; bullets = []; enemyBullets = []; particles = [];
  levelScoreStart = player.score;
  upgradeSlideIn = 0;
  levelCompleteTimer = 0;
  if (cfg.boss) {
    spawnBoss();
    waveState.bossSpawned = true;
    waveState.allSpawned = true;
  } else {
    startWave(levelIdx);
  }
}

function startWave(levelIdx) {
  const cfg = LEVELS[levelIdx];
  waveState.currentWave++;
  waveState.spawnQueue = [];
  for (let i = 0; i < cfg.enemiesPerWave; i++) {
    const type = cfg.types[Math.floor(Math.random() * cfg.types.length)];
    waveState.spawnQueue.push(type);
  }
  waveState.spawnTimer = 0;
  waveState.allSpawned = false;
}

function spawnEnemy(type) {
  const stats = ENEMY_STATS[type];
  const edge = Math.floor(Math.random() * 4);
  let x, y;
  const margin = stats.radius + 10;
  if (edge === 0) { x = Math.random() * W; y = -margin; }
  else if (edge === 1) { x = W + margin; y = Math.random() * H; }
  else if (edge === 2) { x = Math.random() * W; y = H + margin; }
  else { x = -margin; y = Math.random() * H; }

  enemies.push({
    x, y, vx: 0, vy: 0,
    type, ...stats,
    maxHp: stats.hp,
    flashTimer: 0, fireTimer: 0,
    alive: true,
    bossPhase: 1, bossAngle: 0, bossDir: 1,
  });
}

function spawnBoss() {
  const stats = ENEMY_STATS.boss;
  enemies.push({
    x: W / 2, y: -stats.radius - 10, vx: 0, vy: 0,
    type: 'boss', ...stats,
    maxHp: stats.hp,
    flashTimer: 0, fireTimer: 0,
    alive: true,
    bossPhase: 1, bossAngle: 0, bossDir: 1,
  });
}

function advanceLevel() {
  const nextLevelIdx = player.level; // player.level is 1-based, used as 0-based index here
  if (nextLevelIdx >= LEVELS.length) {
    // All levels done — treat as game over / victory
    gameState = STATE.GAME_OVER;
    return;
  }
  // Apply upgrade for current level (0-indexed: player.level-1)
  const upgradeIdx = player.level - 1;
  if (upgradeIdx < UPGRADES.length) UPGRADES[upgradeIdx].apply(player);
  player.level++;
  startLevel(nextLevelIdx);
  gameState = STATE.PLAYING;
}

// ── Effects ──────────────────────────────────
function triggerShake(mag, dur) { camera.shakeMag = Math.max(camera.shakeMag, mag); camera.shakeDuration = Math.max(camera.shakeDuration, dur); }

function spawnParticles(x, y, color, count, speedMin, speedMax) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = speedMin + Math.random() * (speedMax - speedMin);
    const life = 20 + Math.floor(Math.random() * 25);
    particles.push({ x, y, vx: Math.cos(a)*s, vy: Math.sin(a)*s, life, maxLife: life, color: Math.random() < 0.4 ? '#ffffff' : color, size: 2 + Math.floor(Math.random() * 3), gravity: 0.04, alive: true });
  }
}

function spawnMuzzleParticles(x, y, angle) {
  for (let i = 0; i < 3; i++) {
    const spread = (Math.random() - 0.5) * 0.5;
    const s = 3 + Math.random() * 4;
    particles.push({ x, y, vx: Math.cos(angle + spread)*s, vy: Math.sin(angle + spread)*s, life: 8, maxLife: 8, color: '#ffff88', size: 2, gravity: 0, alive: true });
  }
}

// ── Update ───────────────────────────────────
function update() {
  frameCount++;
  if (gameState === STATE.PLAYING) updatePlaying();
  else if (gameState === STATE.LEVEL_COMPLETE) updateLevelComplete();
  else if (gameState === STATE.MENU) menuTick++;
  if (screenFlashAlpha > 0) screenFlashAlpha = Math.max(0, screenFlashAlpha - 0.04);
}

function updatePlaying() {
  updatePlayer();
  updateShooting();
  updateBullets();
  updateEnemies();
  updateEnemyBullets();
  updateParticles();
  updateCamera();
  updateWave();
  updateMuzzleFlash();
}

function updatePlayer() {
  let dx = 0, dy = 0;
  if (keys['ArrowLeft']  || keys['a'] || keys['A']) dx -= 1;
  if (keys['ArrowRight'] || keys['d'] || keys['D']) dx += 1;
  if (keys['ArrowUp']    || keys['w'] || keys['W']) dy -= 1;
  if (keys['ArrowDown']  || keys['s'] || keys['S']) dy += 1;
  if (dx !== 0 && dy !== 0) { dx *= 0.707; dy *= 0.707; }
  player.x = Math.max(player.radius || 14, Math.min(W - (player.radius || 14), player.x + dx * player.speed));
  player.y = Math.max(player.radius || 14, Math.min(H - (player.radius || 14), player.y + dy * player.speed));
  player.angle = Math.atan2(mouse.y - player.y, mouse.x - player.x);
  if (player.fireCooldown > 0) player.fireCooldown--;
  if (player.invincibleTimer > 0) player.invincibleTimer--;
}

function updateShooting() {
  if (!mouse.leftDown || player.fireCooldown > 0) return;
  const tipX = player.x + Math.cos(player.angle) * 20;
  const tipY = player.y + Math.sin(player.angle) * 20;
  bullets.push({ x: tipX, y: tipY, vx: Math.cos(player.angle) * player.bulletSpeed, vy: Math.sin(player.angle) * player.bulletSpeed, damage: 25, radius: 3, life: 70, alive: true });
  player.fireCooldown = player.fireRate;
  muzzleFlash.active = true;
  muzzleFlash.timer = muzzleFlash.duration;
  spawnMuzzleParticles(tipX, tipY, player.angle);
}

function updateBullets() {
  for (let b of bullets) {
    if (!b.alive) continue;
    b.x += b.vx; b.y += b.vy; b.life--;
    if (b.life <= 0 || b.x < -10 || b.x > W+10 || b.y < -10 || b.y > H+10) { b.alive = false; continue; }
    for (let e of enemies) {
      if (!e.alive) continue;
      const dx = b.x - e.x, dy = b.y - e.y;
      if (dx*dx + dy*dy < (b.radius + e.radius) ** 2) {
        e.hp -= b.damage;
        e.flashTimer = 4;
        b.alive = false;
        triggerShake(2, 4);
        if (e.hp <= 0) killEnemy(e);
        break;
      }
    }
  }
  bullets = bullets.filter(b => b.alive);
}

function killEnemy(e) {
  e.alive = false;
  player.score += e.score;
  const col = PAL[e.type] || '#ffffff';
  const count = e.type === 'boss' ? 60 : e.type === 'tank' ? 20 : 12;
  spawnParticles(e.x, e.y, col, count, 1.5, 4.5);
  if (e.type === 'boss') {
    triggerShake(14, 45);
    screenFlashAlpha = 0.9;
  } else {
    triggerShake(2, 4);
  }
}

function updateEnemies() {
  for (let e of enemies) {
    if (!e.alive) continue;
    if (e.flashTimer > 0) e.flashTimer--;

    if (e.type === 'boss') {
      updateBoss(e);
    } else if (e.type === 'shooter') {
      updateShooterEnemy(e);
    } else if (e.type === 'speeder') {
      updateSpeederEnemy(e);
    } else {
      // grunt / tank: move straight at player
      const dx = player.x - e.x, dy = player.y - e.y;
      const dist = Math.sqrt(dx*dx + dy*dy) || 1;
      e.vx = (dx/dist) * e.speed;
      e.vy = (dy/dist) * e.speed;
      e.x += e.vx; e.y += e.vy;
    }

    // Separation: push enemy out so it never fully overlaps the player
    // (prevents bullets from spawning behind the enemy and flying away)
    const pdx = e.x - player.x, pdy = e.y - player.y;
    const pdist = Math.sqrt(pdx*pdx + pdy*pdy) || 1;
    const minSep = e.radius + 15;
    if (pdist < minSep) {
      e.x = player.x + (pdx/pdist) * minSep;
      e.y = player.y + (pdy/pdist) * minSep;
    }

    // Contact damage
    const minDist = e.radius + 14;
    if (pdx*pdx + pdy*pdy < minDist*minDist && player.invincibleTimer <= 0) {
      player.hp -= e.type === 'boss' ? 1 : (e.damage / 30);
      player.hp = Math.max(0, player.hp);
      player.invincibleTimer = 30;
      triggerShake(6, 8);
      if (player.hp <= 0) { gameState = STATE.GAME_OVER; }
    }
  }
  enemies = enemies.filter(e => e.alive);
}

function updateBoss(e) {
  // Phase check
  if (e.bossPhase === 1 && e.hp <= 300) {
    e.bossPhase = 2;
    e.speed = 1.8;
    e.fireRate = 40;
    triggerShake(10, 20);
    screenFlashAlpha = 0.6;
  }

  // Move to center-top area, then strafe
  if (e.y < 100) { e.y += e.speed; }
  else {
    e.x += e.bossDir * e.speed * 1.5;
    if (e.x > W - e.radius - 20 || e.x < e.radius + 20) e.bossDir *= -1;
  }
  e.bossAngle = Math.atan2(player.y - e.y, player.x - e.x);

  // Shoot
  e.fireTimer++;
  if (e.fireTimer >= e.fireRate) {
    e.fireTimer = 0;
    const spread = e.bossPhase === 1 ? 3 : 5;
    const arc = e.bossPhase === 1 ? 0.3 : 0.4;
    for (let i = 0; i < spread; i++) {
      const offset = (i - (spread-1)/2) * arc;
      const a = e.bossAngle + offset;
      enemyBullets.push({ x: e.x, y: e.y, vx: Math.cos(a)*5, vy: Math.sin(a)*5, radius: 5, damage: e.damage, life: 120, alive: true });
    }
  }

  // Phase 2: spawn grunts
  if (e.bossPhase === 2 && frameCount % 300 === 0) {
    spawnEnemy('grunt'); spawnEnemy('grunt');
  }
}

function updateShooterEnemy(e) {
  // Maintain distance from player (~180px), strafe
  const dx = player.x - e.x, dy = player.y - e.y;
  const dist = Math.sqrt(dx*dx + dy*dy) || 1;
  const preferDist = 180;
  const pull = (dist - preferDist) / preferDist;
  e.vx = (dx/dist) * e.speed * pull;
  e.vy = (dy/dist) * e.speed * pull;
  e.x += e.vx; e.y += e.vy;
  // Clamp to canvas
  e.x = Math.max(e.radius, Math.min(W - e.radius, e.x));
  e.y = Math.max(e.radius, Math.min(H - e.radius, e.y));

  // Shoot at player
  e.fireTimer++;
  if (e.fireTimer >= e.fireRate) {
    e.fireTimer = 0;
    const a = Math.atan2(player.y - e.y, player.x - e.x);
    enemyBullets.push({ x: e.x, y: e.y, vx: Math.cos(a)*4, vy: Math.sin(a)*4, radius: 4, damage: e.damage, life: 120, alive: true });
  }
}

function updateSpeederEnemy(e) {
  const dx = player.x - e.x, dy = player.y - e.y;
  const dist = Math.sqrt(dx*dx + dy*dy) || 1;
  // Slight strafe: add perpendicular component based on frameCount
  const perp = Math.sin(frameCount * 0.05 + e.x) * 0.4;
  const nx = dx/dist, ny = dy/dist;
  e.vx = (nx - ny*perp) * e.speed;
  e.vy = (ny + nx*perp) * e.speed;
  e.x += e.vx; e.y += e.vy;
}

function updateEnemyBullets() {
  for (let b of enemyBullets) {
    if (!b.alive) continue;
    b.x += b.vx; b.y += b.vy; b.life--;
    if (b.life <= 0 || b.x < -20 || b.x > W+20 || b.y < -20 || b.y > H+20) { b.alive = false; continue; }
    if (player.invincibleTimer <= 0) {
      const dx = b.x - player.x, dy = b.y - player.y;
      if (dx*dx + dy*dy < (b.radius + 14) ** 2) {
        player.hp = Math.max(0, player.hp - b.damage);
        player.invincibleTimer = 40;
        b.alive = false;
        triggerShake(6, 8);
        if (player.hp <= 0) gameState = STATE.GAME_OVER;
      }
    }
  }
  enemyBullets = enemyBullets.filter(b => b.alive);
}

function updateParticles() {
  for (let p of particles) {
    p.x += p.vx; p.y += p.vy; p.vy += p.gravity;
    p.life--;
    if (p.life <= 0) p.alive = false;
  }
  particles = particles.filter(p => p.alive);
}

function updateCamera() {
  if (camera.shakeDuration > 0) {
    camera.shakeDuration--;
    camera.shakeX = (Math.random()*2-1) * camera.shakeMag;
    camera.shakeY = (Math.random()*2-1) * camera.shakeMag;
    camera.shakeMag *= 0.85;
  } else {
    camera.shakeX = 0; camera.shakeY = 0;
  }
}

function updateWave() {
  const levelIdx = player.level - 1;
  if (levelIdx >= LEVELS.length) return;
  const cfg = LEVELS[levelIdx];

  if (cfg.boss) {
    if (enemies.length === 0 && waveState.bossSpawned) {
      triggerLevelComplete();
    }
    return;
  }

  // Spawn from queue
  if (!waveState.allSpawned) {
    waveState.spawnTimer++;
    if (waveState.spawnTimer >= waveState.spawnInterval && waveState.spawnQueue.length > 0) {
      waveState.spawnTimer = 0;
      spawnEnemy(waveState.spawnQueue.shift());
      if (waveState.spawnQueue.length === 0) waveState.allSpawned = true;
    }
  }

  // Wave complete?
  if (waveState.allSpawned && enemies.length === 0) {
    if (waveState.currentWave < waveState.totalWaves) {
      startWave(levelIdx);
    } else {
      triggerLevelComplete();
    }
  }
}

function triggerLevelComplete() {
  if (player.level >= LEVELS.length) {
    // Beat the game
    gameState = STATE.GAME_OVER;
    return;
  }
  gameState = STATE.LEVEL_COMPLETE;
  levelCompleteTimer = 0;
}

function updateLevelComplete() {
  levelCompleteTimer++;
  upgradeSlideIn = Math.min(1, upgradeSlideIn + 0.05);
}

function updateMuzzleFlash() {
  if (muzzleFlash.active) {
    muzzleFlash.timer--;
    if (muzzleFlash.timer <= 0) muzzleFlash.active = false;
  }
}

// ── Draw Helpers ─────────────────────────────
function snapX(x) { return Math.round(x); }
function snapY(y) { return Math.round(y); }

function drawOutlinedRect(x, y, w, h, fillColor, outlineSize = 2) {
  ctx.fillStyle = '#000';
  ctx.fillRect(x - outlineSize, y - outlineSize, w + outlineSize*2, h + outlineSize*2);
  ctx.fillStyle = fillColor;
  ctx.fillRect(x, y, w, h);
}

// ── Render ───────────────────────────────────
function render() {
  ctx.clearRect(0, 0, W, H);
  ctx.save();
  ctx.translate(snapX(camera.shakeX), snapY(camera.shakeY));

  if (gameState === STATE.MENU) {
    drawMenu();
  } else if (gameState === STATE.PLAYING || gameState === STATE.PAUSED) {
    drawBackground();
    drawParticles();
    drawEnemyBullets();
    drawBullets();
    drawEnemies();
    drawPlayerSprite();
    drawMuzzleFlash();
    drawHUD();
    if (gameState === STATE.PAUSED) drawPause();
  } else if (gameState === STATE.LEVEL_COMPLETE) {
    drawBackground();
    drawLevelComplete();
  } else if (gameState === STATE.GAME_OVER) {
    drawBackground();
    drawGameOver();
  }

  ctx.restore();

  // Screen flash (outside shake translate)
  if (screenFlashAlpha > 0) {
    ctx.globalAlpha = screenFlashAlpha;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;
  }

  // Crosshair (always on top, not shake-affected)
  drawCrosshair();
}

function drawBackground() {
  ctx.fillStyle = PAL.bg;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = PAL.grid;
  ctx.lineWidth = 1;
  const TILE = 40;
  const ox = -(player.x % TILE);
  const oy = -(player.y % TILE);
  for (let x = ox; x < W + TILE; x += TILE) {
    ctx.beginPath(); ctx.moveTo(snapX(x), 0); ctx.lineTo(snapX(x), H); ctx.stroke();
  }
  for (let y = oy; y < H + TILE; y += TILE) {
    ctx.beginPath(); ctx.moveTo(0, snapY(y)); ctx.lineTo(W, snapY(y)); ctx.stroke();
  }
}

function drawPlayerSprite() {
  const p = player;
  const blink = p.invincibleTimer > 0 && (p.invincibleTimer % 6 < 3);
  ctx.save();
  ctx.translate(snapX(p.x), snapY(p.y));
  ctx.rotate(p.angle);

  // Body outline
  ctx.fillStyle = '#000';
  ctx.fillRect(-10, -10, 20, 20);
  // Body fill
  ctx.fillStyle = blink ? '#ffffff' : PAL.player;
  ctx.fillRect(-8, -8, 16, 16);
  // Visor
  ctx.fillStyle = blink ? '#ffffff' : PAL.playerDark;
  ctx.fillRect(2, -5, 5, 5);
  // Legs
  ctx.fillStyle = blink ? '#ffffff' : PAL.playerDark;
  ctx.fillRect(-7, 6, 4, 5);
  ctx.fillRect(3, 6, 4, 5);
  // Gun outline
  ctx.fillStyle = '#000';
  ctx.fillRect(7, -3, 11, 6);
  // Gun body
  ctx.fillStyle = PAL.gun;
  ctx.fillRect(8, -2, 8, 4);
  // Barrel cap
  ctx.fillStyle = PAL.gunDark;
  ctx.fillRect(16, -3, 4, 6);

  ctx.restore();
}

function drawEnemy(e) {
  if (!e.alive) return;
  ctx.save();
  ctx.translate(snapX(e.x), snapY(e.y));

  const flash = e.flashTimer > 0;

  if (e.type === 'grunt') drawGrunt(e, flash);
  else if (e.type === 'speeder') drawSpeeder(e, flash);
  else if (e.type === 'tank') drawTank(e, flash);
  else if (e.type === 'shooter') drawShooterEnemy(e, flash);
  else if (e.type === 'boss') drawBoss(e, flash);

  ctx.restore();

  // HP bar above enemy (when damaged)
  if (e.hp < e.maxHp) {
    const bw = e.radius * 2 + 4;
    const bh = 4;
    const bx = snapX(e.x - bw/2);
    const by = snapY(e.y - e.radius - 10);
    ctx.fillStyle = PAL.hpBg;
    ctx.fillRect(bx, by, bw, bh);
    ctx.fillStyle = e.hp > e.maxHp * 0.3 ? PAL.hpGreen : PAL.hpRed;
    ctx.fillRect(bx, by, Math.round(bw * (e.hp / e.maxHp)), bh);
  }
}

function drawGrunt(e, flash) {
  const r = e.radius;
  ctx.fillStyle = '#000';
  ctx.fillRect(-r-1, -r-1, r*2+2, r*2+2);
  ctx.fillStyle = flash ? '#fff' : PAL.grunt;
  ctx.fillRect(-r, -r, r*2, r*2);
  // Eyes
  ctx.fillStyle = flash ? '#ff8888' : PAL.gruntDark;
  ctx.fillRect(-4, -4, 3, 3);
  ctx.fillRect(1, -4, 3, 3);
}

function drawSpeeder(e, flash) {
  const r = e.radius;
  // Motion trail
  if (!flash) {
    for (let i = 1; i <= 3; i++) {
      ctx.globalAlpha = 0.12 * (4-i);
      ctx.fillStyle = PAL.speeder;
      ctx.save();
      ctx.translate(-e.vx*i*3, -e.vy*i*3);
      ctx.rotate(Math.PI/4);
      ctx.fillRect(-r+2, -r*0.6, (r-2)*2, r*1.2);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }
  // Diamond body
  ctx.save();
  ctx.rotate(Math.PI/4);
  ctx.fillStyle = '#000';
  ctx.fillRect(-r, -r*0.65, r*2, r*1.3);
  ctx.fillStyle = flash ? '#fff' : PAL.speeder;
  ctx.fillRect(-r+1, -r*0.6, (r-1)*2, r*1.2);
  ctx.restore();
}

function drawTank(e, flash) {
  const r = e.radius;
  // Treads
  ctx.fillStyle = flash ? '#aaa' : PAL.tankDark;
  ctx.fillRect(-r-4, -r, 6, r*2);   // left tread
  ctx.fillRect(r-2,  -r, 6, r*2);   // right tread
  // Body
  ctx.fillStyle = '#000';
  ctx.fillRect(-r+2, -r+2, (r-2)*2, (r-2)*2);
  ctx.fillStyle = flash ? '#fff' : PAL.tank;
  ctx.fillRect(-r+4, -r+4, (r-4)*2, (r-4)*2);
  // Turret
  ctx.fillStyle = flash ? '#aaa' : PAL.tankDark;
  ctx.fillRect(-4, -4, 8, 8);
  ctx.fillRect(4, -2, 8, 4);
}

function drawShooterEnemy(e, flash) {
  const r = e.radius;
  // Hexagon
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i/6)*Math.PI*2 - Math.PI/6;
    if (i === 0) ctx.moveTo(Math.cos(a)*(r+1), Math.sin(a)*(r+1));
    else ctx.lineTo(Math.cos(a)*(r+1), Math.sin(a)*(r+1));
  }
  ctx.closePath();
  ctx.fillStyle = '#000';
  ctx.fill();

  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i/6)*Math.PI*2 - Math.PI/6;
    if (i === 0) ctx.moveTo(Math.cos(a)*r, Math.sin(a)*r);
    else ctx.lineTo(Math.cos(a)*r, Math.sin(a)*r);
  }
  ctx.closePath();
  ctx.fillStyle = flash ? '#fff' : PAL.shooter;
  ctx.fill();

  // Gun barrel pointing at player
  const a = Math.atan2(player.y - e.y, player.x - e.x);
  ctx.save();
  ctx.rotate(a);
  ctx.fillStyle = flash ? '#aaa' : PAL.shooterDark;
  ctx.fillRect(r - 2, -2, 10, 4);
  ctx.restore();
}

function drawBoss(e, flash) {
  const r = e.radius;
  const pulse = r + Math.sin(frameCount * 0.05) * 4;

  // Outer ring
  ctx.beginPath();
  ctx.arc(0, 0, pulse, 0, Math.PI*2);
  ctx.strokeStyle = flash ? '#fff' : PAL.boss;
  ctx.lineWidth = 4;
  ctx.stroke();

  // Spikes
  ctx.fillStyle = flash ? '#fff' : PAL.boss;
  for (let i = 0; i < 4; i++) {
    const a = (i/4)*Math.PI*2;
    ctx.save();
    ctx.rotate(a);
    ctx.beginPath();
    ctx.moveTo(0, -5); ctx.lineTo(r + 16, 0); ctx.lineTo(0, 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Inner body
  const ib = 24;
  ctx.fillStyle = '#000';
  ctx.fillRect(-ib-1, -ib-1, (ib+1)*2, (ib+1)*2);
  ctx.fillStyle = flash ? '#fff' : PAL.bossDark;
  ctx.fillRect(-ib, -ib, ib*2, ib*2);

  // Eye / core
  ctx.fillStyle = flash ? '#fff' : PAL.boss;
  ctx.beginPath();
  ctx.arc(0, 0, 10, 0, Math.PI*2);
  ctx.fill();

  // Phase 2 indicator
  if (e.bossPhase === 2) {
    ctx.strokeStyle = '#ff0000';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, pulse + 6, 0, Math.PI*2);
    ctx.stroke();
  }
}

function drawEnemies() {
  for (let e of enemies) drawEnemy(e);
}

function drawBullets() {
  for (let b of bullets) {
    if (!b.alive) continue;
    // Tail
    ctx.strokeStyle = PAL.bulletDim;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(snapX(b.x), snapY(b.y));
    ctx.lineTo(snapX(b.x - b.vx * 3), snapY(b.y - b.vy * 3));
    ctx.stroke();
    // Bullet body
    ctx.fillStyle = '#000';
    ctx.fillRect(snapX(b.x) - 4, snapY(b.y) - 4, 8, 8);
    ctx.fillStyle = PAL.bullet;
    ctx.fillRect(snapX(b.x) - 3, snapY(b.y) - 3, 6, 6);
  }
}

function drawEnemyBullets() {
  for (let b of enemyBullets) {
    if (!b.alive) continue;
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = PAL.enemyBullet;
    ctx.beginPath();
    ctx.arc(snapX(b.x), snapY(b.y), b.radius + 4, 0, Math.PI*2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = PAL.enemyBullet;
    ctx.beginPath();
    ctx.arc(snapX(b.x), snapY(b.y), b.radius, 0, Math.PI*2);
    ctx.fill();
  }
}

function drawParticles() {
  for (let p of particles) {
    const alpha = p.life / p.maxLife;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.color;
    const s = Math.max(1, Math.round(p.size * alpha));
    ctx.fillRect(snapX(p.x - s/2), snapY(p.y - s/2), s, s);
  }
  ctx.globalAlpha = 1;
}

function drawMuzzleFlash() {
  if (!muzzleFlash.active) return;
  const alpha = muzzleFlash.timer / muzzleFlash.duration;
  const tipX = snapX(player.x + Math.cos(player.angle) * 20);
  const tipY = snapY(player.y + Math.sin(player.angle) * 20);
  ctx.globalAlpha = alpha * 0.4;
  ctx.fillStyle = '#ffff88';
  ctx.beginPath(); ctx.arc(tipX, tipY, 10, 0, Math.PI*2); ctx.fill();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(tipX, tipY, 4, 0, Math.PI*2); ctx.fill();
  ctx.globalAlpha = 1;
}

function drawHUD() {
  // Top bar bg
  ctx.fillStyle = PAL.uiBg;
  ctx.fillRect(0, 0, W, 38);

  // HP bar background
  const hpBarW = 120;
  ctx.fillStyle = PAL.hpBg;
  ctx.fillRect(12, 12, hpBarW, 14);
  // HP bar fill
  const hpFrac = Math.max(0, player.hp / player.maxHp);
  ctx.fillStyle = hpFrac > 0.3 ? PAL.hpGreen : PAL.hpRed;
  ctx.fillRect(12, 12, Math.round(hpBarW * hpFrac), 14);
  // HP text
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 11px monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`HP ${Math.ceil(player.hp)}/${player.maxHp}`, 16, 23);

  // Score
  ctx.fillStyle = PAL.gold;
  ctx.font = 'bold 14px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`SCORE: ${player.score}`, W/2, 26);

  // Level + wave
  ctx.fillStyle = PAL.purple;
  ctx.font = 'bold 12px monospace';
  ctx.textAlign = 'right';
  const levelCfg = LEVELS[player.level - 1];
  if (levelCfg && levelCfg.boss) {
    ctx.fillText(`LVL ${player.level}  BOSS`, W - 12, 26);
  } else {
    ctx.fillText(`LVL ${player.level}  WAVE ${waveState.currentWave}/${waveState.totalWaves}`, W - 12, 26);
  }

  ctx.textAlign = 'left';
}

function drawCrosshair() {
  const mx = snapX(mouse.x), my = snapY(mouse.y);
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(mx-12, my); ctx.lineTo(mx+12, my); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(mx, my-12); ctx.lineTo(mx, my+12); ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.fillRect(mx-1, my-1, 2, 2);
}

function drawPause() {
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = PAL.cyan;
  ctx.font = 'bold 48px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('PAUSED', W/2, H/2 - 16);
  ctx.fillStyle = '#888';
  ctx.font = '16px monospace';
  ctx.fillText('Press P or ESC to resume', W/2, H/2 + 24);
  ctx.textAlign = 'left';
}

// ── Screen Renderers ─────────────────────────
function drawMenu() {
  // Scrolling grid
  ctx.fillStyle = PAL.bg;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = PAL.grid;
  ctx.lineWidth = 1;
  const TILE = 40;
  const t = menuTick;
  for (let x = (t * 0.3) % TILE; x < W + TILE; x += TILE) {
    ctx.beginPath(); ctx.moveTo(snapX(x), 0); ctx.lineTo(snapX(x), H); ctx.stroke();
  }
  for (let y = (t * 0.2) % TILE; y < H + TILE; y += TILE) {
    ctx.beginPath(); ctx.moveTo(0, snapY(y)); ctx.lineTo(W, snapY(y)); ctx.stroke();
  }

  // Title
  ctx.fillStyle = PAL.cyan;
  ctx.font = 'bold 52px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('PIXEL ASSAULT', W/2, 160);
  ctx.fillStyle = '#555';
  ctx.font = '16px monospace';
  ctx.fillText('TOP-DOWN SHOOTER', W/2, 195);

  // Demo player sprite rotating in menu
  const demoAngle = menuTick * 0.03;
  ctx.save();
  ctx.translate(W/2, H/2 - 20);
  ctx.rotate(demoAngle);
  ctx.fillStyle = '#000'; ctx.fillRect(-10, -10, 20, 20);
  ctx.fillStyle = PAL.player; ctx.fillRect(-8, -8, 16, 16);
  ctx.fillStyle = PAL.playerDark; ctx.fillRect(2, -5, 5, 5);
  ctx.fillStyle = PAL.playerDark; ctx.fillRect(-7, 6, 4, 5); ctx.fillRect(3, 6, 4, 5);
  ctx.fillStyle = '#000'; ctx.fillRect(7, -3, 11, 6);
  ctx.fillStyle = PAL.gun; ctx.fillRect(8, -2, 8, 4);
  ctx.fillStyle = PAL.gunDark; ctx.fillRect(16, -3, 4, 6);
  ctx.restore();

  // Blink "press enter"
  if (Math.floor(menuTick / 30) % 2 === 0) {
    ctx.fillStyle = PAL.white;
    ctx.font = 'bold 20px monospace';
    ctx.fillText('PRESS ENTER TO START', W/2, H/2 + 60);
  }

  // Controls legend
  ctx.fillStyle = '#555';
  ctx.font = '13px monospace';
  ctx.fillText('[WASD / ARROWS] Move    [MOUSE] Aim    [LEFT CLICK] Shoot    [P] Pause', W/2, H - 40);

  ctx.textAlign = 'left';
}

function drawLevelComplete() {
  ctx.fillStyle = 'rgba(0,0,0,0.8)';
  ctx.fillRect(0, 0, W, H);

  ctx.textAlign = 'center';
  ctx.fillStyle = PAL.gold;
  ctx.font = 'bold 38px monospace';
  ctx.fillText(`LEVEL ${player.level} COMPLETE!`, W/2, 170);

  ctx.fillStyle = '#aaa';
  ctx.font = '16px monospace';
  ctx.fillText(`Score this level: +${player.score - levelScoreStart}`, W/2, 220);
  ctx.fillText(`Total score: ${player.score}`, W/2, 248);

  // Upgrade slide-in
  const upgradeIdx = player.level - 1;
  if (upgradeIdx < UPGRADES.length) {
    const slideY = 310 - (1 - upgradeSlideIn) * 40;
    ctx.globalAlpha = upgradeSlideIn;
    ctx.fillStyle = '#222';
    ctx.fillRect(W/2 - 180, slideY - 24, 360, 44);
    ctx.fillStyle = PAL.cyan;
    ctx.font = 'bold 18px monospace';
    ctx.fillText('UPGRADE UNLOCKED:', W/2, slideY - 4);
    ctx.fillStyle = PAL.gold;
    ctx.font = 'bold 20px monospace';
    ctx.fillText(`★  ${UPGRADES[upgradeIdx].label}`, W/2, slideY + 20);
    ctx.globalAlpha = 1;
  }

  if (Math.floor(levelCompleteTimer / 30) % 2 === 0) {
    ctx.fillStyle = '#888';
    ctx.font = '15px monospace';
    ctx.fillText('Press ENTER to continue', W/2, 410);
  }

  ctx.textAlign = 'left';
}

function drawGameOver() {
  ctx.fillStyle = 'rgba(0,0,0,0.88)';
  ctx.fillRect(0, 0, W, H);

  const beaten = player.level > LEVELS.length;
  ctx.textAlign = 'center';

  if (beaten) {
    ctx.fillStyle = PAL.gold;
    ctx.font = 'bold 50px monospace';
    ctx.fillText('YOU WIN!', W/2, 190);
    ctx.fillStyle = PAL.cyan;
    ctx.font = '20px monospace';
    ctx.fillText('All levels cleared!', W/2, 240);
  } else {
    ctx.fillStyle = PAL.hpRed;
    ctx.font = 'bold 56px monospace';
    ctx.fillText('GAME OVER', W/2, 200);
    ctx.fillStyle = '#aaa';
    ctx.font = '18px monospace';
    ctx.fillText(`You reached Level ${player.level}`, W/2, 252);
  }

  ctx.fillStyle = PAL.gold;
  ctx.font = 'bold 22px monospace';
  ctx.fillText(`Final Score: ${player.score}`, W/2, 300);

  if (Math.floor(frameCount / 30) % 2 === 0) {
    ctx.fillStyle = '#888';
    ctx.font = '15px monospace';
    ctx.fillText('Press ENTER to return to menu', W/2, 370);
  }

  ctx.textAlign = 'left';
}

// ── Game Loop ────────────────────────────────
let lastTime = 0;
function gameLoop(timestamp) {
  const dt = Math.min(timestamp - lastTime, 50);
  lastTime = timestamp;
  update();
  render();
  requestAnimationFrame(gameLoop);
}

requestAnimationFrame(gameLoop);
