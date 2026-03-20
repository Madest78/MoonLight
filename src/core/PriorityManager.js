import { GameConfig } from './GameConfig.js';

/**
 * PriorityManager — owns the mutable resource priority table.
 *
 * Priorities are integers. Higher = preferred first by drones.
 * They start from the values in GameConfig.resources[type].priority
 * and can be changed at runtime via adjust() / set().
 *
 * onChange callback
 * ─────────────────
 * Register a single callback with onPriorityChange(fn).
 * It is called after every mutation so consumers (e.g. DroneSystem) can
 * react immediately without polling. Keeping it as a single callback rather
 * than a full event emitter is intentional — there is only one consumer.
 */
export class PriorityManager {
  constructor() {
    /**
     * Mutable priority map: type → number.
     * @type {Record<string, number>}
     */
    this.priorities = {};

    for (const [type, cfg] of Object.entries(GameConfig.resources)) {
      this.priorities[type] = cfg.priority;
    }

    /** @type {(() => void)|null} */
    this._onChange = null;
  }

  /**
   * Register a callback that fires after every priority change.
   * Replaces any previously registered callback.
   * @param {() => void} fn
   */
  onPriorityChange(fn) {
    this._onChange = fn;
  }

  /**
   * Returns resource type names sorted by current priority, highest first.
   * Re-sorted on every call — O(n log n), n = number of resource types (tiny).
   * @returns {string[]}
   */
  sorted() {
    return Object.keys(this.priorities)
      .sort((a, b) => this.priorities[b] - this.priorities[a]);
  }

  /**
   * Get the current priority for a type.
   * @param {string} type
   * @returns {number}
   */
  get(type) {
    return this.priorities[type] ?? 0;
  }

  /**
   * Set a new priority for a type, log the table, and fire onChange.
   * @param {string} type
   * @param {number} value
   */
  set(type, value) {
    if (!(type in this.priorities)) return;
    this.priorities[type] = value;
    this._log();
    this._onChange?.();
  }

  /**
   * Adjust a priority by a delta.
   * @param {string} type
   * @param {number} delta  e.g. +1 or -1
   */
  adjust(type, delta) {
    this.set(type, this.priorities[type] + delta);
  }

  /**
   * Make one resource type exclusively top-priority.
   * Sets the chosen type to max+1 and drops all others below it,
   * guaranteeing it is always first in sorted() regardless of previous values.
   *
   * This is the "click a resource row" action: the drone will mine only
   * this type from the next cycle onward.
   *
   * @param {string} type
   */
  setExclusive(type) {
    if (!(type in this.priorities)) return;
    const types = Object.keys(this.priorities);
    const max   = Math.max(...types.map(t => this.priorities[t]));
    // Raise chosen type above everything; lower all others below it
    for (const t of types) {
      this.priorities[t] = t === type ? max + 1 : Math.min(this.priorities[t], max - 1);
    }
    this._log();
    this._onChange?.();
  }

  _log() {
    const order = this.sorted()
      .map(t => `${t}=${this.priorities[t]}`)
      .join('  ');
    console.log(`[Priorities]  ${order}`);
  }
}
