import Phaser from 'phaser';
import { ESTATS, Diff } from '../config/game';

export interface EnemyCtx {
  playerX: number; playerY: number; playerDead: boolean; diff: Diff; stage: number;
  fire: (e: Enemy, speed: number, ang: number, grav?: number) => void;
}

export class Enemy extends Phaser.Physics.Arcade.Sprite {
  type: string; hp: number; letter: string | null; topDown = false;
  /** fixed = điểm đặt sẵn trên map · boss = quân boss gọi · dynamic = tràn màn hình.
   *  Chỉ dynamic mới bị dọn khi ra xa khung hình; fixed/boss sống tới khi bị giết. */
  spawnSource: 'fixed' | 'boss' | 'dynamic' = 'dynamic';
  homeX = 0; homeY = 0;
  /** Địch cố định ở quá xa: ngủ tại điểm nhà (không đuổi xuyên map,
   *  không bị xóa); người chơi quay lại/hồi sinh gần thì thức dậy. */
  dormant = false;
  private fireAt = 0; private aiState = 0; aimAng = 0;
  private stopUntil = 0;
  private lastX = 0; private lastY = 0; private stuckSince = 0; private unstickAt = 0;
  lane = 0; stuckCount = 0; private detourUntil = 0; private detourDir = 1;
  private phaseUntil = 0; private phase = 0;
  private baseY = 0; private bornAt = 0;
  laser?: Phaser.GameObjects.Graphics; laserLen = 790; aimLocked=false;
  arm?: Phaser.GameObjects.Image; colliders: Phaser.Physics.Arcade.Collider[] = []; bornGraceUntil=0;

