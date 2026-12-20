import Phaser from 'phaser';
import { W, STAGES } from '../config/game';
import { save } from '../config/save';
import { qual } from '../config/quality';
import { net } from '../config/net';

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
  private lifeIcons2: Phaser.GameObjects.Image[] = [];
  private fpsT!: Phaser.GameObjects.Text;
  private txtCache = new Map<string, string>();
  private bossFrac = -1; private livesCache = '';

  constructor() { super('UI'); }

  create() {
    this.lifeIcons = []; this.lifeIcons2 = []; this.bossLag = 1;
    this.txtCache.clear(); this.bossFrac = -1; this.livesCache = '';
    const st = (size: number, color = '#ffffff') => ({
      fontFamily: '"Segoe UI",Arial,sans-serif', fontSize: size + 'px',
      color, fontStyle: 'bold' });
    this.scoreT = this.add.text(14, 54, '', st(14, '#bfe8ff')).setOrigin(0, .5).setShadow(2,2,'rgba(0,0,0,.7)',0,true,true);
    this.highT = this.add.text(-999, -999, '', st(15)).setOrigin(0, .5);
    this.stageT = this.add.text(-999, -999, '', st(16)).setOrigin(.5);
    this.hpT = this.add.text(14, 78, '', st(15, '#ff5a7a')).setOrigin(0, .5).setShadow(2,2,'rgba(0,0,0,.7)',0,true,true);
    for (let i = 0; i < 10; i++) {
      this.lifeIcons.push(this.add.image(26 + i * 30, 26, 'medal'));
      this.lifeIcons2.push(this.add.image(W - 26 - i * 30, 26, 'medal2'));
    }
    this.livesT = this.add.text(-999, -999, '', st(15)).setOrigin(0, .5);
    
    this.weaponT = this.add.text(-999, -999, '', st(14)).setOrigin(.5);
    this.bossGfx = this.add.graphics();
    this.bossT = this.add.text(W / 2, 86, '', st(13, '#ffb3ba')).setOrigin(.5);
    this.p2T = this.add.text(W - 14, 54, '', st(14, '#ffc4b8')).setOrigin(1, .5).setShadow(2,2,'rgba(0,0,0,.7)',0,true,true);
    this.hyperT = this.add.text(250, 54, '', st(14, '#8cdcff')).setOrigin(0, .5)
      .setShadow(2, 2, 'rgba(0,0,0,.6)', 0, true, true);
    this.msgT = this.add.text(W / 2, 118, '', st(26, '#ffe27a')).setOrigin(.5)
      .setShadow(2, 2, 'rgba(0,0,0,.6)', 0, true, true);
    this.fpsT = this.add.text(14, 100, '', st(13, '#8cdc96')).setOrigin(0, .5)
      .setShadow(1, 1, 'rgba(0,0,0,.7)', 0, true, true);
    this.game.events.on('hud', this.onHud, this);
    this.events.once('shutdown', () => this.game.events.off('hud', this.onHud, this));
  }
  /** chỉ setText khi nội dung đổi — setText mỗi frame là nguyên nhân lag
   *  lớn trên điện thoại (vẽ lại texture chữ 60 lần/giây) */
  private setCached(key: string, t: Phaser.GameObjects.Text, v: string) {
    if (this.txtCache.get(key) !== v) { this.txtCache.set(key, v); t.setText(v); }
  }
  private onHud(d: HudData) {
    const p1 = d.players[0], p2 = d.players[1];
    const wlabel = (pl: HudPlayer) => pl.weapon
      ? pl.weapon + (pl.weaponLv > 1 ? '★' : '') + (pl.rapid ? 'R' : '')
      : pl.rapid ? 'R' : 'THƯỜNG';
    this.setCached('s1', this.scoreT,
      '1P ' + String(p1.score).padStart(6, '0') +
      (wlabel(p1) !== 'THƯỜNG' ? ' · ' + wlabel(p1) : '') +
      ' · AREA ' + (d.stage + 1));
    this.setCached('hp', this.hpT, d.showHp ? '♥'.repeat(Math.max(0, p1.hp)) : '');
    const livesKey = p1.lives + '/' + (p2 ? p2.lives : -1);
    if (livesKey !== this.livesCache) {
      this.livesCache = livesKey;
      this.lifeIcons.forEach((ic, i) => ic.setVisible(i < Math.min(p1.lives, 10)));
      this.lifeIcons2.forEach((ic, i) =>
        ic.setVisible(!!p2 && i < Math.min(p2.lives, 10)));
    }
    this.setCached('s2', this.p2T,
      p2 ? '2P ' + String(p2.score).padStart(6, '0') +
        (wlabel(p2) !== 'THƯỜNG' ? ' · ' + wlabel(p2) : '') : '');
    this.setCached('hyper', this.hyperT, d.hyper > 0 ? '💣×' + d.hyper : '');
    this.setCached('msg', this.msgT, d.msg);
    this.setCached('fps', this.fpsT,
      save.settings.showFps ? qual.fps + ' FPS' + (qual.low ? ' · THẤP' : '') +
        (net.role ? ' · ' + (net.rtt ? net.rtt + 'ms' : '…ms') + ' · ' +
          (net.transport === 'p2p' ? 'P2P' : 'MQTT') : '') : '');
    const frac = d.bossMax > 0 && d.bossHp > 0
      ? Math.max(0, d.bossHp / d.bossMax) : -1;
    if (frac >= 0) {
      if (this.bossLag < frac) this.bossLag = frac;
      this.bossLag += (frac - this.bossLag) * .07;
      if (Math.abs(frac - this.bossFrac) > .001 ||
          Math.abs(this.bossLag - frac) > .004) {
        this.bossFrac = frac;
        const g = this.bossGfx; g.clear();
        const bw = 520, bx = (W - bw) / 2;
        g.fillStyle(0x000000, .65); g.fillRect(bx - 2, 58, bw + 4, 15);
        g.fillStyle(0xffcf7a, 1); g.fillRect(bx, 64, bw * this.bossLag, 13);
        g.fillStyle(0xff3b4e, 1); g.fillRect(bx, 64, bw * frac, 13);
        g.fillStyle(0xff8a96, 1); g.fillRect(bx, 64, bw * frac, 5);
        g.fillStyle(0x000000, .4);
        for (let k = 1; k < 10; k++) g.fillRect(bx + bw * k / 10, 64, 2, 13);
        this.setCached('boss', this.bossT, STAGES[d.stage].boss + '  ' +
          Math.max(0, Math.ceil(d.bossHp)) + '/' + d.bossMax);
      }
    } else if (this.bossFrac !== -1) {
      this.bossFrac = -1; this.bossLag = 1;
      this.bossGfx.clear(); this.setCached('boss', this.bossT, '');
    }
  }
}
