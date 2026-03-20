let _nextId = 0;

/**
 * Colonist entity — a human inhabitant of the lunar base.
 *
 * Colonists exist in continuous 2D space (x, y).
 * Behaviour will be driven by future ColonistSystem.
 */
export class Colonist {
  /**
   * @param {number} x
   * @param {number} y
   */
  constructor(x, y) {
    this.id = `colonist_${_nextId++}`;
    this.x = x;
    this.y = y;

    // Vitals
    this.health = 100;
    this.maxHealth = 100;
    this.morale = 100;
    this.maxMorale = 100;

    // State machine — placeholder for future ColonistSystem
    /** @type {'idle'|'working'|'resting'} */
    this.state = 'idle';

    // Visual radius used by the renderer
    this.radius = 6;
  }
}
