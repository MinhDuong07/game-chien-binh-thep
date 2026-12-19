import Phaser from 'phaser';
import { W, H, GY, STAGES, DIFFS, WEAPONS, ESTATS, buildStage, BuiltStage } from '../config/game';
import { save, persist } from '../config/save';
import { touch, toast } from '../config/touch';
import { sfx, startMusic, stopMusic } from '../config/audio';
import { Player, InputState } from '../entities/Player';
import { Enemy } from '../entities/Enemy';
import { Boss } from '../entities/Boss';

interface RunState { score: number; lives: number; continues: number;
  nextExtra: number; weapon: string; rapid: boolean }
type GState = 'intro' | 'play' | 'pause' | 'gameover' | 'victory';
interface Item { label: string; act: () => void }

export class GameScene extends Phaser.Scene {
  stage = 0;
  private built!: BuiltStage;
  private run!: RunState;
  private state: GState = 'intro';
  player!: Player;
  private enemies: Enemy[] = [];
  boss: Boss | null = null;
  private bossSpawned = false;
  private bullets!: Phaser.Physics.Arcade.Group;
  private ebullets!: Phaser.Physics.Arcade.Group;
  private pickups!: Phaser.Physics.Arcade.Group;
  private sensors: { img: Phaser.Physics.Arcade.Image; hp: number; letter: string;
    label: Phaser.GameObjects.Text }[] = [];
  private solids: Phaser.GameObjects.GameObject[] = [];
  private oneways: Phaser.GameObjects.TileSprite[] = [];
  private blocks: Phaser.GameObjects.Image[] = [];
  private waterSprites: Phaser.GameObjects.TileSprite[] = [];
  private far!: Phaser.GameObjects.TileSprite;
  private mid!: Phaser.GameObjects.TileSprite;
  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private overlay!: Phaser.GameObjects.Container;
  private menuSel = 0;
  private introAt = 0; private clearAt = 0; private msg = ''; private msgUntil = 0;
  private shootAt = 0; private dropUntil = 0;
  private barrierGfx!: Phaser.GameObjects.Graphics;
  private burstFx!: Phaser.GameObjects.Particles.ParticleEmitter;
  debugFire = false; debugMove = 0; debugJump = false;

  constructor() { super('Game'); }

