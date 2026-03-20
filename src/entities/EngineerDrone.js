import { GameConfig } from '../core/GameConfig.js';

let _nextEngId = 0;

/**
 * EngineerDrone — a support unit that rescues stranded mining drones.
 *
 * Unlike mining drones, the engineer has no cargo, no task queue, and does
 * not mine resources. Its sole job is to fly to stranded miners and charge
 * them back to full so they can return to base on their own.
 *
 * States
 * ──────
 *   idle            — waiting at base; scans for stranded miners each tick
 *   moving_to_rescue — flying toward a stranded miner
 *   rescuing        — arrived; transferring charge to the miner each tick
 */
export class EngineerDrone {
  /**
   * @param {number} x
   * @param {number} y
   */
  constructor(x, y) {
    this.id = `eng_${_nextEngId++}`;
    this.x = x;
    this.y = y;

    this.speed     = GameConfig.engineer.speed;
    this.velocityX = 0;
    this.velocityY = 0;

    this.energy    = GameConfig.engineer.startEnergy;
    this.maxEnergy = GameConfig.engineer.maxEnergy;

    /**
     * The stranded miner this engineer is currently helping.
     * @type {import('./Drone.js').Drone|null}
     */
    this.targetDrone = null;

    /**
     * @type {'idle'|'charging'|'moving_to_rescue'|'rescuing'|'returning_to_base'}
     */
    this.state = 'idle';

    this.radius = 8;
  }

  /** Normalised battery level [0..1]. */
  get energyRatio() {
    return this.energy / this.maxEnergy;
  }
}
