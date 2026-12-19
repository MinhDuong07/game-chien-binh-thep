import Phaser from 'phaser';
import { save } from './save';

export function sfx(scene: Phaser.Scene, key: string, vol = .8) {
  if (save.settings.sound) scene.sound.play(key, { volume: vol });
}
export function startMusic(scene: Phaser.Scene, stage: number) {
  stopMusic(scene);
  if (!save.settings.music) return;
  const key = stage % 2 ? 'music2' : 'music';
  const m = scene.sound.add(key, { loop: true, volume: .5 });
  m.play();
  scene.registry.set('music', m);
}
export function stopMusic(scene: Phaser.Scene) {
  const m = scene.registry.get('music') as Phaser.Sound.BaseSound | undefined;
  if (m) { m.stop(); m.destroy(); scene.registry.remove('music'); }
}
