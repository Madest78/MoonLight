import { GameConfig } from '../core/GameConfig.js';

/**
 * Render a small ASCII progress bar, e.g. "████░░░░░░"
 * @param {number} ratio  0..1
 * @param {number} width  total character width
 */
function _miniBar(ratio, width) {
  const filled = Math.round(ratio * width);
  return '█'.repeat(filled) + '░'.repeat(width - filled);
}

const PAD   = 16;
const W     = 260;
const LH    = 22;
const DEPTH = 100;

const MINER_STATE_LABELS = {
  idle:               'Idle',
  charging:           'Charging ⚡',
  moving_to_resource: 'En route →',
  mining:             'Mining ⛏',
  returning:          'Returning ←',
  stranded:           '⚠ STRANDED',
};

const ENG_STATE_LABELS = {
  idle:              'Idle',
  charging:          'Charging ⚡',
  moving_to_rescue:  'Flying to rescue →',
  rescuing:          'Rescuing ⚡',
  returning_to_base: 'Returning ←',
};

/**
 * HUD — fixed screen-space overlay.
 *
 * Resource rows are clickable: clicking a row calls priorities.setExclusive(type).
 * Build Drone button: clickable if affordable, not building, and below maxCount.
 * Miner rows are generated dynamically based on current world.drones.
 */
export class Hud {
  /**
   * @param {Phaser.Scene} scene
   * @param {import('../world/World.js').World} world
   */
  constructor(scene, world) {
    this.scene = scene;
    this.world = world;

    /** @type {Record<string, Phaser.GameObjects.Text>} */
    this._rowTexts = {};

    /** @type {Record<string, Phaser.GameObjects.Rectangle>} */
    this._rowHitAreas = {};

    // Per-miner dynamic text objects (rebuilt when drone count changes)
    /** @type {Array<{header: Phaser.GameObjects.Text, state: Phaser.GameObjects.Text, cargo: Phaser.GameObjects.Text, battery: Phaser.GameObjects.Text, current: Phaser.GameObjects.Text, next: Phaser.GameObjects.Text}>} */
    this._minerRows = [];
    this._lastDroneCount = 0;

    this._build();
  }

  // ─── Build ────────────────────────────────────────────────────────────────

