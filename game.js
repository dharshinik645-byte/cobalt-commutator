"use strict";

/* ==========================================================================
   COBALT CIRCUIT: DEEP-CRUST PROTOCOL
   Single-screen 900x560 HTML5 Canvas Simulation Game
   ========================================================================== */

const CANVAS_WIDTH = 900;
const CANVAS_HEIGHT = 560;

const GAME_STATES = {
  TITLE: "TITLE",
  PLAYING: "PLAYING",
  SECTOR_CLEAR: "SECTOR_CLEAR",
  GAME_OVER: "GAME_OVER",
  VICTORY: "VICTORY"
};

// Directions: 0 = North, 1 = East, 2 = South, 3 = West
const DIR = { N: 0, E: 1, S: 2, W: 3 };
const DX = [0, 1, 0, -1];
const DY = [-1, 0, 1, 0];

// Tile types and their base connection masks (at rotation 0)
const TILE_TYPES = {
  EMPTY: "EMPTY",
  STRAIGHT: "STRAIGHT",   // N-S
  CORNER: "CORNER",       // N-E
  TEE: "TEE",             // N-E-S
  CROSS: "CROSS",         // N-E-S-W
  CORE: "CORE",           // Power source (fixed or rotatable)
  EXTRACTOR: "EXTRACTOR", // Cobalt drill target
  FAULT: "FAULT"          // Short-circuit hazard
};

const BASE_MASKS = {
  EMPTY: [],
  STRAIGHT: [DIR.N, DIR.S],
  CORNER: [DIR.N, DIR.E],
  TEE: [DIR.N, DIR.E, DIR.S],
  CROSS: [DIR.N, DIR.E, DIR.S, DIR.W],
  CORE: [DIR.N, DIR.E, DIR.S, DIR.W],
  EXTRACTOR: [DIR.N, DIR.E, DIR.S, DIR.W],
  FAULT: [DIR.N, DIR.E, DIR.S, DIR.W]
};

// Handcrafted deep-crust mine sectors (7 cols x 5 rows)
const SECTORS = [
  {
    name: "SECTOR 01 // PRIMARY SHAFT",
    timeLimit: 75,
    cols: 7,
    rows: 5,
    layout: [
      "E", "E", "C:1", "S:1", "C:2", "E", "E",
      "E", "C:0", "T:0", "E", "S:0", "E", "E",
      "K:0", "T:1", "X:0", "S:1", "T:3", "S:1", "D:0",
      "E", "C:3", "S:0", "E", "C:0", "E", "E",
      "E", "E", "C:0", "S:1", "T:2", "S:1", "D:0"
    ]
  },
  {
    name: "SECTOR 02 // DUAL-VEIN JUNCTION",
    timeLimit: 85,
    cols: 7,
    rows: 5,
    layout: [
      "D:0", "S:1", "C:2", "E", "C:1", "S:1", "D:0",
      "E", "E", "S:0", "F:0", "S:0", "E", "E",
      "K:0", "S:1", "T:3", "S:1", "T:1", "S:1", "D:0",
      "E", "E", "S:0", "E", "S:0", "E", "E",
      "E", "C:0", "T:2", "S:1", "C:3", "E", "E"
    ]
  },
  {
    name: "SECTOR 03 // THERMAL CONDUIT",
    timeLimit: 90,
    cols: 7,
    rows: 5,
    layout: [
      "C:1", "S:1", "T:2", "S:1", "C:2", "E", "D:0",
      "S:0", "F:0", "S:0", "E", "S:0", "E", "S:0",
      "T:1", "S:1", "X:0", "S:1", "T:3", "S:1", "T:3",
      "S:0", "E", "S:0", "F:0", "S:0", "E", "S:0",
      "K:0", "S:1", "C:3", "E", "C:0", "S:1", "D:0"
    ]
  },
  {
    name: "SECTOR 04 // DEEP-CRUST RELAY",
    timeLimit: 95,
    cols: 7,
    rows: 5,
    layout: [
      "D:0", "S:1", "T:2", "S:1", "T:2", "S:1", "D:0",
      "E", "F:0", "S:0", "E", "S:0", "F:0", "E",
      "C:1", "S:1", "X:0", "S:1", "X:0", "S:1", "C:2",
      "S:0", "E", "S:0", "K:0", "S:0", "E", "S:0",
      "D:0", "S:1", "C:3", "T:0", "C:0", "S:1", "D:0"
    ]
  }
];