  create(data: { stage: number }) {
    this.stage = data.stage ?? 0;
    this.run = this.registry.get('run') as RunState;
    this.built = buildStage(this.stage);
    this.state = 'intro'; this.boss = null; this.bossSpawned = false;
    this.enemies = []; this.sensors = []; this.solids = []; this.oneways = [];
    this.blocks = []; this.waterSprites = []; this.clearAt = 0; this.msg = ''; this.shootAt = 0;
    document.body.classList.add('playing');

    this.far = this.add.tileSprite(0, 0, W, H, 'bg' + this.stage + '_far')
      .setOrigin(0).setScrollFactor(0).setDepth(-3);
    this.mid = this.add.tileSprite(0, 0, W, H, 'bg' + this.stage + '_mid')
      .setOrigin(0).setScrollFactor(0).setDepth(-2);
    // vực sâu dưới hố
    const pit = this.add.graphics().setScrollFactor(0).setDepth(-1);
    pit.fillGradientStyle(0x1a120b, 0x1a120b, 0x000000, 0x000000, 1);
    pit.fillRect(0, GY, W, H - GY);

    // nước dưới cầu/hồ: mặt nước ở 505, rơi xuống là chết như vực
    for (const wz of this.built.waters) {
      const ws = this.add.tileSprite(wz.x, 505, wz.w, 36, 'water')
        .setOrigin(0).setDepth(1);
      this.waterSprites.push(ws);
    }
    for (const p of this.built.platforms) {
      if (p.kind === 'bridge') {
        const ts = this.add.tileSprite(p.x, p.y, p.w, 24, 'bridge')
          .setOrigin(0).setDepth(1);
        this.physics.add.existing(ts, true);
        (ts.body as Phaser.Physics.Arcade.StaticBody).setSize(p.w, 18).setOffset(0, 0);
        this.solids.push(ts);
      } else if (p.kind === 'ledge' || p.kind === 'wall') {
        // gờ đất / tường bunker: thân đặc dùng texture nền của màn
        const ts = this.add.tileSprite(p.x, p.y, p.w, p.h, 'ground' + this.stage)
          .setOrigin(0).setDepth(0);
        this.physics.add.existing(ts, true); this.solids.push(ts);
      } else if (p.ground) {
        const ts = this.add.tileSprite(p.x, p.y, p.w, p.h, 'ground' + this.stage)
          .setOrigin(0).setDepth(0);
        this.physics.add.existing(ts, true); this.solids.push(ts);
      } else if (p.block) {
        // thùng chắn thấp phá được (3 máu), đứng bắn qua được
        const img = this.add.image(p.x, p.y, 'block' + this.stage)
          .setOrigin(0).setDisplaySize(p.w, p.h).setDepth(1);
        img.setData('hp', p.hp ?? 3);
        this.physics.add.existing(img, true);
        this.solids.push(img); this.blocks.push(img);
      } else {
        const ts = this.add.tileSprite(p.x, p.y, p.w, 24, 'plat' + this.stage)
          .setOrigin(0).setDepth(1);
        this.physics.add.existing(ts, true);
        (ts.body as Phaser.Physics.Arcade.StaticBody).setSize(p.w, 14).setOffset(0, 0);
        this.oneways.push(ts);
      }
    }
    // tường cuối + tường trái đấu trường (kích hoạt khi boss ra)
    const endWall = this.add.rectangle(this.built.len + 30, H / 2, 60, H, 0x000000, 0);
    this.physics.add.existing(endWall, true); this.solids.push(endWall);

    this.player = new Player(this, 90, GY);
    this.player.weapon = this.run.weapon; this.player.rapid = this.run.rapid;
    this.player.hp = DIFFS[save.difficulty].hp;
    this.player.onShoot = (p, inp) => this.tryShoot(p, inp);
    this.player.onLand = (x, y) => this.dust(x, y);
    this.player.onJump = () => sfx(this, 'jump', .5);
    this.player.on('drop-through', () => { this.dropUntil = this.time.now + 240; });

    this.bullets = this.physics.add.group({ maxSize: 90 });
    this.ebullets = this.physics.add.group({ maxSize: 130 });
    this.pickups = this.physics.add.group({ maxSize: 12 });

    for (const s of this.built.sensors) {
      const img = this.physics.add.staticImage(s.x, s.y + 14, 'sensor').setDepth(6);
      img.refreshBody();
      const label = this.add.text(s.x, s.y - 34, s.letter, {
        fontFamily: 'Arial', fontSize: '17px', color: '#ffd94d', fontStyle: 'bold' })
        .setOrigin(.5).setDepth(7).setShadow(2, 2, 'rgba(0,0,0,.6)', 0, true, true);
      this.sensors.push({ img, hp: 3, letter: s.letter, label });
    }

    this.physics.add.collider(this.player, this.solids);
    this.physics.add.collider(this.player, this.oneways, undefined,
      (_p, plat) => this.onewayCheck(this.player, plat as Phaser.GameObjects.TileSprite));
    this.physics.add.collider(this.pickups, this.solids);
    this.physics.add.collider(this.pickups, this.oneways, undefined,
      (pk, plat) => this.onewayCheck(pk as Phaser.Physics.Arcade.Sprite,
        plat as Phaser.GameObjects.TileSprite));
    this.physics.add.overlap(this.bullets, this.blocks, (a: any, b: any) => this.bulletBlock(this.asBullet(a, b), (a === this.asBullet(a, b) ? b : a)));
    this.physics.add.overlap(this.ebullets, this.solids, (a: any, b: any) => {
      const bl = [a, b].find(o => o.texture &&
        (o.texture.key === 'ebullet' || o.texture.key === 'rock'));
      bl?.destroy();
    });
    this.physics.add.overlap(this.bullets, this.sensors.map(s => s.img),
      (a: any, b: any) => { const bl = this.asBullet(a, b);
        this.bulletSensor(bl, bl === a ? b : a); });
    this.physics.add.overlap(this.player, this.pickups,
      (a: any, b: any) => this.collectPickup(
        (a === this.player ? b : a) as Phaser.Physics.Arcade.Sprite));

    const cam = this.cameras.main;
    cam.setBounds(0, 0, this.built.len, H);
    cam.startFollow(this.player, true, .09, .09, -60, 30);
    cam.setDeadzone(190, 130);
    this.physics.world.setBounds(0, -400, this.built.len + 60, H + 900);

    this.barrierGfx = this.add.graphics().setDepth(23);
    this.burstFx = this.add.particles(0, 0, 'dot', {
      speed: { min: 40, max: 260 }, lifespan: { min: 220, max: 620 },
      scale: { start: 1.5, end: 0 }, emitting: false }).setDepth(30);
    this.ambient();

    const kb = this.input.keyboard!;
    this.keys = kb.addKeys('LEFT,RIGHT,UP,DOWN,A,D,W,S,J,Z,K,X,SPACE') as
      Record<string, Phaser.Input.Keyboard.Key>;
    kb.on('keydown', (e: KeyboardEvent) => this.onKey(e.code));
    this.input.on('pointerdown', () => {
      if (this.state === 'intro' && this.time.now - this.introAt > 300) this.beginPlay();
    });
    const onPauseBtn = () => this.togglePause();
    window.addEventListener('cbt-pause', onPauseBtn);
    const onVis = () => { if (document.hidden && this.state === 'play') this.pauseGame(); };
    document.addEventListener('visibilitychange', onVis);
    this.events.once('shutdown', () => {
      window.removeEventListener('cbt-pause', onPauseBtn);
      document.removeEventListener('visibilitychange', onVis);
      this.scene.stop('UI');
    });

    this.overlay = this.add.container(0, 0).setScrollFactor(0).setDepth(60);
    this.scene.launch('UI');
    startMusic(this, this.stage);
    this.introAt = this.time.now;
    this.showIntro();
    this.emitHud();
  }

  private ambient() {
    const conf: Record<number, object> = {
      0: { tint: 0x8cdc96, speedY: { min: 24, max: 60 }, speedX: { min: -50, max: -20 } },
      2: { tint: 0xc8f0ff, speedY: { min: 180, max: 300 }, speedX: { min: -70, max: -30 } },
      3: { tint: 0xffffff, speedY: { min: 60, max: 130 }, speedX: { min: -46, max: -16 } },
      4: { tint: 0x7dff9a, speedY: { min: -34, max: -12 }, speedX: { min: -22, max: 22 } },
    };
    const c = conf[this.stage];
    if (!c) return;
    this.add.particles(0, -12, 'dot', {
      x: { min: 0, max: W }, lifespan: 5200, quantity: 1, frequency: 130,
      scale: { min: .5, max: 1.1 }, alpha: { start: .8, end: .15 }, ...c,
    }).setScrollFactor(0).setDepth(26);
  }

  private onewayCheck(obj: Phaser.Physics.Arcade.Sprite,
                      plat: Phaser.GameObjects.TileSprite) {
    if (obj === this.player && this.time.now < this.dropUntil) return false;
    const b = obj.body!;
    return b.velocity.y >= -10 && obj.y <= plat.y + 20;
  }

