import Phaser from 'phaser';

const A = 'assets/';
export class BootScene extends Phaser.Scene {
  constructor() { super('Boot'); }
  preload() {
    const bar = this.add.rectangle(480, 300, 0, 16, 0xffd94d).setOrigin(0, .5);
    this.add.rectangle(480, 300, 420, 22).setStrokeStyle(2, 0x8fd0f0);
    const label = this.add.text(480, 258, 'ĐANG TẢI CHIẾN BINH THÉP…',
      { fontSize: '22px', color: '#bfe8ff', fontStyle: 'bold' }).setOrigin(.5);
    this.load.on('progress', (v: number) => { bar.width = 412 * v; bar.x = 480 - 206; });
    this.load.on('complete', () => label.destroy());
    this.load.on('loaderror', (f: any) => label.setText('LỖI TẢI: ' + f.key + ' — kiểm tra mạng rồi mở lại'));

    for (const n of ['player', 'player2', 'runner', 'shooter', 'sniper'])
      this.load.spritesheet(n, A + n + '.png', { frameWidth: 64, frameHeight: 72 });
    for (const n of ['player_prone', 'player2_prone', 'arm2', 'medal', 'medal2'])
      this.load.image(n, A + n + '.png');
    this.load.spritesheet('hopper', A + 'hopper.png', { frameWidth: 56, frameHeight: 56 });
    this.load.spritesheet('spitter', A + 'spitter.png', { frameWidth: 64, frameHeight: 76 });
    this.load.spritesheet('explosion', A + 'explosion.png', { frameWidth: 64, frameHeight: 64 });
    for (const n of ['arm', 'muzzle', 'turret', 'drone', 'carrier', 'core', 'bullet',
      'bullet_s', 'laser', 'fireball', 'ebullet', 'rock', 'dot', 'sensor', 'pickup', 'bridge', 'water',
      'td_turret', 'td_tank', 'td_hopper', 'td_spitter', 'td_floor1', 'td_floor4',
      'td_wall1', 'td_wall4', 'td_crate',
      'boss_heli', 'flame', 'spike'])
      this.load.image(n, A + n + '.png');
    for (const n of ['td_player', 'td_player2', 'td_runner', 'td_shooter'])
      this.load.spritesheet(n, A + n + '.png', { frameWidth: 56, frameHeight: 56 });
    for (let i = 0; i < 8; i++) {
      this.load.image('boss_s' + (i + 1), A + 'boss_s' + (i + 1) + '.png');
      this.load.image('ground' + i, A + 'ground' + i + '.png');
      this.load.image('plat' + i, A + 'plat' + i + '.png');
      this.load.image('block' + i, A + 'block' + i + '.png');
      this.load.image('bg' + i + '_far', A + 'bg' + i + '_far.jpg');
      this.load.image('bg' + i + '_mid', A + 'bg' + i + '_mid.png');
    }
    for (const L of ['R', 'M', 'S', 'L', 'F', 'B', 'H']) {
      this.load.image('pickup_' + L, A + 'pickup_' + L + '.png');
      this.load.image('carrier_' + L, A + 'carrier_' + L + '.png');
    }
    for (const n of ['shoot', 'shoot_m', 'shoot_s', 'shoot_l', 'shoot_f', 'eshoot',
      'hit', 'boom', 'boom_big', 'jump', 'pickup', 'extra', 'death', 'alarm', 'hurt',
      'music', 'music2'])
      this.load.audio(n, A + n + '.wav');
  }
  create() {
    const mk = (key: string, tex: string, frames: number[], rate: number, repeat = -1) => {
      if (!this.anims.exists(key)) this.anims.create({
        key, frames: frames.map(f => ({ key: tex, frame: f })), frameRate: rate, repeat });
    };
    mk('player-run', 'player', [3, 4, 5, 6, 7, 8], 13);
    mk('player2-run', 'player2', [3, 4, 5, 6, 7, 8], 13);
    mk('runner-run', 'runner', [3, 4, 5, 6, 7, 8], 11);
    mk('shooter-run', 'shooter', [3, 4, 5, 6, 7, 8], 11);
    mk('hopper-hop', 'hopper', [0, 1], 6);
    mk('spitter-pulse', 'spitter', [0, 1], 5);
    mk('explode', 'explosion', [0, 1, 2, 3, 4, 5], 18, 0);
    this.scene.start('Menu');
  }
}
