import { GameConfig } from '../core/GameConfig.js';

/**
 * MiningSystem — handles resource extraction for drones in the 'mining' state.
 *
 * Mining is not instant. The drone must spend `miningTicksRequired` sim ticks
 * at the node before resources are loaded into its cargo.
 *
 * Called once per simulation tick. Does not touch Phaser objects.
 */
export class MiningSystem {
  /** @param {import('../world/World.js').World} world */
  constructor(world) {
    this.world = world;
  }

  update() {
    for (const drone of this.world.drones) {
      if (drone.state === 'mining') {
        this._tick(drone);
      }
    }

    this.world.pruneDepletedNodes();
  }

  /** @param {import('../entities/Drone.js').Drone} drone */
  _tick(drone) {
    const node = drone.targetNode;

    if (!node || node.isDepleted) {
      drone.targetNode = null;
      drone.miningTicks = 0;
      drone.state = drone.isFull ? 'returning' : 'idle';
      return;
    }

    drone.miningTicks += 1;

    // One mining cycle completes after the required number of ticks
    if (drone.miningTicks < GameConfig.drone.miningTicksRequired) return;

    // Cycle complete — extract resources and stamp the cargo type
    drone.miningTicks = 0;
    const extracted = node.extract(GameConfig.drone.miningRate);
    drone.load(extracted);
    drone.cargoType = node.type;

    if (drone.isFull) {
      drone.state = 'returning';
    } else if (node.isDepleted) {
      drone.targetNode = null;
      drone.state = 'idle';
    }
    // Otherwise stay in 'mining' and start the next cycle
  }

  /** Normalised progress [0..1] of the current mining cycle for a drone. */
  static miningProgress(drone) {
    return drone.miningTicks / GameConfig.drone.miningTicksRequired;
  }
}