  constructor(scene: Phaser.Scene, type: string, x: number, y: number,
              hard: boolean, letter?: string, topDown = false) {
    const tdTex: Record<string, string> = { runner: 'td_runner',
      shooter: 'td_shooter', sniper: 'td_shooter', turret: 'td_turret',
      tank: 'td_tank', hopper: 'td_hopper', spitter: 'td_spitter',
      drone: 'drone', carrier: letter ? 'carrier_' + letter : 'carrier' };
    const tex = topDown ? (tdTex[type] ?? 'td_runner')
      : type === 'turret' ? 'turret' : type === 'drone' ? 'drone'
      : type === 'carrier' ? (letter ? 'carrier_' + letter : 'carrier') : type;
    super(scene, x, y, tex, topDown && ['runner','shooter','sniper'].includes(type) ? 2 : 0); // v5.9: texture đơn td_tank/turret... không có frame 2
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
      this.lane = ((Math.round(x * 7 + y * 13) % 5) - 2) * 30;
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
        this.baseY = y; this.y = y; b.setVelocityX(-138); break;
      case 'hopper': b.setSize(44, 52).setOffset(6, 4); break;
      case 'spitter': b.setSize(50, 70).setOffset(7, 6); break;
    }
    if (type === 'sniper') { b.setImmovable(true); b.setAllowGravity(false); }  // bắn tỉa giữ vị trí có chủ đích
    if (type === 'runner') this.play('runner-run');
    if (type === 'hopper') this.play('hopper-hop');
    if (type === 'spitter') this.play('spitter-pulse');
    this.bornAt = scene.time.now; this.lastX = x; this.lastY = y;
    this.lane = ((Math.round(x * 7 + y * 13) % 5) - 2) * 26;  // làn riêng, không dồn cục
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
      (1750 + Math.random() * 1050) * ctx.diff.enemyFire * mul * (1 - ctx.stage * .04);
  }

  updateEnemy(time: number, ctx: EnemyCtx) {
    if (this.topDown) return this.updateTopDown(time, ctx);
    const b = this.body as Phaser.Physics.Arcade.Body, d = ctx.diff;
    const dist = Math.abs(ctx.playerX - this.x);
    const dir = ctx.playerX > this.x ? 1 : -1;
    if (this.type !== 'carrier') this.setFlipX(dir < 0);
    if (this.type === 'shooter') { const moving = Math.abs(b.velocity.x) > 12 && b.blocked.down;
      if (moving && this.anims.currentAnim?.key !== 'shooter-run') this.play('shooter-run');
      else if (!moving) { this.anims.stop(); this.setFrame(0); } }
    if (this.type === 'runner' && time < this.stopUntil) { this.anims.stop(); this.setFrame(0); }
    else if (this.type === 'runner' && !this.anims.isPlaying) this.play('runner-run');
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
        const tx = ctx.playerX + this.lane;
        b.setVelocityX((tx > this.x ? 1 : -1) * 132 * d.enemySpeed);
        if (b.blocked.down && dist > 210 && dist < 540 && !ctx.playerDead &&
            time >= this.fireAt) {
          b.setVelocityX(0);
          this.stopUntil = time + 520;
          this.fireAt = time + (2300 + Math.random() * 1100) * d.enemyFire;
          ctx.fire(this, 260, this.aimed(ctx));
        } else if (b.blocked.down && (b.blocked.left || b.blocked.right) &&
            time >= this.unstickAt) {
          b.setVelocityY(-620); this.unstickAt = time + 900;  // nhảy qua gờ/tường chắn
        }
        break;
      }
      case 'shooter': case 'spitter': {
        // chu trình rõ ràng: TIẾN -> DỪNG BẮN -> ĐỔI LÀN/VỊ TRÍ -> TIẾN...
        // (bản cũ: vào tầm là stopUntil tự gia hạn mãi -> đứng chôn chân)
        if (time >= this.phaseUntil) {
          this.phase = (this.phase + 1) % 3;
          this.phaseUntil = time + (this.phase === 1 ? 1300 : 1700);
          if (this.phase === 2) this.lane = -this.lane || 42;
        }
        const tx2 = ctx.playerX + this.lane;
        const dir2 = tx2 > this.x ? 1 : -1;
        if (this.phase === 1 && dist < 430) b.setVelocityX(0);
        else if (dist > 330) b.setVelocityX(dir2 * (this.type === 'spitter' ? 52 : 98) * d.enemySpeed);
        else if (dist < 175) b.setVelocityX(-dir * 68 * d.enemySpeed);
        else b.setVelocityX(dir2 * 56 * d.enemySpeed);  // đổi làn, không đứng im
        if ((b.blocked.left || b.blocked.right) && (b.blocked.down || b.touching.down) &&
            time >= this.unstickAt) {
          b.setVelocity(dir2 * 150, -640); this.unstickAt = time + 900;
        }
      }
        if (dist < 600 && !ctx.playerDead && time >= this.fireAt) {
          this.schedule(ctx, .85);
          if (this.type === 'spitter') { const aa = this.aimed(ctx); ctx.fire(this, 295, aa - Math.sign(Math.cos(aa)) * .45, 620); }
          else ctx.fire(this, 315, this.aimed(ctx));
        }
        break;
      case 'turret':
        if (dist < 600 && !ctx.playerDead && time >= this.fireAt) {
          this.schedule(ctx, .8);
          const a = this.aimed(ctx); ctx.fire(this, 280, a);
          if (ctx.stage >= 2) { ctx.fire(this, 280, a + .16); ctx.fire(this, 280, a - .16); }
        }
        break;
      case 'sniper': {
        this.laser?.clear();
        if (this.aiState === 0) {
          if (dist < 790 && !ctx.playerDead && time >= this.fireAt) {
            this.aiState = 1; this.fireAt = time + 800;
          }
        } else {
          if (time < this.fireAt - 200) this.aimAng = this.aimed(ctx); // khóa góc 200ms cuối để né được
          const sx = this.x, sy = this.y - 48;
          this.laser?.lineStyle(2, 0xff3c3c, .35 + .4 * Math.abs(Math.sin(time * .012)));
          this.laser?.lineBetween(sx, sy, sx + Math.cos(this.aimAng) * this.laserLen,
            sy + Math.sin(this.aimAng) * this.laserLen);
          if (time >= this.fireAt) {
            if (!ctx.playerDead) ctx.fire(this, 450, this.aimAng);
            this.aiState = 0; this.fireAt = time + 2800 * d.enemyFire;
          }
        }
        break;
      }
      case 'drone': {
        const ny = this.baseY + Math.sin((time - this.bornAt) * .0042) * 54;
        const dy = ny - this.y; this.y = ny; b.position.y += dy; b.prev.y += dy;
        b.setVelocityX(Phaser.Math.Clamp(ctx.playerX - this.x, -1, 1) * 95 * d.enemySpeed);
        if (dist < 500 && !ctx.playerDead && time >= this.fireAt) {
          this.schedule(ctx); ctx.fire(this, 260, this.aimed(ctx));
        }
        break;
      }
      case 'hopper':
        if (b.blocked.down || b.touching.down) {
          const tx3 = ctx.playerX + this.lane;
          b.setVelocityX((tx3 > this.x ? 1 : -1) * 132 * d.enemySpeed);
          if ((b.blocked.left || b.blocked.right) && time >= this.unstickAt) {
            b.setVelocity((tx3 > this.x ? 1 : -1) * 170, -700);
            this.unstickAt = time + 800;
          } else if (Math.floor((time - this.bornAt) / 760) !==
              Math.floor((time - this.bornAt - 16) / 760)) b.setVelocityY(-620);
        }
        break;
      case 'carrier': {
        const ny = this.baseY + Math.sin((time - this.bornAt) * .0048) * 10;
        const dy = ny - this.y; this.y = ny; b.position.y += dy; b.prev.y += dy;
        b.setVelocityX(-138);
        break; }
    }
  }
  /** Chống đơ: địch định di chuyển mà 1,5s không nhúc nhích -> nhảy/né ngang.
   *  Turret/sniper/spitter đứng yên có chủ đích thì bỏ qua. */
  antiStuck(time: number, ctx: EnemyCtx) {
    const movers = ['runner', 'shooter', 'hopper', 'spitter'];
    const tdMovers = ['runner', 'shooter', 'hopper', 'tank', 'spitter'];
    if (!(this.topDown ? tdMovers : movers).includes(this.type)) return;
    if (time < this.stopUntil || ((this.type==='shooter'||this.type==='spitter') && this.phase===1)) { this.lastX = this.x; this.lastY = this.y;
      this.stuckSince = time; return; }
    const moved = Math.hypot(this.x - this.lastX, this.y - this.lastY);
    if (moved > 14) { this.lastX = this.x; this.lastY = this.y;
      this.stuckSince = time; return; }
    if (!this.stuckSince) this.stuckSince = time;
    if (time - this.stuckSince > 650 && time >= this.unstickAt) {
      this.stuckCount++;
      const b = this.body as Phaser.Physics.Arcade.Body;
      const dir = ctx.playerX > this.x ? 1 : -1;
      if (this.topDown) {
        // vòng qua chướng ngại: trượt dọc tường một đoạn dài, đổi phía mỗi lần kẹt
        this.detourDir = this.stuckCount % 2 ? 1 : -1;
        this.detourUntil = time + 900;
        b.setVelocity(this.detourDir * 170, (ctx.playerY > this.y ? 1 : -1) * 40);
      } else if (b.blocked.down || b.touching.down) {
        b.setVelocity(dir * 200, -760);   // nhảy cao qua gờ/tường đang chắn
      } else {
        this.x += dir * 22;               // kẹt trong khối: đẩy ra ngoài
        b.reset(this.x, this.y);
        b.setVelocity(dir * 160, -420);
      }
      this.unstickAt = time + 750; this.stuckSince = time;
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
    } else this.setRotation(ang - Math.PI / 2); // texture vẽ hướng xuống
    const chase = (sp: number) => {
      if (time < this.detourUntil) {
        b.setVelocity(this.detourDir * sp * 1.25, Math.sign(dy) * sp * .35); return;
      }
      // nhắm điểm lệch làn quanh người chơi + trượt dọc tường khi bị chặn
      const gx = dx + this.lane, gy = dy, gd = Math.hypot(gx, gy) || 1;
      let vx = gx / gd * sp, vy = gy / gd * sp;
      if ((b.blocked.left && vx < 0) || (b.blocked.right && vx > 0)) {
        vx = 0; vy = (this.lane >= 0 ? 1 : -1) * sp;
        if (Math.abs(dy) > 60) vy = Math.sign(dy) * sp;
      }
      if ((b.blocked.up && vy < 0) || (b.blocked.down && vy > 0)) {
        vy = 0; vx = (this.lane >= 0 ? 1 : -1) * sp;
        if (Math.abs(dx) > 60) vx = Math.sign(dx) * sp;
      }
      b.setVelocity(vx, vy);
    };
    switch (this.type) {
      case 'runner': case 'hopper': chase(105 * d.enemySpeed); break;
      case 'shooter': case 'sniper': case 'spitter':
        if (dist > 330) chase(92 * d.enemySpeed);
        else if (dist < 180) b.setVelocity(-Math.cos(ang) * 70 * d.enemySpeed, -Math.sin(ang) * 70 * d.enemySpeed);
        else b.setVelocity(this.lane >= 0 ? 46 : -46, 0);  // đổi làn, không chôn chân
        if (dist < 620 && !ctx.playerDead && time >= this.fireAt) {
          this.schedule(ctx); ctx.fire(this, 260, ang);
          if (this.type === 'spitter') ctx.fire(this, 260, ang + .25);
        }
        break;
      case 'turret':
        b.setVelocity(0, 0);
        if (dist < 640 && !ctx.playerDead && time >= this.fireAt) {
          this.schedule(ctx, .85);
          ctx.fire(this, 265, ang); ctx.fire(this, 265, ang + .15);
          ctx.fire(this, 265, ang - .15);
        }
        break;
      case 'tank':
        if (dist > 300) chase(58 * d.enemySpeed);
        else b.setVelocity(this.lane >= 0 ? 34 : -34, 0);
        if (dist < 700 && !ctx.playerDead && time >= this.fireAt) {
          this.schedule(ctx, 1.5); ctx.fire(this, 310, ang);
          this.scene.time.delayedCall(260, () => {
            if (this.active && !ctx.playerDead) ctx.fire(this, 310,
              Math.atan2((ctx.playerY-26)-(this.y-30), ctx.playerX-this.x)); });
        }
        break;
      default: chase(90 * d.enemySpeed);
    }
  }
  flashHit() {
    this.setTintFill(0xffffff);
    this.scene.time.delayedCall(70, () => { if (this.active) this.clearTint(); });
  }
  destroyAll() { for (const c of this.colliders) c.destroy(); this.colliders.length=0; this.laser?.destroy(); this.arm?.destroy(); this.destroy(); }
}
