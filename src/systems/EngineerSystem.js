import { GameConfig } from '../core/GameConfig.js';

const ARRIVAL_THRESHOLD = 12; // pixels — close enough to start rescuing

/**
 * EngineerSystem — drives engineer drone behaviour.
 *
 * Two update cadences (same pattern as DroneSystem):
 *   updateMovement(deltaSec)  — every render frame, smooth motion only
 *   update()                  — every simulation tick, state transitions only
 *
 * States
 * ──────
 *   idle              At base; scans for stranded miners. Only launches if
 *                     energy >= 50% of maxEnergy (rescue reserve).
 *
 *   moving_to_rescue  Flying toward targetDrone.
 *
 *   rescuing          Transfers charge to miner each tick, up to 50% of own
 *                     maxEnergy total. When done (miner charged or reserve
 *                     exhausted), sends miner to 'returning' and engineer
 *                     to 'returning_to_base'.
 *
 *   returning_to_base Flying back to base after a rescue mission.
 *
 *   charging          At base, recharging to full from base.energy.
 *                     Transitions to 'idle' when full.
 */
export class EngineerSystem {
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
    for (const eng of this.world.engineerDrones) {
      if (eng.state === 'moving_to_rescue' && eng.targetDrone) {
        this._moveTowards(eng, eng.targetDrone.x, eng.targetDrone.y, deltaSec);
      } else if (eng.state === 'returning_to_base') {
        this._moveTowards(eng, this.world.base.x, this.world.base.y, deltaSec);
      }
    }
  }

  /**
   * State transitions — called every simulation tick.
   */
  update() {
    for (const eng of this.world.engineerDrones) {
      this._tickState(eng);
    }
  }

  // ─── State machine ────────────────────────────────────────────────────────

  /** @param {import('../entities/EngineerDrone.js').EngineerDrone} eng */
  _tickState(eng) {
    switch (eng.state) {
      case 'idle':              this._handleIdle(eng);             break;
      case 'charging':          this._handleCharging(eng);         break;
      case 'moving_to_rescue':  this._handleMovingToRescue(eng);   break;
      case 'rescuing':          this._handleRescuing(eng);         break;
      case 'returning_to_base': this._handleReturningToBase(eng);  break;
    }
  }

  /** @param {import('../entities/EngineerDrone.js').EngineerDrone} eng */
  _handleIdle(eng) {
    // Need at least 50% charge to be worth launching a rescue
    const reserve = eng.maxEnergy * 0.5;
    if (eng.energy < reserve) {
      eng.state = 'charging';
      return;
    }

    const stranded = this.world.strandedMiners();
    if (stranded.length === 0) return;

    const target = this._nearest(eng, stranded);
    if (!target) return;

    eng.targetDrone = target;
    eng.state       = 'moving_to_rescue';
  }

  /** @param {import('../entities/EngineerDrone.js').EngineerDrone} eng */
  _handleCharging(eng) {
    // EnergySystem tops up the battery each tick.
    if (eng.energy >= eng.maxEnergy) {
      eng.state = 'idle';
    }
  }

  /** @param {import('../entities/EngineerDrone.js').EngineerDrone} eng */
  _handleMovingToRescue(eng) {
    if (!eng.targetDrone || eng.targetDrone.state !== 'stranded') {
      eng.targetDrone = null;
      eng.state       = 'returning_to_base';
      return;
    }

    const dx   = eng.targetDrone.x - eng.x;
    const dy   = eng.targetDrone.y - eng.y;
    const dist = Math.sqrt(dx * dx + dy * dy);

    if (dist <= ARRIVAL_THRESHOLD) {
      eng.x     = eng.targetDrone.x;
      eng.y     = eng.targetDrone.y;
      eng.state = 'rescuing';
    }
  }

  /** @param {import('../entities/EngineerDrone.js').EngineerDrone} eng */
  _handleRescuing(eng) {
    const miner = eng.targetDrone;

    if (!miner || miner.state !== 'stranded') {
      eng.targetDrone = null;
      eng.state       = 'returning_to_base';
      return;
    }

    // Only give up to 50% of own maxEnergy total — keep the other 50% to fly home
    const reserve   = eng.maxEnergy * 0.5;
    const canGive   = Math.max(0, eng.energy - reserve);

    if (canGive <= 0) {
      // Reserve exhausted — release miner with whatever charge it has and go home
      if (miner.energy > 0) miner.state = 'returning';
      eng.targetDrone = null;
      eng.state       = 'returning_to_base';
      return;
    }

    const transfer = GameConfig.engineer.chargeTransferPerTick;
    const space    = miner.maxEnergy - miner.energy;
    const actual   = Math.min(transfer, canGive, space);

    eng.energy   -= actual;
    miner.energy += actual;

    // Miner fully charged — send it home
    if (miner.energy >= miner.maxEnergy) {
      miner.energy    = miner.maxEnergy;
      miner.state     = 'returning';
      eng.targetDrone = null;
      eng.state       = 'returning_to_base';
    }
  }

  /** @param {import('../entities/EngineerDrone.js').EngineerDrone} eng */
  _handleReturningToBase(eng) {
    const dx   = this.world.base.x - eng.x;
    const dy   = this.world.base.y - eng.y;
    const dist = Math.sqrt(dx * dx + dy * dy);

    if (dist <= ARRIVAL_THRESHOLD) {
      eng.x     = this.world.base.x;
      eng.y     = this.world.base.y;
      eng.state = 'charging';
    }
  }

  // ─── Movement ─────────────────────────────────────────────────────────────

  /**
   * Nudge an engineer one step toward (tx, ty).
   * @param {import('../entities/EngineerDrone.js').EngineerDrone} eng
   * @param {number} tx
   * @param {number} ty
   * @param {number} deltaSec
   */
  _moveTowards(eng, tx, ty, deltaSec) {
    const dx   = tx - eng.x;
    const dy   = ty - eng.y;
    const dist = Math.sqrt(dx * dx + dy * dy);

    if (dist <= ARRIVAL_THRESHOLD) return;

    const step = Math.min(eng.speed * deltaSec, dist);
    eng.x += (dx / dist) * step;
    eng.y += (dy / dist) * step;

    eng.velocityX = (dx / dist) * eng.speed;
    eng.velocityY = (dy / dist) * eng.speed;
  }

  // ─── Helpers ──────────────────────────────────────────────────────────────

  /**
   * Find the nearest drone from a list, measured from the engineer's position.
   * @param {import('../entities/EngineerDrone.js').EngineerDrone} eng
   * @param {import('../entities/Drone.js').Drone[]} candidates
   * @returns {import('../entities/Drone.js').Drone|null}
   */
  _nearest(eng, candidates) {
    let nearest     = null;
    let nearestDist = Infinity;

    for (const d of candidates) {
      const dx   = d.x - eng.x;
      const dy   = d.y - eng.y;
      const dist = dx * dx + dy * dy;
      if (dist < nearestDist) {
        nearestDist = dist;
        nearest     = d;
      }
    }

    return nearest;
  }
}