  private readInput(): InputState {
    const k = this.keys;
    const inp: InputState = {
      left: k.LEFT.isDown || k.A.isDown || touch.x < 0 || this.debugMove < 0,
      right: k.RIGHT.isDown || k.D.isDown || touch.x > 0 || this.debugMove > 0,
      up: k.UP.isDown || k.W.isDown || touch.y < 0,
      down: k.DOWN.isDown || k.S.isDown || touch.y > 0,
      shoot: k.J.isDown || k.Z.isDown || touch.shoot || this.debugFire,
      jump: k.K.isDown || k.X.isDown || k.SPACE.isDown || touch.jump || this.debugJump,
    };
    const pad = this.input.gamepad?.getPad(0);
    if (pad) {
      const ax = pad.axes[0]?.getValue() ?? 0, ay = pad.axes[1]?.getValue() ?? 0;
      if (ax < -.4 || pad.left) inp.left = true;
      if (ax > .4 || pad.right) inp.right = true;
      if (ay < -.4 || pad.up) inp.up = true;
      if (ay > .4 || pad.down) inp.down = true;
      if (pad.buttons[2]?.pressed || pad.buttons[7]?.pressed) inp.shoot = true;
      if (pad.buttons[0]?.pressed || pad.buttons[1]?.pressed) inp.jump = true;
    }
    return inp;
  }

  // ---------------------------------------------------------- bắn
  private tryShoot(p: Player, inp: InputState) {
    if (this.state !== 'play' || p.dead || this.time.now < this.shootAt) return;
    const w = WEAPONS[p.weapon];
    this.shootAt = this.time.now + w.cd * (p.rapid ? .55 : 1);
    const m = p.muzzlePos(inp);
    p.muzzleUntil = this.time.now + 55;
    const mk = (ang: number) => {
      const tex = p.weapon === 'L' ? 'laser' : p.weapon === 'F' ? 'fireball'
        : p.weapon === 'S' ? 'bullet_s' : 'bullet';
      const b = this.bullets.get(m.x, m.y, tex) as Phaser.Physics.Arcade.Sprite;
      if (!b) return;
      b.enableBody(true, m.x, m.y, true, true);
      b.setDepth(24).setRotation(ang);
      (b.body as Phaser.Physics.Arcade.Body).setAllowGravity(false);
      b.setData({ dmg: w.dmg, kind: p.weapon || 'N', pierce: p.weapon === 'L',
        vx: Math.cos(ang) * w.speed, vy: Math.sin(ang) * w.speed,
        bx: m.x, by: m.y, born: this.time.now, hitIds: new Set<number>(), bossHit: false });
      b.setVelocity(Math.cos(ang) * w.speed, Math.sin(ang) * w.speed);
      b.body!.setSize(p.weapon === 'F' ? 22 : 12, p.weapon === 'F' ? 22 : 10);
    };
    if (p.weapon === 'S') for (let i = -2; i <= 2; i++) mk(m.ang + i * .16);
    else mk(m.ang);
    sfx(this, w.sfx, .55);
  }
  private asBullet(a: any, b?: any) {
    const isB = (o: any) => o && o.getData && o.getData('dmg') !== undefined;
    return (isB(a) ? a : b) as Phaser.Physics.Arcade.Sprite;
  }
  private killBullet(b: Phaser.GameObjects.GameObject) {
    const s = b as Phaser.Physics.Arcade.Sprite;
    if (!s.getData('pierce')) { s.setActive(false).setVisible(false); s.body!.stop(); s.disableBody(true, true); }
  }
  private enemyFire(x: number, y: number, speed: number, ang: number, grav = 0, rock = false) {
    const b = this.ebullets.get(x, y, rock ? 'rock' : 'ebullet') as Phaser.Physics.Arcade.Sprite;
    if (!b) return;
    b.enableBody(true, x, y, true, true);
    b.setDepth(24);
    (b.body as Phaser.Physics.Arcade.Body).setAllowGravity(grav > 0);
    b.setGravityY(grav);
    b.setVelocity(Math.cos(ang) * speed, Math.sin(ang) * speed);
    b.body!.setCircle(rock ? 11 : 6);
    sfx(this, 'eshoot', .3);
  }

  // ---------------------------------------------------------- điểm / thông báo
  private addScore(n: number, x?: number, y?: number) {
    this.run.score += n;
    if (x !== undefined) this.floater(x, y!, '+' + n, '#ffe27a', 15);
    if (this.run.score >= this.run.nextExtra) {
      this.run.lives++; this.run.nextExtra += 30000;
      sfx(this, 'extra'); this.showMsg('THÊM 1 MẠNG!');
    }
    if (this.run.score > save.high) save.high = this.run.score;
  }
  private showMsg(s: string) { this.msg = s; this.msgUntil = this.time.now + 2500; }
  private floater(x: number, y: number, s: string, color: string, size: number) {
    const t = this.add.text(x, y, s, { fontFamily: 'Arial', fontSize: size + 'px',
      color, fontStyle: 'bold' }).setOrigin(.5).setDepth(40)
      .setShadow(2, 2, 'rgba(0,0,0,.6)', 0, true, true);
    this.tweens.add({ targets: t, y: y - 44, alpha: 0, duration: 750,
      onComplete: () => t.destroy() });
  }
  private burst(x: number, y: number, tint: number, n = 14) {
    this.burstFx.setParticleTint(tint); this.burstFx.explode(n, x, y);
  }
  private dust(x: number, y: number) {
    this.burstFx.setParticleTint(0xe6dcbe); this.burstFx.explode(7, x, y - 3);
  }
  private explodeAt(x: number, y: number, big = false) {
    const e = this.add.sprite(x, y, 'explosion', 0).setDepth(32)
      .setScale(big ? 2.1 : 1.15);
    e.play('explode'); e.once('animationcomplete', () => e.destroy());
    this.burst(x, y, 0xff9a3d, big ? 30 : 15);
  }

