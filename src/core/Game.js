import Phaser from 'phaser';
import { GameConfig } from './GameConfig.js';
import { MainScene } from '../scenes/MainScene.js';

/**
 * Game bootstrap.
 * Creates the Phaser instance and registers all scenes.
 * Keep this file thin — it is only responsible for wiring Phaser together.
 */
export function createGame() {
  const config = {
    type: Phaser.AUTO,
    width: GameConfig.width,
    height: GameConfig.height,
    backgroundColor: GameConfig.backgroundColor,
    physics: {
      default: 'arcade',
      arcade: {
        debug: false,
      },
    },
    scene: [MainScene],
    parent: 'game-container',
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
  };

  return new Phaser.Game(config);
}
