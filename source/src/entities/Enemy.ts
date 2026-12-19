import Phaser from 'phaser';
import { ESTATS, Diff } from '../config/game';

export interface EnemyCtx {
  playerX: number; playerY: number; playerDead: boolean; diff: Diff; stage: number;
  fire: (e: Enemy, speed: number, ang: number, grav?: number) => void;
}

export class Enemy extends Phaser.Physics.Arcade.Sprite {
  type: string; hp: number; letter: string | null; topDown = false;
  private fireAt = 0; private aiState = 0; private aimAng = 0;
  private stopUntil = 0;
  private lastX = 0; private lastY = 0; private stuckSince = 0; private unstickAt = 0;
  private baseY = 0; private bornAt = 0;
  laser?: Phaser.GameObjects.Graphics;
  arm?: Phaser.GameObjects.Image;

  constructor(scene: Phaser.Scene, type: string, x: number, y: number,
              hard: boolean, letter?: string, topDown = false) {
    const tdTex: Record<string, string> = { runner: 'td_runner',
      shooter: 'td_shooter', sniper: 'td_shooter', turret: 'td_turret',
      tank: 'td_tank', hopper: 'td_hopper', spitter: 'td_spitter',
      drone: 'drone', carrier: letter ? 'carrier_' + letter : 'carrier' };
    const tex = topDown ? (tdTex[type] ?? 'td_runner')
      : type === 'turret' ? 'turret' : type === 'drone' ? 'drone'
      : type === 'carrier' ? (letter ? 'carrier_' + letter : 'carrier') : type;
    super(scene, x, y, tex, topDown ? 2 : 0);
    this.type = type; this.letter = letter ?? null; this.topDown = topDown;
    this.hp = ESTATS[type].hp + (hard && ESTATS[type].hp > 1 ? 1 : 0);
    scene.add.existing(this); scene.physics.add.existing(this);
    if (topDown) {
      this.setOrigin(.5, .5).setDepth(18);
      const tb = this.body as Phaser.Physics.Arcade.Body;
      tb.setAllowGravity(false);
      if (type === 'tank') tb.setSize(72, 60).setOffset(12, 10);
      else if (type === 'turret') tb.setSize(48, 48).setOffset(8, 8);
      else tb.setSize(32, 32).setOffset(12, 12);
      if (type === 'turret') tb.setImmovable(true);
      this.bornAt = scene.time.now;
      this.fireAt = scene.time.now + 900 + Math.random() * 900;
      return;
    }
    this.setOrigin(.5, 1).setDepth(18);
    const b = this.body as Phaser.Physics.Arcade.Body;
    switch (type) {
      case 'runner': case 'shooter': case 'sniper':
        b.setSize(24, 64).setOffset(20, 8); break;
      case 'turret': b.setSize(48, 60).setOffset(12, 4); b.setAllowGravity(false); break;
      case 'drone': b.setSize(48, 40).setOffset(8, 8); b.setAllowGravity(false);
        this.baseY = Math.min(y - 140, 250); this.y = this.baseY; break;
      case 'carrier': b.setSize(72, 44).setOffset(6, 2); b.setAllowGravity(false);
        this.y = 118; b.setVelocityX(-138); break;
      case 'hopper': b.setSize(44, 52).setOffset(6, 4); break;
      case 'spitter': b.setSize(50, 70).setOffset(7, 6); break;
    }
    if (type === 'spitter' || type === 'sniper')
      b.setImmovable(true);   // shooter di chuyển tới tầm bắn rồi dừng bắn
    if (type === 'runner') this.play('runner-run');
    if (type === 'hopper') this.play('hopper-hop');
    if (type === 'spitter') this.play('spitter-pulse');
    this.bornAt = scene.time.now; this.lastX = x; this.lastY = y;
    this.fireAt = scene.time.now + 900 + Math.random() * 900;
    if (type === 'sniper') this.laser = scene.add.graphics().setDepth(17);
    if (['runner','shooter','sniper'].includes(type))
      this.arm = scene.add.image(x, y - 50, 'arm').setOrigin(.1, .5).setDepth(19);
  }

  private aimed(ctx: EnemyCtx) {
    const a = Math.atan2((ctx.playerY - 26) - (this.y - 30), ctx.playerX - this.x);
    // pháo/bắn tỉa bắn theo 16 hướng như Contra gốc
    if (this.type === 'turret' || this.type === 'sniper')
      return Math.round(a / (Math.PI / 8)) * (Math.PI / 8);
    return a;
  }
  private schedule(ctx: EnemyCtx, mul = 1) {
    this.fireAt = this.scene.time.now +
      (1500 + Math.random() * 950) * ctx.diff.enemyFire * mul;
  }

