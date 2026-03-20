import { GameConfig } from '../core/GameConfig.js';
import { PriorityManager } from '../core/PriorityManager.js';
import { Base } from './Base.js';
import { ResourceNode } from './ResourceNode.js';
import { Drone } from '../entities/Drone.js';
import { EngineerDrone } from '../entities/EngineerDrone.js';
import { Colonist } from '../entities/Colonist.js';

/**
 * The World is the single source of truth for all simulation state.
 * It owns every entity collection and exposes them to systems and the renderer.
 *
 * It does NOT contain rendering code.
 */
export class World {
  constructor() {
    /**
     * Live resource priority table.
     * All systems read world.priorities.sorted() — never a cached constant.
     * @type {PriorityManager}
     */
    this.priorities = new PriorityManager();

    /** @type {Base} */
    this.base = null;

    /** @type {Drone[]} */
    this.drones = [];

    /** @type {EngineerDrone[]} */
    this.engineerDrones = [];

    /** @type {ResourceNode[]} */
    this.resourceNodes = [];

    /** @type {Colonist[]} */
    this.colonists = [];

    this._initialise();
  }

  _initialise() {
    const { startX, startY } = GameConfig.base;
    this.base = new Base(startX, startY);

    this._spawnResourceNodes();
    this._spawnInitialDrones();
    this._spawnInitialEngineers();
    this._spawnInitialColonists();
  }

  /**
   * Spawn nodes for every resource type according to their individual nodeCount.
   * Nodes are distributed evenly around the base with slight random offsets.
   */
  _spawnResourceNodes() {
    const { startX, startY } = GameConfig.base;
    const MIN_R = 250, MAX_R = 900;

    // Collect all slots so we can spread them evenly around the full circle.
    const slots = [];
    for (const type of this.priorities.sorted()) {
      const { nodeCount } = GameConfig.resources[type];
      for (let i = 0; i < nodeCount; i++) {
        slots.push(type);
      }
    }

    slots.forEach((type, idx) => {
      const baseAngle = (idx / slots.length) * Math.PI * 2;
      const jitter    = (Math.random() - 0.5) * (Math.PI * 2 / slots.length) * 0.6;
      const angle     = baseAngle + jitter;
      const r         = MIN_R + Math.random() * (MAX_R - MIN_R);
      const x         = startX + Math.cos(angle) * r;
      const y         = startY + Math.sin(angle) * r;

      const cfg = GameConfig.resources[type];
      this.resourceNodes.push(new ResourceNode(x, y, cfg.yield, type));
    });
  }

  _spawnInitialDrones() {
    const x = this.base.x + 60;
    const y = this.base.y;
    this.drones.push(new Drone(x, y));
  }

  _spawnInitialEngineers() {
    const x = this.base.x - 60;
    const y = this.base.y;
    this.engineerDrones.push(new EngineerDrone(x, y));
  }

  _spawnInitialColonists() {
    for (let i = 0; i < 2; i++) {
      const angle = (i / 2) * Math.PI * 2 + Math.PI / 4;
      const x = this.base.x + Math.cos(angle) * 50;
      const y = this.base.y + Math.sin(angle) * 50;
      this.colonists.push(new Colonist(x, y));
    }
  }

  // ─── Entity management ────────────────────────────────────────────────────

  /** @param {Drone} drone */
  addDrone(drone) {
    this.drones.push(drone);
  }

  /**
   * All mining drones that have run out of energy mid-cycle and are waiting
   * for an engineer to come charge them.
   * @returns {Drone[]}
   */
  strandedMiners() {
    return this.drones.filter(d => d.state === 'stranded');
  }

  /** Remove fully depleted nodes from the list. */
  pruneDepletedNodes() {
    this.resourceNodes = this.resourceNodes.filter(n => !n.isDepleted);
  }

  // ─── Node selection ───────────────────────────────────────────────────────

  /**
   * Select the best resource node for a drone based on current priorities.
   *
   * Walks types from highest to lowest priority (re-evaluated each call).
   * Returns the nearest active node of the first type that has supply.
   *
   * @param {Drone} drone
   * @returns {ResourceNode|null}
   */
  bestResourceNode(drone) {
    for (const type of this.priorities.sorted()) {
      const nearest = this.nearestActiveNodeOfType(drone.x, drone.y, type);
      if (nearest) return nearest;
    }
    return null;
  }

  /**
   * Find the nearest non-depleted node of a specific type.
   * Used by DroneSystem._computeNextTask as well as bestResourceNode.
   * Uses squared distance to avoid unnecessary sqrt.
   * @param {number} x
   * @param {number} y
   * @param {string} type
   * @returns {ResourceNode|null}
   */
  nearestActiveNodeOfType(x, y, type) {
    let nearest     = null;
    let nearestDist = Infinity;

    for (const node of this.resourceNodes) {
      if (node.isDepleted || node.type !== type) continue;
      const dx   = node.x - x;
      const dy   = node.y - y;
      const dist = dx * dx + dy * dy;
      if (dist < nearestDist) {
        nearestDist = dist;
        nearest     = node;
      }
    }

    return nearest;
  }
}
