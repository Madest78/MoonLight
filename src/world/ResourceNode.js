import { GameConfig } from '../core/GameConfig.js';

let _nextId = 0;

/**
 * A mineable resource deposit in the world.
 * Position is continuous (x, y) — not grid-based.
 */
export class ResourceNode {
  /**
   * @param {number} x
   * @param {number} y
   * @param {number} [yieldAmount]
   * @param {string} [type]
   */
  constructor(x, y, yieldAmount = GameConfig.resourceNode.defaultYield, type = 'ice') {
    this.id = `resource_${_nextId++}`;
    this.x = x;
    this.y = y;

    /** @type {string} Resource type label, e.g. 'ice', 'regolith' */
    this.type = type;

    this.totalYield = yieldAmount;
    this.remainingYield = yieldAmount;

    // Visual radius used by the renderer
    this.radius = 14;
  }

  /** Whether this node still has resources to mine. */
  get isDepleted() {
    return this.remainingYield <= 0;
  }

  /**
   * Extract up to `amount` resources from this node.
   * @param {number} amount
   * @returns {number} actual amount extracted
   */
  extract(amount) {
    const extracted = Math.min(amount, this.remainingYield);
    this.remainingYield -= extracted;
    return extracted;
  }

  /** Normalised fill level [0..1] for UI display. */
  get fillRatio() {
    return this.remainingYield / this.totalYield;
  }
}