  _build() {
    const allTypes    = Object.keys(GameConfig.resources);
    const maxMiners   = GameConfig.drone.maxCount;
    // Fixed rows: title + energy + gap + resources + gap + build section (3 rows) + gap + engineer (4 rows) + gap + miner headers (maxMiners * 6)
    const ROWS = 2 + allTypes.length + 3 + 4 + maxMiners * 6;
    const H    = 16 + ROWS * LH + 30;

    // Panel background
    this._panel = this.scene.add
      .rectangle(PAD, PAD, W, H, 0x000814, 0.72)
      .setOrigin(0, 0).setScrollFactor(0).setDepth(DEPTH);

    // Border
    this.scene.add.graphics()
      .setScrollFactor(0).setDepth(DEPTH)
      .lineStyle(1, 0x2a4a6a, 0.8)
      .strokeRect(PAD, PAD, W, H);

    const base = { fontFamily: 'monospace', fontSize: '13px', color: '#c8e6ff' };
    const tx   = PAD + 12;
    let   ty   = PAD + 12;

    const addText = (text, style = {}) => {
      const t = this.scene.add.text(tx, ty, text, { ...base, ...style })
        .setScrollFactor(0).setDepth(DEPTH + 1);
      ty += LH;
      return t;
    };

    addText('◈ MOONLIGHT BASE', { fontSize: '14px', color: '#7ecfff' });
    ty += 4;
    this._energyText = addText('');
    ty += 4;

    // ── Clickable resource rows ──────────────────────────────────────────────
    for (const type of allTypes) {
      const hexColor = '#' + GameConfig.resources[type].color.full.toString(16).padStart(6, '0');
      const rowY     = ty;

      const hit = this.scene.add.rectangle(PAD, rowY, W, LH, 0xffffff, 0)
        .setOrigin(0, 0).setScrollFactor(0).setDepth(DEPTH + 2)
        .setInteractive({ useHandCursor: true });

      hit.on('pointerover',  () => this._onRowHover(type, true));
      hit.on('pointerout',   () => this._onRowHover(type, false));
      hit.on('pointerdown',  () => this._onRowClick(type));

      this._rowHitAreas[type] = hit;
      this._rowTexts[type] = this.scene.add.text(tx, rowY, '', { ...base, color: hexColor })
        .setScrollFactor(0).setDepth(DEPTH + 3);

      ty += LH;
    }

    // ── Build drone section ──────────────────────────────────────────────────
    ty += 8;
    this._buildCountText = addText('', { color: '#90a4ae' });

    // Cost hint
    const cost = GameConfig.drone.buildCost;
    const costStr = Object.entries(cost).map(([t, n]) => `${t}:${n}`).join('  ');
    addText(`Cost    : ${costStr}`, { color: '#546e7a', fontSize: '12px' });

    // Button hit area + label
    const btnY = ty;
    this._buildBtnHit = this.scene.add.rectangle(PAD + 8, btnY, W - 16, LH, 0xffffff, 0)
      .setOrigin(0, 0).setScrollFactor(0).setDepth(DEPTH + 2)
      .setInteractive({ useHandCursor: true });
    this._buildBtnHit.on('pointerover',  () => { if (this._buildBtnActive) this._buildBtnText.setAlpha(1); });
    this._buildBtnHit.on('pointerout',   () => { if (this._buildBtnActive) this._buildBtnText.setAlpha(0.85); });
    this._buildBtnHit.on('pointerdown',  () => { if (this._buildBtnActive) this.world.base.startBuildDrone(); });
    this._buildBtnText = this.scene.add.text(tx, btnY, '', { ...base, color: '#ffd54f' })
      .setScrollFactor(0).setDepth(DEPTH + 3);
    ty += LH;
    this._buildBtnActive = false;

    // Progress bar (visible only while building)
    this._buildProgressText = addText('', { color: '#ffd54f', fontSize: '12px' });

    // ── Engineer section ─────────────────────────────────────────────────────
    ty += 6;
    addText('ENGINEER-01', { fontSize: '12px', color: '#0288d1' });
    this._engStateText   = addText('', { color: '#40c4ff' });
    this._engBatteryText = addText('', { color: '#40c4ff' });
    this._engTargetText  = addText('', { color: '#ff6e40' });

    // ── Miner rows (pre-allocate for maxCount) ───────────────────────────────
    for (let i = 0; i < maxMiners; i++) {
      ty += 6;
      const row = {
        header:  addText('', { fontSize: '12px', color: '#546e7a' }),
        state:   addText(''),
        cargo:   addText(''),
        battery: addText('', { color: '#69f0ae' }),
        current: addText(''),
        next:    addText(''),
      };
      this._minerRows.push(row);
    }
  }

  // ─── Interaction ──────────────────────────────────────────────────────────

  _onRowHover(type, isOver) {
    this._rowTexts[type].setAlpha(isOver ? 1 : 0.85);
  }

  _onRowClick(type) {
    this.world.priorities.setExclusive(type);
  }

  // ─── Update (every frame) ─────────────────────────────────────────────────

