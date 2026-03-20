import { GameConfig } from '../core/GameConfig.js';

const ARRIVAL_THRESHOLD = 8; // pixels — close enough to consider "arrived"

/**
 * DroneSystem — drives drone movement and task lifecycle.
 *
 * Two update cadences:
 *   updateMovement(deltaSec)  — every render frame, smooth motion only
 *   updateState()             — every simulation tick, state transitions only
 *
 * Task model
 * ──────────
 * Each drone has two task slots:
 *
 *   currentTask  Active task being executed (travel → mine → return → deposit).
 *                Never interrupted once the cycle has started.
 *
 *   nextTask     Queued task for the next cycle.
 *                Precomputed and updated whenever priorities change via
 *                refreshNextTasks(). Applied at the cycle boundary (after deposit).
 *
 * Cycle boundary
 * ──────────────
 * The handoff happens in _handleReturning(), after the drone deposits its cargo:
 *   1. currentTask = nextTask  (or best available if nextTask is null)
 *   2. nextTask    = best node by current priorities (look-ahead)
 *   3. Begin executing the new currentTask immediately
 *
 * Priority change response
 * ────────────────────────
 * Call refreshNextTasks() after any priority change.
 * It recomputes nextTask for every drone without touching currentTask.
 * The change takes effect at the next cycle boundary — no mid-flight interruption.
 */
export class DroneSystem {
  /** @param {import('../world/World.js').World} world */
  constructor(world) {
    this.world = world;
  }

  // ─── Public API ───────────────────────────────────────────────────────────

  /**
   * Smooth movement — called every render frame.
   * @param {number} deltaSec
   */
  updateMovement(deltaSec) {
    for (const drone of this.world.drones) {
      if (drone.state === 'moving_to_resource' && drone.targetNode) {
        this._moveTowards(drone, drone.targetNode.x, drone.targetNode.y, deltaSec);
      } else if (drone.state === 'returning') {
        this._moveTowards(drone, this.world.base.x, this.world.base.y, deltaSec);
      }
      // stranded drones do not move
    }
  }

  /**
   * State transitions — called every simulation tick.
   */
  updateState() {
    for (const drone of this.world.drones) {
      this._tickState(drone);
    }
  }

  /**
   * Recompute nextTask for every drone based on current priorities.
   * Called automatically via PriorityManager.onPriorityChange whenever
   * the player adjusts a resource priority.
   *
   * Rules:
   *  - currentTask is never touched — no mid-flight interruption.
   *  - nextTask is set to the highest-priority node available right now.
   *    The drone will start mining that type on the next cycle boundary.
   */
  refreshNextTasks() {
    for (const drone of this.world.drones) {
      drone.nextTask = this._computeNextTask(drone);
    }
    this._logTasks();
  }

  // ─── State machine ────────────────────────────────────────────────────────

  /** @param {import('../entities/Drone.js').Drone} drone */
  _tickState(drone) {
    // Battery dead mid-cycle: stop in place and wait for an engineer to rescue.
    if (drone.energy <= 0 &&
        (drone.state === 'moving_to_resource' ||
         drone.state === 'mining'             ||
         drone.state === 'returning')) {
      drone.energy = 0;
      drone.state  = 'stranded';
      return;
    }

    switch (drone.state) {
      case 'idle':               this._handleIdle(drone);               break;
      case 'charging':           this._handleCharging(drone);           break;
      case 'moving_to_resource': this._handleMovingToResource(drone);   break;
      case 'mining':             /* handled by MiningSystem */          break;
      case 'returning':          this._handleReturning(drone);          break;
      case 'stranded':           /* waiting for engineer — do nothing */ break;
    }
  }

  /** @param {import('../entities/Drone.js').Drone} drone */
  _handleIdle(drone) {
    // Always charge to full before launching a new cycle.
    if (drone.energy < drone.maxEnergy) {
      drone.state = 'charging';
      return;
    }

    // First cycle: no currentTask yet
    if (!drone.currentTask) {
      const node = this.world.bestResourceNode(drone);
      if (!node) return;
      drone.currentTask = { node };
      drone.nextTask    = this._computeNextTask(drone);
    }

    const node = drone.currentTask.node;
    if (!node || node.isDepleted) {
      drone.currentTask = null;
      drone.nextTask    = null;
      return;
    }

    drone.targetNode = node;
    drone.state      = 'moving_to_resource';
  }

