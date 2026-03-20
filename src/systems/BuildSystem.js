import { GameConfig } from '../core/GameConfig.js';
import { Drone } from '../entities/Drone.js';

/**
 * BuildSystem — manages drone construction at the base.
 *
 * Each sim tick it advances the construction countdown stored in base.buildProgress.
 * When the countdown reaches zero a new Drone is spawned and added to the world.
 *
 * The player triggers construction via Hud (calls base.startBuildDrone()).
 * BuildSystem only handles the ticking and spawning — no UI logic here.
 */
export class BuildSystem {
  /** @param {import('../world/World.js').World} world */
  constructor(world) {
    this.world = world;
  }

  update() {
    if (!this.world.base.isBuilding) return;

    const done = this.world.base.tickBuild();
    if (done) {
      const { x, y } = this.world.base;
      // Spawn slightly offset so the new drone doesn't overlap the base pip
      const angle = Math.random() * Math.PI * 2;
      const drone = new Drone(
        x + Math.cos(angle) * 70,
        y + Math.sin(angle) * 70,
      );
      this.world.addDrone(drone);
    }
  }
}
