import { GameConfig } from '../core/GameConfig.js';

/**
 * The player's colony base.
 *
 * Resources are stored per-type: base.storage['ice'], base.storage['metal'], etc.
 * Energy is a single shared pool.
 */
export class Base {
  /**
   * @param {number} x
   * @param {number} y
   */
  constructor(x, y) {
    this.x = x;
    this.y = y;

    this.energy    = GameConfig.base.initialEnergy;
    this.maxEnergy = GameConfig.energy.maxEnergy;

    /**
     * Per-type resource storage.
     * Initialised to 0 for every type defined in GameConfig.resources.
     * Order is irrelevant here — the HUD reads from world.priorities.sorted().
     * @type {Record<string, number>}
     */
    this.storage = Object.fromEntries(
      Object.keys(GameConfig.resources).map(type => [type, 0])
    );

    /**
     * Construction progress counter.
     * 0 = not building. Counts down from buildTicks to 0 each sim tick.
     * @type {number}
     */
    this.buildProgress = 0;

    // Visual radius used by the renderer
    this.radius = 40;
  }

  /** True while a drone is being constructed. */
  get isBuilding() {
    return this.buildProgress > 0;
  }

  /**
   * Check whether the base has enough stored resources to build a drone.
   * @returns {boolean}
   */
  canAffordDrone() {
    const cost = GameConfig.drone.buildCost;
    for (const [type, amount] of Object.entries(cost)) {
      if ((this.storage[type] ?? 0) < amount) return false;
    }
    return true;
  }

  /**
   * Deduct resources and start the construction countdown.
   * Call only after canAffordDrone() returns true.
   */
  startBuildDrone() {
    const cost = GameConfig.drone.buildCost;
    for (const [type, amount] of Object.entries(cost)) {
      this.storage[type] -= amount;
    }
    this.buildProgress = GameConfig.drone.buildTicks;
  }

  /**
   * Advance construction by one sim tick.
   * @returns {boolean} true when construction completes this tick
   */
  tickBuild() {
    if (this.buildProgress <= 0) return false;
    this.buildProgress -= 1;
    return this.buildProgress === 0;
  }

  /**
   * Deposit mined resources of a given type into storage.
   * @param {string} type
   * @param {number} amount
   */
  deposit(type, amount) {
    if (this.storage[type] === undefined) {
      this.storage[type] = 0;
    }
    this.storage[type] += amount;
  }

  /**
   * Total units stored across all resource types.
   * @returns {number}
   */
  get totalResources() {
    return Object.values(this.storage).reduce((sum, n) => sum + n, 0);
  }

  /**
   * Add energy to the base, capped at maxEnergy.
   * @param {number} amount
   */
  addEnergy(amount) {
    this.energy = Math.min(this.energy + amount, this.maxEnergy);
  }

  /**
   * Consume energy. Returns false if there is not enough.
   * @param {number} amount
   * @returns {boolean}
   */
  consumeEnergy(amount) {
    if (this.energy < amount) return false;
    this.energy -= amount;
    return true;
  }
}
