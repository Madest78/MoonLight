import Phaser from 'phaser';
import { GameConfig } from '../core/GameConfig.js';
import { World } from '../world/World.js';
import { DroneSystem } from '../systems/DroneSystem.js';
import { MiningSystem } from '../systems/MiningSystem.js';
import { EnergySystem } from '../systems/EnergySystem.js';
import { ResourceSystem } from '../systems/ResourceSystem.js';
import { EngineerSystem } from '../systems/EngineerSystem.js';
import { BuildSystem } from '../systems/BuildSystem.js';
import { Hud } from '../ui/Hud.js';

// ─── Palette ─────────────────────────────────────────────────────────────────
const C = {
  spaceBg:      0x05050f,
  crater:       0x12121f,
  craterRim:    0x2e2e50,
  craterInner:  0x0d0d1a,
  gridDot:      0x1a2235,

  base:         0x4fc3f7,
  baseGlow:     0x0288d1,
  baseCenter:   0xffffff,
  energyArc:    0xffd740,

  drone:          0xffd54f,
  droneIdle:      0x78909c,
  droneMining:    0xff8f00,
  droneCharging:  0xffee58,  // bright yellow — visually distinct "waiting for power"
  droneGlow:      0xffe082,
  droneEnergyArc: 0x69f0ae,  // green arc for drone battery

  colonist:     0xa5d6a7,

  engineer:         0x40c4ff,  // light blue body
  engineerGlow:     0x0288d1,
  engineerRescue:   0xff6e40,  // orange rescue beam
  engineerEnergyArc: 0x40c4ff,

  pathLine:     0x546e7a,
  returnLine:   0x80cbc4,
  strandedAlert: 0xff1744,     // red flash for stranded miners
};

/**
 * MainScene — the primary Phaser scene.
 *
 * Two-speed loop:
 *   Render frame  → DroneSystem.updateMovement(), _renderEntities(), hud.update()
 *   Sim tick      → DroneSystem.updateState(), MiningSystem, EnergySystem, ResourceSystem
 *
 * All game logic lives in Systems. This scene only wires them together and draws.
 */
export class MainScene extends Phaser.Scene {
  constructor() {
    super({ key: 'MainScene' });
    this.world           = null;
    this.droneSystem     = null;
    this.miningSystem    = null;
    this.energySystem    = null;
    this.resourceSystem  = null;
    this.engineerSystem  = null;
    this.buildSystem     = null;
    this.hud             = null;
    this._tickAccum     = 0;
    this._gfx           = null;   // dynamic entity layer, cleared each frame
    this._cursors       = null;
    this._wasd          = null;
  }

  // ─── Lifecycle ────────────────────────────────────────────────────────────

  create() {
    this.world = new World();

    this.droneSystem    = new DroneSystem(this.world);
    this.miningSystem   = new MiningSystem(this.world);
    this.energySystem   = new EnergySystem(this.world);
    this.resourceSystem = new ResourceSystem(this.world);
    this.engineerSystem = new EngineerSystem(this.world);
    this.buildSystem    = new BuildSystem(this.world);

    // When priorities change, immediately recompute nextTask for all drones.
    // currentTask is never interrupted — the new order takes effect at the
    // next natural cycle boundary (after deposit).
    this.world.priorities.onPriorityChange(() => {
      this.droneSystem.refreshNextTasks();
    });

    this._setupCamera();
    this._drawBackground();

    this._gfx = this.add.graphics().setDepth(10);

    this.hud = new Hud(this, this.world);
    this._setupInput();
  }

  /**
   * Called every render frame by Phaser.
   *
   * Movement is updated here (smooth, frame-rate driven).
   * Logical state transitions happen on the slower sim tick.
   */
  update(_time, delta) {
    const deltaSec = delta / 1000;

    // ── Smooth movement (every frame) ────────────────────────────────────
    this.droneSystem.updateMovement(deltaSec);
    this.engineerSystem.updateMovement(deltaSec);

    // ── Simulation tick (fixed rate) ─────────────────────────────────────
    this._tickAccum += delta;
    const tickRate = GameConfig.simulation.tickRateMs;
    while (this._tickAccum >= tickRate) {
      this._simulationTick();
      this._tickAccum -= tickRate;
    }

    // ── Camera ────────────────────────────────────────────────────────────
    this._panCamera(deltaSec);

    // ── Render ────────────────────────────────────────────────────────────
    this._render();
    this.hud.update();
  }

  // ─── Simulation tick ─────────────────────────────────────────────────────

  _simulationTick() {
    // Energy must be updated first so DroneSystem sees the post-drain values
    // when it checks for battery-dead transitions (stranded, charging, etc.)
    this.energySystem.update();
    this.droneSystem.updateState();
    this.engineerSystem.update();
    this.buildSystem.update();
    this.miningSystem.update();
    this.resourceSystem.update();
  }

