import Phaser from 'phaser';
import { W, H, VERSION } from './config/game';
import { applyTouchSize } from './config/save';
import { bindTouch, toast } from './config/touch';
import { net } from './config/net';
import { BootScene } from './scenes/BootScene';
import { MenuScene } from './scenes/MenuScene';
import { GameScene } from './scenes/GameScene';
import { UIScene } from './scenes/UIScene';

applyTouchSize();
bindTouch(() => { /* mở khóa âm thanh qua Phaser khi chạm đầu tiên */ });

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: W, height: H,
  backgroundColor: '#060d14',
  pixelArt: true,
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  physics: { default: 'arcade',
    arcade: { gravity: { x: 0, y: 2400 }, debug: false } },
  input: { gamepad: true },
  fps: { target: 60, min: 10, smoothStep: false },
  scene: [BootScene, MenuScene, GameScene, UIScene],
});

document.getElementById('btnPause')?.addEventListener('click', () =>
  window.dispatchEvent(new Event('cbt-pause')));
document.getElementById('btnFull')?.addEventListener('click', () => {
  if (game.scale.isFullscreen) game.scale.stopFullscreen();
  else {
    game.scale.startFullscreen();
    const o = screen.orientation as ScreenOrientation & {
      lock?: (v: string) => Promise<void> };
    o.lock?.('landscape').catch(() => {});
  }
});
addEventListener('contextmenu', e => e.preventDefault());

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

// móc kiểm thử tự động
(window as unknown as { __CBT: unknown }).__CBT = {
  game, version: VERSION,
  scene: () => game.scene.getScene('Game') as GameScene,
  menu: () => game.scene.getScene('Menu'),
  toast, net,
};