  updateEnemy(time: number, ctx: EnemyCtx) {
    if (this.topDown) return this.updateTopDown(time, ctx);
    const b = this.body as Phaser.Physics.Arcade.Body, d = ctx.diff;
    const dist = Math.abs(ctx.playerX - this.x);
    const dir = ctx.playerX > this.x ? 1 : -1;
    if (this.type !== 'carrier') this.setFlipX(dir < 0);
    if (this.arm) {
      const ang = this.type === 'sniper' && this.aiState === 1 ? this.aimAng
        : this.type === 'runner' && time >= this.stopUntil
          ? (dir > 0 ? .22 : Math.PI - .22)
        : this.aimed(ctx);
      this.arm.setPosition(this.x + dir * 7, this.y - 50)
        .setRotation(ang).setFlipY(dir < 0);
    }
    switch (this.type) {
      case 'runner': {
        // lính cầm súng: chạy tới gần thì dừng lại bắn, không chỉ lao vào người
        if (time < this.stopUntil) { b.setVelocityX(0); break; }
        b.setVelocityX(dir * 128 * d.enemySpeed);
        if (b.blocked.down && dist > 210 && dist < 540 && !ctx.playerDead &&
            time >= this.fireAt) {
          b.setVelocityX(0);
          this.stopUntil = time + 520;
          this.fireAt = time + (2300 + Math.random() * 1100) * d.enemyFire;
          ctx.fire(this, 330, this.aimed(ctx));
        } else if (b.blocked.down && (b.blocked.left || b.blocked.right) &&
            time >= this.unstickAt) {
          b.setVelocityY(-620); this.unstickAt = time + 900;  // nhảy qua gờ/tường chắn
        }
        break;
      }
      case 'shooter': case 'spitter':
        if (this.type === 'shooter') {
          // tiến tới tầm -> dừng bắn một lúc -> tiến/đổi vị trí tiếp,
          // không đứng chôn chân một chỗ mãi (người chơi báo địch đơ)
          if (time < this.stopUntil) b.setVelocityX(0);
          else if (dist > 330) b.setVelocityX(dir * 96 * d.enemySpeed);
          else if (dist < 190) b.setVelocityX(-dir * 62 * d.enemySpeed);
          else { b.setVelocityX(0); this.stopUntil = time + 1500; }
        }
        if (dist < 600 && !ctx.playerDead && time >= this.fireAt) {
          this.schedule(ctx, .85);
          if (this.type === 'spitter') ctx.fire(this, 320, this.aimed(ctx) - .45, 620);
          else ctx.fire(this, 335, this.aimed(ctx));
        }
        break;
      case 'turret':
        if (dist < 600 && !ctx.playerDead && time >= this.fireAt) {
          this.schedule(ctx, .8);
          const a = this.aimed(ctx); ctx.fire(this, 285, a);
          if (ctx.stage >= 2) { ctx.fire(this, 285, a + .16); ctx.fire(this, 285, a - .16); }
        }
        break;
      case 'sniper': {
        this.laser?.clear();
        if (this.aiState === 0) {
          if (dist < 790 && !ctx.playerDead && time >= this.fireAt) {
            this.aiState = 1; this.fireAt = time + 800;
          }
        } else {
          this.aimAng = this.aimed(ctx);
          const sx = this.x, sy = this.y - 48;
          this.laser?.lineStyle(2, 0xff3c3c, .35 + .4 * Math.abs(Math.sin(time * .012)));
          this.laser?.lineBetween(sx, sy, sx + Math.cos(this.aimAng) * 790,
            sy + Math.sin(this.aimAng) * 790);
          if (time >= this.fireAt) {
            ctx.fire(this, 520, this.aimAng);
            this.aiState = 0; this.fireAt = time + 2800 * d.enemyFire;
          }
        }
        break;
      }
      case 'drone':
        b.setVelocityX(Phaser.Math.Clamp(ctx.playerX - this.x, -1, 1) * 64 * d.enemySpeed);
        this.y = this.baseY + Math.sin((time - this.bornAt) * .0042) * 54;  // mắt đỏ bay vòng cung
        b.reset(this.x, this.y);
        if (dist < 500 && !ctx.playerDead && time >= this.fireAt) {
          this.schedule(ctx); ctx.fire(this, 260, this.aimed(ctx));
        }
        break;
      case 'hopper':
        if (b.blocked.down) {
          b.setVelocityX(dir * 115 * d.enemySpeed);
          if (Math.floor((time - this.bornAt) / 900) !==
              Math.floor((time - this.bornAt - 16) / 900)) b.setVelocityY(-600);
        }
        break;
      case 'carrier':
        this.y = 118 + Math.sin((time - this.bornAt) * .0048) * 10;
        b.reset(this.x, this.y);
        break;
    }
  }
  /** Chống đơ: địch định di chuyển mà 1,5s không nhúc nhích -> nhảy/né ngang.
   *  Turret/sniper/spitter đứng yên có chủ đích thì bỏ qua. */
  antiStuck(time: number, ctx: EnemyCtx) {
    const movers = ['runner', 'shooter', 'hopper'];
    const tdMovers = ['runner', 'shooter', 'hopper', 'tank', 'spitter'];
    if (!(this.topDown ? tdMovers : movers).includes(this.type)) return;
    if (time < this.stopUntil) { this.lastX = this.x; this.lastY = this.y;
      this.stuckSince = time; return; }
    const moved = Math.hypot(this.x - this.lastX, this.y - this.lastY);
    if (moved > 14) { this.lastX = this.x; this.lastY = this.y;
      this.stuckSince = time; return; }
    if (!this.stuckSince) this.stuckSince = time;
    if (time - this.stuckSince > 1500 && time >= this.unstickAt) {
      const b = this.body as Phaser.Physics.Arcade.Body;
      const dir = ctx.playerX > this.x ? 1 : -1;
      if (this.topDown) {
        // trượt ngang vòng qua chướng ngại top-down
        const side = (this.x + this.y) % 2 < 1 ? 1 : -1;
        b.setVelocity(side * 150, (ctx.playerY > this.y ? 1 : -1) * 60);
        this.x += side * 10;
      } else if (b.blocked.down || b.touching.down) {
        b.setVelocity(dir * 150, -640);   // nhảy lên gờ đang chắn
      } else {
        this.x += dir * 16;               // kẹt trong khối: đẩy ra ngoài
        b.reset(this.x, this.y);
      }
      this.unstickAt = time + 1100; this.stuckSince = time;
      this.lastX = this.x; this.lastY = this.y;
    }
  }
  private updateTopDown(time: number, ctx: EnemyCtx) {
    const b = this.body as Phaser.Physics.Arcade.Body, d = ctx.diff;
    const dx = ctx.playerX - this.x, dy = ctx.playerY - this.y;
    const dist = Math.hypot(dx, dy) || 1;
    const ang = Math.atan2(dy, dx);
    const dirs = [[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1],[1,-1]];
    if (['runner','shooter','sniper'].includes(this.type)) {
      const qx = Math.abs(dx) > 24 ? Math.sign(dx) : 0;
      const qy = Math.abs(dy) > 24 ? Math.sign(dy) : 0;
      const fi = dirs.findIndex(v => v[0] === qx && v[1] === qy);
      if (fi >= 0) this.setFrame(fi);
    } else this.setRotation(ang + Math.PI / 2);
    const chase = (sp: number) => b.setVelocity(dx / dist * sp, dy / dist * sp);
    switch (this.type) {
      case 'runner': case 'hopper': chase(118 * d.enemySpeed); break;
      case 'shooter': case 'sniper': case 'spitter':
        if (dist > 330) chase(86 * d.enemySpeed); else b.setVelocity(0, 0);
        if (dist < 620 && !ctx.playerDead && time >= this.fireAt) {
          this.schedule(ctx); ctx.fire(this, 300, ang);
          if (this.type === 'spitter') ctx.fire(this, 300, ang + .25);
        }
        break;
      case 'turret':
        b.setVelocity(0, 0);
        if (dist < 640 && !ctx.playerDead && time >= this.fireAt) {
          this.schedule(ctx, .85);
          ctx.fire(this, 305, ang); ctx.fire(this, 305, ang + .15);
          ctx.fire(this, 305, ang - .15);
        }
        break;
      case 'tank':
        if (dist > 300) chase(52 * d.enemySpeed); else b.setVelocity(0, 0);
        if (dist < 700 && !ctx.playerDead && time >= this.fireAt) {
          this.schedule(ctx, 1.5); ctx.fire(this, 360, ang);
          this.scene.time.delayedCall(260, () => {
            if (this.active) ctx.fire(this, 360, ang); });
        }
        break;
      default: chase(90 * d.enemySpeed);
    }
  }
  flashHit() {
    this.setTintFill(0xffffff);
    this.scene.time.delayedCall(70, () => { if (this.active) this.clearTint(); });
  }
  destroyAll() { this.laser?.destroy(); this.arm?.destroy(); this.destroy(); }
}
