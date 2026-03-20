import { GameConfig } from '../core/GameConfig.js';

let _nextId = 0;

/**
 * @typedef {Object} DroneTask
 * @property {import('../world/ResourceNode.js').ResourceNode} node - The node to mine.
 */

/**
 * Drone entity — an autonomous mining unit.
 *
 * Drones exist in continuous 2D space (x, y).
 * All behaviour is driven by DroneSystem and MiningSystem, not by this class.
 *
 * Task model
 * ──────────
 * currentTask  The task the drone is actively executing (travel → mine → return).
 *              Never interrupted once started.
 *
 * nextTask     Precomputed task for the next cycle.
 *              Updated by DroneSystem whenever priorities change.
 *              Picked up at the natural cycle boundary (after deposit).
 */
export class Drone {
  /**
   * @param {number} x
   * @param {number} y
   */
  constructor(x, y) {
    this.id = `drone_${_nextId++}`;
    this.x = x;
    this.y = y;

    // Movement
    this.speed     = GameConfig.drone.speed;
    this.velocityX = 0;
    this.velocityY = 0;

    // Cargo
    this.carryCapacity = GameConfig.drone.carryCapacity;
    this.cargo         = 0;

    /**
     * The resource type currently loaded in the cargo hold.
     * Set by MiningSystem when a cycle completes; cleared on unload.
     * @type {string|null}
     */
    this.cargoType = null;

    // Mining progress — counts sim ticks spent drilling at a node
    this.miningTicks = 0;

    // ── Battery ─────────────────────────────────────────────────────────────

    this.energy    = GameConfig.drone.startEnergy;
    this.maxEnergy = GameConfig.drone.maxEnergy;

    // ── Task slots ──────────────────────────────────────────────────────────

    /**
     * The task this drone is currently executing.
     * null only before the very first task is assigned.
     * @type {DroneTask|null}
     */
    this.currentTask = null;

    /**
     * The task queued for the next cycle.
     * Recalculated by DroneSystem whenever priorities change.
     * @type {DroneTask|null}
     */
    this.nextTask = null;

    // ── State machine ───────────────────────────────────────────────────────

    /**
     * Physical execution state, driven by DroneSystem.
     *
     * charging — drone is at the base charging to full capacity.
     *            EnergySystem tops up the battery; DroneSystem transitions to idle
     *            only once drone.energy reaches drone.maxEnergy.
     *
     * @type {'idle'|'charging'|'moving_to_resource'|'mining'|'returning'|'stranded'}
     */
    this.state = 'idle';

    /**
     * The node the drone is currently travelling to or mining.
     * Derived from currentTask.node; kept as a direct reference for convenience.
     * @type {import('../world/ResourceNode.js').ResourceNode|null}
     */
    this.targetNode = null;

    // Visual radius used by the renderer
    this.radius = 8;
  }

  // ── Computed helpers ───────────────────────────────────────────────────────

  /** Normalised battery level [0..1]. */
  get energyRatio() {
    return this.energy / this.maxEnergy;
  }

  /** Whether the cargo hold is full. */
  get isFull() {
    return this.cargo >= this.carryCapacity;
  }

  /** Whether the cargo hold is empty. */
  get isEmpty() {
    return this.cargo === 0;
  }

  // ── Cargo operations ───────────────────────────────────────────────────────

  /**
   * Load resources into the cargo hold.
   * @param {number} amount
   * @returns {number} amount actually loaded
   */
  load(amount) {
    const space  = this.carryCapacity - this.cargo;
    const loaded = Math.min(amount, space);
    this.cargo  += loaded;
    return loaded;
  }

  /** Empty the cargo hold and return the amount carried. */
  unload() {
    const carried  = this.cargo;
    this.cargo     = 0;
    this.cargoType = null;
    return carried;
  }
}