// Global game state object
const state = {
  canvas: null,
  ctx: null,
  gameState: GAME_STATES.TITLE,
  sectorIndex: 0,
  grid: [],
  cols: 7,
  rows: 5,
  tileSize: 78,
  boardX: 0,
  boardY: 0,
  hoverCell: null,
  timeLeft: 0,
  stability: 100,
  score: 0,
  extractorsOnline: 0,
  extractorsTotal: 0,
  faultTriggered: false,
  pulsePhase: 0,
  particles: [],
  audioEnabled: true,
  audioCtx: null,
  lastTimestamp: 0
};

/* ==========================================================================
   1. INITIALIZATION
   ========================================================================== */

function initGame() {
  state.canvas = document.getElementById("gameCanvas");
  state.ctx = state.canvas.getContext("2d");

  setupInput();
  loadSector(0);
  setGameState(GAME_STATES.TITLE);

  state.lastTimestamp = performance.now();
  requestAnimationFrame(gameLoop);
}

function loadSector(index) {
  const sector = SECTORS[index];
  state.sectorIndex = index;
  state.cols = sector.cols;
  state.rows = sector.rows;
  state.timeLeft = sector.timeLimit;
  state.stability = 100;
  state.faultTriggered = false;
  state.particles = [];

  // Center the grid inside the 900x560 canvas (leaving room for top HUD)
  const boardW = state.cols * state.tileSize;
  const boardH = state.rows * state.tileSize;
  state.boardX = Math.floor((CANVAS_WIDTH - boardW) / 2);
  state.boardY = Math.floor((CANVAS_HEIGHT - boardH) / 2) + 28;

  state.grid = [];
  for (let r = 0; r < state.rows; r++) {
    const row = [];
    for (let c = 0; c < state.cols; c++) {
      const code = sector.layout[r * state.cols + c];
      row.push(createTileFromCode(code, c, r));
    }
    state.grid.push(row);
  }

  // Scramble rotatable conduit tiles so player has to solve the circuit
  scrambleConduits();
  traceCircuit();
}

function createTileFromCode(code, col, row) {
  const [typeChar, rotStr] = code.split(":");
  const baseRot = parseInt(rotStr || "0", 10);

  let type = TILE_TYPES.EMPTY;
  if (typeChar === "S") type = TILE_TYPES.STRAIGHT;
  else if (typeChar === "C") type = TILE_TYPES.CORNER;
  else if (typeChar === "T") type = TILE_TYPES.TEE;
  else if (typeChar === "X") type = TILE_TYPES.CROSS;
  else if (typeChar === "K") type = TILE_TYPES.CORE;
  else if (typeChar === "D") type = TILE_TYPES.EXTRACTOR;
  else if (typeChar === "F") type = TILE_TYPES.FAULT;

  const rotatable =
    type === TILE_TYPES.STRAIGHT ||
    type === TILE_TYPES.CORNER ||
    type === TILE_TYPES.TEE;

  return {
    col,
    row,
    type,
    rotation: baseRot,
    rotatable,
    powered: false,
    overloaded: false,
    animAngle: baseRot * (Math.PI / 2)
  };
}

function scrambleConduits() {
  for (let r = 0; r < state.rows; r++) {
    for (let c = 0; c < state.cols; c++) {
      const tile = state.grid[r][c];
      if (tile.rotatable) {
        const offset = ((r * 3 + c * 5) % 3) + 1;
        tile.rotation = (tile.rotation + offset) % 4;
        tile.animAngle = tile.rotation * (Math.PI / 2);
      }
    }
  }
}

/* ==========================================================================
   2. GAME STATE MANAGEMENT
   ========================================================================== */

