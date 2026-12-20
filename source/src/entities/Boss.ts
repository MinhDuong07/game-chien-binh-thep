import Phaser from 'phaser';
import { BOSSES, GY } from '../config/game';

export interface BossCtx {
  playerX: number; playerY: number; playerDead: boolean; arenaX: number;
  shoot: (x: number, y: number, ang: number, speed: number, grav?: number) => void;
  spawnMinion: (type: string, x: number, y: number) => void;
  minions: number;
}

export class Boss extends Phaser.Physics.Arcade.Sprite {
  hp: number; max: number; shield = false; dead = false;
  core: Phaser.GameObjects.Image;
  beam: { low: boolean; t: number } | null = null;
  warnings: { x: number; t: number }[] = [];
  private t = 0; private prevT = 0;
  private stage: number; private pattern = 0; topDown = false;
  private baseX = 0; private baseY = 0;
  beamGfx: Phaser.GameObjects.Graphics; private coreBaseScale = 1; private coreTween?: Phaser.Tweens.Tween;

  constructor(scene: Phaser.Scene, stage: number, arenaX: number, diffIdx: number,
              topDown = false) {
    const cfg = BOSSES[stage];
    super(scene, topDown ? 480 : arenaX + 800, topDown ? 300 : GY, cfg.tex);
    this.stage = stage; this.pattern = cfg.pattern; this.topDown = topDown;
    this.baseX = this.x; this.baseY = this.y;
    this.hp = this.max = Math.round(cfg.hp *
      (diffIdx === 0 ? .75 : diffIdx === 2 ? 1.25 : 1));
    scene.add.existing(this); scene.physics.add.existing(this);
    this.setTint(cfg.tint).setScale(cfg.scale);
    if (topDown) {
      this.setOrigin(.5, .5).setDepth(16);
      (this.body as Phaser.Physics.Arcade.Body).setSize(cfg.w - 16, cfg.h - 16)
        .setOffset(8, 8).setAllowGravity(false).setImmovable(true);
      this.core = scene.add.image(this.x, this.y, 'core').setDepth(17).setDisplaySize(76, 76);
    } else if (stage === 0) {   // trực thăng bay lơ lửng, lõi giữa thân
      this.y = GY - 210; this.baseY = this.y;
      this.setOrigin(.5, .5).setDepth(16);
      (this.body as Phaser.Physics.Arcade.Body).setSize(cfg.w - 16, cfg.h - 16)
        .setOffset(8, 8).setAllowGravity(false).setImmovable(true);
      this.core = scene.add.image(this.x - 60, this.y + 10, 'core').setDepth(17).setDisplaySize(72, 72);
    } else {
      this.setOrigin(.5, 1).setDepth(16);
      (this.body as Phaser.Physics.Arcade.Body).setSize(cfg.w - 12, cfg.h - 8)
        .setOffset(6, 8).setAllowGravity(false).setImmovable(true);
      this.core = scene.add.image(this.x - cfg.w / 2 + 26, GY - 86, 'core').setDepth(17).setDisplaySize(84, 84);
    }
    const cs = this.core.scaleX; this.coreBaseScale = cs;
    this.coreTween = scene.tweens.add({ targets: this.core, scaleX: cs * .92, scaleY: cs * .92, duration: 420,
      yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    this.beamGfx = scene.add.graphics().setDepth(15);
  }
  coreRect() {
    const w=this.core.displayWidth, h=this.core.displayHeight; return new Phaser.Geom.Rectangle(this.core.x-w/2,this.core.y-h/2,w,h);
  }
  flashHit(crit: boolean) {
    this.setTintFill(crit ? 0xffe27a : 0xffffff);
    this.scene.time.delayedCall(60, () => { if (this.active && !this.dead) this.clearTint(); });
    if (crit) this.scene.tweens.add({ targets: this.core,
      scaleX: this.coreBaseScale * 1.25, scaleY: this.coreBaseScale * 1.25, duration: 70, yoyo: true });
  }
  updateBoss(delta: number, ctx: BossCtx) {
    if (this.dead) return;
    this.prevT = this.t;
    this.t += delta / 16.667;
    // Mốc chu kỳ theo kiểu "vừa bước qua": máy lag khung hình dài nhảy
    // qua đúng frame mốc (cyc===170) thì boss không bao giờ gọi quân.
    const crossed = (mark: number) => {
      const a = Math.floor(this.prevT) % 360, b = Math.floor(this.t) % 360;
      return a <= b ? (mark > a && mark <= b) : (mark > a || mark <= b);
    };
    if (this.stage === 0 && !this.topDown) {   // trực thăng lượn sóng
      this.y = this.baseY + Math.sin(this.t * .045) * 46;
      this.x = this.baseX + Math.sin(this.t * .021) * 70;
      this.core.setPosition(this.x - 60, this.y + 10);
      this.body!.reset(this.x, this.y);
    }
    // state machine: lõi mở -> bắn theo mẫu -> lõi đóng ngắn (telegraph rõ)
    const cyc0 = Math.floor(this.t) % 360;
    this.shield = cyc0 >= 262;
    this.core.setAlpha(this.shield ? .3 : 1);
    if (this.topDown) {
      this.x = this.baseX + Math.sin(this.t * .016) * 190;
      this.core.setPosition(this.x, this.y);
      this.body!.reset(this.x, this.y);
    }
    const cyc = Math.floor(this.t) % 360;
    // Mọi boss đều tiếp tục gọi quân (kể cả sau khi người chơi chết/hồi
    // sinh, như Super Contra): mỗi chu kỳ ~6s thêm 1 lính nếu chưa đủ 3.
    if (crossed(320) && ctx.minions < 3)
      ctx.spawnMinion('runner', this.topDown ? this.x + (this.x < 480 ? 170 : -170) : Math.max(ctx.arenaX + 80, this.x - 300),
        this.topDown ? this.y + 190 : GY);
    const cx = this.core.x, cy = this.core.y;
    const angToP = Math.atan2((ctx.playerY - 26) - cy, ctx.playerX - cx);
    const fire = (ang: number, sp: number, grav = 0) =>
      ctx.shoot(cx, cy, ang, sp, grav);
    switch (this.pattern) {
      case 0:
        if ([0,110,220,330].some(m=>crossed(m)) && !ctx.playerDead)
          for (let i = 0; i < 3; i++)
            this.scene.time.delayedCall(i * 170, () => {
              if (this.active && !this.dead) fire(angToP, 285); });
        if (crossed(200) && ctx.minions < 3) {
          ctx.spawnMinion('runner', this.x - 130, this.topDown ? this.y + 180 : GY);
          ctx.spawnMinion('runner', Math.max(ctx.arenaX + 80, this.x - 260), this.topDown ? this.y + 180 : GY);
        }
        break;
      case 1:
        /* shield do chu kỳ lõi chung ở trên */
        if ([0,130,260].some(m=>crossed(m)) && !ctx.playerDead) fire(this.topDown ? angToP : angToP - Math.sign(Math.cos(angToP)) * .5, 370, this.topDown ? 0 : 540);
        if (crossed(200) && !ctx.playerDead) for (let i = -1; i <= 1; i++) fire(angToP + i * .2, 330);
        if (crossed(170) && ctx.minions < 3) ctx.spawnMinion(this.topDown ? 'tank' : 'drone', this.x - 220, this.topDown ? this.y + 200 : 300);
        break;
      case 2:
        if ([0,120,240].some(m=>crossed(m)))
          this.warnings.push({ x: Phaser.Math.Clamp(
            ctx.playerX + (Math.random() * 160 - 80), ctx.arenaX + 50, ctx.arenaX + 850), t: 0 });
        if (crossed(240) && !ctx.playerDead)
          for (let i = -2; i <= 2; i++) fire(angToP + i * .18, 275);
        break;
      case 3:
        if (crossed(60)) this.beam = { low: Math.random() < .5, t: 0 };
        if ([90,240].some(m=>crossed(m)) && !ctx.playerDead)
          for (let i = -1; i <= 1; i++) fire(angToP + i * .22, 310);
        break;
      case 4:
        if ([0,46,92,138,184,230,276,322].some(m=>crossed(m))) {
          const base = this.t * .045;
          for (let i = 0; i < 6; i++) fire(base + i * Math.PI / 3, 195);
        }
        if ([75,225].some(m=>crossed(m)) && !ctx.playerDead) fire(angToP, 335);
        if (crossed(260) && ctx.minions < 3) ctx.spawnMinion('hopper', Math.max(ctx.arenaX + 80, this.x - 280), this.topDown ? this.y + 180 : GY);
        break;
    }
    // đá rơi
    for (const wn of this.warnings) {
      wn.t += delta / 16.667;
      if (wn.t >= 52 && wn.t < 54) ctx.shoot(wn.x, -12, Math.PI / 2, 130, 1150);
    }
    this.warnings = this.warnings.filter(w => w.t < 56);
    if (this.beam) { this.beam.t += delta / 16.667; if (this.beam.t >= 115) this.beam = null; }
    this.drawHazards(ctx);
  }
  private drawHazards(ctx: BossCtx) {
    const g = this.beamGfx; g.clear();
    for (const wn of this.warnings) {
      g.fillStyle(0xff3c3c, .45 + .4 * Math.abs(Math.sin(this.t * .3)));
      g.fillTriangle(wn.x - 15, GY, wn.x + 15, GY, wn.x, GY - 26);
    }
    if (this.beam) {
      const by = this.beam.low ? GY - 34 : GY - 120;
      if (this.beam.t <= 55) {
        g.fillStyle(0x6ef3ff, .16 + .1 * Math.sin(this.t * .4));
        g.fillRect(ctx.arenaX, by, this.x - ctx.arenaX, 30);
      } else {
        g.fillStyle(0x6ef3ff, .35); g.fillRect(ctx.arenaX, by, this.x - ctx.arenaX, 30);
        g.fillStyle(0xeaffff, .95); g.fillRect(ctx.arenaX, by + 11, this.x - ctx.arenaX, 8);
      }
    }
  }
  beamRect(arenaX: number) {
    if (!this.beam || this.beam.t <= 55 || this.beam.t >= 105) return null;
    const by = this.beam.low ? GY - 34 : GY - 120;
    return new Phaser.Geom.Rectangle(arenaX, by, this.x - arenaX, 30);
  }
  destroyAll() { this.coreTween?.stop(); this.core.destroy(); this.beamGfx.destroy(); this.destroy(); }
}
