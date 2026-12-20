import Phaser from 'phaser';
import { save } from './save';

const lastSfx: Record<string, number> = {};
export function sfx(scene: Phaser.Scene, key: string, vol = .8) {
  if (!save.settings.sound) return;
  const now = performance.now(), gap = key === 'eshoot' || key === 'hit' ? 55 : 30;
  if (now - (lastSfx[key] || 0) < gap) return;   // chống chồng tiếng/clip
  lastSfx[key] = now;
  scene.sound.play(key, { volume: vol });
}
export function startMusic(scene: Phaser.Scene, stage: number) {
  const key = stage % 2 ? 'music2' : 'music';
  const cur = scene.registry.get('music') as Phaser.Sound.BaseSound | undefined;
  if (cur && cur.key === key && save.settings.music) { if (!cur.isPlaying) cur.play(); return; }
  stopMusic(scene);
  if (!save.settings.music) return;
  const m = scene.sound.add(key, { loop: true, volume: .35 });
  m.play();
  scene.registry.set('music', m);
}
export function pauseMusic(scene: Phaser.Scene) {
  const m = scene.registry.get('music') as Phaser.Sound.BaseSound | undefined;
  if (m?.isPlaying) m.pause();
}
export function resumeMusic(scene: Phaser.Scene) {
  const m = scene.registry.get('music') as Phaser.Sound.BaseSound | undefined;
  if (m && save.settings.music && !m.isPlaying) m.resume();
}
export function stopMusic(scene: Phaser.Scene) {
  const m = scene.registry.get('music') as Phaser.Sound.BaseSound | undefined;
  if (m) { m.stop(); m.destroy(); scene.registry.remove('music'); }
}
