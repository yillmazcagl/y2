import { PoolroomsGame } from './main';

let game: PoolroomsGame | null = null;

document.addEventListener('DOMContentLoaded', () => {
  const mount = document.getElementById('game-canvas-mount');
  const uiRoot = document.getElementById('ui-root');
  if (!mount || !uiRoot) return;
  game = new PoolroomsGame(mount, uiRoot);
});

window.addEventListener('beforeunload', () => {
  game?.dispose();
  game = null;
});