  // ---------------------------------------------------------- sinh địch / vật phẩm
  private spawnEnemy(type: string, x: number, y: number, letter?: string) {
    const e = new Enemy(this, type, x, y, save.difficulty === 2, letter);
    this.enemies.push(e);
    this.physics.add.collider(e, this.solids);
    this.physics.add.collider(e, this.oneways, undefined,
      () => this.onewayCheck(e, this.oneways[0]) || e.body!.velocity.y >= -10);
    this.physics.add.overlap(this.bullets, e, (a: any, b: any) => this.bulletEnemy(this.asBullet(a, b), e));
    this.physics.add.overlap(this.player, e, () => {
      if (type !== 'carrier' && !this.player.dead) this.hurtPlayer(e.x);
    });
    return e;
  }
  private dropPickup(x: number, y: number, letter: string) {
    const pk = this.pickups.get(x, y, 'pickup') as Phaser.Physics.Arcade.Sprite;
    if (!pk) return;
    pk.enableBody(true, x, y, true, true);
    pk.setDepth(14); pk.setVelocity(0, -40); pk.setData('letter', letter);
    pk.setData('born', this.time.now);
    const label = this.add.text(x, y, letter, { fontFamily: 'Arial', fontSize: '15px',
      color: '#ffffff', fontStyle: 'bold' }).setOrigin(.5).setDepth(15);
    pk.setData('label', label);
  }
  private collectPickup(pk: Phaser.Physics.Arcade.Sprite) {
    if (!pk.active || this.player.dead) return;
    const letter = pk.getData('letter') as string;
    (pk.getData('label') as Phaser.GameObjects.Text)?.destroy();
    pk.disableBody(true, true);
    this.addScore(500, pk.x, pk.y - 14); sfx(this, 'pickup');
    const p = this.player;
    if (letter === 'R') { p.rapid = true; this.showMsg('R · BẮN NHANH HƠN!'); }
    else if (letter === 'B') {
      p.barrierUntil = this.time.now + 8000; this.showMsg('B · KHIÊN BẤT TỬ 8 GIÂY!');
    } else { p.weapon = letter; this.showMsg(letter + ' · ' + WEAPONS[letter].name.toUpperCase() + '!'); }
    this.burst(pk.x, pk.y, 0xffd94d, 16);
  }
  private bulletBlock(bObj: Phaser.GameObjects.GameObject,
                      imgObj: Phaser.GameObjects.GameObject) {
    const b = bObj as Phaser.Physics.Arcade.Sprite;
    const img = imgObj as Phaser.GameObjects.Image;
    if (!b.active || !img.active) return;
    const hp = (img.getData('hp') as number) - (b.getData('dmg') as number);
    img.setData('hp', hp);
    sfx(this, 'hit', .45); this.burst(b.x, b.y, 0xc9a06a, 7);
    this.killBullet(b);
    if (hp <= 0) {   // thùng vỡ tung, mở đường đạn
      this.explodeAt(img.x + 26, img.y + 15);
      this.burst(img.x + 26, img.y + 15, 0x966f45, 22);
      sfx(this, 'boom', .55);
      img.destroy();
      this.blocks = this.blocks.filter(v => v !== img);
      this.solids = this.solids.filter(v => v !== img);
    } else img.setTint(0xccaa88);
  }
  private bulletSensor(bObj: Phaser.GameObjects.GameObject,
                       imgObj: Phaser.GameObjects.GameObject) {
    const s = this.sensors.find(v => v.img === imgObj);
    const b = bObj as Phaser.Physics.Arcade.Sprite;
    if (!s || !b.active) return;
    s.hp -= b.getData('dmg') as number;
    sfx(this, 'hit', .5); this.burst(b.x, b.y, 0xffd94d, 6);
    this.killBullet(b);
    if (s.hp <= 0) {
      this.addScore(500, s.img.x, s.img.y - 40);
      this.explodeAt(s.img.x, s.img.y);
      this.dropPickup(s.img.x, s.img.y - 10, s.letter);
      s.label.destroy(); s.img.destroy();
      this.sensors = this.sensors.filter(v => v !== s);
    }
  }
  private bulletEnemy(bObj: Phaser.GameObjects.GameObject, e: Enemy) {
    const b = bObj as Phaser.Physics.Arcade.Sprite;
    if (!b.active || !e.active) return;
    const hitIds = b.getData('hitIds') as Set<number>;
    if (hitIds.has(e as unknown as number)) return;
    hitIds.add(e as unknown as number);
    e.hp -= b.getData('dmg') as number;
    e.flashHit(); sfx(this, 'hit', .45);
    this.burst(b.x, b.y, 0xfff2cc, 5);
    this.killBullet(b);
    if (e.hp <= 0) this.killEnemy(e);
  }
  private killEnemy(e: Enemy) {
    this.addScore(ESTATS[e.type].score, e.x, e.y - 56);
    this.explodeAt(e.x, e.y - 26);
    sfx(this, 'boom', .7);
    if (e.type === 'carrier' && e.letter) this.dropPickup(e.x, e.y - 16, e.letter);
    e.destroyAll();
    this.enemies = this.enemies.filter(v => v !== e);
  }