  // ─── Setup ───────────────────────────────────────────────────────────────

  _setupCamera() {
    const { width, height } = GameConfig.world;
    this.cameras.main.setBounds(0, 0, width, height);
    this.cameras.main.centerOn(GameConfig.base.startX, GameConfig.base.startY);
    this.cameras.main.setZoom(1.1);
  }

  _setupInput() {
    this._cursors = this.input.keyboard.createCursorKeys();
    this._wasd    = this.input.keyboard.addKeys('W,A,S,D');

    // Scroll-wheel zoom
    this.input.on('wheel', (_ptr, _objs, _dx, dy) => {
      const z = Phaser.Math.Clamp(this.cameras.main.zoom - dy * 0.001, 0.3, 3);
      this.cameras.main.setZoom(z);
    });

    // Middle-mouse drag
    this.input.on('pointermove', (ptr) => {
      if (ptr.middleButtonDown()) {
        this.cameras.main.scrollX -= ptr.velocity.x / this.cameras.main.zoom;
        this.cameras.main.scrollY -= ptr.velocity.y / this.cameras.main.zoom;
      }
    });

  }

  _panCamera(deltaSec) {
    const cam   = this.cameras.main;
    const speed = 400 * deltaSec / cam.zoom;

    if (this._cursors.left.isDown  || this._wasd.A.isDown) cam.scrollX -= speed;
    if (this._cursors.right.isDown || this._wasd.D.isDown) cam.scrollX += speed;
    if (this._cursors.up.isDown    || this._wasd.W.isDown) cam.scrollY -= speed;
    if (this._cursors.down.isDown  || this._wasd.S.isDown) cam.scrollY += speed;
  }

  // ─── Static background (drawn once in create) ────────────────────────────

  _drawBackground() {
    const { width, height } = GameConfig.world;
    const cx = GameConfig.base.startX;
    const cy = GameConfig.base.startY;
    const craterR = 1350;

    // Deep space fill
    this.add.rectangle(width / 2, height / 2, width, height, C.spaceBg).setDepth(0);

    const bg = this.add.graphics().setDepth(1);

    // Crater shadow gradient (outer dark ring → inner slightly lighter)
    bg.fillStyle(C.craterInner, 1);
    bg.fillCircle(cx, cy, craterR);
    bg.fillStyle(C.crater, 0.6);
    bg.fillCircle(cx, cy, craterR - 60);

    // Crater rim
    bg.lineStyle(8, C.craterRim, 0.9);
    bg.strokeCircle(cx, cy, craterR);
    bg.lineStyle(3, 0x4a4a7a, 0.4);
    bg.strokeCircle(cx, cy, craterR - 30);

    // Reference dot grid inside crater
    bg.fillStyle(C.gridDot, 1);
    const step = 100;
    for (let gx = cx - craterR; gx <= cx + craterR; gx += step) {
      for (let gy = cy - craterR; gy <= cy + craterR; gy += step) {
        const dx = gx - cx, dy = gy - cy;
        if (dx * dx + dy * dy < craterR * craterR) {
          bg.fillCircle(gx, gy, 1.5);
        }
      }
    }

    // Stars outside the crater
    const stars = this.add.graphics().setDepth(0);
    stars.fillStyle(0xffffff, 1);
    for (let i = 0; i < 500; i++) {
      const sx = Math.random() * width;
      const sy = Math.random() * height;
      const dx = sx - cx, dy = sy - cy;
      if (dx * dx + dy * dy > craterR * craterR) {
        const brightness = 0.3 + Math.random() * 0.7;
        stars.fillStyle(0xffffff, brightness);
        stars.fillCircle(sx, sy, Math.random() * 1.2 + 0.3);
      }
    }
  }

  // ─── Render (every frame) ────────────────────────────────────────────────

  _render() {
    const g = this._gfx;
    g.clear();

    this._drawBase(g);
    this._drawResourceNodes(g);
    this._drawColonists(g);
    this._drawDrones(g);
    this._drawEngineerDrones(g);
  }

  // ── Base ──────────────────────────────────────────────────────────────────

  _drawBase(g) {
    const { x, y, radius, energy, maxEnergy } = this.world.base;

    // Outer glow
    g.lineStyle(2, C.baseGlow, 0.25);
    g.strokeCircle(x, y, radius + 18);

    // Body
    g.fillStyle(C.base, 1);
    g.fillCircle(x, y, radius);

    // Energy arc (clockwise from top)
    const ratio = energy / maxEnergy;
    if (ratio > 0) {
      const start = -Math.PI / 2;
      const end   = start + ratio * Math.PI * 2;
      g.lineStyle(5, C.energyArc, 0.95);
      g.beginPath();
      g.arc(x, y, radius + 8, start, end, false);
      g.strokePath();
    }

    // Centre pip
    g.fillStyle(C.baseCenter, 0.9);
    g.fillCircle(x, y, 5);

    // Landing pad cross
    g.lineStyle(1.5, 0xffffff, 0.3);
    g.beginPath();
    g.moveTo(x - 14, y); g.lineTo(x + 14, y);
    g.moveTo(x, y - 14); g.lineTo(x, y + 14);
    g.strokePath();
  }

