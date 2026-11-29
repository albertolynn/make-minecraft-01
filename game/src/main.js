// Entry point: read the seed and optional screenshot scene, then hand control to Game.

import { Game } from './game.js';

const params = new URLSearchParams(window.location.search);
const parsedSeed = Number.parseInt(params.get('seed') ?? '12', 10);
const seed = Number.isFinite(parsedSeed) ? parsedSeed : 12;
const shot = params.get('shot');
const canvas = document.getElementById('view');

if (canvas) {
  const game = new Game(canvas);
  game.boot(seed, shot);
}
