import Phaser from 'phaser';
import { W, H, VERSION } from './config/game';
import { applyTouchSize } from './config/save';
import { bindTouch, toast, layoutControls } from './config/touch';
import { bindInstall, doInstall, installState } from './config/install';
import { net } from './config/net';
import { qual, isIOS } from './config/quality';
import { BootScene } from './scenes/BootScene';
import { MenuScene } from './scenes/MenuScene';
import { GameScene } from './scenes/GameScene';
import { UIScene } from './scenes/UIScene';

applyTouchSize();
bindTouch(() => { /* mở khóa âm thanh qua Phaser khi chạm đầu tiên */ });
bindInstall();
// v5.9 iOS: đã cài vào Màn hình chính (standalone) là toàn màn hình thật,
// ẩn nút ⛶ thừa; trong tab Safari không có API fullscreen nên nút này
// hiện hướng dẫn Thêm vào Màn hình chính (toggleFullscreen xử lý).
if (matchMedia('(display-mode: standalone)').matches ||
    matchMedia('(display-mode: fullscreen)').matches ||
    (navigator as unknown as { standalone?: boolean }).standalone)
  document.getElementById('btnFull')?.style.setProperty('display', 'none');

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: W, height: H,
  backgroundColor: '#060d14',
  pixelArt: true,
  // canvas cố định 960x540 (không nhân devicePixelRatio) -> điện thoại
  // retina không phải vẽ gấp 4-9 lần điểm ảnh; CSS phóng to, pixel-art vẫn nét
  render: { antialias: false, roundPixels: true,
    powerPreference: 'high-performance', batchSize: 4096 },
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH,
    autoRound: true },
  physics: { default: 'arcade',
    arcade: { gravity: { x: 0, y: 2400 }, debug: false } },
  input: { gamepad: true, activePointers: 6 },
  fps: { target: 60, min: 20, smoothStep: true },
  scene: [BootScene, MenuScene, GameScene, UIScene],
});

// pointerdown (không phải click): click bị nuốt khi đang giữ ngón khác trên điện thoại
document.getElementById('btnPause')?.addEventListener('pointerdown', e => {
  e.preventDefault();
  window.dispatchEvent(new Event('cbt-pause'));
});
// TOÀN MÀN HÌNH: phải fullscreen cả trang (documentElement), KHÔNG phải
// riêng canvas/#game — nút cảm ứng + tạm dừng là DOM nằm ngoài #game,
// fullscreen riêng canvas làm chúng biến mất (ảnh lỗi người chơi gửi).
function resyncLayout() {
  layoutControls(); game.scale.refresh();
  setTimeout(() => { layoutControls(); game.scale.refresh(); }, 120);
  setTimeout(() => { layoutControls(); game.scale.refresh(); }, 400);
}
async function toggleFullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (document.documentElement.requestFullscreen) {
      await document.documentElement.requestFullscreen(
        { navigationUI: 'hide' } as FullscreenOptions);
      const o = screen.orientation as ScreenOrientation & {
        lock?: (v: string) => Promise<void> };
      o.lock?.('landscape').catch(() => {});
    } else if (isIOS) {
      toast('iPhone: bấm Chia sẻ → Thêm vào MH chính để chơi toàn màn hình');
      return;
    }
  } catch {
    if (isIOS) toast('iPhone: bấm Chia sẻ → Thêm vào MH chính để chơi toàn màn hình');
  }
  resyncLayout();
}
document.getElementById('btnFull')?.addEventListener('pointerdown', e => {
  e.preventDefault(); toggleFullscreen();
});
addEventListener('cbt-full', () => toggleFullscreen());
document.addEventListener('fullscreenchange', resyncLayout);
addEventListener('resize', resyncLayout);
addEventListener('orientationchange', resyncLayout);
window.visualViewport?.addEventListener('resize', resyncLayout);
addEventListener('contextmenu', e => e.preventDefault());
// iOS Safari: chặn zoom 2 ngón / kéo nảy trang khi chơi
addEventListener('gesturestart', e => e.preventDefault());
addEventListener('dblclick', e => e.preventDefault());
addEventListener('touchmove', e => e.preventDefault(), { passive: false });
// mở khóa âm thanh iOS/Android ở chạm đầu tiên
addEventListener('pointerdown', () => {
  const ctx = (game.sound as unknown as { context?: AudioContext }).context;
  if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
}, { passive: true });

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
  toast, net, layoutControls, toggleFullscreen, doInstall, installState,
  quality: () => ({ low: qual.low, tier: qual.tier, fx: qual.fx, fps: qual.fps }),
};