  // ── Resource nodes (all types) ────────────────────────────────────────────

  _drawResourceNodes(g) {
    for (const node of this.world.resourceNodes) {
      if (node.isDepleted) continue;
      this._drawResourceNode(g, node);
    }
  }

  _drawResourceNode(g, node) {
    const palette = GameConfig.resources[node.type]?.color ?? { full: 0xffffff, low: 0x333333, outline: 0xffffff };
    const t       = node.fillRatio;

    // Interpolate between depleted colour and full colour based on remaining yield
    const fullR = (palette.full >> 16) & 0xff;
    const fullG = (palette.full >>  8) & 0xff;
    const fullB =  palette.full        & 0xff;
    const lowR  = (palette.low  >> 16) & 0xff;
    const lowG  = (palette.low  >>  8) & 0xff;
    const lowB  =  palette.low         & 0xff;

    const color = Phaser.Display.Color.GetColor(
      Math.round(Phaser.Math.Linear(lowR, fullR, t)),
      Math.round(Phaser.Math.Linear(lowG, fullG, t)),
      Math.round(Phaser.Math.Linear(lowB, fullB, t)),
    );

    // Glow halo
    g.fillStyle(color, 0.12);
    g.fillCircle(node.x, node.y, node.radius + 8);

    // Body
    g.fillStyle(color, 0.9);
    g.fillCircle(node.x, node.y, node.radius);

    // Outline
    g.lineStyle(1.5, palette.outline, 0.35);
    g.strokeCircle(node.x, node.y, node.radius);

    // Yield bar
    const barW = 30, barH = 4;
    const bx = node.x - barW / 2;
    const by = node.y + node.radius + 5;
    g.fillStyle(0x111122, 0.8);
    g.fillRect(bx, by, barW, barH);
    g.fillStyle(color, 1);
    g.fillRect(bx, by, barW * t, barH);
  }

  // ── Colonists ─────────────────────────────────────────────────────────────

  _drawColonists(g) {
    for (const c of this.world.colonists) {
      g.fillStyle(C.colonist, 0.85);
      g.fillTriangle(
        c.x,            c.y - c.radius,
        c.x - c.radius, c.y + c.radius,
        c.x + c.radius, c.y + c.radius,
      );
    }
  }

  // ── Drones ────────────────────────────────────────────────────────────────

  _drawDrones(g) {
    for (const drone of this.world.drones) {
      this._drawDrone(g, drone);
    }
  }

  _drawDrone(g, drone) {
    const { x, y, radius: r, state, cargo, carryCapacity, targetNode, miningTicks } = drone;

    // ── Path line to target ──────────────────────────────────────────────
    if (state === 'moving_to_resource' && targetNode) {
      g.lineStyle(1, C.pathLine, 0.3);
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(targetNode.x, targetNode.y);
      g.strokePath();
    } else if (state === 'returning') {
      g.lineStyle(1, C.returnLine, 0.3);
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(this.world.base.x, this.world.base.y);
      g.strokePath();
    }

    // ── Body colour — reflects the resource type the drone is committed to ──
    // charging state gets a distinct pulsing yellow to signal "waiting for power"
    const activeType = (state === 'mining' || state === 'returning')
      ? (drone.currentTask?.node?.type ?? drone.cargoType)
      : (drone.nextTask?.node?.type ?? drone.currentTask?.node?.type);

    const bodyColor = state === 'charging'
      ? C.droneCharging
      : activeType
        ? GameConfig.resources[activeType]?.color.full ?? C.drone
        : C.droneIdle;

    // Soft glow behind drone
    g.fillStyle(bodyColor, 0.15);
    g.fillCircle(x, y, r + 6);

    // Diamond body (two triangles)
    g.fillStyle(bodyColor, 1);
    g.fillTriangle(x, y - r,  x + r, y,  x, y + r);
    g.fillTriangle(x, y - r,  x - r, y,  x, y + r);

    // Outline
    g.lineStyle(1, 0xffffff, 0.2);
    g.beginPath();
    g.moveTo(x, y - r);
    g.lineTo(x + r, y);
    g.lineTo(x, y + r);
    g.lineTo(x - r, y);
    g.closePath();
    g.strokePath();

    // ── Battery arc (green ring, clockwise from top) ──────────────────────
    {
      const ratio = drone.energyRatio;
      // Track (dim background arc)
      g.lineStyle(2, C.droneEnergyArc, 0.18);
      g.beginPath();
      g.arc(x, y, r + 5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2, false);
      g.strokePath();
      // Fill arc
      if (ratio > 0) {
        g.lineStyle(2, C.droneEnergyArc, state === 'charging' ? 0.95 : 0.7);
        g.beginPath();
        g.arc(x, y, r + 5, -Math.PI / 2, -Math.PI / 2 + ratio * Math.PI * 2, false);
        g.strokePath();
      }
    }

    // ── Mining progress ring ─────────────────────────────────────────────
    if (state === 'mining') {
      const progress = MiningSystem.miningProgress(drone);
      if (progress > 0) {
        const start = -Math.PI / 2;
        const end   = start + progress * Math.PI * 2;
        g.lineStyle(3, bodyColor, 0.9);
        g.beginPath();
        g.arc(x, y, r + 5, start, end, false);
        g.strokePath();
      }
    }

    // ── Cargo fill bar (tinted by carried resource type) ─────────────────
    if (cargo > 0) {
      const cargoColor = GameConfig.resources[drone.cargoType]?.color.full ?? 0xffffff;
      const barW = 18, barH = 3;
      const bx = x - barW / 2;
      const by = y + r + 4;
      g.fillStyle(0x111122, 0.8);
      g.fillRect(bx, by, barW, barH);
      g.fillStyle(cargoColor, 1);
      g.fillRect(bx, by, barW * (cargo / carryCapacity), barH);
    }

    // ── Stranded alert ring ───────────────────────────────────────────────
    if (state === 'stranded') {
      g.lineStyle(2, C.strandedAlert, 0.85);
      g.strokeCircle(x, y, r + 10);
    }
  }