  // ---------------------------------------------------------- boss
  private spawnBoss() {
    this.bossSpawned = true;
    this.boss = new Boss(this, this.stage, this.built.arenaX, save.difficulty);
    const cam = this.cameras.main;
    cam.stopFollow();
    this.tweens.add({ targets: cam, scrollX: this.built.arenaX, duration: 650,
      ease: 'Sine.easeInOut' });
    cam.setBounds(this.built.arenaX, 0, 960, H);
    const wall = this.add.rectangle(this.built.arenaX - 12, H / 2, 24, H, 0, 0);
    this.physics.add.existing(wall, true);
    this.physics.add.collider(this.player, wall);
    this.physics.add.overlap(this.bullets, this.boss, (a: any, b: any) => this.bulletBoss(this.asBullet(a, b)));
    this.physics.add.overlap(this.player, this.boss, () => {
      if (!this.player.dead) this.hurtPlayer(this.boss!.x);
    });
    sfx(this, 'alarm'); this.showMsg('⚠ CẢNH BÁO ⚠');
    cam.shake(280, .006);
  }
  private bulletBoss(bObj: Phaser.GameObjects.GameObject) {
    const b = bObj as Phaser.Physics.Arcade.Sprite, boss = this.boss;
    if (!boss || boss.dead || !b.active || b.getData('bossHit')) return;
    b.setData('bossHit', true);
    const dmg0 = b.getData('dmg') as number;
    const crit = boss.coreRect().contains(b.x, b.y) && !boss.shield;
    const dmg = crit ? dmg0 * 3 : dmg0;   // thân mất máu, điểm yếu chí mạng x3
    boss.hp -= dmg; boss.flashHit(crit);
    sfx(this, 'hit', crit ? .8 : .5);
    this.burst(b.x, b.y, crit ? 0xffe27a : 0xffd9a0, crit ? 14 : 7);
    this.floater(b.x, b.y - 18, crit ? 'CHÍ MẠNG -' + dmg : '-' + dmg,
      crit ? '#ffe27a' : '#ffd9a0', crit ? 20 : 15);
    this.killBullet(b);
    if (boss.hp <= 0) this.killBoss();
  }
  private killBoss() {
    const boss = this.boss!; boss.dead = true;
    boss.clearTint(); boss.setTint(0x555555); boss.core.setVisible(false);
    this.addScore(5000, boss.x, boss.y - 300);
    this.cameras.main.shake(520, .012);
    for (let i = 0; i < 7; i++)
      this.time.delayedCall(i * 170, () => {
        this.explodeAt(boss.x + (Math.random() - .5) * 150,
          boss.y - 40 - Math.random() * 220, true);
        sfx(this, 'boom_big', .9);
      });
    this.ebullets.children.each(c => { c.destroy(); return true; });
    [...this.enemies].forEach(e => this.killEnemy(e));
    this.clearAt = this.time.now + 2800;
    save.unlocked = Math.max(save.unlocked, Math.min(5, this.stage + 2));
    persist();
  }
  private stageCleared() {
    this.run.weapon = this.player.weapon; this.run.rapid = this.player.rapid;
    if (this.stage >= 4) {
      this.state = 'victory'; this.menuSel = 0;
      stopMusic(this); persist(); this.showEnd(true);
    } else {
      this.scene.restart({ stage: this.stage + 1 });
    }
  }

  // ---------------------------------------------------------- người chơi bị thương
  private hurtPlayer(fromX: number) {
    const p = this.player, now = this.time.now;
    if (p.dead || now < p.invulnUntil || now < p.barrierUntil || this.clearAt) return;
    if (DIFFS[save.difficulty].hp > 1 && p.hp > 1) {
      p.hp--; p.invulnUntil = now + 1700;
      p.setVelocity(p.x < fromX ? -150 : 150, -360);
      sfx(this, 'hurt'); this.burst(p.x, p.y - 30, 0xff5a5a, 12);
      this.cameras.main.shake(120, .004);
      return;
    }
    this.killPlayer(false);
  }
  private killPlayer(fell: boolean) {
    const p = this.player;
    if (p.dead) return;
    p.dead = true; p.weapon = ''; p.rapid = false; p.barrierUntil = 0;
    this.explodeAt(p.x, p.y - 28);
    sfx(this, 'boom', .8); sfx(this, 'death');
    p.anims.stop(); p.setTexture('player', 10); p.arm.setVisible(false);
    p.muzzle.setVisible(false);
    if (fell) p.setVisible(false);
    p.setVelocity(p.face * -90, fell ? 0 : -330);
    this.time.delayedCall(1500, () => this.respawnOrGameOver());
  }
  private findSafeX(x: number) {
    if (this.bossSpawned) return this.built.arenaX + 80;
    const grounds = this.built.platforms.filter(p => p.ground || p.kind === 'ledge');
    for (const s of grounds) if (x >= s.x + 30 && x <= s.x + s.w - 50) return x;
    let best = 90;
    for (const s of grounds) if (s.x < x) best = Math.min(s.x + s.w - 70, x);
    return Math.max(60, best);
  }
  private respawnOrGameOver() {
    if (this.run.lives > 0) {
      this.run.lives--;
      const old = this.player;
      const sx = this.findSafeX(Math.max(old.checkpointX, this.cameras.main.scrollX + 80));
      const checkpoint = old.checkpointX;
      old.destroyAll();
      this.player = new Player(this, sx, GY - 190);
      this.player.hp = DIFFS[save.difficulty].hp;
      this.player.invulnUntil = this.time.now + 2900;
      this.player.checkpointX = checkpoint;
      this.player.onShoot = (p, inp) => this.tryShoot(p, inp);
      this.player.onLand = (x, y) => this.dust(x, y);
      this.player.onJump = () => sfx(this, 'jump', .5);
      this.player.on('drop-through', () => { this.dropUntil = this.time.now + 240; });
      this.physics.add.collider(this.player, this.solids);
      this.physics.add.collider(this.player, this.oneways, undefined,
        (_p, plat) => this.onewayCheck(this.player, plat as Phaser.GameObjects.TileSprite));
      this.physics.add.overlap(this.player, this.pickups,
        (_p: any, pk: any) => this.collectPickup(pk as Phaser.Physics.Arcade.Sprite));
      for (const e of this.enemies)
        this.physics.add.overlap(this.player, e, () => {
          if (e.type !== 'carrier' && !this.player.dead) this.hurtPlayer(e.x);
        });
      if (this.boss && !this.boss.dead)
        this.physics.add.overlap(this.player, this.boss, () => {
          if (!this.player.dead) this.hurtPlayer(this.boss!.x);
        });
      if (!this.bossSpawned)
        this.cameras.main.startFollow(this.player, true, .09, .09, -60, 30);
      this.ebullets.children.each(c => { c.destroy(); return true; });
    } else {
      this.state = 'gameover'; this.menuSel = 0;
      stopMusic(this); persist(); this.showEnd(false);
    }
  }

