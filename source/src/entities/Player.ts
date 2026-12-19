import Phaser from 'phaser';

export interface InputState { left: boolean; right: boolean; up: boolean;
  down: boolean; shoot: boolean; jump: boolean; aimLock?: boolean;
  proneDown?: boolean }

const RUN_SPEED = 302;           // ~4.6px/frame ở 60fps
const ACCEL_GROUND = 2600, ACCEL_AIR = 1700;
const JUMP_VEL = -830;           // trọng lực 2400 -> cao ~143px, bay ~0.69s

export class Player extends Phaser.Physics.Arcade.Sprite {
  face = 1; prone = false; weapon = ''; weaponLv = 1; rapid = false;
  idx = 0; shootAt = 0; topDown = false; tdDir = { x: 0, y: -1 };
  externalGround = false; lastJumpVel = 0; chargeStart = 0; prevShoot = false;
  barrierUntil = 0; invulnUntil = 0; dead = false; hp = 1;
  checkpointX = 90; muzzleUntil = 0;
  /** điểm đất an toàn gần nhất (có mặt đỡ thật) để hồi sinh không rơi vực */
  safeX = 90; safeY = 470;
  arm: Phaser.GameObjects.Image;
  muzzle: Phaser.GameObjects.Image;
  jumpAt = 0; private coyoteUntil = 0; private jumpBufUntil = 0; private prevJump = false;
  private jumpCut = false; private wasGround = false; private prevVy = 0;
  onShoot: (p: Player, inp: InputState) => void = () => {};
  onLand: (x: number, y: number) => void = () => {};
  onJump: () => void = () => {};

  constructor(scene: Phaser.Scene, x: number, y: number, idx = 0, topDown = false) {
    super(scene, x, y, topDown ? (idx ? 'td_player2' : 'td_player') : (idx ? 'player2' : 'player'), topDown ? 6 : 0);
    this.idx = idx; this.topDown = topDown;
    scene.add.existing(this); scene.physics.add.existing(this);
    if (topDown) {
      this.setOrigin(.5, .5).setDepth(20);
      (this.body as Phaser.Physics.Arcade.Body).setSize(30, 30).setOffset(13, 13)
        .setAllowGravity(false);
      this.setMaxVelocity(300, 300);
    } else {
      this.setOrigin(.5, 1).setDepth(20);
      (this.body as Phaser.Physics.Arcade.Body).setSize(20, 48).setOffset(22, 24);
      this.setMaxVelocity(RUN_SPEED, 920);
    }
    if (!topDown) this.setScale(1.3);   // nhân vật to như video gốc
    this.arm = scene.add.image(x, y - 60, idx ? 'arm2' : 'arm').setOrigin(.1, .5)
      .setDepth(21).setScale(1.3).setVisible(!topDown);
    this.muzzle = scene.add.image(0, 0, 'muzzle').setOrigin(0, .5).setDepth(22).setVisible(false);
  }

  aim(inp: InputState): { x: number; y: number } {
    if (this.topDown) return { ...this.tdDir };
    if (this.prone) return { x: this.face, y: inp.up ? -1 : 0 };
    if (inp.up) return { x: inp.left ? -1 : inp.right ? 1 : 0, y: -1 };
    if (!this.body!.blocked.down && !this.body!.touching.down && inp.down)
      return { x: inp.left ? -1 : inp.right ? 1 : 0, y: 1 };
    return { x: this.face, y: 0 };
  }
  aimAngle(inp: InputState): number {
    const a = this.aim(inp);
    if (a.x === 0) return a.y < 0 ? -Math.PI / 2 : Math.PI / 2;
    return Math.atan2(a.y, a.x);
  }
  shoulder(): { x: number; y: number } {
    if (this.topDown) return { x: this.x, y: this.y };
    return this.prone ? { x: this.x + this.face * 20, y: this.y - 16 }
                      : { x: this.x + this.face * 9, y: this.y - 50 };
  }
  muzzlePos(inp: InputState): { x: number; y: number; ang: number } {
    const s = this.shoulder(), ang = this.aimAngle(inp);
    const d = this.topDown ? 34 : 64;
    return { x: s.x + Math.cos(ang) * d, y: s.y + Math.sin(ang) * d, ang };
  }