  /** @param {import('../entities/Drone.js').Drone} drone */
  _handleCharging(drone) {
    // EnergySystem tops up the battery each tick from base.energy.
    // Only launch when fully charged.
    if (drone.energy >= drone.maxEnergy) {
      drone.state = 'idle';
    }
  }

  /** @param {import('../entities/Drone.js').Drone} drone */
  _handleMovingToResource(drone) {
    if (!drone.targetNode || drone.targetNode.isDepleted) {
      drone.targetNode  = null;
      drone.currentTask = null;
      drone.nextTask    = null;
      drone.state       = 'idle';
      return;
    }

    const dx = drone.targetNode.x - drone.x;
    const dy = drone.targetNode.y - drone.y;
    if (Math.sqrt(dx * dx + dy * dy) <= ARRIVAL_THRESHOLD) {
      drone.x           = drone.targetNode.x;
      drone.y           = drone.targetNode.y;
      drone.miningTicks = 0;
      drone.state       = 'mining';
    }
  }

  /** @param {import('../entities/Drone.js').Drone} drone */
  _handleReturning(drone) {
    const bdx = this.world.base.x - drone.x;
    const bdy = this.world.base.y - drone.y;
    if (Math.sqrt(bdx * bdx + bdy * bdy) > ARRIVAL_THRESHOLD) return;

    // Arrived at base — snap position and deposit any cargo
    drone.x = this.world.base.x;
    drone.y = this.world.base.y;

    if (drone.cargo > 0) {
      const type      = drone.cargoType ?? 'ice';
      const deposited = drone.unload();
      this.world.base.deposit(type, deposited);
    }

    // Advance task queue for next cycle
    const promoted = drone.nextTask?.node && !drone.nextTask.node.isDepleted
      ? drone.nextTask : null;
    drone.currentTask = promoted ?? { node: this.world.bestResourceNode(drone) };
    drone.nextTask    = this._computeNextTask(drone);

    // Always charge to full before next cycle — go to charging unconditionally
    drone.state = 'charging';
  }

  // ─── Task planning ────────────────────────────────────────────────────────

  /**
   * Compute the best next task for a drone based purely on current priorities.
   *
   * Returns the highest-priority node available, regardless of what the drone
   * is currently working on. This ensures that if the player raises the priority
   * of a resource type, the drone will mine that type exclusively on the next
   * cycle — not alternate between types.
   *
   * @param {import('../entities/Drone.js').Drone} drone
   * @returns {import('../entities/Drone.js').DroneTask|null}
   */
  _computeNextTask(drone) {
    const node = this.world.bestResourceNode(drone);
    return node ? { node } : null;
  }

  // ─── Movement ─────────────────────────────────────────────────────────────

  /**
   * Nudge a drone one step toward (tx, ty).
   * Does NOT snap or change state — that is updateState's job.
   */
  _moveTowards(drone, tx, ty, deltaSec) {
    const dx   = tx - drone.x;
    const dy   = ty - drone.y;
    const dist = Math.sqrt(dx * dx + dy * dy);

    if (dist <= ARRIVAL_THRESHOLD) return;

    const step = Math.min(drone.speed * deltaSec, dist);
    drone.x += (dx / dist) * step;
    drone.y += (dy / dist) * step;

    drone.velocityX = (dx / dist) * drone.speed;
    drone.velocityY = (dy / dist) * drone.speed;
  }

  // ─── Debug ────────────────────────────────────────────────────────────────

  _logTasks() {
    for (const drone of this.world.drones) {
      const cur  = drone.currentTask?.node
        ? `${drone.currentTask.node.type}#${drone.currentTask.node.id}`
        : 'none';
      const next = drone.nextTask?.node
        ? `${drone.nextTask.node.type}#${drone.nextTask.node.id}`
        : 'none';
      console.log(`[${drone.id}]  current=${cur}  next=${next}`);
    }
  }
}
