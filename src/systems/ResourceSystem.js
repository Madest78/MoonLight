import { GameConfig } from '../core/GameConfig.js';
import { ResourceNode } from '../world/ResourceNode.js';

/**
 * ResourceSystem — manages the lifecycle of resource nodes in the world.
 *
 * Each resource type is replenished independently based on its own `minNodes`
 * threshold defined in GameConfig.resources[type].
 *
 * Called once per simulation tick.
 */
export class ResourceSystem {
  /** @param {import('../world/World.js').World} world */
  constructor(world) {
    this.world = world;
  }

  update() {
    // Iterate all known types — order doesn't matter for replenishment
    for (const type of this.world.priorities.sorted()) {
      this._replenishType(type);
    }
  }

  /**
   * If the active node count for `type` falls below its configured minimum,
   * spawn replacement nodes at random positions around the base.
   * @param {string} type
   */
  _replenishType(type) {
    const cfg         = GameConfig.resources[type];
    const activeCount = this.world.resourceNodes.filter(
      n => n.type === type && !n.isDepleted
    ).length;

    if (activeCount >= cfg.minNodes) return;

    const needed = cfg.minNodes - activeCount;
    const { startX, startY } = GameConfig.base;

    for (let i = 0; i < needed; i++) {
      const angle = Math.random() * Math.PI * 2;
      const r     = 250 + Math.random() * (900 - 250);
      const x     = startX + Math.cos(angle) * r;
      const y     = startY + Math.sin(angle) * r;
      this.world.resourceNodes.push(new ResourceNode(x, y, cfg.yield, type));
    }
  }
}
