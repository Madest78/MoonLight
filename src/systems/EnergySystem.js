import { GameConfig } from '../core/GameConfig.js';

/**
 * EnergySystem — manages energy for both the base and individual drones.
 *
 * Per sim tick:
 *
 *   Base
 *     +basePassiveRegen  (solar panels, always)
 *
 *   Each mining drone, depending on state:
 *     moving_to_resource / returning  →  drone.energy -= energyPerMoveTick
 *     mining                          →  drone.energy -= energyPerMineTick
 *     idle / charging                 →  drone charges from base:
 *                                         base.energy  -= chargePerTick
 *                                         drone.energy += chargePerTick
 *                                        (capped at drone.maxEnergy; base won't go below 0)
 *     stranded                        →  no energy change (waiting for engineer)
 *
 *   Each engineer drone, depending on state:
 *     moving_to_rescue                →  eng.energy -= energyPerMoveTick
 *     idle                            →  eng charges from base (same mechanism)
 *     rescuing                        →  energy transfer handled by EngineerSystem
 *
 * If a mining drone's battery hits 0 while active, DroneSystem transitions it
 * to 'stranded'. EngineerSystem will fly to it and charge it back to full.
 */
export class EnergySystem {
  /** @param {import('../world/World.js').World} world */
  constructor(world) {
    this.world = world;
  }

  update() {
    this._regenBase();
    for (const drone of this.world.drones) {
      this._tickDrone(drone);
    }
    for (const eng of this.world.engineerDrones) {
      this._tickEngineer(eng);
    }
  }

  // ─── Base solar regen ─────────────────────────────────────────────────────

  _regenBase() {
    this.world.base.addEnergy(GameConfig.energy.basePassiveRegen);
  }

  // ─── Per-drone energy ─────────────────────────────────────────────────────

  /** @param {import('../entities/Drone.js').Drone} drone */
  _tickDrone(drone) {
    switch (drone.state) {
      case 'moving_to_resource':
      case 'returning':
        this._drainDrone(drone, GameConfig.drone.energyPerMoveTick);
        break;

      case 'mining':
        this._drainDrone(drone, GameConfig.drone.energyPerMineTick);
        break;

      case 'idle':
      case 'charging':
        this._chargeDrone(drone, GameConfig.drone.chargePerTick);
        break;

      case 'stranded':
        // No energy change — waiting for engineer rescue
        break;
    }
  }

  /** @param {import('../entities/EngineerDrone.js').EngineerDrone} eng */
  _tickEngineer(eng) {
    switch (eng.state) {
      case 'moving_to_rescue':
      case 'returning_to_base':
        this._drainDrone(eng, GameConfig.engineer.energyPerMoveTick);
        break;

      case 'charging':
        // Recharge from base while docked
        this._chargeDrone(eng, GameConfig.engineer.chargePerTick);
        break;

      case 'idle':
      case 'rescuing':
        // idle: at base but fully charged, no drain/charge needed
        // rescuing: energy transfer handled by EngineerSystem._handleRescuing()
        break;
    }
  }

  /**
   * Drain drone battery. Clamps to 0 (never negative).
   * @param {import('../entities/Drone.js').Drone} drone
   * @param {number} amount
   */
  _drainDrone(drone, amount) {
    drone.energy = Math.max(0, drone.energy - amount);
  }

  /**
   * Transfer energy from base to a drone/engineer battery.
   * Does nothing if the base has no energy or the unit is already full.
   * @param {{energy: number, maxEnergy: number}} unit
   * @param {number} chargePerTick
   */
  _chargeDrone(unit, chargePerTick) {
    if (unit.energy >= unit.maxEnergy) return;
    if (this.world.base.energy <= 0)   return;

    const available = Math.min(chargePerTick, this.world.base.energy);
    const space     = unit.maxEnergy - unit.energy;
    const actual    = Math.min(available, space);

    unit.energy            += actual;
    this.world.base.energy -= actual;
  }
}
