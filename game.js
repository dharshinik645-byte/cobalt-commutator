"use strict";

/* ==========================================================================
   COBALT CIRCUIT: DEEP-CRUST PROTOCOL
   Single-screen 900x560 HTML5 Canvas Simulation Game
   ========================================================================== */

const CANVAS_WIDTH = 900;
const CANVAS_HEIGHT = 560;

const GAME_STATES = {
  MENU: "MENU",
  LEVEL_SELECT: "LEVEL_SELECT",
  INSTRUCTIONS: "INSTRUCTIONS",
  PLAYING: "PLAYING",
  PAUSED: "PAUSED",
  LEVEL_COMPLETE: "LEVEL_COMPLETE",
  GAME_OVER: "GAME_OVER",
  VICTORY: "VICTORY"
};

const DIR = { N: 0, E: 1, S: 2, W: 3 };
const DX = [0, 1, 0, -1];
const DY = [-1, 0, 1, 0];

const TILE_TYPES = {
  EMPTY: "EMPTY",
  STRAIGHT: "STRAIGHT",
  CORNER: "CORNER",
  TEE: "TEE",
  CROSS: "CROSS",
  CORE: "CORE",
  EXTRACTOR: "EXTRACTOR",
  FAULT: "FAULT"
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

const SECTORS = [
  {
    name: "SECTOR 01 // THE FIRST CONNECTION",
    timeLimit: 90,
    cols: 7,
    rows: 5,
    layout: [
      "E", "E", "E", "E", "E", "E", "E",
      "E", "E", "E", "E", "E", "E", "E",
      "E", "K:0", "S:1", "S:0", "S:1", "D:0", "E",
      "E", "E", "E", "E", "E", "E", "E",
      "E", "E", "E", "E", "E", "E", "E"
    ]
  },
  {
    name: "SECTOR 02 // MAGNETIC OVERLOAD",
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

/* ==========================================================================
   REUSABLE COLLISION & PHYSICS SYSTEM
   ========================================================================== */

const Physics = {
  pointInRect(px, py, rect) {
    return px >= rect.x && px <= rect.x + rect.w && py >= rect.y && py <= rect.y + rect.h;
  },

  circleIntersects(x1, y1, r1, x2, y2, r2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const radii = r1 + r2;
    return dx * dx + dy * dy <= radii * radii;
  },

  circleRectIntersects(cx, cy, cr, rect) {
    const closestX = Math.max(rect.x, Math.min(cx, rect.x + rect.w));
    const closestY = Math.max(rect.y, Math.min(cy, rect.y + rect.h));
    const dx = cx - closestX;
    const dy = cy - closestY;
    return dx * dx + dy * dy <= cr * cr;
  }
};

/* ==========================================================================
   REUSABLE SIMULATION CLASSES
   ========================================================================== */

class ElectricalComponent {
  constructor(col, row, type, rotation = 0) {
    this.col = col;
    this.row = row;
    this.type = type;
    this.rotation = rotation;
    this.powered = false;
    this.overloaded = false;
    this.animAngle = rotation * (Math.PI / 2);
  }

  getConnections() {
    const base = BASE_MASKS[this.type] || [];
    return base.map((d) => (d + this.rotation) % 4);
  }

  update(dt) {
    const targetAngle = this.rotation * (Math.PI / 2);
    let diff = targetAngle - this.animAngle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.animAngle += diff * Math.min(1, dt * 16);
  }
}

class RotorNode extends ElectricalComponent {
  constructor(col, row, type, rotation = 0) {
    super(col, row, type, rotation);
    this.rotatable = true;
  }

  rotate(delta) {
    this.rotation = (this.rotation + delta) % 4;
  }
}

class CommutatorNode extends ElectricalComponent {
  constructor(col, row, type, rotation = 0) {
    super(col, row, type, rotation);
    this.rotatable = false;
  }
}

class OreTremor {
  constructor(x, y, vx, vy, radius = 34) {
    this.x = x;
    this.y = y;
    this.vx = vx;
    this.vy = vy;
    this.radius = radius;
    this.phase = Math.random() * Math.PI * 2;
  }

  update(dt) {
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.phase += dt * 6;

    if (this.x < 60 || this.x > CANVAS_WIDTH - 60) this.vx *= -1;
    if (this.y < 80 || this.y > CANVAS_HEIGHT - 40) this.vy *= -1;
  }

  render(ctx) {
    ctx.save();
    ctx.strokeStyle = "#f97316";
    ctx.lineWidth = 2;
    ctx.shadowColor = "#f97316";
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.radius + Math.sin(this.phase) * 4, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = "rgba(249, 115, 22, 0.22)";
    ctx.fill();
    ctx.restore();
  }
}

class EMPPulse {
  constructor(x, y, color = "#38bdf8", maxRadius = 110) {
    this.x = x;
    this.y = y;
    this.color = color;
    this.radius = 8;
    this.maxRadius = maxRadius;
    this.alpha = 0.85;
  }

  update(dt) {
    this.radius += dt * 220;
    this.alpha = Math.max(0, 0.85 * (1 - this.radius / this.maxRadius));
    return this.radius < this.maxRadius;
  }

  render(ctx) {
    ctx.save();
    ctx.globalAlpha = this.alpha;
    ctx.strokeStyle = this.color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

class MagneticTremor {
  constructor() {
    this.intensity = 0;
    this.offsetX = 0;
    this.offsetY = 0;
  }

  trigger(amount = 6) {
    this.intensity = Math.max(this.intensity, amount);
  }

  update(dt) {
    if (this.intensity > 0.1) {
      this.offsetX = (Math.random() - 0.5) * 2 * this.intensity;
      this.offsetY = (Math.random() - 0.5) * 2 * this.intensity;
      this.intensity = Math.max(0, this.intensity - dt * 18);
    } else {
      this.intensity = 0;
      this.offsetX = 0;
      this.offsetY = 0;
    }
  }
}

class GameHUD {
  render(ctx, simState) {
    const sector = SECTORS[simState.sectorIndex];

    ctx.fillStyle = "rgba(8, 15, 28, 0.94)";
    ctx.fillRect(0, 0, CANVAS_WIDTH, 56);
    ctx.strokeStyle = "#1e324d";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 56);
    ctx.lineTo(CANVAS_WIDTH, 56);
    ctx.stroke();

    // Left column: Level progress, DC output, Brush 1 & 2 states
    ctx.textAlign = "left";
    ctx.font = "bold 11px Consolas, monospace";
    ctx.fillStyle = "#38bdf8";
    ctx.fillText(
      `LVL ${simState.sectorIndex + 1}/${SECTORS.length} | ${sector.name.split(" // ")[1]}`,
      14,
      19
    );

    const dcText = simState.continuityBroken ? "DC: 0V OFF" : "DC: 240V ON";
    ctx.fillStyle = simState.continuityBroken ? "#f97316" : "#34d399";
    ctx.fillText(dcText, 14, 36);

    const b1Lock = simState.lockedBrushId === 1 && simState.lockTimer > 0;
    const b2Lock = simState.lockedBrushId === 2 && simState.lockTimer > 0;
    const b1 = b1Lock ? "B1:LCK" : simState.brushContacts[0].active ? "B1:ON" : "B1:OFF";
    const b2 = b2Lock ? "B2:LCK" : simState.brushContacts[1].active ? "B2:ON" : "B2:OFF";
    ctx.fillStyle = b1Lock || b2Lock ? "#f87171" : "#cbd5e1";
    ctx.fillText(`${b1} ${b2}`, 102, 36);

    // Center-left: Rotor speed, Stability %, Tremor & EMP status
    ctx.textAlign = "center";
    ctx.fillStyle = "#e2e8f0";
    ctx.fillText(
      `ROTOR: ${Math.round(simState.rotorSpeed * 60)} RPM  |  STAB: ${Math.ceil(simState.stability)}%`,
      365,
      19
    );

    const empText =
      simState.sectorIndex >= 1 ? `EMP: ${simState.empCooldown.toFixed(1)}s` : "EMP: N/A";
    ctx.fillStyle =
      simState.sectorIndex >= 1 && simState.empCooldown <= 3 ? "#f59e0b" : "#94a3b8";
    ctx.fillText(empText, 305, 36);

    ctx.fillStyle = simState.tremorHazardActive ? "#f97316" : "#34d399";
    ctx.fillText(
      simState.tremorHazardActive ? "TREMOR: ACTIVE" : "TREMOR: CLEAR",
      430,
      36
    );

    // Center-right: 0-100 Energy Meter
    const barX = 535;
    const barY = 16;
    const barW = 120;
    const barH = 18;
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(barX, barY, barW, barH);
    const energyRatio = Math.max(0, Math.min(1, simState.energy / 100));
    ctx.fillStyle =
      simState.energy > 50 ? "#38bdf8" : simState.energy > 25 ? "#f59e0b" : "#ef4444";
    ctx.fillRect(barX + 2, barY + 2, (barW - 4) * energyRatio, barH - 4);
    ctx.strokeStyle = "#334155";
    ctx.strokeRect(barX, barY, barW, barH);
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 10px Consolas, monospace";
    ctx.fillText(`ENERGY ${Math.ceil(simState.energy)}%`, barX + barW / 2, barY + 13);

    // Right column: Survival timer, Time left, Score
    ctx.textAlign = "right";
    ctx.font = "bold 11px Consolas, monospace";
    ctx.fillStyle = "#bae6fd";
    const survText =
      simState.survivalTarget > 0
        ? `SURV: ${simState.survivalProgress.toFixed(1)}/${simState.survivalTarget}s`
        : `EXT: ${simState.extractorsOnline}/${simState.extractorsTotal}`;
    ctx.fillText(`${survText}  |  TIME: ${Math.ceil(simState.timeLeft)}s`, CANVAS_WIDTH - 14, 19);

    ctx.fillStyle = "#34d399";
    ctx.fillText(`SCORE: ${Math.round(simState.score)}`, CANVAS_WIDTH - 14, 36);
  }
}

const state = {
  canvas: null,
  ctx: null,
  gameState: GAME_STATES.MENU,
  sectorIndex: 0,
  grid: [],
  cols: 7,
  rows: 5,
  tileSize: 78,
  boardX: 0,
  boardY: 0,
  hoverCell: null,
  hoverSwitch: null,
  brushContacts: [
    { id: 1, label: "BRUSH 1 [1]", active: true, slideOffset: 0, x: 56, y: 235, w: 86, h: 42 },
    { id: 2, label: "BRUSH 2 [2]", active: true, slideOffset: 0, x: 758, y: 235, w: 86, h: 42 }
  ],
  timeLeft: 0,
  stability: 100,
  energy: 100,
  score: 0,
  extractorsOnline: 0,
  extractorsTotal: 0,
  faultTriggered: false,
  continuityBroken: false,
  wasContinuityBroken: false,
  survivalTarget: 20,
  survivalProgress: 0,
  tutorialStep: 0,
  statusBanner: { text: "", color: "#38bdf8", timer: 0 },
  dcEdges: [],
  dcParticles: [],
  pulsePhase: 0,
  rotorAngle: 0,
  rotorSpeed: 0.9,
  particles: [],
  empPulses: [],
  oreTremors: [],
  tremorHazardActive: false,
  lastBrushId: 1,
  lockedBrushId: null,
  lockTimer: 0,
  empCooldown: 12,
  empFlashAlpha: 0,
  tremor: new MagneticTremor(),
  hud: new GameHUD(),
  ambientArcs: [],
  dustMotes: [],
  oreDeposits: [],
  rockLeft: [],
  rockRight: [],
  audioEnabled: true,
  audioCtx: null,
  ambienceOsc: null,
  ambienceGain: null,
  warnSoundCooldown: 0,
  lastTimestamp: 0
};

/* ==========================================================================
   1. INITIALIZATION
   ========================================================================== */

function initGame() {
  state.canvas = document.getElementById("gameCanvas");
  state.ctx = state.canvas.getContext("2d");

  initAmbientArcs();
  initEnvironment();
  buildSectorMenu();
  setupInput();
  loadSector(0);
  setGameState(GAME_STATES.MENU);

  state.lastTimestamp = performance.now();
  requestAnimationFrame(gameLoop);
}

function initAmbientArcs() {
  state.ambientArcs = [];
  for (let i = 0; i < 14; i++) {
    state.ambientArcs.push({
      x: Math.random() * CANVAS_WIDTH,
      y: Math.random() * CANVAS_HEIGHT,
      vx: (Math.random() - 0.5) * 28,
      vy: -12 - Math.random() * 24,
      len: 20 + Math.random() * 45,
      alpha: 0.15 + Math.random() * 0.35
    });
  }
}

function initEnvironment() {
  // Procedural jagged rocky cavern walls (left & right)
  state.rockLeft = [];
  state.rockRight = [];
  for (let y = 0; y <= CANVAS_HEIGHT; y += 28) {
    state.rockLeft.push({ x: 38 + Math.sin(y * 0.04) * 18 + Math.random() * 14, y });
    state.rockRight.push({ x: CANVAS_WIDTH - (38 + Math.cos(y * 0.045) * 18 + Math.random() * 14), y });
  }

  // Glowing cobalt & amber-orange ore deposits embedded in rock
  state.oreDeposits = [
    { x: 24, y: 120, size: 14, color: "#38bdf8" },
    { x: 32, y: 270, size: 18, color: "#0ea5e9" },
    { x: 20, y: 420, size: 15, color: "#f97316" },
    { x: CANVAS_WIDTH - 26, y: 150, size: 16, color: "#38bdf8" },
    { x: CANVAS_WIDTH - 30, y: 330, size: 19, color: "#f97316" },
    { x: CANVAS_WIDTH - 22, y: 470, size: 14, color: "#0ea5e9" }
  ];

  // Atmospheric dust motes & embers
  state.dustMotes = [];
  for (let i = 0; i < 36; i++) {
    state.dustMotes.push({
      x: Math.random() * CANVAS_WIDTH,
      y: Math.random() * CANVAS_HEIGHT,
      vx: (Math.random() - 0.5) * 14,
      vy: -6 - Math.random() * 14,
      r: 1 + Math.random() * 2,
      color: i % 5 === 0 ? "#fb923c" : "#38bdf8",
      alpha: 0.2 + Math.random() * 0.45
    });
  }
}

function buildSectorMenu() {
  const grid = document.getElementById("sectorGrid");
  if (!grid) return;
  grid.innerHTML = "";

  SECTORS.forEach((sector, idx) => {
    const [secId, secName] = sector.name.split(" // ");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "sector-card";
    btn.innerHTML = `<div class="sec-id">${secId}</div><div class="sec-name">${secName}</div>`;
    btn.addEventListener("click", () => {
      state.score = 0;
      loadSector(idx);
      setGameState(GAME_STATES.PLAYING);
      playTone(540, 0.08, "triangle");
    });
    grid.appendChild(btn);
  });
}

function loadSector(index) {
  const sector = SECTORS[index];
  state.sectorIndex = index;
  state.cols = sector.cols;
  state.rows = sector.rows;
  state.timeLeft = sector.timeLimit;
  state.stability = 100;
  state.energy = 100;
  state.survivalTarget = index === 0 ? 20 : index === 1 ? 35 : 0;
  state.survivalProgress = 0;
  state.tutorialStep = 0;
  state.wasContinuityBroken = false;
  state.statusBanner = { text: "", color: "#38bdf8", timer: 0 };
  state.faultTriggered = false;
  state.tremorHazardActive = false;
  state.lockedBrushId = null;
  state.lockTimer = 0;
  state.empCooldown = 15;
  state.empFlashAlpha = 0;
  state.oreTremors = [];
  for (const sw of state.brushContacts) {
    sw.active = true;
    sw.slideOffset = 0;
  }
  if (index >= 1) {
    state.oreTremors.push(new OreTremor(140, 160, 68, 48, 30));
    state.oreTremors.push(new OreTremor(CANVAS_WIDTH - 140, 420, -62, -52, 34));
  }
  state.particles = [];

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

  scrambleConduits();
  traceCircuit();
  if (state.sectorIndex === 0 && state.tutorialStep === 0 && state.extractorsOnline === state.extractorsTotal) {
    state.tutorialStep = 1;
  }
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

  const isRotor =
    type === TILE_TYPES.STRAIGHT ||
    type === TILE_TYPES.CORNER ||
    type === TILE_TYPES.TEE;

  return isRotor
    ? new RotorNode(col, row, type, baseRot)
    : new CommutatorNode(col, row, type, baseRot);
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

  const mainMenu = document.getElementById("mainMenu");
  const levelMenu = document.getElementById("levelSelectMenu");
  const instMenu = document.getElementById("instructionsMenu");

  if (mainMenu) mainMenu.classList.toggle("active", newState === GAME_STATES.MENU);
  if (levelMenu) levelMenu.classList.toggle("active", newState === GAME_STATES.LEVEL_SELECT);
  if (instMenu) instMenu.classList.toggle("active", newState === GAME_STATES.INSTRUCTIONS);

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

function toggleAudio() {
  state.audioEnabled = !state.audioEnabled;
  const label = state.audioEnabled ? "ON" : "OFF";
  const hudBtn = document.getElementById("soundToggleBtn");
  const menuBtn = document.getElementById("menuSoundBtn");
  if (hudBtn) hudBtn.textContent = `AUDIO: ${label}`;
  if (menuBtn) menuBtn.textContent = `SOUND: ${label}`;
  updateAmbience();
  if (state.audioEnabled) playTone(580, 0.06, "sine");
}

/* ==========================================================================
   3. INPUT HANDLING
   ========================================================================== */

function setupInput() {
  state.canvas.addEventListener("mousedown", handlePointerDown);
  state.canvas.addEventListener("mousemove", handlePointerMove);
  state.canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  window.addEventListener("keydown", handleKeyDown);

  document.getElementById("playBtn")?.addEventListener("click", startNewGame);
  document.getElementById("levelSelectBtn")?.addEventListener("click", () => {
    setGameState(GAME_STATES.LEVEL_SELECT);
    playTone(440, 0.05, "sine");
  });
  document.getElementById("instructionsBtn")?.addEventListener("click", () => {
    setGameState(GAME_STATES.INSTRUCTIONS);
    playTone(440, 0.05, "sine");
  });
  document.getElementById("backFromLevelsBtn")?.addEventListener("click", () => {
    setGameState(GAME_STATES.MENU);
    playTone(360, 0.05, "sine");
  });
  document.getElementById("backFromInstBtn")?.addEventListener("click", () => {
    setGameState(GAME_STATES.MENU);
    playTone(360, 0.05, "sine");
  });
  document.getElementById("soundToggleBtn")?.addEventListener("click", toggleAudio);
  document.getElementById("menuSoundBtn")?.addEventListener("click", toggleAudio);
  document.getElementById("pauseBtn")?.addEventListener("click", () => {
    if (state.gameState === GAME_STATES.PLAYING) setGameState(GAME_STATES.PAUSED);
    else if (state.gameState === GAME_STATES.PAUSED) setGameState(GAME_STATES.PLAYING);
  });
  document.getElementById("restartBtn")?.addEventListener("click", () => {
    if (
      state.gameState === GAME_STATES.PLAYING ||
      state.gameState === GAME_STATES.PAUSED ||
      state.gameState === GAME_STATES.GAME_OVER
    ) {
      loadSector(state.sectorIndex);
      setGameState(GAME_STATES.PLAYING);
      playTone(260, 0.08, "triangle");
    }
  });
  document.getElementById("menuBtn")?.addEventListener("click", () => {
    setGameState(GAME_STATES.MENU);
    playTone(360, 0.05, "sine");
  });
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
  if (x < 0 || x > CANVAS_WIDTH || y < 0 || y > CANVAS_HEIGHT) return;

  // Check Brush Contact switch hover
  state.hoverSwitch = null;
  for (const sw of state.brushContacts) {
    if (Physics.pointInRect(x, y, sw)) {
      state.hoverSwitch = sw.id;
      break;
    }
  }

  const col = Math.floor((x - state.boardX) / state.tileSize);
  const row = Math.floor((y - state.boardY) / state.tileSize);

  if (col >= 0 && col < state.cols && row >= 0 && row < state.rows) {
    state.hoverCell = { col, row };
  } else {
    state.hoverCell = null;
  }

  const overInteractive =
    state.hoverSwitch !== null ||
    (state.hoverCell && state.grid[state.hoverCell.row][state.hoverCell.col].rotatable);
  state.canvas.style.cursor = overInteractive ? "pointer" : "default";
}

function handlePointerDown(e) {
  if (state.gameState === GAME_STATES.PAUSED) {
    setGameState(GAME_STATES.PLAYING);
    return;
  }
  if (state.gameState === GAME_STATES.LEVEL_COMPLETE) {
    advanceSector();
    return;
  }
  if (state.gameState === GAME_STATES.GAME_OVER || state.gameState === GAME_STATES.VICTORY) {
    startNewGame();
    return;
  }

  if (state.gameState !== GAME_STATES.PLAYING) return;

  const { x, y } = getCanvasCoords(e);
  if (x < 0 || x > CANVAS_WIDTH || y < 0 || y > CANVAS_HEIGHT) return;

  // Check if a Brush Contact switch was clicked
  for (const sw of state.brushContacts) {
    if (Physics.pointInRect(x, y, sw)) {
      flipBrushContact(sw.id);
      return;
    }
  }

  const col = Math.floor((x - state.boardX) / state.tileSize);
  const row = Math.floor((y - state.boardY) / state.tileSize);

  if (col < 0 || col >= state.cols || row < 0 || row >= state.rows) return;

  const tile = state.grid[row][col];
  if (!tile.rotatable) {
    playTone(150, 0.05, "sawtooth");
    return;
  }

  const delta = e.button === 2 ? 3 : 1;
  tile.rotate(delta);
  playTone(340 + tile.rotation * 35, 0.05, "square");

  const cx = state.boardX + col * state.tileSize + state.tileSize / 2;
  const cy = state.boardY + row * state.tileSize + state.tileSize / 2;
  spawnSparks(cx, cy, "#38bdf8", 6);
  state.empPulses.push(new EMPPulse(cx, cy, "#38bdf8", 65));

  traceCircuit();
  if (state.sectorIndex === 0 && state.tutorialStep === 0 && state.extractorsOnline === state.extractorsTotal) {
    state.tutorialStep = 1;
  }
}

function flipBrushContact(id) {
  if (state.gameState !== GAME_STATES.PLAYING) return;
  if (state.lockedBrushId === id && state.lockTimer > 0) {
    playTone(120, 0.08, "sawtooth");
    return;
  }
  const sw = state.brushContacts.find((b) => b.id === id);
  if (!sw) return;

  state.lastBrushId = id;
  sw.active = !sw.active;
  playTone(sw.active ? 620 : 310, 0.07, "triangle");
  spawnSparks(sw.x + sw.w / 2, sw.y + sw.h / 2, sw.active ? "#38bdf8" : "#f97316", 8);
  state.empPulses.push(
    new EMPPulse(sw.x + sw.w / 2, sw.y + sw.h / 2, sw.active ? "#38bdf8" : "#f97316", 55)
  );
  traceCircuit();
  if (state.sectorIndex === 0 && state.tutorialStep === 0 && state.extractorsOnline === state.extractorsTotal) {
    state.tutorialStep = 1;
  }
}

function handleKeyDown(e) {
  const key = e.key.toLowerCase();
  if (key === "1") {
    flipBrushContact(1);
  } else if (key === "2") {
    flipBrushContact(2);
  } else if (key === "r" && (state.gameState === GAME_STATES.PLAYING || state.gameState === GAME_STATES.PAUSED)) {
    loadSector(state.sectorIndex);
    setGameState(GAME_STATES.PLAYING);
    playTone(260, 0.08, "triangle");
  } else if (key === "m") {
    toggleAudio();
  } else if (key === "p") {
    if (state.gameState === GAME_STATES.PLAYING) setGameState(GAME_STATES.PAUSED);
    else if (state.gameState === GAME_STATES.PAUSED) setGameState(GAME_STATES.PLAYING);
  } else if (key === "escape") {
    if (state.gameState === GAME_STATES.PLAYING) setGameState(GAME_STATES.PAUSED);
    else setGameState(GAME_STATES.MENU);
  } else if (key === " " || key === "enter") {
    if (state.gameState === GAME_STATES.LEVEL_COMPLETE) advanceSector();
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
  const targetSpeed = state.continuityBroken
    ? 0.4
    : state.faultTriggered || state.tremorHazardActive
      ? 2.3
      : 1.4;
  state.rotorSpeed += (targetSpeed - state.rotorSpeed) * Math.min(1, dt * 4);
  state.rotorAngle = (state.rotorAngle + dt * state.rotorSpeed) % (Math.PI * 2);
  state.pulsePhase += dt * (2.5 + state.rotorSpeed * 2.2);

  // Update ambient cobalt electrical arcs
  for (const arc of state.ambientArcs) {
    arc.x += arc.vx * dt;
    arc.y += arc.vy * dt;
    if (arc.y < -60) {
      arc.y = CANVAS_HEIGHT + 40;
      arc.x = Math.random() * CANVAS_WIDTH;
    }
    if (arc.x < 0) arc.x = CANVAS_WIDTH;
    if (arc.x > CANVAS_WIDTH) arc.x = 0;
  }

  // Update atmospheric dust motes
  for (const m of state.dustMotes) {
    m.x += m.vx * dt;
    m.y += m.vy * dt;
    if (m.y < -10) {
      m.y = CANVAS_HEIGHT + 10;
      m.x = Math.random() * CANVAS_WIDTH;
    }
    if (m.x < 0) m.x = CANVAS_WIDTH;
    if (m.x > CANVAS_WIDTH) m.x = 0;
  }

  for (let r = 0; r < state.rows; r++) {
    for (let c = 0; c < state.cols; c++) {
      state.grid[r][c].update(dt);
    }
  }

  state.empPulses = state.empPulses.filter((emp) => emp.update(dt));
  state.tremor.update(dt);
  state.tremorHazardActive = false;
  const commX = CANVAS_WIDTH / 2;
  const commY = CANVAS_HEIGHT / 2 + 28;
  for (const t of state.oreTremors) {
    t.update(dt);
    if (Physics.circleIntersects(t.x, t.y, t.radius, commX, commY, 228) && !state.continuityBroken) {
      state.tremorHazardActive = true;
      state.tremor.trigger(3.2);
      if (Math.random() < 0.35) spawnSparks(t.x, t.y, "#f97316", 3);
    }
  }
  for (const sw of state.brushContacts) {
    const targetOffset = sw.active ? 0 : 12;
    sw.slideOffset += (targetOffset - sw.slideOffset) * Math.min(1, dt * 18);
  }
  updateDCParticles(dt);
  updateParticles(dt);

  if (state.gameState !== GAME_STATES.PLAYING) return;

  state.timeLeft -= dt;
  if (state.faultTriggered) {
    state.stability = Math.max(0, state.stability - dt * 15);
    state.energy = Math.max(0, state.energy - dt * 12);
  } else if (state.tremorHazardActive) {
    state.stability = Math.max(0, state.stability - dt * 10);
    state.energy = Math.max(0, state.energy - dt * 8);
  } else if (state.continuityBroken) {
    state.stability = Math.max(0, state.stability - dt * 6);
    state.energy = Math.max(0, state.energy - dt * 12);
  } else {
    state.stability = Math.min(100, state.stability + dt * 8);
    state.energy = Math.min(100, state.energy + dt * 7);
  }

  if (state.warnSoundCooldown > 0) state.warnSoundCooldown -= dt;
  if (state.energy < 25 && state.warnSoundCooldown <= 0) {
    state.warnSoundCooldown = 1.6;
    playTone(420, 0.08, "square");
  }

  if (state.timeLeft <= 0 || state.stability <= 0 || state.energy <= 0) {
    state.timeLeft = Math.max(0, state.timeLeft);
    setGameState(GAME_STATES.GAME_OVER);
    state.tremor.trigger(8);
    spawnSparks(CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 + 28, "#f97316", 24);
    playTone(110, 0.3, "sawtooth");
    return;
  }

  if (state.statusBanner.timer > 0) {
    state.empFlashAlpha = Math.max(0, state.empFlashAlpha - dt * 2.5);
  }

  if (state.lockTimer > 0) {
    state.lockTimer = Math.max(0, state.lockTimer - dt);
    if (state.lockTimer === 0) state.lockedBrushId = null;
  }

  if (state.sectorIndex >= 1) {
    state.empCooldown -= dt;
    if (state.empCooldown <= 0) {
      state.empCooldown = 15;
      state.lockedBrushId = state.lastBrushId;
      state.lockTimer = 3.8;
      state.empFlashAlpha = 0.45;
      state.tremor.trigger(6);
      state.empPulses.push(
        new EMPPulse(CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 + 28, "#38bdf8", 320)
      );
      playTone(180, 0.2, "sawtooth");
    }
  }
  state.statusBanner.timer = Math.max(0, state.statusBanner.timer - dt);
}

if (
  state.extractorsTotal > 0 &&
  state.extractorsOnline === state.extractorsTotal &&
  !state.faultTriggered &&
  !state.continuityBroken
) {
  if (state.survivalTarget > 0) {
    state.survivalProgress += dt;
    state.score += dt * 25;
    if (state.survivalProgress >= state.survivalTarget) {
      completeSector();
    }
  } else {
    completeSector();
  }
}


function completeSector() {
  const timeBonus = Math.round(state.timeLeft * 15);
  const stabilityBonus = Math.round(state.stability * 5);
  state.score = Math.round(state.score) + 500 + timeBonus + stabilityBonus;
  setGameState(GAME_STATES.LEVEL_COMPLETE);
  spawnSparks(CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 + 28, "#34d399", 28);
  state.empPulses.push(new EMPPulse(CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 + 28, "#34d399", 180));
  playTone(587, 0.1, "sine");
  setTimeout(() => playTone(740, 0.12, "sine"), 90);
  setTimeout(() => playTone(880, 0.18, "triangle"), 180);
}

function getTileConnections(tile) {
  const base = BASE_MASKS[tile.type] || [];
  return base.map((d) => (d + tile.rotation) % 4);
}

function traceCircuit() {
  let totalExtractors = 0;
  let onlineExtractors = 0;
  state.faultTriggered = false;
  state.dcEdges = [];

  const brushesEngaged =
    state.brushContacts[0].active && state.brushContacts[1].active;
  state.continuityBroken = !brushesEngaged;

  if (state.gameState === GAME_STATES.PLAYING && state.continuityBroken !== state.wasContinuityBroken) {
    state.wasContinuityBroken = state.continuityBroken;
    if (state.continuityBroken) {
      state.statusBanner = { text: "DC FLOW INTERRUPTED", color: "#f97316", timer: 1.8 };
      playTone(210, 0.1, "sawtooth");
    } else {
      state.statusBanner = { text: "DC FLOW ESTABLISHED", color: "#38bdf8", timer: 1.8 };
      playTone(680, 0.1, "sine");
    }
  }

  const queue = [];
  for (let r = 0; r < state.rows; r++) {
    for (let c = 0; c < state.cols; c++) {
      const tile = state.grid[r][c];
      tile.powered = false;
      tile.overloaded = false;
      if (tile.type === TILE_TYPES.EXTRACTOR) totalExtractors++;
      if (tile.type === TILE_TYPES.CORE && brushesEngaged) {
        tile.powered = true;
        queue.push(tile);
      }
    }
  }

  while (queue.length > 0) {
    const curr = queue.shift();
    const conns = curr.getConnections();

    for (const dir of conns) {
      const nc = curr.col + DX[dir];
      const nr = curr.row + DY[dir];
      if (nc < 0 || nc >= state.cols || nr < 0 || nr >= state.rows) continue;

      const neighbor = state.grid[nr][nc];
      const oppositeDir = (dir + 2) % 4;
      const neighborConns = neighbor.getConnections();

      if (neighborConns.includes(oppositeDir) && !neighbor.powered) {
        neighbor.powered = true;
        state.dcEdges.push({
          x1: state.boardX + curr.col * state.tileSize + state.tileSize / 2,
          y1: state.boardY + curr.row * state.tileSize + state.tileSize / 2,
          x2: state.boardX + nc * state.tileSize + state.tileSize / 2,
          y2: state.boardY + nr * state.tileSize + state.tileSize / 2
        });

        if (neighbor.type === TILE_TYPES.FAULT) {
          neighbor.overloaded = true;
          state.faultTriggered = true;
          state.tremor.trigger(5);
          state.empPulses.push(
            new EMPPulse(
              state.boardX + neighbor.col * state.tileSize + state.tileSize / 2,
              state.boardY + neighbor.row * state.tileSize + state.tileSize / 2,
              "#f97316",
              95
            )
          );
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

function updateDCParticles(dt) {
  if (state.continuityBroken || state.dcEdges.length === 0) {
    state.dcParticles = [];
    return;
  }

  if (state.dcParticles.length < state.dcEdges.length * 2 && Math.random() < 0.35) {
    const edge = state.dcEdges[Math.floor(Math.random() * state.dcEdges.length)];
    state.dcParticles.push({ edge, t: 0 });
  }

  for (let i = state.dcParticles.length - 1; i >= 0; i--) {
    const p = state.dcParticles[i];
    p.t += dt * 1.9;
    if (p.t >= 1) {
      state.dcParticles.splice(i, 1);
    }
  }
}

function spawnSparks(x, y, color, count) {
  if (state.particles.length > 120) return;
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
  lll
  const ctx = state.ctx;
  ctx.save();
  ctx.translate(state.tremor.offsetX, state.tremor.offsetY);

  renderBackground(ctx);
  renderCommutatorAssembly(ctx);
  renderBoard(ctx);
  renderDCParticles(ctx);
  renderBrushSwitches(ctx);
  for (const t of state.oreTremors) t.render(ctx);
  for (const emp of state.empPulses) emp.render(ctx);
  renderParticles(ctx);
  renderEnvironmentalLighting(ctx);

  ctx.restore();

  if (
    state.gameState === GAME_STATES.PLAYING &&
    state.survivalTarget > 0
  ) {
    renderSurvivalProgress(ctx);
  }

  if (
    state.gameState === GAME_STATES.PLAYING &&
    state.sectorIndex === 0
  ) {
    renderLevel1Hints(ctx);
  }

  if (state.empFlashAlpha > 0) {
    ctx.fillStyle = `rgba(56, 189, 248, ${state.empFlashAlpha})`;
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  }

  if (
    state.gameState === GAME_STATES.PLAYING &&
    state.sectorIndex >= 1 &&
    state.empCooldown <= 3.0
  ) {
    ctx.save();
    ctx.fillStyle = "rgba(15, 23, 42, 0.9)";
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 1.5;
    ctx.fillRect(CANVAS_WIDTH / 2 - 140, 120, 280, 24);
    ctx.strokeRect(CANVAS_WIDTH / 2 - 140, 120, 280, 24);
    ctx.fillStyle = "#bae6fd";
    ctx.font = "bold 11px Consolas, monospace";
    ctx.textAlign = "center";
    ctx.fillText(`EMP SURGE IN ${state.empCooldown.toFixed(1)}s`, CANVAS_WIDTH / 2, 136);
    ctx.restore();
  }
  ctx.save();
  ctx.fillStyle = "rgba(124, 45, 18, 0.88)";
  ctx.strokeStyle = "#f97316";
  ctx.lineWidth = 1.5;
  ctx.fillRect(CANVAS_WIDTH / 2 - 175, 92, 350, 24);
  ctx.strokeRect(CANVAS_WIDTH / 2 - 175, 92, 350, 24);
  ctx.fillStyle = "#fed7aa";
  ctx.font = "bold 11px Consolas, monospace";
  ctx.textAlign = "center";
  ctx.fillText("WARNING: MAGNETIC TREMOR INTERFERENCE", CANVAS_WIDTH / 2, 108);
  ctx.restore();
}

if (
  state.gameState === GAME_STATES.PLAYING &&
  state.continuityBroken
) {
  renderInterruptionWarning(ctx);
}

if (
  state.gameState === GAME_STATES.PLAYING ||
  state.gameState === GAME_STATES.PAUSED ||
  state.gameState === GAME_STATES.LEVEL_COMPLETE ||
  state.gameState === GAME_STATES.GAME_OVER ||
  state.gameState === GAME_STATES.VICTORY
) {
  state.hud.render(ctx, state);
}

if (
  state.gameState === GAME_STATES.PAUSED ||
  state.gameState === GAME_STATES.LEVEL_COMPLETE ||
  state.gameState === GAME_STATES.GAME_OVER ||
  state.gameState === GAME_STATES.VICTORY
) {
  renderOverlay(ctx);
}


function renderBackground(ctx) {
  const grad = ctx.createRadialGradient(
    CANVAS_WIDTH / 2,
    CANVAS_HEIGHT / 2,
    60,
    CANVAS_WIDTH / 2,
    CANVAS_HEIGHT / 2,
    560
  );
  grad.addColorStop(0, "#0b172a");
  grad.addColorStop(1, "#03060c");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  // Subtle industrial blueprint grid
  ctx.strokeStyle = "rgba(56, 189, 248, 0.04)";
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

  // Industrial pipes & mining machinery silhouettes
  renderPipesAndMachinery(ctx);

  // Hanging electrical cables
  renderCables(ctx);

  // Rocky underground cavern walls
  renderRockWalls(ctx);

  // Glowing cobalt & orange ore deposits
  renderOreDeposits(ctx);

  // Metallic platforms flanking the circuit board
  renderPlatforms(ctx);

  // Level 2+ Magnetic Overload environmental intensity
  if (state.sectorIndex >= 1) {
    renderMagneticOverloadEnv(ctx);
  }

  // Animated cobalt electrical arcs
  ctx.lineWidth = 1.5;
  for (const arc of state.ambientArcs) {
    ctx.strokeStyle = `rgba(56, 189, 248, ${arc.alpha})`;
    ctx.beginPath();
    ctx.moveTo(arc.x, arc.y);
    ctx.lineTo(arc.x + Math.sin(state.pulsePhase + arc.y * 0.02) * 8, arc.y - arc.len);
    ctx.stroke();
  }

  // Atmospheric dust motes & embers
  for (const m of state.dustMotes) {
    ctx.globalAlpha = m.alpha;
    ctx.fillStyle = m.color;
    ctx.beginPath();
    ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function renderMagneticOverloadEnv(ctx) {
  const flash = 0.4 + 0.6 * Math.abs(Math.sin(state.pulsePhase * 1.4));

  // Flashing amber/red warning lights on upper machinery
  const lightXs = [82, 102, CANVAS_WIDTH - 102, CANVAS_WIDTH - 82];
  for (const lx of lightXs) {
    ctx.save();
    ctx.fillStyle = `rgba(249, 115, 22, ${flash})`;
    ctx.shadowColor = "#f97316";
    ctx.shadowBlur = 12 * flash;
    ctx.beginPath();
    ctx.arc(lx, 72, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Animated oscillating mining drill pistons
  const pistonOffset = Math.sin(state.pulsePhase * 2.2) * 8;
  ctx.fillStyle = "#334155";
  ctx.strokeStyle = "#f97316";
  ctx.lineWidth = 1.5;
  ctx.fillRect(88, 445 + pistonOffset, 16, 24);
  ctx.strokeRect(88, 445 + pistonOffset, 16, 24);
  ctx.fillRect(CANVAS_WIDTH - 104, 445 - pistonOffset, 16, 24);
  ctx.strokeRect(CANVAS_WIDTH - 104, 445 - pistonOffset, 16, 24);

  // Unstable underground energy aura
  ctx.save();
  ctx.strokeStyle = `rgba(249, 115, 22, ${0.12 + flash * 0.14})`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 + 28, 242 + Math.sin(state.pulsePhase) * 4, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function renderRockWalls(ctx) {
  ctx.fillStyle = "#060c17";
  ctx.strokeStyle = "#132238";
  ctx.lineWidth = 2;

  // Left rock wall
  ctx.beginPath();
  ctx.moveTo(0, 0);
  for (const pt of state.rockLeft) ctx.lineTo(pt.x, pt.y);
  ctx.lineTo(0, CANVAS_HEIGHT);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Right rock wall
  ctx.beginPath();
  ctx.moveTo(CANVAS_WIDTH, 0);
  for (const pt of state.rockRight) ctx.lineTo(pt.x, pt.y);
  ctx.lineTo(CANVAS_WIDTH, CANVAS_HEIGHT);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

function renderOreDeposits(ctx) {
  const glowPulse = 8 + Math.sin(state.pulsePhase * 0.8) * 4;
  for (const ore of state.oreDeposits) {
    ctx.save();
    ctx.translate(ore.x, ore.y);
    ctx.shadowColor = ore.color;
    ctx.shadowBlur = glowPulse;
    ctx.fillStyle = ore.color;
    ctx.beginPath();
    ctx.moveTo(0, -ore.size);
    ctx.lineTo(ore.size * 0.65, 0);
    ctx.lineTo(0, ore.size * 0.8);
    ctx.lineTo(-ore.size * 0.65, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

function renderPipesAndMachinery(ctx) {
  // Vertical industrial pipes
  const pipeXs = [82, 102, CANVAS_WIDTH - 102, CANVAS_WIDTH - 82];
  for (const px of pipeXs) {
    ctx.fillStyle = "#0c1829";
    ctx.fillRect(px - 5, 54, 10, CANVAS_HEIGHT - 54);
    ctx.strokeStyle = "#1e324d";
    ctx.lineWidth = 1;
    ctx.strokeRect(px - 5, 54, 10, CANVAS_HEIGHT - 54);

    // Orange hazard collar
    ctx.fillStyle = "#ea580c";
    ctx.fillRect(px - 7, 170, 14, 6);
    ctx.fillRect(px - 7, 390, 14, 6);
  }

  // Background mining turbine / drill housing silhouettes
  ctx.fillStyle = "#091322";
  ctx.fillRect(68, 465, 56, 75);
  ctx.fillRect(CANVAS_WIDTH - 124, 465, 56, 75);
  ctx.strokeStyle = "#1e324d";
  ctx.strokeRect(68, 465, 56, 75);
  ctx.strokeRect(CANVAS_WIDTH - 124, 465, 56, 75);
}

function renderCables(ctx) {
  ctx.strokeStyle = "#172a45";
  ctx.lineWidth = 2.5;
  const spans = [
    [0, 75, 190, 105],
    [CANVAS_WIDTH - 190, 105, CANVAS_WIDTH, 75]
  ];
  for (const [x1, y1, x2, y2] of spans) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.quadraticCurveTo((x1 + x2) / 2, y1 + 32, x2, y2);
    ctx.stroke();
  }
}

function renderPlatforms(ctx) {
  const platY = [195, 365];
  for (const y of platY) {
    // Left & right metallic catwalks
    ctx.fillStyle = "#111f33";
    ctx.fillRect(46, y, 105, 10);
    ctx.fillRect(CANVAS_WIDTH - 151, y, 105, 10);
    ctx.strokeStyle = "#294466";
    ctx.lineWidth = 1;
    ctx.strokeRect(46, y, 105, 10);
    ctx.strokeRect(CANVAS_WIDTH - 151, y, 105, 10);

    // Orange safety trim
    ctx.fillStyle = "#f97316";
    ctx.fillRect(46, y, 14, 3);
    ctx.fillRect(CANVAS_WIDTH - 60, y, 14, 3);
  }
}

function renderCommutatorAssembly(ctx) {
  const cx = CANVAS_WIDTH / 2;
  const cy = CANVAS_HEIGHT / 2 + 28;
  const outerR = 228;

  ctx.save();
  ctx.translate(cx, cy);

  // Connecting high-voltage wires from brush housings to outer terminals
  const wirePairs = [
    [-outerR - 60, -24, -outerR - 14, -10, state.brushContacts[0].active],
    [outerR + 60, 24, outerR + 14, 10, state.brushContacts[1].active]
  ];
  for (const [x1, y1, x2, y2, active] of wirePairs) {
    ctx.strokeStyle = active ? "#0284c7" : "#475569";
    ctx.lineWidth = 5;
    ctx.shadowColor = active ? "#38bdf8" : "transparent";
    ctx.shadowBlur = active ? 10 : 0;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.bezierCurveTo(x1 * 0.85, y1 + 25, x2 * 1.05, y2 - 15, x2, y2);
    ctx.stroke();
  }
  ctx.shadowBlur = 0;

  // Outer cobalt-alloy stator housing
  const statorGrad = ctx.createRadialGradient(0, 0, outerR - 36, 0, 0, outerR);
  statorGrad.addColorStop(0, "#0b1526");
  statorGrad.addColorStop(0.75, "#162944");
  statorGrad.addColorStop(1, "#0a1220");
  ctx.fillStyle = statorGrad;
  ctx.beginPath();
  ctx.arc(0, 0, outerR, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#29466b";
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Rotating metallic rotor & segmented copper contact rings
  ctx.save();
  ctx.rotate(state.rotorAngle);

  const segments = 16;
  const ringR = outerR - 14;
  for (let i = 0; i < segments; i++) {
    const a0 = (i * Math.PI * 2) / segments;
    const a1 = a0 + (Math.PI * 2) / segments - 0.06;
    const copperGrad = ctx.createLinearGradient(
      Math.cos(a0) * ringR,
      Math.sin(a0) * ringR,
      Math.cos(a1) * ringR,
      Math.sin(a1) * ringR
    );
    copperGrad.addColorStop(0, "#b45309");
    copperGrad.addColorStop(0.5, "#f59e0b");
    copperGrad.addColorStop(1, "#92400e");

    ctx.strokeStyle = copperGrad;
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(0, 0, ringR, a0, a1);
    ctx.stroke();
  }

  // Metallic rotor blades
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    ctx.save();
    ctx.rotate(a);
    const bladeGrad = ctx.createLinearGradient(0, -10, ringR - 14, 10);
    bladeGrad.addColorStop(0, "#1e3a5f");
    bladeGrad.addColorStop(0.5, "#334155");
    bladeGrad.addColorStop(1, "#0f172a");
    ctx.fillStyle = bladeGrad;
    ctx.strokeStyle = "#475569";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(24, -7);
    ctx.lineTo(ringR - 14, -12);
    ctx.lineTo(ringR - 14, 12);
    ctx.lineTo(24, 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Rotation indicator arc on rotor
  ctx.strokeStyle = state.continuityBroken ? "#f97316" : "#38bdf8";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(0, 0, 42, 0, Math.PI * 0.65);
  ctx.stroke();
  ctx.restore();

  // Central shaft & mechanical bearings
  const shaftGrad = ctx.createRadialGradient(-4, -4, 2, 0, 0, 26);
  shaftGrad.addColorStop(0, "#94a3b8");
  shaftGrad.addColorStop(0.6, "#334155");
  shaftGrad.addColorStop(1, "#0f172a");
  ctx.fillStyle = shaftGrad;
  ctx.beginPath();
  ctx.arc(0, 0, 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#475569";
  ctx.lineWidth = 2;
  ctx.stroke();

  // Mechanical ball bearings around shaft
  ctx.fillStyle = "#cbd5e1";
  for (let i = 0; i < 8; i++) {
    const ba = (i * Math.PI) / 4 - state.rotorAngle * 0.5;
    ctx.beginPath();
    ctx.arc(Math.cos(ba) * 18, Math.sin(ba) * 18, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Two spring-loaded brush contacts & electrical terminals
  const brushes = [
    { side: -1, sw: state.brushContacts[0] },
    { side: 1, sw: state.brushContacts[1] }
  ];
  for (const b of brushes) {
    const bx = b.side * (ringR + 2 + b.sw.slideOffset);
    ctx.fillStyle = "#1e293b";
    ctx.strokeStyle = b.sw.active ? "#38bdf8" : "#f97316";
    ctx.lineWidth = 2;
    ctx.fillRect(bx - 10, -14, 20, 28);
    ctx.strokeRect(bx - 10, -14, 20, 28);

    // Terminal post & colored indicator LED
    ctx.fillStyle = b.sw.active ? "#38bdf8" : "#f97316";
    ctx.shadowColor = b.sw.active ? "#38bdf8" : "#f97316";
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.arc(b.side * (outerR + 14), b.side * 10, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
  }

  ctx.restore();
}

function renderBoard(ctx) {
  const boardW = state.cols * state.tileSize;
  const boardH = state.rows * state.tileSize;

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

function renderBrushSwitches(ctx) {
  for (const sw of state.brushContacts) {
    const hovered = state.hoverSwitch === sw.id;
    const isLocked = state.lockedBrushId === sw.id && state.lockTimer > 0;
    ctx.save();
    ctx.fillStyle = isLocked ? "#2a1215" : hovered ? "#162944" : "#0b1628";
    ctx.strokeStyle = isLocked ? "#ef4444" : sw.active ? "#38bdf8" : "#f97316";
    ctx.lineWidth = hovered || isLocked ? 2.5 : 1.5;
    ctx.fillRect(sw.x, sw.y, sw.w, sw.h);
    ctx.strokeRect(sw.x, sw.y, sw.w, sw.h);

    ctx.fillStyle = isLocked ? "#f87171" : sw.active ? "#38bdf8" : "#f97316";
    ctx.font = "bold 10px Consolas, monospace";
    ctx.textAlign = "center";
    ctx.fillText(sw.label, sw.x + sw.w / 2, sw.y + 16);

    if (isLocked) {
      ctx.fillStyle = "#fecaca";
      ctx.fillText(`LOCKED ${state.lockTimer.toFixed(1)}s`, sw.x + sw.w / 2, sw.y + 33);
    } else {
      ctx.beginPath();
      ctx.arc(sw.x + 22, sw.y + 29, 4, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#e2e8f0";
      ctx.font = "bold 10px Consolas, monospace";
      ctx.fillText(sw.active ? "ON" : "OFF", sw.x + sw.w / 2 + 6, sw.y + 33);
    }
    ctx.restore();
  }
}

function renderDCParticles(ctx) {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.fillStyle = "#bae6fd";
  ctx.shadowColor = "#38bdf8";
  ctx.shadowBlur = 10;
  for (const p of state.dcParticles) {
    const x = p.edge.x1 + (p.edge.x2 - p.edge.x1) * p.t;
    const y = p.edge.y1 + (p.edge.y2 - p.edge.y1) * p.t;
    ctx.beginPath();
    ctx.arc(x, y, 3.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function renderSurvivalProgress(ctx) {
  ctx.save();
  const progW = 280;
  const progX = CANVAS_WIDTH / 2 - progW / 2;
  const progY = 64;
  const ratio = Math.min(1, state.survivalProgress / state.survivalTarget);

  ctx.fillStyle = "rgba(8, 15, 28, 0.9)";
  ctx.fillRect(progX, progY, progW, 22);
  ctx.fillStyle = "#0284c7";
  ctx.fillRect(progX + 2, progY + 2, (progW - 4) * ratio, 18);
  ctx.strokeStyle = "#38bdf8";
  ctx.lineWidth = 1;
  ctx.strokeRect(progX, progY, progW, 22);

  ctx.fillStyle = "#f8fafc";
  ctx.font = "bold 11px Consolas, monospace";
  ctx.textAlign = "center";
  ctx.fillText(
    `SUSTAIN DC FLOW: ${state.survivalProgress.toFixed(1)}s / ${state.survivalTarget}s`,
    CANVAS_WIDTH / 2,
    progY + 15
  );
  ctx.restore();
}

function renderLevel1Hints(ctx) {
  ctx.save();
  ctx.textAlign = "center";

  // Interactive tutorial highlights & contextual instructions (fade out after 5s of sustained flow)
  if (state.survivalProgress < 5) {
    const pulse = 0.55 + Math.sin(state.pulsePhase * 1.5) * 0.45;
    let tutMsg = "STEP 1/3: CLICK THE ROTOR CONDUITS TO ALIGN THE COMMUTATOR CIRCUIT";

    if (state.tutorialStep === 0) {
      // Highlight rotatable conduits in row 2
      ctx.strokeStyle = `rgba(56, 189, 248, ${pulse})`;
      ctx.lineWidth = 3;
      ctx.strokeRect(state.boardX + 2 * state.tileSize + 4, state.boardY + 2 * state.tileSize + 4, state.tileSize * 3 - 8, state.tileSize - 8);
    } else if (state.tutorialStep === 1) {
      tutMsg = "STEP 2/3: PRESS [1] OR [2] (OR CLICK A BRUSH) TO TEST BRUSH SWITCHING";
      ctx.strokeStyle = `rgba(249, 115, 22, ${pulse})`;
      ctx.lineWidth = 3;
      for (const sw of state.brushContacts) {
        ctx.strokeRect(sw.x - 4, sw.y - 4, sw.w + 8, sw.h + 8);
      }
    } else {
      tutMsg = "STEP 3/3: KEEP BOTH BRUSHES [ON] TO SUSTAIN DC CONTINUITY FOR 20s";
      ctx.strokeStyle = `rgba(56, 189, 248, ${pulse})`;
      ctx.lineWidth = 3;
      for (const sw of state.brushContacts) {
        if (!sw.active) ctx.strokeRect(sw.x - 4, sw.y - 4, sw.w + 8, sw.h + 8);
      }
    }

    ctx.fillStyle = "rgba(11, 20, 36, 0.9)";
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 1;
    ctx.fillRect(CANVAS_WIDTH / 2 - 270, CANVAS_HEIGHT - 44, 540, 28);
    ctx.strokeRect(CANVAS_WIDTH / 2 - 270, CANVAS_HEIGHT - 44, 540, 28);

    ctx.fillStyle = "#bae6fd";
    ctx.font = "12px Consolas, monospace";
    ctx.fillText(tutMsg, CANVAS_WIDTH / 2, CANVAS_HEIGHT - 26);
  }

  // Continuity established / interrupted feedback banner
  if (state.statusBanner.timer > 0) {
    state.empFlashAlpha = Math.max(0, state.empFlashAlpha - dt * 2.5);
  }

  if (state.lockTimer > 0) {
    state.lockTimer = Math.max(0, state.lockTimer - dt);
    if (state.lockTimer === 0) state.lockedBrushId = null;
  }

  if (state.sectorIndex >= 1) {
    state.empCooldown -= dt;
    if (state.empCooldown <= 0) {
      state.empCooldown = 15;
      state.lockedBrushId = state.lastBrushId;
      state.lockTimer = 3.8;
      state.empFlashAlpha = 0.45;
      state.tremor.trigger(6);
      state.empPulses.push(
        new EMPPulse(CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 + 28, "#38bdf8", 320)
      );
      // Continuity established / interrupted feedback banner
      if (state.statusBanner.timer > 0) {
        ctx.globalAlpha = Math.min(1, state.statusBanner.timer);
        ctx.fillStyle = state.statusBanner.color;
        ctx.font = "bold 14px Consolas, monospace";
        ctx.fillText(state.statusBanner.text, CANVAS_WIDTH / 2, 108);
      }
      ctx.restore();
    }

    function renderInterruptionWarning(ctx) {
      ctx.save();
      ctx.fillStyle = "rgba(127, 29, 29, 0.85)";
      ctx.strokeStyle = "#f97316";
      ctx.lineWidth = 1.5;
      ctx.fillRect(CANVAS_WIDTH / 2 - 190, 62, 380, 26);
      ctx.strokeRect(CANVAS_WIDTH / 2 - 190, 62, 380, 26);

      ctx.fillStyle = "#fed7aa";
      ctx.font = "bold 12px Consolas, monospace";
      ctx.textAlign = "center";
      ctx.fillText(
        "WARNING: DC CONTINUITY BROKEN — ENGAGE BOTH BRUSHES [1 & 2]",
        CANVAS_WIDTH / 2,
        79
      );
      ctx.restore();
    }

    function renderEnvironmentalLighting(ctx) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const cx = CANVAS_WIDTH / 2;
      const cy = CANVAS_HEIGHT / 2 + 28;
      const lightGrad = ctx.createRadialGradient(cx, cy, 20, cx, cy, 280);
      const color = state.tremorHazardActive || state.faultTriggered
        ? "rgba(249, 115, 22, 0.09)"
        : "rgba(56, 189, 248, 0.09)";
      lightGrad.addColorStop(0, color);
      lightGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = lightGrad;
      ctx.fillRect(0, 54, CANVAS_WIDTH, CANVAS_HEIGHT - 54);
      ctx.restore();
    }

    function renderParticles(ctx) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (const p of state.particles) {
        ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
      }
      ctx.restore();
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
      ctx.fillStyle = "rgba(4, 7, 13, 0.85)";
      ctx.fillRect(0, 54, CANVAS_WIDTH, CANVAS_HEIGHT - 54);

      ctx.textAlign = "center";
      ctx.fillStyle = "#38bdf8";
      ctx.font = "bold 32px Consolas, monospace";

      let title = "SECTOR STABILIZED";
      let stats = `ENERGY: ${Math.ceil(state.energy)}%  |  STABILITY: ${Math.ceil(state.stability)}%  |  SCORE: ${state.score}`;
      let btnLabel = "CONTINUE TO NEXT SECTOR";
      let accent = "#38bdf8";

      if (state.gameState === GAME_STATES.PAUSED) {
        title = "SIMULATION PAUSED";
        stats = "PRESS P / ESC OR CLICK TO RESUME";
        btnLabel = "RESUME SIMULATION";
      } else if (state.gameState === GAME_STATES.GAME_OVER) {
        accent = "#f87171";
        title = state.energy <= 0 ? "ENERGY DEPLETED" : "CORE MELTDOWN";
        stats = `FINAL SCORE: ${state.score}  |  STABILITY: ${Math.ceil(state.stability)}%`;
        btnLabel = "RETRY SECTOR";
      } else if (state.gameState === GAME_STATES.VICTORY) {
        accent = "#34d399";
        title = "PROTOCOL COMPLETE";
        stats = `ALL SECTORS ONLINE  |  FINAL SCORE: ${state.score}`;
        btnLabel = "REPLAY PROTOCOL";
      }

      ctx.fillStyle = accent;
      ctx.fillText(title, CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 - 36);

      ctx.fillStyle = "#cbd5e1";
      ctx.font = "14px Consolas, monospace";
      ctx.fillText(stats, CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 + 4);

      // Action button (CONTINUE / RETRY / RESUME)
      const bw = 260;
      const bh = 40;
      const bx = CANVAS_WIDTH / 2 - bw / 2;
      const by = CANVAS_HEIGHT / 2 + 32;
      ctx.fillStyle = "rgba(14, 24, 42, 0.95)";
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2;
      ctx.fillRect(bx, by, bw, bh);
      ctx.strokeRect(bx, by, bw, bh);

      ctx.fillStyle = "#f8fafc";
      ctx.font = "bold 13px Consolas, monospace";
      ctx.fillText(btnLabel, CANVAS_WIDTH / 2, by + 25);
    }

    /* ==========================================================================
       6. SYNTHESIZED AUDIO
       ========================================================================== */

    function updateAmbience() {
      if (!state.audioCtx) return;
      if (state.audioEnabled && state.gameState === GAME_STATES.PLAYING) {
        if (!state.ambienceOsc) {
          state.ambienceOsc = state.audioCtx.createOscillator();
          state.ambienceGain = state.audioCtx.createGain();
          state.ambienceOsc.type = "triangle";
          state.ambienceOsc.frequency.setValueAtTime(55, state.audioCtx.currentTime);
          state.ambienceGain.gain.setValueAtTime(0.025, state.audioCtx.currentTime);
          state.ambienceOsc.connect(state.ambienceGain);
          state.ambienceGain.connect(state.audioCtx.destination);
          state.ambienceOsc.start();
        } else {
          state.ambienceGain.gain.setValueAtTime(0.025, state.audioCtx.currentTime);
        }
      } else if (state.ambienceGain) {
        state.ambienceGain.gain.setValueAtTime(0, state.audioCtx.currentTime);
      }
    }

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
        updateAmbience();
      } catch {
        // Ignore audio errors if blocked by browser autoplay policy
      }
    }

    window.addEventListener("DOMContentLoaded", initGame)
  }
}