function setGameState(newState) {
  state.gameState = newState;
  const led = document.getElementById("statusLed");
  if (!led) return;

  if (newState === GAME_STATES.PLAYING) {
    led.textContent = "ACTIVE";
    led.style.color = "#38bdf8";
  } else if (newState === GAME_STATES.GAME_OVER) {
    led.textContent = "CRITICAL";
    led.style.color = "#f87171";
  } else {
    led.textContent = "STANDBY";
    led.style.color = "#34d399";
  }
}

function startNewGame() {
  state.score = 0;
  loadSector(0);
  setGameState(GAME_STATES.PLAYING);
  playTone(520, 0.08, "triangle");
}

function advanceSector() {
  if (state.sectorIndex + 1 < SECTORS.length) {
    loadSector(state.sectorIndex + 1);
    setGameState(GAME_STATES.PLAYING);
    playTone(660, 0.1, "sine");
  } else {
    setGameState(GAME_STATES.VICTORY);
    playTone(880, 0.2, "triangle");
  }
}

/* ==========================================================================
   3. INPUT HANDLING
   ========================================================================== */

function setupInput() {
  state.canvas.addEventListener("mousedown", handlePointerDown);
  state.canvas.addEventListener("mousemove", handlePointerMove);
  state.canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  window.addEventListener("keydown", handleKeyDown);
}

function getCanvasCoords(e) {
  const rect = state.canvas.getBoundingClientRect();
  return {
    x: ((e.clientX - rect.left) / rect.width) * CANVAS_WIDTH,
    y: ((e.clientY - rect.top) / rect.height) * CANVAS_HEIGHT
  };
}

function handlePointerMove(e) {
  const { x, y } = getCanvasCoords(e);
  const col = Math.floor((x - state.boardX) / state.tileSize);
  const row = Math.floor((y - state.boardY) / state.tileSize);

  if (col >= 0 && col < state.cols && row >= 0 && row < state.rows) {
    state.hoverCell = { col, row };
  } else {
    state.hoverCell = null;
  }
}

function handlePointerDown(e) {
  if (state.gameState === GAME_STATES.TITLE) {
    startNewGame();
    return;
  }
  if (state.gameState === GAME_STATES.SECTOR_CLEAR) {
    advanceSector();
    return;
  }
  if (state.gameState === GAME_STATES.GAME_OVER || state.gameState === GAME_STATES.VICTORY) {
    startNewGame();
    return;
  }

  if (state.gameState !== GAME_STATES.PLAYING) return;

  const { x, y } = getCanvasCoords(e);
  const col = Math.floor((x - state.boardX) / state.tileSize);
  const row = Math.floor((y - state.boardY) / state.tileSize);

  if (col < 0 || col >= state.cols || row < 0 || row >= state.rows) return;

  const tile = state.grid[row][col];
  if (!tile.rotatable) {
    playTone(150, 0.05, "sawtooth");
    return;
  }

  const delta = e.button === 2 ? 3 : 1; // Right-click CCW, Left-click CW
  tile.rotation = (tile.rotation + delta) % 4;
  playTone(340 + tile.rotation * 35, 0.05, "square");

  spawnSparks(
    state.boardX + col * state.tileSize + state.tileSize / 2,
    state.boardY + row * state.tileSize + state.tileSize / 2,
    "#38bdf8",
    6
  );

  traceCircuit();
}

function handleKeyDown(e) {
  const key = e.key.toLowerCase();
  if (key === "r" && state.gameState === GAME_STATES.PLAYING) {
    loadSector(state.sectorIndex);
    playTone(260, 0.08, "triangle");
  } else if (key === "m") {
    state.audioEnabled = !state.audioEnabled;
  } else if (key === " " || key === "enter") {
    if (state.gameState === GAME_STATES.TITLE) startNewGame();
    else if (state.gameState === GAME_STATES.SECTOR_CLEAR) advanceSector();
    else if (state.gameState === GAME_STATES.GAME_OVER || state.gameState === GAME_STATES.VICTORY) {
      startNewGame();
    }
  }
}

/* ==========================================================================
   4. UPDATING & CIRCUIT SIMULATION
   ========================================================================== */

