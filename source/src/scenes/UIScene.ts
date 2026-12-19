import Phaser from 'phaser';
import { W, STAGES } from '../config/game';
import { save } from '../config/save';

export interface HudPlayer { score: number; lives: number; hp: number;
  weapon: string; weaponLv: number; rapid: boolean }
export interface HudData {
  players: HudPlayer[]; showHp: boolean; stage: number; hyper: number;
  bossHp: number; bossMax: number; msg: string;
}

export class UIScene extends Phaser.Scene {
  private scoreT!: Phaser.GameObjects.Text;
  private highT!: Phaser.GameObjects.Text;
  private stageT!: Phaser.GameObjects.Text;
  private livesT!: Phaser.GameObjects.Text;
  private p2T!: Phaser.GameObjects.Text;
  private hyperT!: Phaser.GameObjects.Text;
  private hpT!: Phaser.GameObjects.Text;
  private weaponT!: Phaser.GameObjects.Text;
  private msgT!: Phaser.GameObjects.Text;
  private bossGfx!: Phaser.GameObjects.Graphics;
  private bossT!: Phaser.GameObjects.Text;
  private bossLag = 1;
  private lifeIcons: Phaser.GameObjects.Image[] = [];

  constructor() { super('UI'); }

  create() {
    this.add.rectangle(0, 0, W, 38, 0x040e16, .62).setOrigin(0);
    const st = (size: number, color = '#ffffff') => ({
      fontFamily: '"Segoe UI",Arial,sans-serif', fontSize: size + 'px',
      color, fontStyle: 'bold' });
    this.scoreT = this.add.text(14, 19, '', st(17)).setOrigin(0, .5);
    this.highT = this.add.text(196, 19, '', st(15, '#ffd94d')).setOrigin(0, .5);
    this.stageT = this.add.text(W / 2, 19, '', st(16, '#bfe8ff')).setOrigin(.5);
    this.hpT = this.add.text(556, 19, '', st(18, '#ff5a7a')).setOrigin(0, .5);
    for (let i = 0; i < 5; i++)
      this.lifeIcons.push(this.add.image(648 + i * 22, 36, 'player', 0)
        .setOrigin(.5, 1).setScale(.44));
    this.livesT = this.add.text(758, 19, '', st(15)).setOrigin(0, .5);
    this.add.rectangle(W - 52, 19, 62, 28, 0xffffff, .14);
    this.weaponT = this.add.text(W - 52, 19, '', st(14, '#ffd94d')).setOrigin(.5);
    this.bossGfx = this.add.graphics();
    this.bossT = this.add.text(W / 2, 74, '', st(14, '#ffb3ba')).setOrigin(.5);
    this.p2T = this.add.text(W - 118, 19, '', st(15, '#e3b8ff')).setOrigin(1, .5);
    this.hyperT = this.add.text(14, 52, '', st(15, '#8cdcff')).setOrigin(0, .5)
      .setShadow(2, 2, 'rgba(0,0,0,.6)', 0, true, true);
    this.msgT = this.add.text(W / 2, 118, '', st(26, '#ffe27a')).setOrigin(.5)
      .setShadow(2, 2, 'rgba(0,0,0,.6)', 0, true, true);
    this.game.events.on('hud', this.onHud, this);
    this.events.once('shutdown', () => this.game.events.off('hud', this.onHud, this));
  }
  private onHud(d: HudData) {
    const p1 = d.players[0], p2 = d.players[1];
    const wlabel = (pl: HudPlayer) => pl.weapon
      ? pl.weapon + (pl.weaponLv > 1 ? '★' : '') + (pl.rapid ? 'R' : '')
      : pl.rapid ? 'R' : 'THƯỜNG';
    this.scoreT.setText('1P ' + String(p1.score).padStart(6, '0'));
    this.highT.setText('CAO ' + String(Math.max(save.high,
      ...d.players.map(v => v.score))).padStart(6, '0'));
    this.stageT.setText(STAGES[d.stage].name);
    this.hpT.setText(d.showHp ? '♥'.repeat(Math.max(0, p1.hp)) : '');
    this.lifeIcons.forEach((ic, i) => ic.setVisible(i < Math.min(p1.lives, 5)));
    this.livesT.setText('×' + p1.lives);
    this.weaponT.setText(wlabel(p1));
    this.p2T.setText(p2 ? '2P ' + String(p2.score).padStart(6, '0') +
      ' ×' + p2.lives + ' ' + wlabel(p2) : '');
    this.weaponT.setVisible(!p2);
    this.hyperT.setText('💣 HYPER ×' + d.hyper);
    this.msgT.setText(d.msg);
    const g = this.bossGfx; g.clear();
    if (d.bossMax > 0 && d.bossHp > 0) {
      const frac = Math.max(0, d.bossHp / d.bossMax);
      if (this.bossLag < frac) this.bossLag = frac;
      this.bossLag += (frac - this.bossLag) * .07;
      const bw = 520, bx = (W - bw) / 2;
      g.fillStyle(0x000000, .65); g.fillRect(bx - 2, 44, bw + 4, 17);
      g.fillStyle(0xffcf7a, 1); g.fillRect(bx, 46, bw * this.bossLag, 13);
      g.fillStyle(0xff3b4e, 1); g.fillRect(bx, 46, bw * frac, 13);
      g.fillStyle(0xff8a96, 1); g.fillRect(bx, 46, bw * frac, 5);
      g.fillStyle(0x000000, .4);
      for (let k = 1; k < 10; k++) g.fillRect(bx + bw * k / 10, 46, 2, 13);
      this.bossT.setText(STAGES[d.stage].boss + '  ' +
        Math.max(0, Math.ceil(d.bossHp)) + '/' + d.bossMax);
    } else { this.bossLag = 1; this.bossT.setText(''); }
  }
}
