import Phaser from 'phaser';

export interface InputState { left: boolean; right: boolean; up: boolean;
  down: boolean; shoot: boolean; jump: boolean }

const RUN_SPEED = 276;           // ~4.6px/frame ở 60fps
const ACCEL_GROUND = 2600, ACCEL_AIR = 1700;
const JUMP_VEL = -830;           // trọng lực 2400 -> cao ~143px, bay ~0.69s

export class Player extends Phaser.Physics.Arcade.Sprite {
  face = 1; prone = false; weapon = ''; rapid = false;
  barrierUntil = 0; invulnUntil = 0; dead = false; hp = 1;
  checkpointX = 90; muzzleUntil = 0;
  arm: Phaser.GameObjects.Image;
  muzzle: Phaser.GameObjects.Image;
  private coyoteUntil = 0; private jumpBufUntil = 0; private prevJump = false;
  private jumpCut = false; private wasGround = false; private prevVy = 0;
  onShoot: (p: Player, inp: InputState) => void = () => {};
  onLand: (x: number, y: number) => void = () => {};
  onJump: () => void = () => {};

  constructor(scene: Phaser.Scene, x: number, y: number) {
    super(scene, x, y, 'player', 0);
    scene.add.existing(this); scene.physics.add.existing(this);
    this.setOrigin(.5, 1).setDepth(20);
    (this.body as Phaser.Physics.Arcade.Body).setSize(20, 48).setOffset(22, 24);
    this.setMaxVelocity(RUN_SPEED, 920);
    this.arm = scene.add.image(x, y - 46, 'arm').setOrigin(.1, .5).setDepth(21);
    this.muzzle = scene.add.image(0, 0, 'muzzle').setOrigin(0, .5).setDepth(22).setVisible(false);
  }

  aim(inp: InputState): { x: number; y: number } {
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
    return this.prone ? { x: this.x + this.face * 15, y: this.y - 15 }
                      : { x: this.x + this.face * 7, y: this.y - 47 };
  }
  muzzlePos(inp: InputState): { x: number; y: number; ang: number } {
    const s = this.shoulder(), ang = this.aimAngle(inp);
    return { x: s.x + Math.cos(ang) * 58, y: s.y + Math.sin(ang) * 58, ang };
  }

  setProne(v: boolean) {
    if (v === this.prone) return;
    this.prone = v;
    if (v) { this.setTexture('player_prone'); (this.body as Phaser.Physics.Arcade.Body).setSize(46, 18).setOffset(17, 24); }
    else { this.setTexture('player', 0); (this.body as Phaser.Physics.Arcade.Body).setSize(20, 48).setOffset(22, 24); }
  }

  updatePlayer(time: number, inp: InputState, canDrop: () => boolean) {
    const body = this.body!;
    const onGround = body.blocked.down || body.touching.down;
    if (onGround) this.coyoteUntil = time + 115;
    if (inp.jump && !this.prevJump) this.jumpBufUntil = time + 115;
    if (!this.wasGround && onGround && this.prevVy > 320) {
      this.onLand(this.x, this.y);
      this.scene.tweens.add({ targets: this, scaleY: .9, scaleX: 1.08, duration: 70,
        yoyo: true, ease: 'Quad.easeOut' });
    }
    this.wasGround = onGround; this.prevVy = body.velocity.y;

    const wantProne = inp.down && onGround;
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

    if (time < this.jumpBufUntil && inp.down && onGround && canDrop()) {
      this.jumpBufUntil = 0; this.setProne(false);
      this.y += 6; this.setVelocityY(60);
      this.emit('drop-through');
    } else if (time < this.jumpBufUntil && time < this.coyoteUntil && !this.prone) {
      this.jumpBufUntil = 0; this.coyoteUntil = 0; this.jumpCut = false;
      this.setVelocityY(JUMP_VEL); this.onJump();
      this.scene.tweens.add({ targets: this, scaleY: 1.07, scaleX: .94, duration: 80,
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
      if (!onGround) { this.anims.stop(); this.setFrame(9); }
      else if (Math.abs(body.velocity.x) > 24) {
        if (!this.anims.isPlaying || this.anims.currentAnim?.key !== 'player-run')
          this.play('player-run');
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
    this.arm.setPosition(s.x, s.y).setRotation(ang).setFlipY(this.face < 0);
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

  destroyAll() { this.arm.destroy(); this.muzzle.destroy(); this.destroy(); }
}