function gameLoop(timestamp) {
  const dt = Math.min((timestamp - state.lastTimestamp) / 1000, 0.05);
  state.lastTimestamp = timestamp;

  update(dt);
  render();

  requestAnimationFrame(gameLoop);
}

function update(dt) {
  state.pulsePhase += dt * 4.2;

  // Smoothly animate tile rotation
  for (let r = 0; r < state.rows; r++) {
    for (let c = 0; c < state.cols; c++) {
      const tile = state.grid[r][c];
      const targetAngle = tile.rotation * (Math.PI / 2);
      let diff = targetAngle - tile.animAngle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      tile.animAngle += diff * Math.min(1, dt * 16);
    }
  }

  updateParticles(dt);

  if (state.gameState !== GAME_STATES.PLAYING) return;

  state.timeLeft -= dt;
  if (state.faultTriggered) {
    state.stability = Math.max(0, state.stability - dt * 18);
  } else {
    state.stability = Math.min(100, state.stability + dt * 8);
  }

  if (state.timeLeft <= 0 || state.stability <= 0) {
    state.timeLeft = Math.max(0, state.timeLeft);
    setGameState(GAME_STATES.GAME_OVER);
    playTone(110, 0.3, "sawtooth");
    return;
  }

  if (
    state.extractorsTotal > 0 &&
    state.extractorsOnline === state.extractorsTotal &&
    !state.faultTriggered
  ) {
    const timeBonus = Math.round(state.timeLeft * 15);
    state.score += 500 + timeBonus;
    setGameState(GAME_STATES.SECTOR_CLEAR);
    playTone(740, 0.15, "sine");
  }
}

function getTileConnections(tile) {
  const base = BASE_MASKS[tile.type] || [];
  return base.map((d) => (d + tile.rotation) % 4);
}

function traceCircuit() {
  let totalExtractors = 0;
  let onlineExtractors = 0;
  state.faultTriggered = false;

  const queue = [];
  for (let r = 0; r < state.rows; r++) {
    for (let c = 0; c < state.cols; c++) {
      const tile = state.grid[r][c];
      tile.powered = false;
      tile.overloaded = false;
      if (tile.type === TILE_TYPES.EXTRACTOR) totalExtractors++;
      if (tile.type === TILE_TYPES.CORE) {
        tile.powered = true;
        queue.push(tile);
      }
    }
  }

  while (queue.length > 0) {
    const curr = queue.shift();
    const conns = getTileConnections(curr);

    for (const dir of conns) {
      const nc = curr.col + DX[dir];
      const nr = curr.row + DY[dir];
      if (nc < 0 || nc >= state.cols || nr < 0 || nr >= state.rows) continue;

      const neighbor = state.grid[nr][nc];
      const oppositeDir = (dir + 2) % 4;
      const neighborConns = getTileConnections(neighbor);

      if (neighborConns.includes(oppositeDir) && !neighbor.powered) {
        neighbor.powered = true;
        if (neighbor.type === TILE_TYPES.FAULT) {
          neighbor.overloaded = true;
          state.faultTriggered = true;
          playTone(130, 0.12, "sawtooth");
        } else {
          queue.push(neighbor);
        }
      }
    }
  }

  for (let r = 0; r < state.rows; r++) {
    for (let c = 0; c < state.cols; c++) {
      const tile = state.grid[r][c];
      if (tile.type === TILE_TYPES.EXTRACTOR && tile.powered) {
        onlineExtractors++;
      }
    }
  }

  state.extractorsTotal = totalExtractors;
  state.extractorsOnline = onlineExtractors;
}

function spawnSparks(x, y, color, count) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 35 + Math.random() * 95;
    state.particles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: 0.35 + Math.random() * 0.25,
      maxLife: 0.6,
      color
    });
  }
}

function updateParticles(dt) {
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;
    if (p.life <= 0) {
      state.particles.splice(i, 1);
    }
  }
}

/* ==========================================================================
   5. RENDERING
   ========================================================================== */

function render() {
  const ctx = state.ctx;
  renderBackground(ctx);
  renderBoard(ctx);
  renderParticles(ctx);
  renderHUD(ctx);

  if (state.gameState !== GAME_STATES.PLAYING) {
    renderOverlay(ctx);
  }
}