  setProne(v: boolean) {
    if (v === this.prone) return;
    this.prone = v;
    // giữ nguyên scale 1.3 ở mọi tư thế (tween đáp đất từng kéo scale về ~1
    // làm nhân vật nằm trông nhỏ/bẹp — lỗi người chơi chụp được)
    this.setScale(1.3);
    if (v) { this.setTexture(this.idx ? 'player2_prone' : 'player_prone'); (this.body as Phaser.Physics.Arcade.Body).setSize(46, 18).setOffset(17, 26); }
    else { this.setTexture(this.idx ? 'player2' : 'player', 0); (this.body as Phaser.Physics.Arcade.Body).setSize(20, 48).setOffset(22, 24); }
  }

  updatePlayer(time: number, inp: InputState, canDrop: () => boolean) {
    const body = this.body!;
    const onGround = body.blocked.down || body.touching.down || this.externalGround;
    if (onGround) this.coyoteUntil = time + 115;
    if (inp.jump && !this.prevJump) this.jumpBufUntil = time + 115;
    if (!this.wasGround && onGround && this.prevVy > 320) {
      this.onLand(this.x, this.y);
      this.scene.tweens.add({ targets: this, scaleY: 1.17, scaleX: 1.4, duration: 70,
        yoyo: true, ease: 'Quad.easeOut' });
    }
    this.wasGround = onGround; this.prevVy = body.velocity.y;

    // Nằm: ↓ một mình (phím) hoặc cần cảm ứng kéo chủ yếu xuống (proneDown).
    // ↓+trái/phải cân bằng = chạy ngắm chéo xuống, không nằm, không tụt sàn.
    const wantProne = onGround && Math.abs(body.velocity.y) < 90 &&
      (inp.proneDown || (inp.down && !inp.left && !inp.right));
    if (wantProne && !this.prone) this.setProne(true);
    else if (!wantProne && this.prone) this.setProne(false);

    if (inp.left) this.face = -1;
    if (inp.right) this.face = 1;
    this.setFlipX(this.face < 0);

    // tăng/giảm tốc mượt: hết "đơ", dừng không khựng cứng
    const target = this.prone ? 0 : (inp.right ? RUN_SPEED : 0) - (inp.left ? RUN_SPEED : 0);
    if (target !== 0) {
      this.setAccelerationX(Math.sign(target) * (onGround ? ACCEL_GROUND : ACCEL_AIR));
      this.setDragX(onGround ? 300 : 60);
    } else {
      this.setAccelerationX(0);
      this.setDragX(onGround ? 2100 : 260);
    }

    if (time < this.jumpBufUntil && wantProne && onGround && canDrop()) {
      // tụt sàn một chiều CHỈ khi ↓ (nằm) + NHẢY cùng lúc trên sàn một chiều
      this.jumpBufUntil = 0; this.setProne(false);
      this.y += 6; this.setVelocityY(60);
      this.emit('drop-through');
    } else if (time < this.jumpBufUntil && time < this.coyoteUntil) {
      if (this.prone) this.setProne(false);   // đang nằm trên đất đặc + nhảy = đứng dậy nhảy
      this.jumpBufUntil = 0; this.coyoteUntil = 0; this.jumpCut = false;
      // Super Contra: ↑+nhảy = cao, ↓+hướng+nhảy = thấp ngắn, thường ở giữa
      const jv = inp.up ? JUMP_VEL * 1.22
        : inp.down && (inp.left || inp.right) ? JUMP_VEL * .62 : JUMP_VEL;
      this.lastJumpVel = jv; this.jumpAt = time;
      this.setVelocityY(jv); this.onJump();
      this.scene.tweens.add({ targets: this, scaleY: 1.39, scaleX: 1.22, duration: 80,
        yoyo: true, ease: 'Quad.easeOut' });
    }
    if (!inp.jump && this.prevJump && body.velocity.y < -280 && !this.jumpCut) {
      this.setVelocityY(body.velocity.y * .45); this.jumpCut = true;
    }
    this.prevJump = inp.jump;

    if (onGround && this.body!.blocked.down && this.y > 430)
      this.checkpointX = Math.max(this.checkpointX, this.x);

    // hoạt cảnh
    if (!this.prone) {
      if (!onGround) {   // lộn vòng: 4 khung co người vẽ sẵn xoay 0/90/180/270
        // (khung 11-14), KHÔNG xoay sprite tại runtime — xoay sprite làm thân
        // quay quanh điểm neo lệch, nhìn như gãy ngang (lỗi người chơi báo).
        this.anims.stop(); this.rotation = 0;
        const step = Math.floor(Math.max(0, time - this.jumpAt) / 95) % 4;
        this.setFrame(11 + (this.face > 0 ? step : (4 - step) % 4));
      } else if (this.rotation !== 0) this.rotation = 0;
      else if (Math.abs(body.velocity.x) > 24) {
        if (!this.anims.isPlaying || this.anims.currentAnim?.key !== (this.idx ? 'player2-run' : 'player-run'))
          this.play(this.idx ? 'player2-run' : 'player-run');
        this.anims.timeScale = Math.abs(body.velocity.x) / RUN_SPEED * 1.15;
      } else {
        this.anims.stop();
        const a = this.aim(inp);
        this.setFrame(a.y < 0 && a.x === 0 ? 1 : a.y !== 0 ? 2 : 0);
      }
    } else this.anims.stop();

    if (inp.shoot) this.onShoot(this, inp);

    // tay + súng xoay theo hướng ngắm
    const s = this.shoulder(), ang = this.aimAngle(inp);
    this.arm.setVisible(!this.topDown && !this.dead && onGround)
      .setPosition(s.x, s.y).setRotation(ang).setFlipY(this.face < 0);
    const showMuzzle = time < this.muzzleUntil;
    this.muzzle.setVisible(showMuzzle);
    if (showMuzzle) {
      const m = this.muzzlePos(inp);
      this.muzzle.setPosition(m.x, m.y).setRotation(ang).setFlipY(this.face < 0);
    }
    const blink = time < this.invulnUntil && time >= this.barrierUntil &&
      Math.floor(time / 90) % 2 === 0;
    this.setAlpha(blink ? .25 : 1);
    this.arm.setAlpha(this.alpha); this.muzzle.setAlpha(this.alpha);
  }

  updateTopDown(time: number, inp: InputState) {
    const dx = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
    const dy = (inp.down ? 1 : 0) - (inp.up ? 1 : 0);
    if ((dx || dy) && !inp.aimLock) this.tdDir = { x: dx, y: dy };
    const sp = 292, m = dx && dy ? sp * .7071 : sp;
    this.setVelocity(dx * m, dy * m);
    const dirs = [[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1],[1,-1]];
    const fi = dirs.findIndex(d => d[0] === this.tdDir.x && d[1] === this.tdDir.y);
    this.anims.stop(); this.setFrame(fi >= 0 ? fi : 6);
    this.setFlipX(false);
    if (inp.shoot) this.onShoot(this, inp);
    const showMuzzle = time < this.muzzleUntil;
    this.muzzle.setVisible(showMuzzle);
    if (showMuzzle) {
      const mm = this.muzzlePos(inp);
      this.muzzle.setPosition(mm.x, mm.y).setRotation(mm.ang);
    }
    const blink = time < this.invulnUntil && time >= this.barrierUntil &&
      Math.floor(time / 90) % 2 === 0;
    this.setAlpha(blink ? .25 : 1);
  }

  destroyAll() { this.arm.destroy(); this.muzzle.destroy(); this.destroy(); }
}