  // ── Engineer drones ───────────────────────────────────────────────────────

  _drawEngineerDrones(g) {
    for (const eng of this.world.engineerDrones) {
      this._drawEngineerDrone(g, eng);
    }
  }

  _drawEngineerDrone(g, eng) {
    const { x, y, radius: r, state } = eng;

    // ── Rescue beam to target ─────────────────────────────────────────────
    if ((state === 'moving_to_rescue' || state === 'rescuing') && eng.targetDrone) {
      const alpha = state === 'rescuing' ? 0.7 : 0.25;
      g.lineStyle(2, C.engineerRescue, alpha);
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(eng.targetDrone.x, eng.targetDrone.y);
      g.strokePath();
    }

    // ── Return line to base ───────────────────────────────────────────────
    if (state === 'returning_to_base') {
      g.lineStyle(1, C.engineer, 0.25);
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(this.world.base.x, this.world.base.y);
      g.strokePath();
    }

    // ── Soft glow ─────────────────────────────────────────────────────────
    g.fillStyle(C.engineer, 0.12);
    g.fillCircle(x, y, r + 7);

    // ── Square body (rotated 45° = diamond, but axis-aligned square) ──────
    // Draw as a square rotated 45° (same diamond shape as miner but different
    // visual weight — slightly larger, distinct colour)
    const s = r + 2;
    g.fillStyle(C.engineer, 1);
    g.fillTriangle(x, y - s,  x + s, y,  x, y + s);
    g.fillTriangle(x, y - s,  x - s, y,  x, y + s);

    // Inner cross to distinguish from miner
    g.lineStyle(1.5, 0xffffff, 0.5);
    g.beginPath();
    g.moveTo(x - r * 0.5, y); g.lineTo(x + r * 0.5, y);
    g.moveTo(x, y - r * 0.5); g.lineTo(x, y + r * 0.5);
    g.strokePath();

    // Outline
    g.lineStyle(1, 0xffffff, 0.25);
    g.beginPath();
    g.moveTo(x, y - s);
    g.lineTo(x + s, y);
    g.lineTo(x, y + s);
    g.lineTo(x - s, y);
    g.closePath();
    g.strokePath();

    // ── Battery arc ───────────────────────────────────────────────────────
    {
      const ratio = eng.energyRatio;
      g.lineStyle(2, C.engineerEnergyArc, 0.18);
      g.beginPath();
      g.arc(x, y, r + 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2, false);
      g.strokePath();
      if (ratio > 0) {
        g.lineStyle(2, C.engineerEnergyArc, 0.85);
        g.beginPath();
        g.arc(x, y, r + 6, -Math.PI / 2, -Math.PI / 2 + ratio * Math.PI * 2, false);
        g.strokePath();
      }
    }

    // ── Rescue pulse ring when actively charging a miner ─────────────────
    if (state === 'rescuing') {
      g.lineStyle(2, C.engineerRescue, 0.6);
      g.strokeCircle(x, y, r + 11);
    }
  }
}