function renderBackground(ctx) {
  // Deep-crust dark metallic gradient
  const grad = ctx.createRadialGradient(
    CANVAS_WIDTH / 2,
    CANVAS_HEIGHT / 2,
    60,
    CANVAS_WIDTH / 2,
    CANVAS_HEIGHT / 2,
    560
  );
  grad.addColorStop(0, "#0b1526");
  grad.addColorStop(1, "#04070d");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  // Subtle industrial blueprint grid
  ctx.strokeStyle = "rgba(56, 189, 248, 0.045)";
  ctx.lineWidth = 1;
  for (let x = 0; x < CANVAS_WIDTH; x += 30) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, CANVAS_HEIGHT);
    ctx.stroke();
  }
  for (let y = 0; y < CANVAS_HEIGHT; y += 30) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(CANVAS_WIDTH, y);
    ctx.stroke();
  }
}

function renderBoard(ctx) {
  const boardW = state.cols * state.tileSize;
  const boardH = state.rows * state.tileSize;

  // Metallic plate behind grid
  ctx.fillStyle = "#080f1c";
  ctx.strokeStyle = "#1e324d";
  ctx.lineWidth = 2;
  ctx.fillRect(state.boardX - 8, state.boardY - 8, boardW + 16, boardH + 16);
  ctx.strokeRect(state.boardX - 8, state.boardY - 8, boardW + 16, boardH + 16);

  for (let r = 0; r < state.rows; r++) {
    for (let c = 0; c < state.cols; c++) {
      renderTile(ctx, state.grid[r][c]);
    }
  }
}