  // ---------------------------------------------------------- vòng lặp chính
  update(time: number, delta: number) {
    const cam = this.cameras.main;
    for (const ws of this.waterSprites) ws.tilePositionX += delta * .045;
    this.far.tilePositionX = cam.scrollX * .18;
    this.mid.tilePositionX = cam.scrollX * .45;
    if (this.state === 'intro') {
      if (time - this.introAt > 3600) this.beginPlay();
      this.emitHud(); return;
    }
    if (this.state !== 'play') { this.emitHud(); return; }
    const inp = this.readInput();
    const p = this.player;
    if (!p.dead) {
      p.updatePlayer(time, inp, () => {
        // đang đứng trên bục one-way?
        return this.oneways.some(pl =>
          Math.abs(p.y - pl.y) < 6 && p.x > pl.x - 6 && p.x < pl.x + pl.w + 6);
      });
      p.x = Phaser.Math.Clamp(p.x, this.bossSpawned ? this.built.arenaX + 14 : 14,
        this.built.len - 24);
      if (p.y > H + 90) this.killPlayer(true);
      // rơi xuống nước dưới cầu/hồ
      if (!p.dead && p.y > 522 && this.built.waters.some(wz => p.x > wz.x && p.x < wz.x + wz.w)) {
        this.burst(p.x, 508, 0x7fd0f2, 26);
        this.killPlayer(true);
      }
      cam.followOffset.x = -p.face * 72;   // camera nhìn trước hướng mặt
      if (Math.abs(p.body!.velocity.x) > 230 && p.body!.blocked.down &&
          Math.floor(time / 110) !== Math.floor((time - delta) / 110))
        this.dust(p.x - p.face * 12, p.y);
    }
    // sinh địch theo vị trí
    const diff = DIFFS[save.difficulty];
    const alive = this.enemies.filter(e => e.active && e.type !== 'carrier').length;
    for (const s of this.built.spawns) {
      if (s.done) continue;
      if (s.x < cam.scrollX - 280) { s.done = true; continue; }
      if (s.x < cam.scrollX + W + 90 && alive < diff.maxAlive) {
        s.done = true; this.spawnEnemy(s.type, s.x, s.y);
      }
    }
    for (const c of this.built.carriers)
      if (!c.done && p.x > c.x - 620) {
        c.done = true;
        this.spawnEnemy('carrier', cam.scrollX + W + 60, 130, c.letter);
      }
    // lính/sinh vật tràn ra từng đợt ở khu vực cố định (kiểu Contra)
    for (const t of this.built.trickles) {
      if (t.spawned >= t.max || p.x < t.triggerX || this.bossSpawned) continue;
      if (time >= t.nextAt && alive < diff.maxAlive) {
        t.nextAt = time + t.everyMs; t.spawned++;
        this.spawnEnemy(t.type, Math.max(t.x, cam.scrollX + W + 40), t.y);
      }
    }
    if (!this.bossSpawned && p.x > this.built.arenaX + 110) this.spawnBoss();

    const ctx = { playerX: p.x, playerY: p.y, playerDead: p.dead, diff,
      stage: this.stage,
      fire: (e: Enemy, speed: number, ang: number, grav = 0) => {
        const dir = p.x > e.x ? 1 : -1;
        const gy = e.type === 'turret' ? e.y - 32 : e.type === 'drone' ? e.y - 22
          : e.type === 'spitter' ? e.y - 34 : e.y - 46;
        this.enemyFire(e.x + dir * 30, gy, speed, ang, grav);
      } };
    for (const e of [...this.enemies]) {
      if (!e.active) continue;
      e.updateEnemy(time, ctx);
      if (e.x < cam.scrollX - 460 || e.y > H + 180) {
        e.destroyAll(); this.enemies = this.enemies.filter(v => v !== e);
      }
    }
    if (this.boss && !this.boss.dead) {
      this.boss.updateBoss(delta, {
        playerX: p.x, playerY: p.y, playerDead: p.dead, arenaX: this.built.arenaX,
        minions: this.enemies.filter(e => e.active).length,
        shoot: (x, y, ang, speed, grav = 0) =>
          this.enemyFire(x, y, speed, ang, grav, grav > 900),
        spawnMinion: (type, x, y) => this.spawnEnemy(type, x, y),
      });
      const br = this.boss.beamRect(this.built.arenaX);
      if (br && !p.dead && Phaser.Geom.Intersects.RectangleToRectangle(br,
          new Phaser.Geom.Rectangle(p.x - 8, p.y - p.displayHeight + 6, 16, p.displayHeight - 8)))
        this.hurtPlayer(this.boss.x);
      if (this.boss.beam && this.boss.beam.t <= 55 && Math.floor(time / 400) !==
          Math.floor((time - delta) / 400))
        this.showMsg(this.boss.beam.low ? '⚠ NHẢY LÊN!' : '⚠ NẰM XUỐNG!');
    }
    // đạn người chơi (cầu lửa xoắn)
    this.bullets.children.each(c => {
      const b = c as Phaser.Physics.Arcade.Sprite;
      if (!b.active) return true;
      const age = time - (b.getData('born') as number);
      if (age > 1200 || b.x < cam.scrollX - 90 || b.x > cam.scrollX + W + 140) {
        b.disableBody(true, true); return true;
      }
      if (b.getData('kind') === 'F') {
        const vx = b.getData('vx') as number, vy = b.getData('vy') as number;
        const bx = (b.getData('bx') as number) + vx * delta / 1000;
        const by = (b.getData('by') as number) + vy * delta / 1000;
        b.setData({ bx, by });
        const sp = Math.hypot(vx, vy) || 1, ph = age * .03;
        b.body!.reset(bx + (-vy / sp) * Math.sin(ph) * 17,
                      by + (vx / sp) * Math.sin(ph) * 17);
        if (Math.floor(time / 50) !== Math.floor((time - delta) / 50))
          this.burst(b.x, b.y, 0xff8a3d, 1);
      }
      return true;
    });
    // đạn địch trúng người chơi
    if (!p.dead && !this.clearAt) {
      const hb = new Phaser.Geom.Rectangle(p.x - 6, p.y - (p.prone ? 16 : 44),
        12, p.prone ? 14 : 42);
      this.ebullets.children.each(c => {
        const b = c as Phaser.Physics.Arcade.Sprite;
        if (b.active && hb.contains(b.x, b.y)) { b.destroy(); this.hurtPlayer(b.x); }
        else if (b.active && (b.x < cam.scrollX - 100 || b.x > cam.scrollX + W + 150 ||
                 b.y > H + 60)) b.destroy();
        return true;
      });
    }
    // vật phẩm hết hạn / nhãn đi theo
    this.pickups.children.each(c => {
      const pk = c as Phaser.Physics.Arcade.Sprite;
      if (!pk.active) return true;
      const label = pk.getData('label') as Phaser.GameObjects.Text;
      label?.setPosition(pk.x, pk.y + Math.sin(time * .008) * 2);
      if (time - (pk.getData('born') as number) > 14000) {
        label?.destroy(); pk.disableBody(true, true);
      }
      return true;
    });
    // khiên
    this.barrierGfx.clear();
    if (time < p.barrierUntil && !p.dead) {
      this.barrierGfx.lineStyle(3, 0x6ef3ff, .65 + .3 * Math.sin(time * .02));
      this.barrierGfx.strokeEllipse(p.x, p.y - (p.prone ? 10 : 26),
        76, p.prone ? 52 : 92);
    }
    if (this.clearAt && time >= this.clearAt) { this.clearAt = 0; this.stageCleared(); }
    this.emitHud();
  }

