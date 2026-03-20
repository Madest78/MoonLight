/**
 * Central configuration for the game.
 * Adjust these values to tune the simulation without touching logic files.
 */
export const GameConfig = {
  // Phaser renderer settings
  width: 1280,
  height: 720,
  backgroundColor: '#0a0a1a',

  // World bounds (continuous 2D space, not a grid)
  world: {
    width: 3200,
    height: 3200,
  },

  // Simulation tick rate (ms between logical state updates, independent of render FPS)
  simulation: {
    tickRateMs: 500,
  },

  // Base starting parameters
  base: {
    startX: 1600,
    startY: 1600,
    initialEnergy: 100,
  },

  // Drone defaults
  drone: {
    speed: 180,              // pixels per second (movement is per render frame)
    carryCapacity: 30,
    miningTicksRequired: 4,  // sim ticks spent at a node before cargo is loaded
    miningRate: 10,          // units extracted per completed mining cycle

    // Drone battery
    maxEnergy:            100, // full charge
    startEnergy:          100, // initial charge at spawn
    energyPerMoveTick:    3,   // drained each sim tick while moving
    energyPerMineTick:    5,   // drained each sim tick while mining
    chargePerTick:        8,   // charged each sim tick while at base (taken from base.energy)

    // Construction
    buildCost:  { metal: 50, ice: 30 }, // resources consumed when build starts
    buildTicks: 10,                      // sim ticks until the new drone is ready
    maxCount:   5,                       // maximum mining drones allowed
  },

  /**
   * Per-type resource configuration.
   *
   * priority  — higher number = preferred first (drones pick highest available)
   * nodeCount — how many nodes of this type to spawn initially
   * minNodes  — minimum active nodes before ResourceSystem replenishes
   * yield     — total units per node
   * nodeRadius — visual / collision radius
   * color     — hex colour used by the renderer (full and depleted variants)
   */
  resources: {
    ice: {
      priority:   3,
      nodeCount:  5,
      minNodes:   2,
      yield:      120,
      nodeRadius: 14,
      color:      { full: 0xa8d8ea, low: 0x2a4a5a, outline: 0xddeeff },
    },
    regolith: {
      priority:   2,
      nodeCount:  4,
      minNodes:   2,
      yield:      200,
      nodeRadius: 16,
      color:      { full: 0xc8a96e, low: 0x4a3a1a, outline: 0xf0d8a0 },
    },
    metal: {
      priority:   1,
      nodeCount:  3,
      minNodes:   1,
      yield:      80,
      nodeRadius: 12,
      color:      { full: 0x90a4ae, low: 0x263238, outline: 0xcfd8dc },
    },
  },

  // Engineer drone configuration
  engineer: {
    speed:                 160,
    maxEnergy:             150,
    startEnergy:           150,
    chargeTransferPerTick: 12,  // energy units transferred to stranded miner per tick
    energyPerMoveTick:     2,   // drained each sim tick while flying
    chargePerTick:         10,  // charged from base each tick while idle
  },

  // Base energy system
  energy: {
    basePassiveRegen: 5,  // units per tick (solar panels)
    maxEnergy: 500,
  },
};

