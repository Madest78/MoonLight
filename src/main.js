import { createGame } from './core/Game.js';

/**
 * Application entry point.
 * Boots the Phaser game once the DOM is ready.
 */
window.addEventListener('DOMContentLoaded', () => {
  createGame();
});