  update() {
    const { base, drones, resourceNodes, priorities } = this.world;

    // ── Base energy ───────────────────────────────────────────────────────
    this._energyText.setText(`Energy : ${Math.floor(base.energy)} / ${base.maxEnergy}`);

    // ── Resource rows ─────────────────────────────────────────────────────
    const sorted  = priorities.sorted();
    const topType = sorted[0];
    let ty = PAD + 12 + LH + 4 + LH + 4;

    for (const type of sorted) {
      const text        = this._rowTexts[type];
      const hit         = this._rowHitAreas[type];
      const stored      = Math.floor(base.storage[type] ?? 0);
      const activeNodes = resourceNodes.filter(n => n.type === type && !n.isDepleted).length;
      const priority    = priorities.get(type);
      const isSelected  = type === topType;

      text.setPosition(PAD + 12, ty);
      hit.setPosition(PAD, ty);

      const marker = isSelected ? '▶ ' : '  ';
      text.setText(`${marker}${type.padEnd(8)} P${priority}  ${String(stored).padStart(4)} u  [${activeNodes}⬡]`);
      text.setAlpha(isSelected ? 1 : 0.65);
      ty += LH;
    }

    // ── Build drone section ───────────────────────────────────────────────
    const droneCount = drones.length;
    const maxCount   = GameConfig.drone.maxCount;
    this._buildCountText.setText(`Miners  : ${droneCount} / ${maxCount}`);

    const atLimit    = droneCount >= maxCount;
    const isBuilding = base.isBuilding;
    const canAfford  = base.canAffordDrone();
    const btnActive  = !atLimit && !isBuilding && canAfford;
    this._buildBtnActive = btnActive;

    if (atLimit) {
      this._buildBtnText.setText('  [ MAX DRONES REACHED ]');
      this._buildBtnText.setColor('#546e7a');
      this._buildBtnText.setAlpha(0.5);
    } else if (isBuilding) {
      const ratio = 1 - (base.buildProgress / GameConfig.drone.buildTicks);
      this._buildBtnText.setText(`  [ BUILDING... ]`);
      this._buildBtnText.setColor('#ffd54f');
      this._buildBtnText.setAlpha(0.7);
    } else if (canAfford) {
      this._buildBtnText.setText('  [+ BUILD DRONE ]');
      this._buildBtnText.setColor('#ffd54f');
      this._buildBtnText.setAlpha(0.85);
    } else {
      this._buildBtnText.setText('  [ BUILD DRONE  ]');
      this._buildBtnText.setColor('#546e7a');
      this._buildBtnText.setAlpha(0.4);
    }

    if (isBuilding) {
      const ratio    = 1 - (base.buildProgress / GameConfig.drone.buildTicks);
      const bar      = _miniBar(ratio, 16);
      const ticksLeft = base.buildProgress;
      this._buildProgressText.setText(`  ${bar} ${ticksLeft}t`);
      this._buildProgressText.setVisible(true);
    } else {
      this._buildProgressText.setVisible(false);
    }

    // ── Engineer section ──────────────────────────────────────────────────
    const eng = this.world.engineerDrones[0];
    if (eng) {
      const engBatteryPct = Math.floor(eng.energyRatio * 100);
      this._engStateText.setText(`State   : ${ENG_STATE_LABELS[eng.state] ?? eng.state}`);
      this._engBatteryText.setText(`Battery : ${_miniBar(eng.energyRatio, 10)} ${engBatteryPct}%`);
      this._engTargetText.setText(eng.targetDrone ? `Target  : ${eng.targetDrone.id}` : 'Target  : —');
    }

    // ── Miner rows ────────────────────────────────────────────────────────
    for (let i = 0; i < this._minerRows.length; i++) {
      const row   = this._minerRows[i];
      const drone = drones[i];

      if (!drone) {
        // Hide unused slots
        row.header.setVisible(false);
        row.state.setVisible(false);
        row.cargo.setVisible(false);
        row.battery.setVisible(false);
        row.current.setVisible(false);
        row.next.setVisible(false);
        continue;
      }

      row.header.setVisible(true);
      row.state.setVisible(true);
      row.cargo.setVisible(true);
      row.battery.setVisible(true);
      row.current.setVisible(true);
      row.next.setVisible(true);

      row.header.setText(`MINER-${String(i + 1).padStart(2, '0')}`);

      const stateLabel = MINER_STATE_LABELS[drone.state] ?? drone.state;
      const isStranded = drone.state === 'stranded';
      row.state.setColor(isStranded ? '#ff1744' : '#c8e6ff');
      row.state.setText(`State   : ${stateLabel}`);

      const cargoLabel = drone.cargo > 0
        ? `${drone.cargo}/${drone.carryCapacity} u  (${drone.cargoType ?? '—'})`
        : `0/${drone.carryCapacity} u`;
      row.cargo.setText(`Cargo   : ${cargoLabel}`);

      const batteryPct  = Math.floor(drone.energyRatio * 100);
      const batteryNote = drone.state === 'charging' ? ' ⚡' : '';
      row.battery.setText(`Battery : ${_miniBar(drone.energyRatio, 10)} ${batteryPct}%${batteryNote}`);

      row.current.setText(`Current : ${drone.currentTask?.node?.type ?? '—'}`);
      row.next.setText(`Next    : ${drone.nextTask?.node?.type ?? '—'}`);
    }
  }
}