function renderTile(ctx, tile) {
  const x = state.boardX + tile.col * state.tileSize;
  const y = state.boardY + tile.row * state.tileSize;
  const s = state.tileSize;
  const cx = x + s / 2;
  const cy = y + s / 2;

  const isHovered =
    state.hoverCell &&
    state.hoverCell.col === tile.col &&
    state.hoverCell.row === tile.row;

  // Tile metallic cell background
  ctx.fillStyle = isHovered && tile.rotatable ? "#122138" : "#0b1424";
  ctx.fillRect(x + 2, y + 2, s - 4, s - 4);
  ctx.strokeStyle = isHovered && tile.rotatable ? "#38bdf8" : "#182840";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x + 2, y + 2, s - 4, s - 4);

  if (tile.type === TILE_TYPES.EMPTY) return;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(tile.animAngle);

  const wireColor = tile.overloaded
    ? "#f87171"
    : tile.powered
      ? "#38bdf8"
      : "#334155";

  ctx.strokeStyle = wireColor;
  ctx.lineWidth = 8;
  ctx.lineCap = "round";

  if (tile.powered) {
    ctx.shadowColor = tile.overloaded ? "#ef4444" : "#38bdf8";
    ctx.shadowBlur = 12 + Math.sin(state.pulsePhase) * 4;
  }

  const baseConns = BASE_MASKS[tile.type] || [];
  const half = s / 2 - 4;
  for (const dir of baseConns) {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(DX[dir] * half, DY[dir] * half);
    ctx.stroke();
  }

  // Center node hardware
  ctx.shadowBlur = 0;
  if (tile.type === TILE_TYPES.CORE) {
    ctx.fillStyle = "#0284c7";
    ctx.beginPath();
    ctx.arc(0, 0, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#bae6fd";
    ctx.lineWidth = 2.5;
    ctx.stroke();
  } else if (tile.type === TILE_TYPES.EXTRACTOR) {
    ctx.fillStyle = tile.powered ? "#10b981" : "#1e293b";
    ctx.strokeStyle = tile.powered ? "#6ee7b7" : "#475569";
    ctx.lineWidth = 2.5;
    ctx.fillRect(-13, -13, 26, 26);
    ctx.strokeRect(-13, -13, 26, 26);
  } else if (tile.type === TILE_TYPES.FAULT) {
    ctx.fillStyle = tile.overloaded ? "#dc2626" : "#451a1a";
    ctx.strokeStyle = "#f87171";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -13);
    ctx.lineTo(13, 11);
    ctx.lineTo(-13, 11);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.fillStyle = tile.powered ? "#bae6fd" : "#475569";
    ctx.beginPath();
    ctx.arc(0, 0, 6, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function renderParticles(ctx) {
  for (const p of state.particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
  }
  ctx.globalAlpha = 1;
}

function renderHUD(ctx) {
  const sector = SECTORS[state.sectorIndex];

  ctx.fillStyle = "rgba(8, 15, 28, 0.9)";
  ctx.fillRect(0, 0, CANVAS_WIDTH, 54);
  ctx.strokeStyle = "#1e324d";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, 54);
  ctx.lineTo(CANVAS_WIDTH, 54);
  ctx.stroke();

  ctx.font = "bold 14px Consolas, monospace";
  ctx.fillStyle = "#38bdf8";
  ctx.textAlign = "left";
  ctx.fillText(sector.name, 20, 32);

  ctx.textAlign = "center";
  ctx.fillStyle = state.extractorsOnline === state.extractorsTotal ? "#34d399" : "#e2e8f0";
  ctx.fillText(
    `EXTRACTORS: ${state.extractorsOnline}/${state.extractorsTotal}`,
    420,
    32
  );

  ctx.fillStyle = state.faultTriggered ? "#f87171" : "#38bdf8";
  ctx.fillText(`STABILITY: ${Math.ceil(state.stability)}%`, 610, 32);

  ctx.textAlign = "right";
  ctx.fillStyle = state.timeLeft < 15 ? "#f59e0b" : "#e2e8f0";
  ctx.fillText(
    `TIME: ${Math.ceil(state.timeLeft)}s  |  SCORE: ${state.score}`,
    CANVAS_WIDTH - 20,
    32
  );
}

function renderOverlay(ctx) {
  ctx.fillStyle = "rgba(4, 7, 13, 0.82)";
  ctx.fillRect(0, 54, CANVAS_WIDTH, CANVAS_HEIGHT - 54);

  ctx.textAlign = "center";
  ctx.fillStyle = "#38bdf8";
  ctx.font = "bold 34px Consolas, monospace";

  let title = "COBALT CIRCUIT";
  let subtitle = "DEEP-CRUST PROTOCOL // CLICK OR PRESS SPACE TO INITIALIZE";

  if (state.gameState === GAME_STATES.SECTOR_CLEAR) {
    title = "SECTOR STABILIZED";
    subtitle = "ALL COBALT EXTRACTORS ONLINE // CLICK OR PRESS SPACE FOR NEXT SECTOR";
  } else if (state.gameState === GAME_STATES.GAME_OVER) {
    ctx.fillStyle = "#f87171";
    title = "CORE MELTDOWN";
    subtitle = `FINAL SCORE: ${state.score} // CLICK OR PRESS SPACE TO RETRY`;
  } else if (state.gameState === GAME_STATES.VICTORY) {
    ctx.fillStyle = "#34d399";
    title = "PROTOCOL COMPLETE";
    subtitle = `ALL SECTORS ONLINE // FINAL SCORE: ${state.score} // CLICK TO REPLAY`;
  }

  ctx.fillText(title, CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 - 12);

  ctx.fillStyle = "#94a3b8";
  ctx.font = "14px Consolas, monospace";
  ctx.fillText(subtitle, CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 + 28);
}

/* ==========================================================================
   6. SYNTHESIZED AUDIO
   ========================================================================== */

function playTone(freq, duration, type) {
  if (!state.audioEnabled) return;
  try {
    if (!state.audioCtx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      state.audioCtx = new AudioCtx();
    }
    const osc = state.audioCtx.createOscillator();
    const gain = state.audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, state.audioCtx.currentTime);
    gain.gain.setValueAtTime(0.06, state.audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, state.audioCtx.currentTime + duration);
    osc.connect(gain);
    gain.connect(state.audioCtx.destination);
    osc.start();
    osc.stop(state.audioCtx.currentTime + duration);
  } catch {
    // Ignore audio errors if blocked by browser autoplay policy
  }
}

window.addEventListener("DOMContentLoaded", initGame);