  private emitHud() {
    this.game.events.emit('hud', {
      score: this.run.score, lives: this.run.lives, hp: this.player?.hp ?? 1,
      showHp: DIFFS[save.difficulty].hp > 1, stage: this.stage,
      weapon: this.player?.weapon ?? '', rapid: this.player?.rapid ?? false,
      bossHp: this.boss && !this.boss.dead ? this.boss.hp : 0,
      bossMax: this.boss && !this.boss.dead ? this.boss.max : 0,
      msg: this.time.now < this.msgUntil ? this.msg : '',
    });
  }

  // ---------------------------------------------------------- overlay / menu trong game
  private beginPlay() {
    if (this.state !== 'intro') return;
    this.state = 'play'; this.overlay.removeAll(true);
  }
  private showIntro() {
    this.overlay.removeAll(true);
    const dim = this.add.rectangle(0, 0, W, H, 0x000000, .45).setOrigin(0);
    const panel = this.add.rectangle(W / 2, 266, 620, 200, 0x04121e, .9)
      .setStrokeStyle(2, 0x8cdcff, .5);
    const t1 = this.add.text(W / 2, 222, STAGES[this.stage].name, {
      fontFamily: 'Arial', fontSize: '34px', color: '#ffe27a', fontStyle: 'bold' }).setOrigin(.5);
    const t2 = this.add.text(W / 2, 268,
      'Tiêu diệt ' + STAGES[this.stage].boss + ' ở cuối màn!', {
      fontFamily: 'Arial', fontSize: '19px', color: '#eaf6ff' }).setOrigin(.5);
    const d = DIFFS[save.difficulty];
    const t3 = this.add.text(W / 2, 302, 'Độ khó: ' + d.name + ' · ' + d.desc, {
      fontFamily: 'Arial', fontSize: '16px', color: '#9fd4f2' }).setOrigin(.5);
    const t4 = this.add.text(W / 2, 398, 'Bấm phím / chạm để bắt đầu', {
      fontFamily: 'Arial', fontSize: '17px', color: '#ffffff' }).setOrigin(.5);
    this.overlay.add([dim, panel, t1, t2, t3, t4]);
  }
  private menuItems(): Item[] {
    if (this.state === 'pause') return [
      { label: '▶ CHƠI TIẾP', act: () => this.resumeGame() },
      { label: 'CHƠI LẠI MÀN NÀY', act: () => {
        this.run.weapon = ''; this.run.rapid = false; this.scene.restart({ stage: this.stage }); } },
      { label: 'VỀ MENU CHÍNH', act: () => this.toMenu() }];
    if (this.state === 'gameover') {
      const items: Item[] = [];
      if (this.run.continues > 0) items.push({
        label: 'TIẾP TỤC (còn ' + this.run.continues + ' lượt)', act: () => {
          this.run.continues--; this.run.lives = DIFFS[save.difficulty].lives;
          this.run.score = 0; this.run.nextExtra = 20000;
          this.run.weapon = ''; this.run.rapid = false;
          this.scene.restart({ stage: this.stage }); } });
      items.push({ label: 'CHƠI LẠI TỪ ĐẦU', act: () => {
        const d = DIFFS[save.difficulty];
        this.registry.set('run', { score: 0, lives: d.lives, continues: 3,
          nextExtra: 20000, weapon: '', rapid: false });
        this.scene.restart({ stage: 0 }); } });
      items.push({ label: 'VỀ MENU CHÍNH', act: () => this.toMenu() });
      return items;
    }
    return [
      { label: '▶ CHƠI LẠI', act: () => {
        const d = DIFFS[save.difficulty];
        this.registry.set('run', { score: 0, lives: d.lives, continues: 3,
          nextExtra: 20000, weapon: '', rapid: false });
        this.scene.restart({ stage: 0 }); } },
      { label: 'VỀ MENU CHÍNH', act: () => this.toMenu() }];
  }
  private drawOverlayMenu(title: string, titleColor: string, sub: string, y0: number) {
    this.overlay.removeAll(true);
    const dim = this.add.rectangle(0, 0, W, H, 0x030c14, .5).setOrigin(0);
    const t = this.add.text(W / 2, y0 - 92, title, { fontFamily: 'Arial',
      fontSize: '46px', color: titleColor, fontStyle: 'bold' }).setOrigin(.5)
      .setShadow(3, 3, 'rgba(0,0,0,.6)', 0, true, true);
    const s = this.add.text(W / 2, y0 - 42, sub, { fontFamily: 'Arial',
      fontSize: '19px', color: '#ffe27a' }).setOrigin(.5);
    this.overlay.add([dim, t, s]);
    this.menuItems().forEach((it, i) => {
      const y = y0 + i * 54, sel = i === this.menuSel;
      const bg = this.add.rectangle(W / 2, y, 440, 46,
        sel ? 0xffb428 : 0x061826, sel ? .94 : .82)
        .setStrokeStyle(sel ? 3 : 1, sel ? 0xfff2cc : 0x3d6a8a)
        .setInteractive({ useHandCursor: true });
      const label = this.add.text(W / 2, y, it.label, { fontFamily: 'Arial',
        fontSize: '21px', fontStyle: 'bold',
        color: sel ? '#3a2200' : '#eaf6ff' }).setOrigin(.5);
      bg.on('pointerover', () => { if (this.menuSel !== i) {
        this.menuSel = i; this.refreshOverlay(); } });
      bg.on('pointerdown', () => { this.menuSel = i; this.activateMenu(); });
      this.overlay.add([bg, label]);
    });
  }
  private refreshOverlay() {
    if (this.state === 'pause') this.drawOverlayMenu('TẠM DỪNG', '#ffd94d', '', 220);
    else if (this.state === 'gameover') this.showEnd(false);
    else if (this.state === 'victory') this.showEnd(true);
  }
  private showEnd(won: boolean) {
    document.body.classList.remove('playing');
    if (won) this.drawOverlayMenu('🏆 CHIẾN THẮNG! 🏆', '#ffd94d',
      'Phá hủy hang ổ ngoài hành tinh!  ĐIỂM: ' + this.run.score +
      ' · CAO NHẤT: ' + save.high, 300);
    else this.drawOverlayMenu('HẾT MẠNG!', '#ff5a5a',
      'Điểm của bạn: ' + this.run.score + ' · Cao nhất: ' + save.high, 268);
  }
  private activateMenu() {
    const it = this.menuItems()[this.menuSel];
    if (it) { sfx(this, 'hit', .5); it.act(); }
  }
  private pauseGame() {
    if (this.state !== 'play') return;
    this.state = 'pause'; this.menuSel = 0;
    this.physics.world.pause();
    document.body.classList.remove('playing');
    this.refreshOverlay();
  }
  private resumeGame() {
    this.state = 'play';
    this.physics.world.resume();
    document.body.classList.add('playing');
    this.overlay.removeAll(true);
  }
  togglePause() {
    if (this.state === 'play') this.pauseGame();
    else if (this.state === 'pause') this.resumeGame();
  }
  private toMenu() {
    stopMusic(this);
    this.physics.world.resume();
    this.scene.start('Menu');
  }
  private onKey(code: string) {
    if (code === 'KeyM') {
      save.settings.sound = !save.settings.sound; persist();
      toast(save.settings.sound ? 'Đã bật tiếng' : 'Đã tắt tiếng'); return;
    }
    if (code === 'KeyF') { this.scale.toggleFullscreen(); return; }
    if (this.state === 'intro') {
      if (this.time.now - this.introAt > 300) this.beginPlay(); return;
    }
    if (this.state === 'play') {
      if (code === 'KeyP' || code === 'Escape') this.pauseGame(); return;
    }
    if (this.state === 'pause' && (code === 'KeyP' || code === 'Escape')) {
      this.resumeGame(); return;
    }
    const items = this.menuItems();
    if (code === 'ArrowUp' || code === 'KeyW') {
      this.menuSel = (this.menuSel - 1 + items.length) % items.length; this.refreshOverlay();
    } else if (code === 'ArrowDown' || code === 'KeyS') {
      this.menuSel = (this.menuSel + 1) % items.length; this.refreshOverlay();
    } else if (['Enter', 'Space', 'KeyJ', 'KeyK'].includes(code)) this.activateMenu();
  }

  // ---------------------------------------------------------- móc kiểm thử
  debugWarpBoss() {
    this.player.x = this.built.arenaX + 220; this.player.y = GY;
    this.player.body!.reset(this.player.x, GY);
    if (this.state === 'intro') this.beginPlay();
  }
  debugLayout() {
    return { platforms: this.built.platforms, spawns: this.built.spawns,
      sensors: this.built.sensors, waters: this.built.waters,
      arenaX: this.built.arenaX, len: this.built.len };
  }
  debugWarp(x: number, y = GY) {
    if (this.state === 'intro') this.beginPlay();
    this.player.x = x; this.player.y = y; this.player.face = 1;
    this.player.body!.reset(x, y);
    this.cameras.main.centerOn(x + 200, H / 2);
  }
  debugState() {
    return { state: this.state, stage: this.stage, score: this.run.score,
      lives: this.run.lives, px: Math.round(this.player.x), py: Math.round(this.player.y),
      vx: Math.round(this.player.body!.velocity.x),
      enemies: this.enemies.filter(e => e.active).length,
      boss: this.boss ? { hp: this.boss.hp, max: this.boss.max, dead: this.boss.dead } : null,
      weapon: this.player.weapon, dead: this.player.dead };
  }
}
