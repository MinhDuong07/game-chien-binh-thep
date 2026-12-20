import Phaser from 'phaser';
import { VERSION, W, H, GY, CAM_ZOOM, CAM_ZOOM_TD, STAGES, DIFFS, WEAPONS, ESTATS, BOSSES, buildStage, BuiltStage } from '../config/game';
import { save, persist } from '../config/save';
import { touch, toast, resetTouch } from '../config/touch';
import { sfx, startMusic, stopMusic, pauseMusic, resumeMusic } from '../config/audio';
import { Player, InputState } from '../entities/Player';
import { Enemy } from '../entities/Enemy';
import { Boss } from '../entities/Boss';
import { net, netSend, closeNet } from '../config/net';
import { qual } from '../config/quality';
import type { EnemyCtx } from '../entities/Enemy';

// v5.4: mã số cho snapshot gọn (thay chuỗi type/texture)
const ETYPE_LIST = ['runner','shooter','turret','sniper','drone','hopper',
  'spitter','carrier','tank'];
const ETYPE_CODE: Record<string, number> = Object.fromEntries(
  ETYPE_LIST.map((t, i) => [t, i]));
const TEX_LIST = ['bullet','ebullet','bullet_s','laser','fireball','rock'];
const TEX_CODE: Record<string, number> = Object.fromEntries(
  TEX_LIST.map((t, i) => [t, i]));

interface PlayerRun { score: number; lives: number; nextExtra: number;
  weapon: string; weaponLv: number; rapid: boolean }
interface RunState { continues: number; hyper: number; coop: boolean;
  online?: 'host' | 'guest' | null; players: PlayerRun[] }
export function newRun(coop: boolean,
                       online: 'host' | 'guest' | null = null): RunState {
  const d = DIFFS[save.difficulty];
  const mk = (): PlayerRun => ({ score: 0, lives: d.lives, nextExtra: 30000,
    weapon: '', weaponLv: 1, rapid: false });
  return { continues: 3, hyper: 1, coop, online,
    players: coop ? [mk(), mk()] : [mk()] };
}
type GState = 'intro' | 'play' | 'pause' | 'gameover' | 'victory';
interface Item { label: string; act: () => void }

export class GameScene extends Phaser.Scene {
  stage = 0;
  private built!: BuiltStage;
  private run!: RunState;
  private state: GState = 'intro';
  player!: Player;
  players: Player[] = [];
  topDown = false;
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
  private tdBlocks: Phaser.GameObjects.Image[] = [];
  private trapImgs: { img: Phaser.GameObjects.Image; kind: string; x: number;
    y: number; phase: number; nextAt: number }[] = [];
  private camMinY = 1e9; private camMinX = 0; private prevJumpBtn = [false, false];
  private runnerAt = 0; private tdTrapImgs: { g: Phaser.GameObjects.Graphics;
    t: BuiltStage['tdTraps'][0] }[] = [];
  private hyperFlash!: Phaser.GameObjects.Rectangle;
  private barrierGfx!: Phaser.GameObjects.Graphics;
  private burstFx!: Phaser.GameObjects.Particles.ParticleEmitter;
  // v5.9 VFX pooled: tia lửa cộng sáng, khói, vỏ đạn, nước bắn — emitter
  // dùng lại (maxParticles chặn trần), sprite nổ/chữ bay qua pool, không
  // tạo/hủy object mỗi lần bắn/trúng (GC giật trên máy yếu).
  private sparkFx!: Phaser.GameObjects.Particles.ParticleEmitter;
  private smokeFx!: Phaser.GameObjects.Particles.ParticleEmitter;
  private shellFx!: Phaser.GameObjects.Particles.ParticleEmitter;
  private splashFx!: Phaser.GameObjects.Particles.ParticleEmitter;
  private boomPool: Phaser.GameObjects.Sprite[] = [];
  private ringPool: Phaser.GameObjects.Image[] = [];
  private floatPool: Phaser.GameObjects.Text[] = [];
  private guestFx: Phaser.GameObjects.Graphics | null = null;
  private guestPrevE = new Map<number, [number, number]>();
  netRole: 'host' | 'guest' | null = null;
  private snapAt = 0; private inputAt = 0; private lastSnap: any = null;
  private ghostE: Phaser.GameObjects.Image[] = [];
  private ghostB: Phaser.GameObjects.Image[] = [];
  private ghostEB: Phaser.GameObjects.Image[] = [];
  private ghostPk: Phaser.GameObjects.Image[] = [];
  private pendingDrops: { x: number; y: number; letter: string }[] = [];
  private ghostBoss: Phaser.GameObjects.Image | null = null;
  private ghostCore: Phaser.GameObjects.Image | null = null;
  private guestState = '';
  private frameNo = 0; private playAt = 0;
  private deadAt = [0, 0]; private respawnBusy = [false, false];
  private lastMenuActAt = 0; private overlayMenuY = 0;
  private ambientFx: Phaser.GameObjects.Particles.ParticleEmitter | null = null;
  private barrierDrawn = false; private trapDrawAt = 0;
  private snapBuf: { at: number; s: any }[] = [];
  // v5.4 netcode: jitter đệm nội suy, dự đoán nhân vật khách, id địch ổn định
  private snapJitter = 30; private lastSnapAt = 0; private lastSnapSeq = -1;
  private predX = 0; private predY = 0; private predInit = false;
  private lastGuestT = 0; private netIdSeq = 0; private snapCount = 0;
  private lastStaticSig = ''; private guestStatic: any = null;
  private guestHudAt = 0;
  // v5.5 dự đoán đạn khách: bấm bắn là thấy đạn + chớp đầu nòng ngay
  private predBullets: { img: Phaser.GameObjects.Image; vx: number;
    vy: number; until: number }[] = [];
  // v5.6 đồng bộ bắt đầu: rào sẵn sàng ở màn giới thiệu + đếm 3-2-1 chung
  private guestReadyStage = -1; private countdownUntil = 0;
  private readySentAt = 0; private countdownStartAt = 0; private beginAt = 0; private countdownTxt: Phaser.GameObjects.Text | null = null;
  private predVy = 0; private predGroundY = 0; private predJumping = false;
  private predPrevJump = false;
  private predShootAt = 0; private predMuzzleUntil = 0;
  private lastInputJson = ''; private hudSig = ''; private hudAt = 0;
  private aliveCache: Player[] = []; private aliveCacheAt = -1;
  private enemyCtx: EnemyCtx | null = null;
  debugFire = false; debugMove = 0; debugJump = false; debugFire2 = false; debugMove2 = 0;
  debugMoveY = 0;
  private stageStartSnap: {score:number;lives:number;nextExtra:number}[] = [];
  private creditsShown=false;
  private plStuck = [{ x: 0, y: 0, at: 0 }, { x: 0, y: 0, at: 0 }];

  constructor() { super('Game'); }
  /** khung nhìn thật khi zoom ra xa (rộng hơn 960) */
  private zoom() { return this.topDown ? CAM_ZOOM_TD : CAM_ZOOM; }
  private viewW() { return W / this.zoom(); }
  private viewH() { return H / this.zoom(); }
  private viewLeft() { return this.cameras.main.scrollX - (this.viewW() - W) / 2; }
  private viewRight() { return this.viewLeft() + this.viewW(); }
  private viewTop() { return this.cameras.main.scrollY - (this.viewH() - H) / 2; }

  create(data: { stage: number }) {
    this.stage = Phaser.Math.Clamp(data.stage ?? 0, 0, 7);
    this.run = this.registry.get('run') as RunState;
    if (!this.run || !this.run.players) this.run = newRun(false);
    this.netRole = this.run.online ?? null;
    this.lastSnap = null; this.guestState = ''; this.snapBuf = []; this.lastInputJson = '';
    this.predInit = false; this.lastGuestT = 0; this.snapJitter = 30; this.lastSnapAt = 0; this.lastSnapSeq = this.registry.get('lastSnapSeq') ?? -1;
    this.lastStaticSig = ''; this.guestStatic = null; this.snapCount = 0;
    this.hudSig = ''; this.aliveCacheAt = -1; this.frameNo = 0; this.playAt = 0;
    this.deadAt = [0, 0]; this.respawnBusy = [false, false]; this.lastMenuActAt = 0; this.ghostBoss = null; this.ghostCore = null;
    this.guestFx = null; this.ghostE = []; this.ghostB = []; this.ghostEB = []; this.ghostPk = []; this.pendingDrops = [];
    this.predBullets = []; this.predShootAt = 0; this.predMuzzleUntil = 0;
    this.boomPool = []; this.ringPool = []; this.floatPool = []; this.guestPrevE.clear();
    this.guestReadyStage = -1; this.countdownUntil = 0; this.readySentAt = 0;
    this.countdownTxt = null; this.predVy = 0; this.predJumping = false;
    this.predPrevJump = false;
    this.stageStartSnap = this.run.players.map(pr=>({score:pr.score,lives:pr.lives,nextExtra:pr.nextExtra}));
    this.creditsShown=false;
    this.built = buildStage(this.stage);
    this.topDown = this.built.mode === 'top';
    const theme = this.built.theme;
    this.refreshJumpBtn();
    this.state = 'intro'; this.boss = null; this.bossSpawned = false;
    this.enemies = []; this.sensors = []; this.solids = []; this.oneways = [];
    this.blocks = []; this.waterSprites = []; this.clearAt = 0; this.msg = '';
    this.tdBlocks = []; this.trapImgs = []; this.tdTrapImgs = [];
    this.ambientFx = null; this.camMinY = 1e9; this.camMinX = 0; this.runnerAt = 0; this.prevJumpBtn = [false, false];
    document.body.classList.add('playing', 'ingame');
    document.body.classList.remove('inplay');

    if (this.topDown) {
      this.far = this.add.tileSprite(-140, 0, W + 280, this.built.len,
        this.stage === 1 ? 'td_floor1' : 'td_floor4').setOrigin(0).setDepth(-3);
      this.mid = this.far;
    } else {
      const vw = this.viewW(), vh = this.viewH();
      // v5.8: nền trang trí (nhà/giàn khung đỏ) làm mờ + ngả màu lạnh để
      // nhìn là biết ở PHÍA SAU, không giống vật cản đặc đi xuyên qua được
      // (ảnh người chơi: hai nhân vật đứng trong khung giàn đỏ của nền).
      this.far = this.add.tileSprite(W / 2, H / 2, vw + 40, vh + 40, 'bg' + theme + '_far')
        .setOrigin(.5).setScrollFactor(0).setDepth(-3).setAlpha(.82).setTint(0xaeb9cc);
      this.mid = this.add.tileSprite(W / 2, H / 2, vw + 40, vh + 40, 'bg' + theme + '_mid')
        .setOrigin(.5).setScrollFactor(0).setDepth(-2).setAlpha(.48).setTint(0x93a2b8);
      const pit = this.add.graphics().setScrollFactor(0).setDepth(-1);
      pit.fillGradientStyle(0x1a120b, 0x1a120b, 0x000000, 0x000000, 1);
      pit.fillRect(W / 2 - vw / 2 - 20, GY, vw + 40, vh);
    }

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
        const ts = this.add.tileSprite(p.x, p.y, p.w, p.h + 110, 'ground' + theme)
          .setOrigin(0).setDepth(0);
        this.physics.add.existing(ts, true);
        (ts.body as Phaser.Physics.Arcade.StaticBody).setSize(p.w, p.h).setOffset(0, 0);
        this.solids.push(ts);
      } else if (p.ground) {
        const ts = this.add.tileSprite(p.x, p.y, p.w, p.h + 110, 'ground' + theme)
          .setOrigin(0).setDepth(0);
        this.physics.add.existing(ts, true);
        (ts.body as Phaser.Physics.Arcade.StaticBody).setSize(p.w, p.h).setOffset(0, 0);
        this.solids.push(ts);
      } else if (p.block) {
        // thùng chắn thấp phá được (3 máu), đứng bắn qua được
        const img = this.add.image(p.x, p.y, 'block' + theme)
          .setOrigin(0).setDisplaySize(p.w, p.h).setDepth(1);
        img.setData('hp', p.hp ?? 3);
        this.physics.add.existing(img, true);
        this.solids.push(img); this.blocks.push(img);
      } else {
        const ts = this.add.tileSprite(p.x, p.y, p.w, 24, 'plat' + theme)
          .setOrigin(0).setDepth(1);
        this.physics.add.existing(ts, true);
        (ts.body as Phaser.Physics.Arcade.StaticBody).setSize(p.w, 14).setOffset(0, 0);
        this.oneways.push(ts);
      }
    }
    // dốc nghiêng (vẽ tam giác, va chạm xử lý bằng snap trong update)
    if (!this.topDown && this.built.slopes.length) {
      const sg = this.add.graphics().setDepth(0);
      for (const sl of this.built.slopes) {
        const topX = sl.dir > 0 ? sl.x + sl.w : sl.x;
        sg.fillStyle(theme === 4 ? 0x5a4a6e : theme === 0 ? 0x8a929c : 0x6e5638, 1);
        sg.fillTriangle(sl.x, sl.y, sl.x + sl.w, sl.y, topX, sl.y - sl.h);
        sg.lineStyle(5, theme === 4 ? 0x7dff9a : theme === 0 ? 0xd8dee6 : 0x8a6f45, 1);
        sg.lineBetween(sl.dir > 0 ? sl.x : sl.x + sl.w, sl.y, topX, sl.y - sl.h);
        sg.fillStyle(0x000000, .18);
        for (let i = 1; i < 5; i++) {
          const fx = sl.x + sl.w * i / 5;
          const fy = sl.y - sl.h * (sl.dir > 0 ? i / 5 : 1 - i / 5);
          sg.fillRect(fx - 3, fy, 6, sl.y - fy);
        }
      }
    }
    // bẫy địa hình: tia lửa / đá rơi / gai
    for (const t of this.built.traps) {
      const img = this.add.image(t.x, t.y, t.kind === 'flame' ? 'flame' : 'spike')
        .setOrigin(.5, 1).setDepth(5);
      if (t.kind === 'rock') img.setVisible(false);
      if (t.kind === 'flame') img.setAlpha(.25).setScale(1, .25);
      this.trapImgs.push({ img, kind: t.kind, x: t.x, y: t.y,
        phase: t.phase, nextAt: 0 });
    }
    // chướng ngại top-down: tường + thùng nấp phá được
    if (this.topDown) {
      for (const o of this.built.tdObstacles) {
        const tex = o.kind === 'crate' ? 'td_crate' : (this.stage === 1 ? 'td_wall1' : 'td_wall4');
        const img = (o.kind === 'wall'
          ? this.add.tileSprite(o.x + o.w / 2, o.y + o.h / 2, o.w, o.h, tex)
          : this.add.image(o.x + o.w / 2, o.y + o.h / 2, tex)
            .setDisplaySize(o.w, o.h)).setDepth(4) as Phaser.GameObjects.Image;
        img.setData('hp', o.hp ?? 999);
        this.physics.add.existing(img, true);
        this.solids.push(img);
        if (o.kind === 'crate') { this.blocks.push(img); this.tdBlocks.push(img); }
      }
      for (const sx of [35, W - 35]) {   // tường biên hai bên
        const wall = this.add.rectangle(sx, this.built.len / 2, 70,
          this.built.len, this.stage === 5 ? 0x3a2430 : 0x33424f).setDepth(3);
        this.physics.add.existing(wall, true); this.solids.push(wall);
      }
    }
    for (const t of this.built.tdTraps) {
      const g = this.add.graphics().setDepth(2);
      this.tdTrapImgs.push({ g, t });
    }
    // tường cuối + tường trái đấu trường (kích hoạt khi boss ra)
    if (!this.topDown) {
      const endWall = this.add.rectangle(this.built.len + 30, H / 2, 60, H, 0x000000, 0);
      this.physics.add.existing(endWall, true); this.solids.push(endWall);
    }

    this.bullets = this.physics.add.group({ maxSize: 110 });
    this.ebullets = this.physics.add.group({ maxSize: 150 });
    this.pickups = this.physics.add.group({ maxSize: 16 });
    this.players = this.run.players.map((pr, i) => {
      const p = this.topDown
        ? new Player(this, i === 0 ? 420 : 540, this.built.len - 170, i, true)
        : new Player(this, 90 + i * 70, GY, i, false);
      p.weapon = pr.weapon; p.weaponLv = pr.weaponLv; p.rapid = pr.rapid;
      p.hp = DIFFS[save.difficulty].hp;
      p.safeX = p.x; p.safeY = this.topDown ? p.y : GY;
      this.setupPlayer(p);
      return p;
    });
    this.player = this.players[0];
    if (this.topDown) for (const pk of this.built.tdPickups)
      this.dropPickup(pk.x, pk.y, pk.letter, true);


    for (const s of this.built.sensors) {
      const img = this.physics.add.staticImage(s.x, s.y + 14, 'sensor').setDepth(6);
      img.refreshBody();
      const label = this.add.text(s.x, s.y - 36, s.letter, {
        fontFamily: 'Arial', fontSize: '20px', color: '#ffffff', fontStyle: 'bold',
        backgroundColor: '#c61a22', padding: { x: 7, y: 2 } })
        .setOrigin(.5).setDepth(7).setShadow(2, 2, 'rgba(0,0,0,.6)', 0, true, true);
      this.sensors.push({ img, hp: 3, letter: s.letter, label });
    }

    if (!this.topDown) this.physics.add.collider(this.pickups, this.solids);
    this.physics.add.collider(this.pickups, this.oneways, undefined,
      (pk, plat) => this.onewayCheck(pk as Phaser.Physics.Arcade.Sprite,
        plat as Phaser.GameObjects.TileSprite));
    this.physics.add.overlap(this.bullets, this.blocks, (a: any, b: any) => this.bulletBlock(this.asBullet(a, b), (a === this.asBullet(a, b) ? b : a)));
    this.physics.add.overlap(this.bullets, this.solids, (a: any, b: any) => {
      const bl = this.asBullet(a, b); const img = bl === a ? b : a;
      if (!bl?.active || this.blocks.includes(img)) return;
      // đạn xuyên tường là lỗi: chặn ở khối đặc (bục một chiều không chặn)
      this.sparks(bl.x, bl.y, 0xd8dee6, 4); this.fireSplit(bl); this.killBullet(bl);
    });
    this.physics.add.overlap(this.ebullets, this.solids, (a: any, b: any) => {
      const bl = [a, b].find(o => o.texture &&
        (o.texture.key === 'ebullet' || o.texture.key === 'rock'));
      bl?.disableBody(true, true);
    });
    this.physics.add.overlap(this.bullets, this.sensors.map(s => s.img),
      (a: any, b: any) => { const bl = this.asBullet(a, b);
        this.bulletSensor(bl, bl === a ? b : a); });
    const cam = this.cameras.main;
    cam.setZoom(this.zoom());   // v4.5: zoom ra xa, sân rộng thoáng như ảnh mẫu
    if (this.topDown) {
      cam.setBounds(-160, -100, W + 320, this.built.len + 200);
      cam.scrollX = 0; cam.scrollY = this.built.len - H;
      this.camMinY = cam.scrollY;
      this.physics.world.setBounds(0, 0, W, this.built.len);
    } else {
      const vert = this.stage === 3;   // màn 4 leo dọc: camera cuộn lên
      cam.setBounds(-200, vert ? -700 : -120, this.built.len + 400,
        vert ? H + 900 : H + 240);
      const minScroll = (this.viewW() - W) / 2;
      cam.scrollX = minScroll; cam.scrollY = 0;
      this.camMinX = minScroll; this.camMinY = 0;
      this.physics.world.setBounds(0, -700, this.built.len + 60, H + 1200);
    }
    this.hyperFlash = this.add.rectangle(W / 2, H / 2,
      this.viewW() + 60, this.viewH() + 60, 0xffffff, 0)
      .setOrigin(.5).setScrollFactor(0).setDepth(55);

    this.barrierGfx = this.add.graphics().setDepth(23);
    this.applyQuality();
    this.burstFx = this.add.particles(0, 0, 'dot', {
      speed: { min: 40, max: 260 }, lifespan: { min: 220, max: 620 },
      scale: { start: 1.5, end: 0 }, emitting: false, maxAliveParticles: 240 }).setDepth(30);
    this.sparkFx = this.add.particles(0, 0, 'dot', {
      speed: { min: 120, max: 430 }, lifespan: { min: 90, max: 300 },
      scale: { start: 1.1, end: 0 }, gravityY: 700, emitting: false,
      maxAliveParticles: 200, blendMode: 'ADD' }).setDepth(31);
    this.smokeFx = this.add.particles(0, 0, 'dot', {
      speed: { min: 18, max: 80 }, lifespan: { min: 420, max: 950 },
      scale: { start: 2.2, end: 4.6 }, alpha: { start: .34, end: 0 },
      emitting: false, maxAliveParticles: 90 }).setDepth(29);
    this.shellFx = this.add.particles(0, 0, 'dot', {
      speedX: { min: -70, max: 70 }, speedY: { min: -190, max: -90 },
      lifespan: { min: 380, max: 640 }, scale: { start: .55, end: .55 },
      gravityY: 1500, tint: 0xffd94d, emitting: false,
      maxAliveParticles: 60 }).setDepth(25);
    this.splashFx = this.add.particles(0, 0, 'dot', {
      speedX: { min: -150, max: 150 }, speedY: { min: -360, max: -130 },
      lifespan: { min: 300, max: 680 }, scale: { start: 1.25, end: .2 },
      gravityY: 1100, tint: [0x7fd0f2, 0xcdf2ff, 0x3d9fd8], emitting: false,
      maxAliveParticles: 120 }).setDepth(28);
    this.ambient();

    const kb = this.input.keyboard!;
    this.keys = kb.addKeys('LEFT,RIGHT,UP,DOWN,A,D,W,S,J,Z,K,X,SPACE,COMMA,PERIOD,SHIFT,SLASH') as
      Record<string, Phaser.Input.Keyboard.Key>;
    kb.on('keydown', (e: KeyboardEvent) => { if (e.repeat && ['KeyP','Escape','KeyF','KeyM','Enter'].includes(e.code)) return; this.onKey(e.code); });
    this.input.on('pointerdown', (ptr: Phaser.Input.Pointer) => {
      // Dự phòng chạm modal theo tọa độ: nút game-object đôi khi nuốt chạm
      // khi nhiều ngón vừa thả (pause chập chờn người chơi báo).
      if (this.overlayMenuY && ['pause', 'gameover', 'victory'].includes(this.state)) {
        const items = this.menuItems();
        for (let i = 0; i < items.length; i++)
          if (Math.abs(ptr.x - W / 2) < 280 &&
              Math.abs(ptr.y - (this.overlayMenuY + i * 54)) < 27) {
            this.menuSel = i; this.activateMenu(); return;
          }
        return;
      }
      if (this.netRole === 'guest') { netSend({ t: 'act', a: 'begin' }); return; }
      if (this.state === 'intro' && this.time.now - this.introAt > 1000 && !this.netRole) this.beginPlay();
    });
    const onPauseBtn = () => this.netRole === 'guest'
      ? netSend({ t: 'act', a: 'pause', paused: this.state !== 'pause' }) : this.togglePause();
    window.addEventListener('cbt-pause', onPauseBtn);
    const onVis = () => { if (!document.hidden || this.state !== 'play') return;
      if (this.netRole === 'guest') netSend({ t: 'act', a: 'pause', paused: true });
      else this.pauseGame(); };
    document.addEventListener('visibilitychange', onVis);
    // v5.7: mất focus giữa lúc giữ phím -> keyup không tới, phím kẹt
    // isDown mãi, nhân vật tự chạy dù không ai chạm máy. Thả hết phím.
    const onBlur = () => { resetTouch();
      Object.values(this.keys).forEach(k => k.reset());
      if (!this.netRole && this.state === 'play') this.pauseGame(); };
    const onFs = () => { if (!document.fullscreenElement && !this.netRole &&
        this.state === 'play') this.pauseGame(); };
    document.addEventListener('fullscreenchange', onFs);
    window.addEventListener('blur', onBlur);
    this.events.once('shutdown', () => {
      window.removeEventListener('cbt-pause', onPauseBtn);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVis);
      document.removeEventListener('fullscreenchange', onFs);
      this.scene.stop('UI');
    });

    if (this.netRole === 'guest') {
      this.physics.world.pause();
      for (const pl of this.players) if (pl.body) (pl.body as Phaser.Physics.Arcade.Body).enable = false;
      net.onMessage = (m: any) => {
        if (m && m.t === 'act' && m.a === 'countdown' && this.state === 'intro') {
          // đếm chung với chủ phòng, trừ nửa ping cho thời gian gói đi
          this.countdownUntil = this.time.now + (m.ms ?? 2700) -
            Math.min(90, (net.rtt || 0) / 2);
          return;
        }
        if (m && m.t === 'snap') {
          // v5.7: kênh fast không thứ tự: snapshot cũ tới muộn bị bỏ,
          // không kéo nhân vật lùi lại rồi giật tới (tele khi nhảy).
          if (typeof m._seq === 'number') {
            if (m._seq <= this.lastSnapSeq) return;
            this.lastSnapSeq = m._seq; this.registry.set('lastSnapSeq', m._seq);
          }
          const now = performance.now();
          if (this.lastSnapAt) {
            const gap = now - this.lastSnapAt;
            const expect = net.transport === 'p2p' ? 20 : 45;
            this.snapJitter += (Math.abs(gap - expect) - this.snapJitter) * .15;
          }
          this.lastSnapAt = now;
          m._eMap = new Map((m.enemies || []).map((e: any[]) => [e[7], e]));
          if (m.sensors) this.guestStatic = { sensors: m.sensors, blocks: m.blocks };
          else if (this.guestStatic) { m.sensors = this.guestStatic.sensors;
            m.blocks = this.guestStatic.blocks; }
          this.lastSnap = m;
          this.snapBuf.push({ at: now, s: m });
          while (this.snapBuf.length > 8) this.snapBuf.shift();
        }
      };
    } else if (this.netRole === 'host') {
      net.onMessage = (m: any) => this.hostAct(m);
    }
    if (this.netRole) net.onClose = () => {
      this.showMsg('⚠ MẤT KẾT NỐI VỚI ĐỒNG ĐỘI!');
      toast('Đồng đội đã ngắt kết nối');
      if (this.state === 'play' && this.netRole !== 'guest') this.pauseGame();
    };
    // overlay vẽ theo tọa độ 960x540: bù ngược zoom camera để menu không bị thu nhỏ/lệch
    const oz = this.zoom();
    this.overlay = this.add.container(W / 2 - W / (2 * oz), H / 2 - H / (2 * oz))
      .setScale(1 / oz).setScrollFactor(0).setDepth(60);
    this.scene.launch('UI');
    startMusic(this, this.built.theme);
    this.introAt = this.time.now;
    this.showIntro();
    this.emitHud();
  }

  private setupPlayer(p: Player) {
    p.onShoot = (pl, inp) => this.tryShoot(pl, inp);
    p.onLand = (x, y) => this.dust(x, y);
    p.onJump = () => sfx(this, 'jump', .5);
    p.on('drop-through', () => { p.setData('dropUntil', this.time.now + 240); });
    const cols: Phaser.Physics.Arcade.Collider[] = [];
    cols.push(this.physics.add.collider(p, this.solids));
    if (!this.topDown)
      cols.push(this.physics.add.collider(p, this.oneways, undefined,
        (_p, plat) => this.onewayCheck(p, plat as Phaser.GameObjects.TileSprite)));
    cols.push(this.physics.add.overlap(p, this.pickups,
      (_p: any, pk: any) => this.collectPickup(pk as Phaser.Physics.Arcade.Sprite, p)));
    for (const e of this.enemies)
      cols.push(this.physics.add.overlap(p, e, () => {
        if (e.type !== 'carrier' && !p.dead && this.time.now >= e.bornGraceUntil) this.hurtPlayer(p, e.x);
      }));
    if (this.boss && !this.boss.dead)
      cols.push(this.physics.add.overlap(p, this.boss, () => {
        if (!p.dead) this.hurtPlayer(p, this.boss!.x);
      }));
    p.setData('colliders', cols);
  }
  private alivePlayers(): Player[] {
    if (this.aliveCacheAt === this.time.now) return this.aliveCache;
    this.aliveCacheAt = this.time.now;
    this.aliveCache.length = 0;
    for (const p of this.players) if (!p.dead) this.aliveCache.push(p);
    return this.aliveCache;
  }
  private nearestPlayer(x: number, y: number): Player {
    const alive = this.alivePlayers();
    const pool = alive.length ? alive : this.players;
    let best = pool[0], bd = Infinity;
    for (const p of pool) {
      const dx = p.x - x, dy = p.y - y, d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }
  private syncRun() {
    this.players.forEach((p, i) => {
      const pr = this.run.players[i];
      pr.weapon = p.weapon; pr.weaponLv = p.weaponLv; pr.rapid = p.rapid;
    });
  }

  /** áp mức chất lượng: thấp = tắt lớp nền giữa, hạt môi trường, rung màn hình */
  private applyQuality() {
    // tier 0: tắt lớp nền giữa + hạt môi trường; tier 1: nền giữa mờ,
    // hạt thưa; tier 2: đầy đủ. Đổi tier không đụng luật chơi.
    if (!this.topDown && this.mid && this.mid !== this.far) {
      this.mid.setVisible(qual.tier > 0);
      this.mid.setAlpha(qual.tier === 1 ? .34 : .48);
    }
    if (this.ambientFx) {
      if (qual.tier === 0) this.ambientFx.stop();
      else { this.ambientFx.start();
        this.ambientFx.frequency = qual.tier === 1 ? 260 : 130; }
    }
  }
  private shake(ms: number, amt: number) {
    // BUG v4.3: hàm này từng tự gọi chính nó -> đệ quy vô hạn, game đơ cứng
    // ngay khi trúng đạn (video người chơi). Phải gọi camera.shake.
    if (qual.tier > 0) this.cameras.main.shake(ms, amt * (qual.tier === 1 ? .6 : 1));
  }
  private ambient() {
    const conf: Record<number, object> = {
      2: { tint: 0x8cdc96, speedY: { min: 24, max: 60 }, speedX: { min: -50, max: -20 } },
      3: { tint: 0x9fe8c8, speedY: { min: 40, max: 90 }, speedX: { min: -30, max: -10 } },
      6: { tint: 0xff9ae0, speedY: { min: -34, max: -12 }, speedX: { min: -22, max: 22 } },
      7: { tint: 0x7dff9a, speedY: { min: -34, max: -12 }, speedX: { min: -22, max: 22 } },
    };
    const c = conf[this.built.theme];
    if (!c) return;
    this.ambientFx = this.add.particles(0, -12, 'dot', {
      x: { min: 0, max: W }, lifespan: 5200, quantity: 1, frequency: 130,
      scale: { min: .5, max: 1.1 }, alpha: { start: .8, end: .15 }, ...c,
    }).setScrollFactor(0).setDepth(26);
    if (qual.tier === 0) this.ambientFx.stop();
    else if (qual.tier === 1) this.ambientFx.frequency = 260;
  }

  private onewayCheck(obj: Phaser.Physics.Arcade.Sprite,
                      plat: Phaser.GameObjects.TileSprite) {
    // Phaser có thể đảo thứ tự callback khi collider là group (vật phẩm)
    // với mảng bục: obj khi đó là bục tĩnh (StaticBody không có prev) ->
    // đọc b.prev.y ném exception, vòng lặp chết cứng = đơ game khi vật
    // phẩm rơi chạm bục một chiều (ảnh/video người chơi). Nhận diện lại:
    let dyn: any = obj, tile: any = plat;
    if (!dyn.body?.prev && tile.body?.prev) { const t = dyn; dyn = tile; tile = t; }
    if (dyn instanceof Player && this.time.now < (dyn.getData('dropUntil') || 0)) return false;
    const b = dyn.body as Phaser.Physics.Arcade.Body;
    if (!b || !b.prev) return false;
    // Chỉ đáp khi chân ở trên/gần mặt bục ở frame trước: tránh kẹt cạnh
    // bục khi nhảy xuyên lên. v5.7 nới dung sai + đo theo ĐÁY BODY thật
    // (không theo dyn.y — nằm rạp/đứng đáy body lệch dyn.y khác nhau):
    // bản cũ prevFeet<=+12 và dyn.y<=+24 quá hẹp, nhảy chéo vào bục muộn
    // hoặc rơi nhanh là xuyên qua, đứng rồi lại rớt (video người chơi).
    const prevFeet = b.prev.y + b.height;
    return b.velocity.y >= -60 && prevFeet <= tile.y + 16 &&
      b.bottom <= tile.y + 36;
  }

  private readInput(idx = 0): InputState {
    const k = this.keys;
    const solo = !this.run.coop || this.netRole === 'guest';
    if (idx === 1 && this.netRole === 'host')
      return { ...net.remoteInput, shoot: net.remoteInput.shoot || this.debugFire2,
        right: net.remoteInput.right || this.debugMove2 > 0,
        left: net.remoteInput.left || this.debugMove2 < 0 };
    let inp: InputState;
    if (idx === 0) {
      inp = {
        left: k.A.isDown || (solo && k.LEFT.isDown) || touch.x < 0 || this.debugMove < 0,
        right: k.D.isDown || (solo && k.RIGHT.isDown) || touch.x > 0 || this.debugMove > 0,
        up: k.W.isDown || (solo && k.UP.isDown) || touch.y < 0 || this.debugMoveY < 0,
        down: k.S.isDown || (solo && k.DOWN.isDown) || touch.y > 0 || this.debugMoveY > 0,
        // cần cảm ứng kéo chủ yếu xuống = nằm (kể cả lệch ngang nhẹ)
        proneDown: touch.y > 0 && Math.abs(touch.rawY) > Math.abs(touch.rawX) * 1.73,
        shoot: k.J.isDown || k.Z.isDown || (solo && k.COMMA.isDown) || touch.shoot || this.debugFire,
        aimLock: k.SHIFT.isDown || touch.lock,
        jump: k.K.isDown || k.X.isDown || k.SPACE.isDown || (solo && k.PERIOD.isDown) || touch.jump || this.debugJump,
      };
    } else {
      inp = {
        left: k.LEFT.isDown || this.debugMove2 < 0,
        right: k.RIGHT.isDown || this.debugMove2 > 0,
        up: k.UP.isDown, down: k.DOWN.isDown,
        shoot: k.COMMA.isDown || this.debugFire2, aimLock: k.SLASH.isDown,
        jump: k.PERIOD.isDown,
      };
    }
    const pad = this.input.gamepad?.getPad(idx) ?? (idx===0 ? this.input.gamepad?.getAll().find(g=>g.connected) : undefined);
    if (pad) {
      const ax = pad.axes[0]?.getValue() ?? 0, ay = pad.axes[1]?.getValue() ?? 0;
      if (ax < -.4 || pad.left) inp.left = true;
      if (ax > .4 || pad.right) inp.right = true;
      if (ay < -.4 || pad.up) inp.up = true;
      if (ay > .4 || pad.down) inp.down = true;
      if (pad.buttons[2]?.pressed || pad.buttons[7]?.pressed || pad.buttons[3]?.pressed || pad.buttons[5]?.pressed) inp.shoot = true;
      if (pad.buttons[0]?.pressed || pad.buttons[1]?.pressed) inp.jump = true;
      if (pad.buttons[6]?.pressed) inp.aimLock = true;
    }
    return inp;
  }

  // ---------------------------------------------------------- bắn
  private tryShoot(p: Player, inp: InputState) {
    if (this.state !== 'play' || p.dead || this.time.now < p.shootAt) return;
    const w = WEAPONS[p.weapon], lv2 = p.weaponLv > 1;
    if (!p.weapon) {   // súng thường tối đa 6 viên trên màn hình
      let n = 0;
      this.bullets.children.each(c => {
        const b = c as Phaser.Physics.Arcade.Sprite;
        if (b.active && b.getData('owner') === p.idx && b.getData('kind') === 'N') n++;
        return true;
      });
      if (n >= 6) return;
    }
    let cd = w.cd;
    if (p.weapon === 'M' && lv2) cd *= .70;          // M Lv2 bắn nhanh hơn hẳn
    if (p.weapon === 'S' && lv2) cd *= .78;
    p.shootAt = this.time.now + cd * (p.rapid ? .75 : 1);
    const m = p.muzzlePos(inp);
    p.muzzleUntil = this.time.now + 55;
    const dmg = w.dmg + (lv2 && (p.weapon === 'L' || p.weapon === 'F') ? 1 : 0);
    const mk = (ang: number) => {
      const tex = p.weapon === 'L' ? 'laser' : p.weapon === 'F' ? 'fireball'
        : p.weapon === 'S' ? 'bullet_s' : 'bullet';
      const b = this.bullets.get(m.x, m.y, tex) as Phaser.Physics.Arcade.Sprite;
      if (!b) return;
      b.enableBody(true, m.x, m.y, true, true);
      b.setDepth(24).setRotation(ang);
      if (p.weapon === 'L' && lv2) b.setScale(1, 2.6);       // laser dày hơn
      else if (p.weapon === 'F' && lv2) b.setScale(1.8);     // cầu lửa to hơn
      else b.setScale(1);
      (b.body as Phaser.Physics.Arcade.Body).setAllowGravity(false);
      // tái dùng Set hitIds của viên đạn pool (không cấp phát mỗi phát)
      const hitIds = (b.getData('hitIds') as Set<number>) ?? new Set<number>();
      hitIds.clear();
      b.setData({ dmg, kind: p.weapon || 'N', pierce: p.weapon === 'L',
        owner: p.idx,
        vx: Math.cos(ang) * w.speed * (p.rapid ? 1.2 : 1),
        vy: Math.sin(ang) * w.speed * (p.rapid ? 1.2 : 1),
        bx: m.x, by: m.y, bx0: m.x, by0: m.y, born: this.time.now, hitIds, bossHit: false,
        px: m.x, py: m.y });
      const spd = w.speed * (p.rapid ? 1.2 : 1);   // R: đạn bay nhanh hơn
      b.setVelocity(Math.cos(ang) * spd, Math.sin(ang) * spd);
      const bs = p.weapon === 'F' ? (lv2 ? 34 : 22) : p.weapon === 'L' && lv2 ? 22 : 12;
      b.body!.setSize(Math.max(bs,16), p.weapon === 'F' ? bs : 14);
    };
    if (p.weapon === 'S') {
      const n = lv2 ? 2 : 1;   // Lv1 3 tia -> Lv2 5 tia (cộng dồn kiểu Super Contra)
      for (let i = -n; i <= n; i++) mk(m.ang + i * .16);
    } else mk(m.ang);
    sfx(this, w.sfx, .55);
    // vỏ đạn văng + khói đầu nòng nhẹ (tier thấp bỏ qua)
    if (qual.tier > 0 && p.weapon !== 'L' && p.weapon !== 'F') {
      this.shellFx.explode(1, m.x - Math.cos(m.ang) * 16, m.y - 6);
      if (qual.tier === 2) { this.smokeFx.setParticleTint(0xd8dee6);
        this.smokeFx.explode(1, m.x, m.y); }
    }
  }
  /** Bom hyper shell (màn trên xuống): xóa địch trên màn, boss mất máu lớn. */
  private fireHyper(p: Player) {
    if (this.boss && !this.boss.dead && this.boss.shield) {
      this.showMsg('LÕI ĐANG ĐÓNG — CHỜ MỞ RỒI HÃY NỔ BOM!'); return; }
    if (this.run.hyper <= 0 || p.dead || this.state !== 'play') {
      if (this.run.hyper <= 0) this.showMsg('HẾT BOM HYPER! NHẶT H ĐỂ NẠP');
      return;
    }
    this.run.hyper--; this.refreshJumpBtn();
    sfx(this, 'boom_big'); this.shake(420, .014);
    this.hyperFlash.setAlpha(qual.low ? .3 : .85);
    this.tweens.add({ targets: this.hyperFlash, alpha: 0, duration: 420 });
    const cam = this.cameras.main;
    for (const e of [...this.enemies]) {
      if (e.active && e.y > cam.scrollY - 60 && e.y < cam.scrollY + H + 60)
        this.killEnemy(e, p.idx);
    }
    this.ebullets.children.each(c => { (c as Phaser.Physics.Arcade.Sprite).disableBody(true, true); return true; });
    if (this.boss && !this.boss.dead && !this.boss.shield) {
      this.boss.hp -= 14; this.boss.flashHit(true);
      this.floater(this.boss.x, this.boss.y - 90, 'HYPER -14', '#8cdcff', 24);
      if (this.boss.hp <= 0) this.killBoss(p.idx);
    }
    this.ringFx(p.x, p.y, 0x8cdcff, true);
    this.showMsg('💣 HYPER SHELL!');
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
    b.setData({ px: x, py: y });
    b.body!.setCircle(rock ? 11 : 6);
    sfx(this, 'eshoot', .3);
  }

  // ---------------------------------------------------------- điểm / thông báo
  private addScore(n: number, x?: number, y?: number, idx = 0) {
    const pr = this.run.players[idx] ?? this.run.players[0];
    pr.score += n;
    if (x !== undefined) this.floater(x, y!, '+' + n, '#ffe27a', 15);
    while (pr.score >= pr.nextExtra) {
      pr.lives++; pr.nextExtra += 20000;
      sfx(this, 'extra'); this.showMsg('THÊM 1 MẠNG!');
    }
    if (pr.score > save.high) save.high = pr.score;
  }
  private showMsg(s: string) { this.msg = s; this.msgUntil = this.time.now + 2500; }
  private fxN(n: number) { return Math.max(1, Math.round(n * qual.fx)); }
  private floater(x: number, y: number, s: string, color: string, size: number) {
    if (qual.tier === 0 && size <= 15) return;
    let t = this.floatPool.find(v => !v.visible);
    if (!t) {
      if (this.floatPool.length >= 14) return;
      t = this.add.text(0, 0, '', { fontFamily: 'Arial', fontSize: '15px',
        color: '#fff', fontStyle: 'bold' }).setOrigin(.5).setDepth(40)
        .setShadow(2, 2, 'rgba(0,0,0,.6)', 0, true, true);
      this.floatPool.push(t);
    }
    this.tweens.killTweensOf(t);
    t.setText(s).setColor(color).setFontSize(size)
      .setPosition(x, y).setAlpha(1).setVisible(true);
    this.tweens.add({ targets: t, y: y - 44, alpha: 0, duration: 750,
      onComplete: () => t!.setVisible(false) });
  }
  private burst(x: number, y: number, tint: number, n = 14) {
    this.burstFx.setParticleTint(tint);
    this.burstFx.explode(this.fxN(n), x, y);
  }
  /** tia lửa trúng đạn (cộng sáng) */
  private sparks(x: number, y: number, tint = 0xffe9a8, n = 7) {
    this.sparkFx.setParticleTint(tint);
    this.sparkFx.explode(this.fxN(n), x, y);
  }
  private dust(x: number, y: number) {
    if (qual.tier === 0) return;
    this.smokeFx.setParticleTint(0xe6dcbe);
    this.smokeFx.explode(this.fxN(5), x, y - 4);
  }
  /** vòng sáng lan khi nhặt vật phẩm / nổ lớn (sprite pool) */
  private ringFx(x: number, y: number, tint = 0xffd94d, big = false) {
    if (qual.tier === 0 && !big) return;
    let r = this.ringPool.find(v => !v.visible);
    if (!r) {
      if (this.ringPool.length >= 8) return;
      r = this.add.image(0, 0, 'dot').setDepth(31).setBlendMode('ADD');
      this.ringPool.push(r);
    }
    this.tweens.killTweensOf(r);
    r.setPosition(x, y).setTint(tint).setAlpha(.75)
      .setScale(big ? 3 : 1.6).setVisible(true);
    this.tweens.add({ targets: r, scale: big ? 17 : 8, alpha: 0,
      duration: big ? 460 : 340, ease: 'Cubic.easeOut',
      onComplete: () => r!.setVisible(false) });
  }
  private explodeAt(x: number, y: number, big = false) {
    let e = this.boomPool.find(v => !v.visible);
    if (!e) {
      if (this.boomPool.length < 16) {
        e = this.add.sprite(0, 0, 'explosion', 0).setDepth(32);
        e.on('animationcomplete', () => e!.setVisible(false));
        this.boomPool.push(e);
      }
    }
    if (e) e.setPosition(x, y).setScale(big ? 2.1 : 1.15)
      .setVisible(true).play('explode');
    this.burst(x, y, 0xff9a3d, big ? 30 : 15);
    if (qual.tier > 0) { this.sparks(x, y, 0xffc46b, big ? 18 : 9);
      this.smokeFx.setParticleTint(0x8a8f96);
      this.smokeFx.explode(this.fxN(big ? 12 : 6), x, y - 6); }
    if (big) this.ringFx(x, y, 0xffb03d, true);
  }

  // ---------------------------------------------------------- sinh địch / vật phẩm
  private spawnEnemy(type: string, x: number, y: number, letter?: string,
                     source: Enemy['spawnSource'] = 'dynamic') {
    // gỡ kẹt khi sinh: địch sinh bên trong gờ/tường đặc (vd dưới gờ đất)
    // sẽ bị chôn chân một chỗ — nâng lên mặt khối hoặc đẩy ra mép gần nhất
    if (!this.topDown && !['drone', 'carrier', 'turret'].includes(type)) {
      for (const pl of this.built.platforms) {
        if (pl.type !== 'solid' || pl.ground) continue;
        if (x > pl.x - 8 && x < pl.x + pl.w + 8 && y > pl.y + 6 && y <= GY + 4) {
          y = pl.y; break;
        }
      }
    }
    if (this.topDown) for (const o of this.built.tdObstacles)
      if (x > o.x - 24 && x < o.x + o.w + 24 && y > o.y - 24 && y < o.y + o.h + 24) x = 480;
    const e = new Enemy(this, type, x, y, save.difficulty === 2, letter, this.topDown);
    e.spawnSource = source; e.homeX = e.x; e.homeY = e.y;
    e.bornGraceUntil = this.time.now + 500;
    this.enemies.push(e);
    e.colliders.push(this.physics.add.collider(e, this.solids));
    if (!this.topDown)
      e.colliders.push(this.physics.add.collider(e, this.oneways, undefined,
        (_e, plat) => this.onewayCheck(e, plat as Phaser.GameObjects.TileSprite)));
    e.colliders.push(this.physics.add.overlap(this.bullets, e, (a: any, b: any) => this.bulletEnemy(this.asBullet(a, b), e)));
    for (const pl of this.players)
      e.colliders.push(this.physics.add.overlap(pl, e, () => {
        if (type !== 'carrier' && !pl.dead && this.time.now >= e.bornGraceUntil) this.hurtPlayer(pl, e.x);
      }));
    return e;
  }
  private pickupTex(letter: string) {
    return ['R', 'M', 'S', 'L', 'F', 'B', 'H'].includes(letter)
      ? 'pickup_' + letter : 'pickup';
  }
  private dropPickup(x: number, y: number, letter: string, placed = false) {
    if (placed) { this.dropPickupNow(x, y, letter, true); return; }
    if (this.pendingDrops.length < 8) this.pendingDrops.push({ x, y, letter });
  }
  private dropPickupNow(x: number, y: number, letter: string, placed = false) {
    try {
      const tex = this.pickupTex(letter);
      const pk = this.pickups.get(x, y, tex) as Phaser.Physics.Arcade.Sprite;
      if (!pk) return;
      pk.enableBody(true, x, y, true, true);
      pk.setTexture(tex).setDepth(14).setScale(1);
      const body = pk.body as Phaser.Physics.Arcade.Body;
      body.setSize(34, 30); body.setOffset(7, 7);
      body.setAllowGravity(!this.topDown);
      body.setMaxVelocity(0, 520); body.setBounce(0, 0);
      pk.setVelocity(0, placed ? 0 : -40);
      pk.setData('letter', letter); pk.setData('born', placed ? -1e12 : this.time.now); pk.setData('placed', placed);
      pk.setData('label', null);
    } catch { /* vật phẩm lỗi không được kéo sập cả trận */ }
  }
  private collectPickup(pk: Phaser.Physics.Arcade.Sprite, p: Player) {
    if (!pk.active || p.dead) return;
    const letter = pk.getData('letter') as string;
    pk.disableBody(true, true);
    this.addScore(500, pk.x, pk.y - 14, p.idx); sfx(this, 'pickup');
    if (letter === 'R') { p.rapid = true; this.showMsg('R · BẮN NHANH HƠN!'); }
    else if (letter === 'B') {
      p.barrierUntil = this.time.now + 10000; this.showMsg('B · KHIÊN BẤT TỬ 10 GIÂY!');
    } else if (letter === 'H') {
      this.run.hyper = Math.min(3, this.run.hyper + 1); this.refreshJumpBtn();
      this.showMsg('💣 +1 BOM HYPER (×' + this.run.hyper + ')');
    } else if (p.weapon === letter) {
      if (p.weaponLv < 2) { p.weaponLv = 2; sfx(this, 'extra', .7); }
      this.showMsg(letter + '★ LV2!');   // trùng ở Lv2 giữ Lv2, không tụt Lv1
    } else {
      p.weapon = letter; p.weaponLv = 1;
      this.showMsg(letter + ' · ' + (WEAPONS[letter]?.name ?? 'VŨ KHÍ').toUpperCase() + '!');
    }
    this.burst(pk.x, pk.y, 0xffd94d, 16); this.ringFx(pk.x, pk.y);
    this.sparks(pk.x, pk.y, 0xffd94d, 10);
  }
  private fireSplit(b: Phaser.Physics.Arcade.Sprite) {
    if (b.getData('kind') !== 'F') return;
    const lv2 = (b.getData('dmg') as number) > 2;
    for (let i = 0; i < 4; i++) {
      const ang = i * Math.PI / 2 + .4;
      const f = this.bullets.get(b.x, b.y, 'fireball') as Phaser.Physics.Arcade.Sprite;
      if (!f) continue;
      f.enableBody(true, b.x, b.y, true, true);
      f.setDepth(24).setScale(.65);
      (f.body as Phaser.Physics.Arcade.Body).setAllowGravity(false);
      f.setData({ dmg: lv2 ? 2 : 1, kind: 'f', pierce: false,
        owner: b.getData('owner'), vx: Math.cos(ang) * 330, vy: Math.sin(ang) * 330,
        bx: b.x, by: b.y, bx0: b.x, by0: b.y, born: this.time.now, hitIds: (f.getData('hitIds') as Set<number>) ?? new Set<number>(), bossHit: true, px: b.x, py: b.y });
      f.setVelocity(Math.cos(ang) * 330, Math.sin(ang) * 330);
      f.body!.setSize(14, 14);
    }
    this.burst(b.x, b.y, 0xff8a3d, 16);
  }
  private bulletBlock(bObj: Phaser.GameObjects.GameObject,
                      imgObj: Phaser.GameObjects.GameObject) {
    const b = bObj as Phaser.Physics.Arcade.Sprite;
    const img = imgObj as Phaser.GameObjects.Image;
    if (!b.active || !img.active) return;
    const hp = (img.getData('hp') as number) - (b.getData('dmg') as number);
    img.setData('hp', hp);
    sfx(this, 'hit', .45); this.sparks(b.x, b.y, 0xffd9a0, 6); this.burst(b.x, b.y, 0xc9a06a, 5); this.fireSplit(b);
    this.killBullet(b);
    if (hp <= 0) {   // thùng vỡ tung, mở đường đạn
      const c = img.getCenter();
      this.explodeAt(c.x, c.y);
      this.burst(c.x, c.y, 0x966f45, 22);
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
    if (!s || !b.active || s.hp <= 0) return;   // chống xử lý trùng 2 đường đạn
    s.hp -= b.getData('dmg') as number; this.fireSplit(b);
    sfx(this, 'hit', .5); this.burst(b.x, b.y, 0xffd94d, 6);
    this.killBullet(b);
    if (s.hp <= 0) {
      this.addScore(500, s.img.x, s.img.y - 40, b.getData('owner') ?? 0);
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
    e.hp -= b.getData('dmg') as number; this.fireSplit(b);
    e.flashHit(); sfx(this, 'hit', .45);
    this.sparks(b.x, b.y, 0xfff2cc, 7);
    this.killBullet(b);
    if (e.hp <= 0) this.killEnemy(e, b.getData('owner') ?? 0);
  }
  private killEnemy(e: Enemy, idx = 0) {
    if (e.getData('killed')) return;   // overlap + quét đoạn đạn cùng gọi
    e.setData('killed', true);
    this.addScore(ESTATS[e.type].score, e.x, e.y - (this.topDown ? 40 : 56), idx);
    this.explodeAt(e.x, e.y - (this.topDown ? 0 : 26));
    sfx(this, 'boom', .7);
    if (e.type === 'carrier' && e.letter) this.dropPickup(e.x, e.y - 16, e.letter);
    e.destroyAll();
    this.enemies = this.enemies.filter(v => v !== e);
  }

  // ---------------------------------------------------------- boss
  private spawnBoss() {
    this.bossSpawned = true;
    this.boss = new Boss(this, this.stage, this.built.arenaX, save.difficulty,
      this.topDown);
    // Luật Super C: ai cầm súng S thì máu boss +33% (1P/2P như nhau)
    if (this.players.some(p => p.weapon === 'S')) {
      this.boss.max = Math.ceil(this.boss.max * 1.33);
      this.boss.hp = this.boss.max;
    }
    const cam = this.cameras.main;
    cam.stopFollow();
    if (this.topDown) {
      this.tweens.add({ targets: cam, scrollY: 0, duration: 650,
        ease: 'Sine.easeInOut' });
      this.camMinY = 0;
    } else {
      this.tweens.add({ targets: cam, scrollX: this.built.arenaX, scrollY: 0, duration: 650,
        ease: 'Sine.easeInOut' }); this.camMinY = 0;
      cam.setBounds(this.built.arenaX - 200, -120, this.viewW() + 400, H + 240);
      const wall = this.add.rectangle(this.built.arenaX - 12, H / 2, 24, H, 0, 0);
      this.physics.add.existing(wall, true);
      for (const pl of this.players) this.physics.add.collider(pl, wall);
    }
    this.physics.add.overlap(this.bullets, this.boss, (a: any, b: any) => this.bulletBoss(this.asBullet(a, b)));
    for (const pl of this.players)
      this.physics.add.overlap(pl, this.boss, () => {
        if (!pl.dead) this.hurtPlayer(pl, this.boss!.x);
      });
    sfx(this, 'alarm'); this.showMsg('⚠ CẢNH BÁO ⚠');
    this.shake(280, .006);
  }
  private bulletBoss(bObj: Phaser.GameObjects.GameObject) {
    const b = bObj as Phaser.Physics.Arcade.Sprite, boss = this.boss;
    if (!boss || boss.dead || !b.active || b.getData('bossHit')) return;
    b.setData('bossHit', true);
    const dmg0 = b.getData('dmg') as number;
    const cr = boss.coreRect();
    const crit = !boss.shield && (cr.contains(b.x, b.y) ||
      this.segRect(b.getData('px') ?? b.x, b.getData('py') ?? b.y, b.x, b.y, cr.x, cr.y, cr.width, cr.height) ||
      // đạn chạm thân ngay trước lõi: đường bay kéo dài chạm lõi = chí mạng
      this.segRect(b.x, b.y, b.x + (b.getData('vx') ?? 0) * .35, b.y + (b.getData('vy') ?? 0) * .35, cr.x, cr.y, cr.width, cr.height));
    const dmg = crit ? dmg0 * 2 : boss.shield ? Math.floor(dmg0 / 2) : dmg0;
    this.fireSplit(b);
    boss.hp -= dmg; boss.flashHit(crit);
    sfx(this, 'hit', crit ? .8 : .5);
    this.sparks(b.x, b.y, crit ? 0xffe27a : 0xffd9a0, crit ? 14 : 7);
    if (crit) this.ringFx(b.x, b.y, 0xffe27a);
    this.floater(b.x, b.y - 18, crit ? 'CHÍ MẠNG -' + dmg : '-' + dmg,
      crit ? '#ffe27a' : '#ffd9a0', crit ? 20 : 15);
    this.killBullet(b);
    if (boss.hp <= 0) this.killBoss(b.getData('owner') ?? 0);
  }
  private killBoss(idx = 0) {
    const boss = this.boss!; if (boss.dead) return; boss.dead = true;
    boss.clearTint(); boss.setTint(0x555555); boss.core.setVisible(false);
    // Super C: hạ boss không tặng mạng; mạng thêm chỉ từ điểm
    this.showMsg('HẠ TRÙM! +1 MẠNG');
    this.addScore(5000, boss.x, boss.y - (this.topDown ? 120 : 300), idx);
    this.shake(520, .012); this.ringFx(boss.x, boss.y - 60, 0xffb03d, true);
    for (let i = 0; i < 7; i++)
      this.time.delayedCall(i * 170, () => {
        this.explodeAt(boss.x + (Math.random() - .5) * 150,
          boss.y - (this.topDown ? 60 : 40) - Math.random() * (this.topDown ? 120 : 220), true);
        sfx(this, 'boom_big', .9);
      });
    this.ebullets.children.each(c => { (c as Phaser.Physics.Arcade.Sprite).disableBody(true, true); return true; });
    [...this.enemies].forEach(e => this.killEnemy(e, idx));
    this.clearAt = this.time.now + 2800;
    save.unlocked = Math.max(save.unlocked, Math.min(8, this.stage + 2)); save.v3 = true;
    persist();
  }
  private stageCleared() {
    this.syncRun();
    if (this.stage >= 7) {
      this.state = 'victory'; this.menuSel = 0;
      stopMusic(this); persist(); this.showEnd(true);
    } else {
      this.scene.restart({ stage: this.stage + 1 });
    }
  }

  // ---------------------------------------------------------- người chơi bị thương
  private hurtPlayer(p: Player, fromX: number) {
    const now = this.time.now;
    if (p.dead || now < p.invulnUntil || now < p.barrierUntil || this.clearAt) return;
    if (DIFFS[save.difficulty].hp > 1 && p.hp > 1) {
      p.hp--; p.invulnUntil = now + 1700;
      if (this.topDown) p.setVelocity(p.x < fromX ? -170 : 170, 120);
      else p.setVelocity(p.x < fromX ? -150 : 150, -360);
      sfx(this, 'hurt'); this.burst(p.x, p.y - 30, 0xff5a5a, 12);
      this.shake(120, .004);
      return;
    }
    this.killPlayer(p, false);
  }
  private killPlayer(p: Player, fell: boolean) {
    if (p.dead) return;
    p.dead = true; this.deadAt[p.idx] = this.time.now;
    p.weapon = ''; p.weaponLv = 1; p.rapid = false; p.barrierUntil = 0;
    this.explodeAt(p.x, p.y - (this.topDown ? 0 : 28));
    sfx(this, 'boom', .8); sfx(this, 'death');
    p.anims.stop();
    if (!this.topDown) { p.rotation = 0; p.setOrigin(.5, 1); p.setTexture(p.idx ? 'player2_prone' : 'player_prone'); }
    p.arm.setVisible(false); p.muzzle.setVisible(false);
    if (fell) p.setVisible(false);
    if (this.topDown) p.setVelocity(0, 0);
    else p.setVelocity(p.face * -90, fell ? 0 : -330);
    this.time.delayedCall(1200, () => this.respawnOrGameOver(p));
  }
  /** Mặt đỡ thật dưới (x, fromY): trả cao độ mặt trên gần nhất trong
   *  [fromY-24, fromY+maxDrop], null nếu dưới là vực/nước. Bỏ thùng phá được. */
  private supportTop(x: number, fromY: number, maxDrop = 220): number | null {
    let best: number | null = null;
    for (const pl of this.built.platforms) {
      if (pl.block || pl.w < 56) continue;
      if (x < pl.x + 16 || x > pl.x + pl.w - 16) continue;
      if (pl.y < fromY - 24 || pl.y > fromY + maxDrop) continue;
      if (pl.y >= GY - 2 && this.built.waters.some(wz =>
          x > wz.x + 6 && x < wz.x + wz.w - 6)) continue;
      if (best === null || pl.y < best) best = pl.y;
    }
    for (const sl of this.built.slopes) {
      if (x < sl.x + 10 || x > sl.x + sl.w - 10) continue;
      const t = Phaser.Math.Clamp((x - sl.x) / sl.w, 0, 1);
      const surf = sl.y - sl.h * (sl.dir > 0 ? t : 1 - t);
      if (surf >= fromY - 24 && surf <= fromY + maxDrop &&
          (best === null || surf < best)) best = surf;
    }
    return best;
  }
  /** Ghi điểm đất an toàn khi đang đứng trên mặt đỡ thật (kể cả bục leo dọc) */
  private updateSafeGround(p: Player) {
    if (this.topDown || p.dead) return;
    const grounded = p.body!.blocked.down || p.body!.touching.down || p.externalGround;
    if (!grounded || Math.abs(p.body!.velocity.y) > 60) return;
    const top = this.supportTop(p.x, p.y - 6, 30);
    if (top !== null && Math.abs(top - p.y) <= 26) { p.safeX = p.x; p.safeY = top; }
  }
  /** Nút B: màn ngang = NHẢY (chữ B), màn trên-xuống KHÔNG nhảy nên
   *  hiện thẳng 💣×số bom hyper — người chơi tưởng nút nhảy làm xe tăng nổ. */
  private refreshJumpBtn() {
    const el = document.getElementById('btnJump'); if (!el) return;
    if (this.topDown) {
      el.innerHTML = 'BOM<small>×' + this.run.hyper + '</small>';
      el.title = 'B · Bom Hyper (còn ' + this.run.hyper + ')';
      el.style.fontSize = '15px';
    } else {
      el.textContent = 'B'; el.title = 'B · Nhảy'; el.style.fontSize = '';
    }
  }
  /** Điểm top-down có an toàn để hồi sinh/làm checkpoint không:
   *  xa địch + boss, không trong tường/thùng/bẫy. */
  private tdPointSafe(x: number, y: number, enemyDist = 230): boolean {
    if (x < 100 || x > W - 100 || y < 90 || y > this.built.len - 70) return false;
    if (this.boss && !this.boss.dead &&
        Math.hypot(x - this.boss.x, y - this.boss.y) < 300) return false;
    for (const e of this.enemies)
      if (e.active && e.type !== 'carrier' &&
          Math.hypot(x - e.x, y - e.y) < enemyDist) return false;
    for (const o of this.built.tdObstacles)
      if (x > o.x - 44 && x < o.x + o.w + 44 &&
          y > o.y - 44 && y < o.y + o.h + 44) return false;
    for (const t of this.built.tdTraps)
      if (x > t.x - 40 && x < t.x + t.w + 40 &&
          y > t.y - 40 && y < t.y + t.h + 40) return false;
    return true;
  }
  /** Checkpoint top-down: tiến thêm ~400px vào vùng trống mới ghi,
   *  chết hồi sinh ở đầu đoạn hiện tại, không dịch chuyển tới boss. */
  private updateTdCheckpoint(p: Player) {
    if (!this.topDown || p.dead || this.bossSpawned) return;
    if (p.safeY - p.y >= 400 && this.tdPointSafe(p.x, p.y, 260)) {
      p.safeX = p.x; p.safeY = p.y;
    }
  }
  /** Điểm hồi sinh top-down: sân boss -> cửa vào sân (y=540, cách boss
   *  ~240px, trong khung hình); ngoài sân -> cạnh đồng đội nếu an toàn,
   *  không thì checkpoint đoạn hiện tại, lùi dần xuống tìm chỗ trống.
   *  Trước đây sy=scrollY+420: chết ở sân boss (scrollY=0) hồi sinh y=420
   *  x=480, sát ngay dưới xe tăng boss (y=300) — lỗi người chơi báo. */
  private respawnPointTopDown(old: Player, partner?: Player): { x: number; y: number } {
    if (this.bossSpawned) return { x: old.idx ? 540 : 420, y: 540 };
    const tries: { x: number; y: number }[] = [];
    if (partner && !partner.dead)
      tries.push({ x: partner.x + (old.idx ? 70 : -70), y: partner.y + 60 },
        { x: partner.x, y: partner.y + 90 });
    tries.push({ x: old.safeX, y: old.safeY },
      { x: 480, y: old.safeY }, { x: 300, y: old.safeY }, { x: 660, y: old.safeY });
    for (const t of tries)
      for (let dy = 0; dy <= 480; dy += 60) {
        const y = Math.min(this.built.len - 120, t.y + dy);
        if (this.tdPointSafe(t.x, y)) return { x: t.x, y };
      }
    return { x: 480, y: this.built.len - 170 };
  }
  /** Điểm hồi sinh LUÔN có mặt đỡ: cạnh đồng đội (nếu đỡ được) ->
   *  đất an toàn gần nhất của chính mình -> bục/đất gần checkpoint nhất.
   *  Trước đây thả ở GY-190 cạnh đồng đội: màn 4 leo dọc không có đất
   *  bên dưới nên rơi vực lặp lại, trừ sạch mạng (video người chơi). */
  private respawnPoint(old: Player, partner?: Player): { x: number; y: number } {
    if (this.bossSpawned) {
      for (let x = this.built.arenaX + 60; x < this.built.len - 60; x += 20)
        if (!this.rectHitsSolid(x - 10, GY - 48, 20, 48)) return { x, y: GY };
      return { x: this.built.arenaX + 90, y: GY };
    }
    const tries: { x: number; y: number }[] = [];
    if (partner && !partner.dead) {
      tries.push({ x: partner.x - 56, y: partner.y }, { x: partner.x + 56, y: partner.y },
        { x: partner.x, y: partner.y });
    }
    tries.push({ x: old.safeX, y: old.safeY });
    for (const t of tries) {
      const top = this.supportTop(t.x, t.y - 10, 60);
      if (top !== null) return { x: t.x, y: top };
    }
    // quét mọi bục/đất: gần checkpoint + trong/gần khung hình nhất, đủ rộng đứng
    const anchorX = Math.max(old.checkpointX, this.viewLeft() + 90);
    let best: { x: number; y: number } | null = null, bd = 1e18;
    for (const pl of this.built.platforms) {
      if (pl.block || pl.w < 90) continue;
      const x = Phaser.Math.Clamp(anchorX, pl.x + 34, pl.x + pl.w - 34);
      if (this.supportTop(x, pl.y - 10, 30) === null) continue;
      const d = Math.abs(x - anchorX) + Math.abs(pl.y - old.safeY) * .6;
      if (d < bd) { bd = d; best = { x, y: pl.y }; }
    }
    return best ?? { x: 90, y: GY };
  }
  /** Camera nhảy theo điểm hồi sinh (kể cả cuộn XUỐNG ở màn leo dọc):
   *  không để nhân vật hồi sinh ngoài khung hình, không điều khiển được. */
  private snapCameraTo(x: number, y: number) {
    const cam = this.cameras.main;
    if (this.topDown) {
      // sân boss: camera khóa scrollY=0, hồi sinh ở cửa vào vẫn trong khung
      this.camMinY = this.bossSpawned ? 0
        : Phaser.Math.Clamp(y - H * .72, 0, this.built.len - H);
      cam.scrollY = this.camMinY; cam.scrollX = 0; return;
    }
    if (!this.bossSpawned) {
      const minScroll = (this.viewW() - W) / 2;
      this.camMinX = Phaser.Math.Clamp(x + 60 - W / 2, minScroll,
        this.built.len - W + minScroll);
      cam.scrollX = this.camMinX;
    }
    if (this.stage === 3) {
      this.camMinY = Phaser.Math.Clamp(y - H * .55, -560, 0);
      cam.scrollY = this.camMinY;
    }
  }
  private respawnOrGameOver(old: Player) {
    // timer 1,2s + watchdog 1,8s cùng gọi: lần hai old đã bị thay bằng
    // nhân vật mới — không chặn là trừ thêm 1 mạng và hồi sinh dịch chỗ
    if (this.respawnBusy[old.idx] || !old.dead ||
        this.players[old.idx] !== old) return;
    this.respawnBusy[old.idx] = true; this.deadAt[old.idx] = 0;
    try { this.doRespawnOrGameOver(old); }
    finally { this.respawnBusy[old.idx] = false; }
  }
  private doRespawnOrGameOver(old: Player) {
    const pr = this.run.players[old.idx];
    const partner = this.players.find(p => p !== old && !p.dead);
    if (pr.lives > 0) {
      pr.lives--;
      let sx: number, sy: number;
      if (this.topDown) {
        const pt = this.respawnPointTopDown(old, partner);
        sx = pt.x; sy = pt.y;
      } else {
        const pt = this.respawnPoint(old, partner);
        sx = pt.x; sy = pt.y;   // chân đặt đúng mặt đỡ, không thả rơi tự do
      }
      const checkpoint = old.checkpointX;
      // top-down giữ checkpoint đoạn cũ (hồi sinh cạnh đồng đội không
      // được kéo checkpoint nhảy vọt); sân boss/màn ngang lấy điểm mới
      const safeX = this.topDown && !this.bossSpawned ? old.safeX : sx;
      const safeY = this.topDown && !this.bossSpawned ? old.safeY : sy;
      const idx = old.idx;
      old.destroyAll();
      const p = new Player(this, sx, sy, idx, this.topDown);
      p.hp = DIFFS[save.difficulty].hp;
      p.invulnUntil = this.time.now + 3000;
      p.checkpointX = checkpoint;
      p.safeX = safeX; p.safeY = safeY;
      p.setVelocity(0, 0);
      this.plStuck[idx] = { x: sx, y: sy, at: 0 };
      // camera theo người hồi sinh nếu là người chơi thật / cả hai cùng chết
      this.snapCameraTo(sx, sy);
      this.players[idx] = p;
      if (idx === 0) this.player = p;
      this.setupPlayer(p);
      // Hồi sinh chỉ xóa ĐẠN địch cho công bằng (+ bất tử 3s ở trên):
      // địch còn sống, điểm sinh cố định và quân boss giữ nguyên như
      // Super Contra — không dọn sạch sân sau mỗi lần chết.
      this.ebullets.children.each(c => { (c as Phaser.Physics.Arcade.Sprite).disableBody(true, true); return true; });

    } else if (this.players.every(p => p.dead)) {
      this.state = 'gameover'; this.menuSel = 0;
      stopMusic(this); persist(); this.showEnd(false);
    } else {
      this.showMsg((old.idx + 1) + 'P HẾT MẠNG!');
      old.setVisible(false); old.arm.setVisible(false);
      if (old.body) (old.body as Phaser.Physics.Arcade.Body).enable = false;
    }
  }

  /** đoạn thẳng cắt hình chữ nhật — toán thuần, không tạo object (hot path) */
  private segRect(x0: number, y0: number, x1: number, y1: number,
                  rx: number, ry: number, rw: number, rh: number): boolean {
    if (x1 >= rx && x1 <= rx + rw && y1 >= ry && y1 <= ry + rh) return true;
    const dx = x1 - x0, dy = y1 - y0;
    let t0 = 0, t1 = 1;
    const clip = (p: number, q: number) => {
      if (p === 0) return q >= 0;
      const r = q / p;
      if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
      else { if (r < t0) return false; if (r < t1) t1 = r; }
      return true;
    };
    return clip(-dx, x0 - rx) && clip(dx, rx + rw - x0) &&
           clip(-dy, y0 - ry) && clip(dy, ry + rh - y0);
  }

  // ---------------------------------------------------------- vòng lặp chính
  /** Bước lên bậc thấp (<=64px: thùng, bậc bunker, mép dốc) thay vì kẹt
   *  vào cạnh khối như tường vô hình — video người chơi đi tới chỗ là đứng. */
  /** v5.8: mọi hình chữ nhật ĐẶC thật (có va chạm) của màn hiện tại. */
  private solidRects(): { x: number; y: number; w: number; h: number }[] {
    return this.topDown ? this.built.tdObstacles
      : this.built.platforms.filter(pl => pl.type === 'solid');
  }
  private rectHitsSolid(x: number, y: number, w: number, h: number,
                        except?: object): boolean {
    for (const pl of this.solidRects()) {
      if (pl === except) continue;
      if (x < pl.x + pl.w - 1 && x + w > pl.x + 1 &&
          y < pl.y + pl.h - 1 && y + h > pl.y + 1) return true;
    }
    return false;
  }
  /** v5.8 lưới an toàn chống đi xuyên/đứng trong vật cản: nếu thân nhân
   *  vật lọt vào khối đặc (bước lên bậc dịch chuyển, đứng dậy khi nằm,
   *  camera kẹp vị trí, hồi sinh) thì đẩy ra theo trục lún nông nhất.
   *  Đứng trên mặt khối (chân chạm mặt trên) không bị đẩy. */
  private depenetrate(p: Player) {
    const b = p.body as Phaser.Physics.Arcade.Body;
    for (let iter = 0; iter < 3; iter++) {
      let moved = false;
      for (const pl of this.solidRects()) {
        const ox = Math.min(b.x + b.width, pl.x + pl.w) - Math.max(b.x, pl.x);
        const oy = Math.min(b.y + b.height, pl.y + pl.h) - Math.max(b.y, pl.y);
        if (ox <= .5 || oy <= .5) continue;
        let dx = 0, dy = 0;
        if (!this.topDown && b.y + b.height - pl.y < 18 && b.velocity.y >= -60)
          dy = -oy;                       // đang đáp/đứng trên mặt khối
        else if (ox < oy)
          dx = (b.x + b.width / 2 < pl.x + pl.w / 2 ? -ox : ox);
        else
          dy = (b.y + b.height / 2 < pl.y + pl.h / 2 ? -oy : oy);
        p.x += dx; p.y += dy; b.position.x += dx; b.position.y += dy;
        if (b.prev) { b.prev.x += dx; b.prev.y += dy; }
        if (dx && Math.sign(b.velocity.x) === -Math.sign(dx)) b.velocity.x = 0;
        if (dy < 0 && b.velocity.y > 0) b.velocity.y = 0;
        if (dy > 0 && b.velocity.y < 0) b.velocity.y = 0;
        moved = true;
      }
      if (!moved) break;
    }
  }
  /** v5.8: dự đoán phía khách cũng phải chặn vật đặc như host — bản cũ
   *  predX/predY chạy thẳng xuyên tường/thùng rồi mới bị host kéo về. */
  private clampPred(prone: boolean) {
    const hw = this.topDown ? 15 : prone ? 23 : 10;
    const hh = this.topDown ? 15 : prone ? 18 : 48;
    for (let iter = 0; iter < 3; iter++) {
      let moved = false;
      for (const pl of this.solidRects()) {
        const top = this.topDown ? this.predY - hh : this.predY - hh;
        const bot = this.topDown ? this.predY + hh : this.predY;
        const ox = Math.min(this.predX + hw, pl.x + pl.w) -
                   Math.max(this.predX - hw, pl.x);
        const oy = Math.min(bot, pl.y + pl.h) - Math.max(top, pl.y);
        if (ox <= .5 || oy <= .5) continue;
        if (!this.topDown && bot - pl.y < 14 && this.predVy >= 0 &&
            !this.predJumping) {
          this.predY = pl.y; this.predGroundY = pl.y;   // đứng trên mặt khối
        } else if (ox < oy) {
          this.predX += this.predX < pl.x + pl.w / 2 ? -ox : ox;
        } else if (this.topDown) {
          this.predY += this.predY < pl.y + pl.h / 2 ? -oy : oy;
        } else if (top < pl.y + pl.h / 2) {   // đầu đụng trần khối
          this.predY += oy; if (this.predVy < 0) this.predVy = 0;
        } else this.predY -= oy;
        moved = true;
      }
      if (!moved) break;
    }
  }
  private stepUp(p: Player, inp: InputState) {
    const b = p.body as Phaser.Physics.Arcade.Body;
    if (p.prone || !(b.blocked.down || p.externalGround)) return;
    const dir = inp.right && b.blocked.right ? 1 : inp.left && b.blocked.left ? -1 : 0;
    if (!dir || Math.abs(b.velocity.y) > 140) return;
    for (const pl of this.built.platforms) {
      if (pl.type !== 'solid') continue;
      const rise = p.y - pl.y;
      if (rise < 8 || rise > 76) continue;
      const edgeNear = dir > 0
        ? pl.x >= p.x - 10 && pl.x <= p.x + 44
        : pl.x + pl.w <= p.x + 10 && pl.x + pl.w >= p.x - 44;
      if (!edgeNear) continue;
      // v5.8: chỉ bước lên khi chỗ đáp trống thật — bản cũ dịch chuyển
      // thẳng lên mặt bậc kể cả khi phía trên có tường/khối khác, nhân
      // vật lọt vào trong vật cản rồi đi xuyên qua nó.
      if (this.rectHitsSolid(p.x - 10, pl.y - 1 - 48, 20, 48, pl)) continue;
      const vx = b.velocity.x;
      p.y = pl.y - 1; b.reset(p.x, p.y);
      b.setVelocity(Math.abs(vx) > 60 ? vx : dir * 190, 0);
      p.externalGround = true;
      return;
    }
  }
  private slopeSnap(obj: { x: number; y: number }, body: Phaser.Physics.Arcade.Body,
                    feetOffset: number): boolean {
    for (const sl of this.built.slopes) {
      if (obj.x < sl.x - 4 || obj.x > sl.x + sl.w + 4) continue;
      const t = Phaser.Math.Clamp((obj.x - sl.x) / sl.w, 0, 1);
      const surf = sl.y - sl.h * (sl.dir > 0 ? t : 1 - t);
      const feet = obj.y + feetOffset;
      if (feet >= surf - 26 && feet <= surf + 30 && body.velocity.y >= -60) {
        // KHÔNG body.reset(): reset mỗi frame xóa chuyển động ngang vừa tích
        // lũy -> nhân vật/địch đứng im tại chân dốc (lỗi kẹt trong video).
        const dy = (surf - feetOffset) - obj.y;
        obj.y += dy; body.position.y += dy; if (body.prev) body.prev.y += dy;
        body.velocity.y = 0;
        body.blocked.down = true;
        return true;
      }
    }
    return false;
  }

  update(time: number, delta: number) {
    this.frameNo++;
    if (qual.update(delta, time)) this.applyQuality();
    if (this.netRole === 'guest') { this.guestUpdate(time); return; }
    const cam = this.cameras.main;
    if (qual.tier === 2 || (this.frameNo & 1) === 0) {
      for (const ws of this.waterSprites) ws.tilePositionX += delta * .045;
      if (!this.topDown) {
        this.far.tilePositionX = cam.scrollX * .18;
        if (qual.tier > 0) this.mid.tilePositionX = cam.scrollX * .45;
      }
    }
    if (this.state === 'intro') {
      // đồng hồ scene chưa chạy lúc create (introAt=0): chốt mốc ở frame
      // đầu, nếu không điều kiện chờ bị coi là quá hạn và trận bắt đầu ngay
      if (!this.introAt) this.introAt = time;
      if (this.netRole === 'host') {
        // v5.6: chờ khách tải xong màn này rồi đếm 3-2-1 chung; quá 7 giây
        // không thấy khách sẵn sàng mới tự bắt đầu (không kẹt màn giới thiệu)
        if (this.countdownUntil) {
          this.drawCountdown(time);
          if (time >= this.countdownUntil) this.beginPlay();
        } else if (this.guestReadyStage === this.stage) this.startCountdown();
        else if (time - this.introAt > 7000) this.beginPlay();
      } else if (time - this.introAt > 3600) this.beginPlay();
      this.emitHud(); return;
    }
    if (this.state !== 'play') { this.emitHud(); return; }
    // thả vật phẩm NGOÀI callback va chạm vật lý: tạo sprite ngay trong
    // overlap (bắn vỡ capsule) là đường đơ người chơi báo — xếp hàng, thả ở đây
    if (this.pendingDrops.length) {
      const drops = this.pendingDrops.splice(0);
      for (const d of drops) this.dropPickupNow(d.x, d.y, d.letter);
    }
    // Watchdog chống đơ: chết quá 1,8s mà chưa hồi sinh/hết mạng -> ép xử lý
    for (const p of this.players)
      if (p.dead && this.deadAt[p.idx] && time - this.deadAt[p.idx] > 1800 &&
          !(this.run.coop && this.run.players[p.idx].lives <= 0 &&
            this.players.some(q => q !== p && !q.dead)))
        this.respawnOrGameOver(p);
    const diff = DIFFS[save.difficulty];
    // Trần địch chỉ tính địch gần khung hình: địch cố định ở xa (chưa giết,
    // người chơi chết/hồi sinh lùi lại) không được chặn spawner ở chỗ hiện tại.
    let alive = 0;
    for (const e of this.enemies) {
      if (!e.active || e.type === 'carrier') continue;
      const near = this.topDown
        ? e.y > this.viewTop() - 520 && e.y < this.viewTop() + this.viewH() + 520
        : e.x > this.viewLeft() - 560 && e.x < this.viewRight() + 560;
      if (near) alive++;
    }
    // Luật 2P kiểu Super C: hai khẩu súng -> địch dày hơn ~30%
    const cap2p = this.run.coop ? Math.ceil(diff.maxAlive * 1.3) : diff.maxAlive;
    const maxAlive = qual.tier === 0 ? Math.max(5, cap2p - 3) : cap2p; // tier1 không đổi mật độ địch
    const earlyRamp = time - this.playAt < 6000;

    // ---- người chơi (1P/2P) ----
    this.players.forEach((p, i) => {
      const inp = this.readInput(i);
      if (p.dead) {
        // mượn mạng: hết mạng + đồng đội còn dự trữ + Bắn&Nhảy cùng lúc
        const partner = this.players.find(q => q !== p && !q.dead);
        if (this.run.coop && partner && this.run.players[i].lives <= 0 &&
            this.run.players[partner.idx].lives > 0 && inp.shoot && inp.jump) {
          this.run.players[partner.idx].lives--;
          this.run.players[i].lives = 1;
          this.showMsg((i + 1) + 'P MƯỢN 1 MẠNG!');
          sfx(this, 'extra');
          this.respawnOrGameOver(p);
        }
        this.prevJumpBtn[i] = inp.jump;
        return;
      }
      // F: giữ để nạp cầu lửa khổng lồ, thả ra mới bắn
      if (p.weapon === 'F') {
        if (inp.shoot && !p.prevShoot) p.chargeStart = time;
        if (!inp.shoot && p.prevShoot && p.chargeStart) {
          const held = time - p.chargeStart;
          p.chargeStart = 0;
          const inpShoot = { ...inp, shoot: true };
          if (held >= 900) {
            const m = p.muzzlePos(inpShoot);
            const b = this.bullets.get(m.x, m.y, 'fireball') as Phaser.Physics.Arcade.Sprite;
            if (b) {
              b.enableBody(true, m.x, m.y, true, true);
              b.setDepth(24).setScale(3.2).setRotation(m.ang);
              (b.body as Phaser.Physics.Arcade.Body).setAllowGravity(false);
              b.setData({ dmg: 14, kind: 'F', pierce: false, owner: p.idx,
                vx: Math.cos(m.ang) * 460, vy: Math.sin(m.ang) * 460,
                bx: m.x, by: m.y, bx0: m.x, by0: m.y, born: time, hitIds: (b.getData('hitIds') as Set<number>) ?? new Set<number>(), bossHit: false });
              b.setVelocity(Math.cos(m.ang) * 460, Math.sin(m.ang) * 460);
              b.body!.setSize(44, 44);
              p.muzzleUntil = time + 80; p.shootAt = time + 350;
              sfx(this, 'shoot_f', .9);
              this.showMsg('🔥 CẦU LỬA KHỔNG LỒ!');
            }
          } else this.tryShoot(p, inpShoot);
        }
        inp.shoot = false;   // chặn bắn thường trong lúc nạp
      }
      p.prevShoot = inp.shoot || p.chargeStart > 0;
      if (this.topDown) {
        p.updateTopDown(time, inp);
        // lao vào tường top-down: tự trượt ngang tìm khe, không chôn chân
        const pb = p.body as Phaser.Physics.Arcade.Body;
        if ((inp.up && pb.blocked.up) || (inp.down && pb.blocked.down))
          p.setVelocityX(p.body!.velocity.x + (p.x < 480 ? 150 : -150));
        if ((inp.left && pb.blocked.left) || (inp.right && pb.blocked.right))
          p.setVelocityY(p.body!.velocity.y - 150);
        if (inp.jump && !this.prevJumpBtn[i]) this.fireHyper(p);
        this.updateTdCheckpoint(p);
        p.x = Phaser.Math.Clamp(p.x, 86, W - 86);
        p.y = Phaser.Math.Clamp(p.y, 60, this.built.len - 50);
        this.depenetrate(p);
      } else {
        p.externalGround = this.slopeSnap(p, p.body as Phaser.Physics.Arcade.Body, 0);
        const wasProne = p.prone;
        p.updatePlayer(time, inp, () => this.oneways.some(pl =>
          Math.abs(p.y - pl.y) < 6 && p.x > pl.x - 6 && p.x < pl.x + pl.width + 6));
        // v5.8: đứng dậy từ nằm mà đầu/thân lọt vào khối đặc (trần thấp,
        // sát tường) thì nằm lại, không xuyên qua vật cản.
        if (wasProne && !p.prone &&
            this.rectHitsSolid(p.x - 10, p.y - 48, 20, 48)) p.setProne(true);
        this.stepUp(p, inp);
        this.depenetrate(p);
        // v5.8: BỎ tự nhảy qua vật cản khi giữ hướng 0,8s — người chơi
        // không bấm nhảy mà nhân vật tự vượt tường trông như đi xuyên
        // vật cản. Tường đặc phải chặn; muốn qua thì người chơi tự nhảy.
        p.x = Phaser.Math.Clamp(p.x,
          this.bossSpawned ? this.built.arenaX + 14 : 14, this.built.len - 24);
        this.updateSafeGround(p);
        // rơi khỏi khung hình là chết (màn leo dọc camera đã cuộn lên:
        // rơi xuống đất cũ dưới khung hình sẽ kẹt không thấy nhân vật)
        const fallLimit = Math.min(H + 90, this.viewTop() + this.viewH() + 70);
        if (p.y > fallLimit && this.supportTop(p.x, p.y, 260) === null) this.killPlayer(p, true);
        if (!p.dead && p.y > 522 && this.built.waters.some(wz =>
            p.x > wz.x && p.x < wz.x + wz.w)) {
          this.splashFx.explode(this.fxN(30), p.x, 506);
          this.ringFx(p.x, 506, 0x7fd0f2);
          this.killPlayer(p, true);
        }
        if (Math.abs(p.body!.velocity.x) > 230 &&
            (p.body!.blocked.down || p.externalGround) &&
            Math.floor(time / 110) !== Math.floor((time - delta) / 110))
          this.dust(p.x - p.face * 12, p.y);
      }
      this.prevJumpBtn[i] = inp.jump;
    });
    const lead = this.alivePlayers()[0] ?? this.player;
    let maxX = -1e9, minY = 1e9;
    for (const p of this.players) if (p.x > maxX) maxX = p.x;
    for (const p of this.alivePlayers()) if (p.y < minY) minY = p.y;

    // ---- camera + leash ----
    if (this.topDown) {
      if (!this.bossSpawned) {
        let backY = 0; for (const p of this.alivePlayers()) if (p.y > backY) backY = p.y;
        const target = Phaser.Math.Clamp(backY - H * .72, 0, this.built.len - H);
        this.camMinY = Math.min(this.camMinY, target);
        cam.scrollY += (this.camMinY - cam.scrollY) * .12;
        cam.scrollX = 0;
      }
      for (const p of this.alivePlayers()) {
        p.y = Phaser.Math.Clamp(p.y, this.viewTop() + 46, this.viewTop() + this.viewH() - 40);
        p.x = Phaser.Math.Clamp(p.x, 86, W - 86);
      }
    } else if (!this.bossSpawned) {
      // LOCK-SCROLL: camera chỉ tiến, không lùi; người chơi bị chặn ở mép trái
      // 2P: màn hình chỉ cuộn khi CẢ HAI cùng tiến (theo người đi sau),
      // người đi trước bị chặn ở mép phải như Super C gốc.
      let backX = lead.x; for (const p of this.alivePlayers()) if (p.x < backX) backX = p.x;
      // solo: camera theo người chơi; online 2 người thật: cả hai cùng tiến
      const focus = this.run.coop ? backX + 180 : lead.x + lead.face * 72;
      const minScroll = (this.viewW() - W) / 2;
      const target = Phaser.Math.Clamp(focus - W / 2, minScroll,
        this.built.len - W + minScroll);
      this.camMinX = Math.max(this.camMinX, target);
      cam.scrollX += (this.camMinX - cam.scrollX) * .12;
      if (cam.scrollX < this.camMinX - 2) cam.scrollX = this.camMinX - 2;
      for (const p of this.alivePlayers()) {
        p.x = Phaser.Math.Clamp(p.x, this.viewLeft() + 26, this.viewRight() - 26);
        this.depenetrate(p);   // v5.8: kẹp camera không đẩy xuyên vật cản
      }
      if (this.stage === 3) {   // leo dọc: lên theo, qua đỉnh thì xuống theo
        const midY = this.alivePlayers().reduce((a, p) => a + p.y, 0) /
          Math.max(1, this.alivePlayers().length);
        const ty = Phaser.Math.Clamp(midY - H * .55, -560, 0);
        const descending = lead.x > 4080 || midY > 90;
        this.camMinY = descending ? ty : Math.min(this.camMinY, ty);
        cam.scrollY += (this.camMinY - cam.scrollY) * .12;
      } else cam.scrollY = 0;
    }

    // ---- sinh địch ----
    if (this.topDown) {
      for (const sp of this.built.tdSpawns) {
        if (sp.done) continue;
        // Điểm cố định KHÔNG bị bỏ qua vĩnh viễn khi camera nhảy (vào sân
        // boss scrollY về 0) hay khi đầy trần địch: chờ tới khi vào vùng
        // kích hoạt hai phía (kể cả hồi sinh lùi lại) rồi mới sinh, 1 lần.
        if (sp.y > this.viewTop() - 160 &&
            sp.y < this.viewTop() + this.viewH() + 100 && alive < maxAlive) {
          sp.done = true; alive++;
          this.spawnEnemy(sp.type, sp.x, sp.y, undefined, 'fixed');
        }
      }
      // dòng địch liên tục từ mép trên (Super C top-down không bao giờ trống)
      if (!this.bossSpawned && time >= this.runnerAt && alive < maxAlive && minY > 900) {
        this.runnerAt = time + (this.stage === 5 ? 3100 : 3600) *
          (save.difficulty === 0 ? 1.35 : save.difficulty === 2 ? .75 : 1) /
          (this.run.coop ? 1.3 : 1);
        const xs = [140, 480, 820][Math.floor(Math.random() * 3)] + (Math.random() * 80 - 40);
        const behind = Math.random() < .25;
        const ty2 = behind ? this.viewTop() + this.viewH() + 40 : this.viewTop() - 40;
        const kind = this.stage === 5
          ? (Math.random() < .6 ? 'hopper' : 'spitter')
          : (Math.random() < .7 ? 'runner' : 'shooter');
        if (this.tdPointSafe(xs, ty2)) this.spawnEnemy(kind, xs, ty2);
      }
      if (!this.bossSpawned && minY < 860) this.spawnBoss();
      this.updateTdTraps(time);
    } else {
      for (const sp of this.built.spawns) {
        if (sp.done) continue;
        // Như top-down: điểm cố định chờ sinh, không mất hẳn vì đầy trần
        // địch/camera lướt qua; chết hồi sinh lùi lại vẫn gặp lại địch này.
        if (sp.x > this.viewLeft() - 160 && sp.x < this.viewRight() + 70 &&
            alive < maxAlive) {
          sp.done = true; alive++;
          this.spawnEnemy(sp.type, sp.x, sp.y, undefined, 'fixed');
        }
      }
      // cục bay mang vũ khí: 1 người tối đa 1 cục, 2 người tối đa 2 cục
      let carriersAlive = 0;
      for (const e of this.enemies) if (e.active && e.type === 'carrier') carriersAlive++;
      for (const c of this.built.carriers)
        if (!c.done && maxX > c.x - 620 &&
            carriersAlive < this.run.players.length) {
          c.done = true; carriersAlive++;
          this.spawnEnemy('carrier', this.viewRight() + 60, this.viewTop() + 150, c.letter);
        }
      for (const t of this.built.trickles) {
        if (t.spawned >= t.max || maxX < t.triggerX || this.bossSpawned) continue;
        if (time >= t.nextAt && alive < maxAlive) {
          t.nextAt = time + t.everyMs; t.spawned++;
          this.spawnEnemy(t.type, Math.max(t.x, this.viewRight() + 40), t.y);
        }
      }
      if (!this.bossSpawned && maxX > this.built.arenaX + 110) this.spawnBoss();
      // lính chạy tràn từ hai mép màn hình liên tục (kiểu Contra)
      if (!this.bossSpawned && time >= this.runnerAt && alive < maxAlive) {
        const base = [3100, 0, 2700, 3000, 2600, 0, 2350, 2200][this.stage] || 2200;
        this.runnerAt = time + base *
          (save.difficulty === 0 ? 1.35 : save.difficulty === 2 ? .75 : 1) *
          (earlyRamp ? 1.6 : 1) / (this.run.coop ? 1.3 : 1);
        const fromLeft = Math.random() < (this.stage >= 4 ? .45 : .35) && this.viewLeft() > 200;
        const sx = fromLeft ? this.viewLeft() - 40 : this.viewRight() + 40;
        const sy = lead.y > 200 ? GY : lead.y;
        const r = Math.random();
        const kind = this.stage === 7 ? (r < .45 ? 'hopper' : r < .8 ? 'spitter' : 'runner')
          : this.stage === 6 ? (r < .5 ? 'runner' : r < .8 ? 'shooter' : 'hopper')
          : this.stage >= 2 && r > .7 ? 'shooter' : 'runner';
        this.spawnEnemy(kind, sx, sy);
        if (this.stage >= 5 && Math.random() < .15 && alive + 1 < maxAlive)
          this.spawnEnemy(kind, sx + (fromLeft ? -70 : 70), sy);
      }
      this.updateTraps(time);
    }

    // ---- địch (ctx dùng chung, không cấp phát mỗi địch mỗi frame) ----
    if (!this.enemyCtx) {
      this.enemyCtx = { playerX: 0, playerY: 0, playerDead: false, diff,
        stage: this.stage,
        fire: (en: Enemy, speed: number, ang: number, grav = 0) => {
          if (this.topDown) {
            this.enemyFire(en.x + Math.cos(ang) * 34, en.y + Math.sin(ang) * 34,
              speed, ang, grav);
          } else {
            const dir = this.enemyCtx!.playerX > en.x ? 1 : -1;
            const gy = en.type === 'turret' ? en.y - 32 : en.type === 'drone' ? en.y - 22
              : en.type === 'spitter' ? en.y - 34 : en.y - 46;
            this.enemyFire(en.x + dir * 30, gy, speed, ang, grav);
          }
        } };
    }
    const ctx = this.enemyCtx;
    ctx.diff = diff; ctx.stage = this.stage;
    // tách làn: địch không chồng lên nhau thành một cục khi gặp vật cản
    for (let a = 0; a < this.enemies.length; a++) {
      const ea = this.enemies[a];
      if (!ea.active || ['turret', 'sniper', 'carrier', 'drone'].includes(ea.type)) continue;
      for (let b2 = a + 1; b2 < this.enemies.length; b2++) {
        const eb = this.enemies[b2];
        if (!eb.active || ['turret', 'sniper', 'carrier', 'drone'].includes(eb.type)) continue;
        const dx = eb.x - ea.x, dy = eb.y - ea.y;
        const minD = this.topDown ? 46 : 40;
        if (Math.abs(dx) < minD && Math.abs(dy) < (this.topDown ? 46 : 56)) {
          const push = (minD - Math.abs(dx)) / 2 * (dx >= 0 ? 1 : -1);
          for (const [en, ddx] of [[ea, -push * .6], [eb, push * .6]] as const) {
            en.x += ddx; const bb = en.body as Phaser.Physics.Arcade.Body;
            if (bb) { bb.position.x += ddx; if (bb.prev) bb.prev.x += ddx; } }
          if (this.topDown && Math.abs(dy) < 30) { ea.y -= 6; eb.y += 6;
            for (const [en, ddy] of [[ea, -6], [eb, 6]] as const) {
              const bb = en.body as Phaser.Physics.Arcade.Body;
              if (bb) { bb.position.y += ddy; if (bb.prev) bb.prev.y += ddy; } } }
        }
      }
    }
    for (let ei = this.enemies.length - 1; ei >= 0; ei--) {
      const e = this.enemies[ei];
      if (!e.active) continue;
      // Địch cố định quá xa khung hình: về điểm nhà ngủ, không đuổi
      // xuyên map dồn cục, cũng không bị xóa — quay lại gần là thức.
      if (e.spawnSource === 'fixed') {
        const far = this.topDown
          ? e.y > this.viewTop() + this.viewH() + 900 || e.y < this.viewTop() - 900
          : e.x < this.viewLeft() - 1000 || e.x > this.viewRight() + 1000;
        if (far) {
          if (!e.dormant) { e.dormant = true;
            e.body!.reset(e.homeX, e.homeY); e.setVelocity(0, 0);
            (e.body as Phaser.Physics.Arcade.Body).enable = false;
            e.arm?.setVisible(false); e.laser?.clear(); }
          continue;
        }
        if (e.dormant) { e.dormant = false; e.arm?.setVisible(true);
          (e.body as Phaser.Physics.Arcade.Body).enable = true; }
      }
      const tgt = this.nearestPlayer(e.x, e.y);
      ctx.playerX = tgt.x; ctx.playerY = tgt.y; ctx.playerDead = tgt.dead;
      e.updateEnemy(time, ctx);
      e.antiStuck(time, ctx);
      if (!this.topDown) {
        this.slopeSnap(e, e.body as Phaser.Physics.Arcade.Body, 0);
        // địch tự bước lên bậc thấp như người chơi, không dồn cục dưới gờ
        const eb2 = e.body as Phaser.Physics.Arcade.Body;
        if (['runner', 'shooter', 'hopper', 'spitter'].includes(e.type) &&
            (eb2.blocked.down || eb2.touching.down) &&
            (eb2.blocked.left || eb2.blocked.right)) {
          const dirE = eb2.blocked.right ? 1 : -1;
          for (const pl of this.built.platforms) {
            if (pl.type !== 'solid') continue;
            const rise = e.y - pl.y;
            if (rise < 8 || rise > 40) continue;
            const near = dirE > 0 ? pl.x >= e.x - 10 && pl.x <= e.x + 44
              : pl.x + pl.w <= e.x + 10 && pl.x + pl.w >= e.x - 44;
            if (near && !this.rectHitsSolid(e.x - 12, pl.y - 1 - 64, 24, 64, pl)) { e.y = pl.y - 1; eb2.reset(e.x, e.y);
              eb2.setVelocity(dirE * 170, 0); break; }
          }
        }
      }
      // Địch cố định/quân boss KHÔNG biến mất vì kẹt, ra ngoài khung hình
      // hay người chơi chết-hồi sinh (lỗi sân xe tăng màn 2: camera về
      // scrollY=0 nên mọi địch y>800 bị dọn, chỉ còn boss). Kẹt cứng thì
      // đưa về điểm nhà; rơi vực thì đặt lại điểm nhà. Chỉ địch tràn màn
      // hình (dynamic) mới rút lui khi ra xa, đợt mới tràn vào thay.
      if (e.stuckCount >= 4 && (e.x < this.viewLeft() - 60 || e.x > this.viewRight() + 60 ||
          (this.topDown && (e.y < this.viewTop() - 60 || e.y > this.viewTop() + this.viewH() + 60)))) {
        if (e.spawnSource === 'dynamic') {
          e.destroyAll(); this.enemies.splice(ei, 1); continue;
        }
        e.stuckCount = 0;
        e.body!.reset(e.homeX, e.homeY); e.setVelocity(0, 0);
        continue;
      }
      if (!this.topDown && e.y > H + 180) {
        if (e.spawnSource === 'dynamic') {
          e.destroyAll(); this.enemies.splice(ei, 1); continue;
        }
        e.body!.reset(e.homeX, e.homeY); e.setVelocity(0, 0); continue;
      }
      const gone = e.spawnSource === 'dynamic' && e.type !== 'carrier' && (this.topDown
        ? e.y > cam.scrollY + H + 420 || e.y < cam.scrollY - 700
        : e.x < this.viewLeft() - 460 || e.x > this.viewRight() + 900);
      if (gone || (e.type === 'carrier' && e.x < this.viewLeft() - 200)) { e.destroyAll(); this.enemies.splice(ei, 1); }
    }

    // ---- boss ----
    if (this.boss && !this.boss.dead) {
      const tgt = this.nearestPlayer(this.boss.x, this.boss.y);
      this.boss.updateBoss(delta, {
        playerX: tgt.x, playerY: tgt.y, playerDead: tgt.dead,
        arenaX: this.built.arenaX,
        // trần quân boss chỉ tính quân boss gọi: địch cố định còn sót
        // không được chặn boss gọi thêm quân sau khi người chơi chết
        minions: this.enemies.reduce((n, e) =>
          n + (e.active && e.spawnSource === 'boss' ? 1 : 0), 0),
        shoot: (x, y, ang, speed, grav = 0) =>
          this.enemyFire(x, y, speed, ang, grav, grav > 900),
        spawnMinion: (type, x, y) => this.spawnEnemy(type, x, y, undefined, 'boss'),
      });
      if (!this.topDown) {
        const br = this.boss.beamRect(this.built.arenaX);
        for (const p of this.alivePlayers()) {
          if (br && Phaser.Geom.Intersects.RectangleToRectangle(br,
              new Phaser.Geom.Rectangle(p.x - 8, p.y - (p.prone ? 18 : 62),
                16, p.prone ? 18 : 62)))
            this.hurtPlayer(p, this.boss.x);
        }
        if (this.boss.beam && this.boss.beam.t <= 55 &&
            Math.floor(time / 400) !== Math.floor((time - delta) / 400))
          this.showMsg(this.boss.beam.low ? '⚠ NHẢY LÊN!' : '⚠ ĐỨNG YÊN — TIA CAO!');
      }
    }

    // ---- đạn người chơi (cầu lửa xoắn) ----
    this.bullets.children.each(c => {
      const b = c as Phaser.Physics.Arcade.Sprite;
      if (!b.active) return true;
      const age = time - (b.getData('born') as number);
      const out = this.topDown
        ? b.y < cam.scrollY - 90 || b.y > cam.scrollY + H + 90 || b.x < -60 || b.x > W + 60
        : b.x < this.viewLeft() - 90 || b.x > this.viewRight() + 140;
      const traveled = Math.hypot(b.x - (b.getData('bx0') ?? b.x), b.y - (b.getData('by0') ?? b.y));
      if (traveled > 900 || age > 4000 || out) { b.disableBody(true, true); return true; }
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
      // vệt đạn (tracer) chỉ tier cao, 1 hạt/viên mỗi ~2 khung
      if (qual.tier === 2 && (this.frameNo & 1) === 0 &&
          b.getData('kind') !== 'F')
        this.sparkFx.emitParticleAt(b.x, b.y, 1);
      // quét đoạn đạn bay (chống xuyên mục tiêu khi fps thấp / đạn nhanh)
      const px = (b.getData('px') as number) ?? b.x;
      const py = (b.getData('py') as number) ?? b.y;
      const minX = Math.min(px, b.x) - 8, maxX2 = Math.max(px, b.x) + 8;
      const minY = Math.min(py, b.y) - 8, maxY2 = Math.max(py, b.y) + 8;
      let consumed = false;
      for (const e of this.enemies) {
        if (!b.active) { consumed = true; break; }
        if (!e.active || !e.body) continue;
        const eb = e.body as Phaser.Physics.Arcade.Body;
        if (eb.x > maxX2 || eb.x + eb.width < minX ||
            eb.y > maxY2 || eb.y + eb.height < minY) continue;   // broadphase
        if (this.segRect(px, py, b.x, b.y,
            eb.x - 4, eb.y - 4, eb.width + 8, eb.height + 8)) {
          this.bulletEnemy(b, e);
          if (!b.active) { consumed = true; break; }
        }
      }
      if (!consumed && b.active && this.boss && !this.boss.dead && this.boss.body) {
        const bb = this.boss.body as Phaser.Physics.Arcade.Body;
        if (this.segRect(px, py, b.x, b.y, bb.x, bb.y, bb.width, bb.height))
          this.bulletBoss(b);
      }
      if (b.active) for (const sn of this.sensors) {
        if (this.segRect(px, py, b.x, b.y, sn.img.x - 26, sn.img.y - 36, 52, 72)) {
          this.bulletSensor(b, sn.img); break;
        }
      }
      b.setData({ px: b.x, py: b.y });
      return true;
    });

    // ---- đạn địch trúng người chơi ----
    if (!this.clearAt) {
      this.ebullets.children.each(c => {
        const b = c as Phaser.Physics.Arcade.Sprite;
        if (!b.active) return true;
        const epx = (b.getData('px') as number) ?? b.x;
        const epy = (b.getData('py') as number) ?? b.y;
        for (const p of this.alivePlayers()) {
          const hx = this.topDown ? p.x - 11 : p.x - 6;
          const hy = this.topDown ? p.y - 11 : p.y - (p.prone ? 16 : 44);
          const hw = this.topDown ? 22 : 12;
          const hh = this.topDown ? 22 : p.prone ? 14 : 42;
          if (this.segRect(epx, epy, b.x, b.y, hx, hy, hw, hh)) {
            b.disableBody(true, true); this.hurtPlayer(p, b.x); return true; }
        }
        const out = this.topDown
          ? b.y < cam.scrollY - 100 || b.y > cam.scrollY + H + 100 || b.x < -60 || b.x > W + 60
          : b.x < this.viewLeft() - 100 || b.x > this.viewRight() + 150 || b.y > H + 60;
        b.setData({ px: b.x, py: b.y });
        if (out) b.disableBody(true, true);
        return true;
      });
    }

    // ---- vật phẩm / khiên ----
    this.pickups.children.each(c => {
      const pk = c as Phaser.Physics.Arcade.Sprite;
      if (!pk.active) return true;
      const body = pk.body as Phaser.Physics.Arcade.Body;
      if (body.velocity.y > 520) body.setVelocityY(520);
      pk.setScale(1 + Math.sin(time * .008) * .06);
      if (qual.tier === 2 && Math.floor(time / 420) !== Math.floor((time - delta) / 420))
        this.sparks(pk.x, pk.y - 8, 0xffe9a8, 2);
      if (!pk.getData('placed') && time - (pk.getData('born') as number) > 20000) pk.disableBody(true, true);
      else if (!this.topDown && pk.y > H + 90) {
        const top = this.supportTop(pk.x, GY - 10, 30);
        if (top !== null) { pk.setPosition(pk.x, top - 20); pk.setVelocity(0, 0); }
        else pk.disableBody(true, true);
      }
      return true;
    });
    let anyBarrier = false;
    for (const p of this.alivePlayers()) if (time < p.barrierUntil) anyBarrier = true;
    if (anyBarrier || this.barrierDrawn) this.barrierGfx.clear();
    this.barrierDrawn = anyBarrier;
    for (const p of this.alivePlayers()) {
      if (time < p.barrierUntil) {
        this.barrierGfx.lineStyle(3, 0x6ef3ff, .65 + .3 * Math.sin(time * .02));
        if (this.topDown) this.barrierGfx.strokeCircle(p.x, p.y, 42);
        else this.barrierGfx.strokeEllipse(p.x, p.y - (p.prone ? 10 : 26),
          76, p.prone ? 52 : 92);
      }
    }
    if (this.clearAt && time >= this.clearAt) { this.clearAt = 0; this.stageCleared(); }
    this.emitHud();
  }

  private updateTdTraps(time: number) {
    const draw = time >= this.trapDrawAt;
    if (draw) this.trapDrawAt = time + 120;
    for (const { g, t } of this.tdTrapImgs) {
      if (!draw) {
        // bỏ qua vẽ, vẫn kiểm tra sát thương/chậm bên dưới bằng cyc
        const cyc0 = ((time / 2600) + t.phase) % 1;
        if (t.kind === 'sink') {
          for (const p of this.alivePlayers())
            if (p.x > t.x && p.x < t.x + t.w && p.y > t.y && p.y < t.y + t.h)
              p.setVelocity(p.body!.velocity.x * .55, p.body!.velocity.y * .55);
        } else if (cyc0 > .45 && cyc0 < .8) {
          for (const p of this.alivePlayers())
            if (p.x > t.x && p.x < t.x + t.w && p.y > t.y && p.y < t.y + t.h)
              this.hurtPlayer(p, p.x + 10);
        }
        continue;
      }
      g.clear();
      const cyc = ((time / 2600) + t.phase) % 1;
      if (t.kind === 'sink') {
        g.fillStyle(0x1c2b38, .9); g.fillRect(t.x, t.y, t.w, t.h);
        g.lineStyle(3, 0x8cdcff, .5); g.strokeRect(t.x, t.y, t.w, t.h);
        g.fillStyle(0x8cdcff, .25);
        for (let i = 0; i < 5; i++)
          g.fillCircle(t.x + 30 + i * (t.w - 60) / 4,
            t.y + t.h / 2 + Math.sin(time * .004 + i) * 12, 9);
        for (const p of this.alivePlayers())
          if (p.x > t.x && p.x < t.x + t.w && p.y > t.y && p.y < t.y + t.h)
            p.setVelocity(p.body!.velocity.x * .55, p.body!.velocity.y * .55);
      } else {
        const active = cyc > .45 && cyc < .8, warn = cyc > .3 && cyc <= .45;
        g.fillStyle(active ? 0x5a1620 : warn ? 0x4a2c14 : 0x2c2c34, .92);
        g.fillRect(t.x, t.y, t.w, t.h);
        g.fillStyle(active ? 0xe8f4ff : 0x8a97a5, 1);
        const n = Math.floor(t.w / 36);
        for (let i = 0; i < n; i++) {
          const sx = t.x + 18 + i * 36, sy = t.y + t.h / 2;
          const r = active ? 13 : warn ? 8 : 4;
          g.fillTriangle(sx - r, sy + r, sx + r, sy + r, sx, sy - r);
        }
        if (active) for (const p of this.alivePlayers())
          if (p.x > t.x && p.x < t.x + t.w && p.y > t.y && p.y < t.y + t.h)
            this.hurtPlayer(p, p.x + 10);
      }
    }
  }

  private updateTraps(time: number) {
    for (const t of this.trapImgs) {
      const cyc = ((time / 2600) + t.phase) % 1;
      if (t.kind === 'flame') {
        const active = cyc > .45 && cyc < .8;
        const warn = cyc > .3 && cyc <= .45;
        t.img.setAlpha(active ? 1 : warn ? .55 : .22)
          .setScale(1, active ? 1 : warn ? .45 : .22);
        if (active) for (const p of this.alivePlayers())
          if (Math.abs(p.x - t.x) < 24 && p.y > t.y - 96 && p.y <= t.y + 4)
            this.hurtPlayer(p, t.x);
      } else if (t.kind === 'spike') {
        for (const p of this.alivePlayers())
          if (Math.abs(p.x - t.x) < 28 && p.y > t.y - 26 && p.y <= t.y + 4 &&
              (p.body!.blocked.down || p.externalGround))
            this.hurtPlayer(p, t.x);
      } else if (t.kind === 'rock') {
        const near = this.alivePlayers().some(p => Math.abs(p.x - t.x) < 420);
        if (near && time >= t.nextAt) {
          t.nextAt = time + 2800;
          const warn = this.add.text(t.x, GY - 150, '⚠', { fontSize: '26px' })
            .setOrigin(.5).setDepth(30);
          this.tweens.add({ targets: warn, alpha: .2, duration: 160,
            yoyo: true, repeat: 3, onComplete: () => warn.destroy() });
          this.time.delayedCall(750, () => {
            if (this.state === 'play')
              this.enemyFire(t.x, -14, 130, Math.PI / 2, 1150, true);
          });
        }
      }
    }
  }

  private emitHud() {
    if (this.netRole === 'host' && this.time.now >= this.snapAt) {
      // v5.6: P2P ping thấp gửi 50Hz (gói gọn ~750B, kênh trực tiếp chịu
      // tốt) cho hình khách bám sát host; MQTT giữ nhịp thích ứng cũ.
      this.snapAt = this.time.now + (net.transport === 'p2p'
        ? (net.rtt > 170 ? 33 : 20)
        : net.rtt > 300 ? 66 : net.rtt > 170 ? 50 : 40);
      netSend(this.buildSnap());
    }
    const sig = this.run.players.map((pr, i) =>
      pr.score + ',' + pr.lives + ',' + this.players[i].hp + ',' +
      this.players[i].weapon + this.players[i].weaponLv + (this.players[i].rapid ? 1 : 0)
    ).join('|') + '#' + this.run.hyper + '#' +
      (this.boss && !this.boss.dead ? this.boss.hp : 0) + '#' +
      (this.time.now < this.msgUntil ? this.msg : '');
    if (sig === this.hudSig && this.time.now < this.hudAt) return;
    this.hudSig = sig; this.hudAt = this.time.now + 250;
    this.game.events.emit('hud', {
      players: this.players.map((p, i) => ({
        score: this.run.players[i].score, lives: this.run.players[i].lives,
        hp: p.hp, weapon: p.weapon, weaponLv: p.weaponLv, rapid: p.rapid })),
      showHp: DIFFS[save.difficulty].hp > 1, stage: this.stage,
      hyper: this.run.hyper,
      bossHp: this.boss && !this.boss.dead ? this.boss.hp : 0,
      bossMax: this.boss && !this.boss.dead ? this.boss.max : 0,
      msg: this.time.now < this.msgUntil ? this.msg : '',
    });
  }

  // ---------------------------------------------------------- overlay / menu trong game
  private startCountdown() {
    if (this.countdownUntil || this.state !== 'intro') return;
    this.countdownStartAt = this.time.now; this.countdownUntil = this.time.now + 2700;
    netSend({ t: 'act', a: 'countdown', ms: 2700 });
  }
  private drawCountdown(time: number) {
    if (!this.countdownUntil) return;
    const left = this.countdownUntil - time;
    const n = left > 0 ? Math.min(3, Math.ceil(left / 900)) : 0;
    if (!this.countdownTxt) {
      this.countdownTxt = this.add.text(W / 2, 250, '', {
        fontFamily: 'Arial', fontSize: '110px', color: '#ffd94d',
        fontStyle: 'bold' }).setOrigin(.5).setScrollFactor(0).setDepth(70)
        .setShadow(4, 4, 'rgba(0,0,0,.7)', 0, true, true);
      // bù zoom camera như overlay để số không bị thu nhỏ/lệch
      const oz = this.zoom();
      this.countdownTxt.setScale(1 / oz)
        .setPosition(W / 2, H / 2 - 40 / oz);
    }
    const label = n > 0 ? String(n) : 'ĐI!';
    if (this.countdownTxt.text !== label) {
      this.countdownTxt.setText(label);
      sfx(this, n > 0 ? 'hit' : 'pickup', .7);
    }
  }
  private beginPlay() {
    if (this.state !== 'intro') return;
    this.beginAt = this.time.now; this.countdownUntil = 0; this.countdownTxt?.destroy(); this.countdownTxt = null;
    this.state = 'play'; this.overlayMenuY = 0; this.overlay.removeAll(true);
    document.body.classList.add('inplay');
    this.playAt = this.time.now;
    this.runnerAt = this.time.now + 2600;   // 10 giây đầu nhẹ tay
    for (const p of this.players)
      p.invulnUntil = Math.max(p.invulnUntil, this.time.now + 1800);
  }
  private showIntro() {
    this.overlay.removeAll(true);
    const dim = this.add.rectangle(0, 0, W, H, 0x000000, 1).setOrigin(0);
    const st = STAGES[this.stage];
    const mono = (x: number, y: number, txt: string, size: number,
                  color = '#ffffff', origin = .5) =>
      this.add.text(x, y, txt, { fontFamily: '"Courier New",monospace',
        fontSize: size + 'px', color, fontStyle: 'bold' }).setOrigin(origin, .5);
    const hi = Math.max(save.high, ...this.run.players.map(p => p.score));
    const items = [dim,
      mono(W / 2, 108, 'HI  SCORE', 34),
      mono(W / 2, 152, String(hi).padStart(6, '0'), 34),
      mono(120, 224, '1P  SCORE', 30, '#ffffff', 0),
      mono(120, 268, String(this.run.players[0].score).padStart(6, '0'), 30, '#ffffff', 0),
      mono(120, 312, 'REST  ' + String(this.run.players[0].lives).padStart(2, '0'), 30, '#8cdcff', 0),
    ];
    if (this.run.players[1]) items.push(
      mono(W - 120, 224, '2P  SCORE', 30, '#ffffff', 1),
      mono(W - 120, 268, String(this.run.players[1].score).padStart(6, '0'), 30, '#ffffff', 1),
      mono(W - 120, 312, 'REST  ' + String(this.run.players[1].lives).padStart(2, '0'), 30, '#ffc4b8', 1));
    items.push(mono(W / 2, 404, 'AREA  ' + (this.stage + 1), 38, '#ffe27a'));
    items.push(mono(W / 2, 448, st.name.split('·')[1]?.trim() ?? '', 22, '#bfe8ff'));
    const hint = mono(W / 2, 498,
      (this.topDown ? 'NHÌN TỪ TRÊN XUỐNG · NÚT 💣 = BOM HYPER · ' : '') +
      'BẤM PHÍM / CHẠM ĐỂ BẮT ĐẦU', 16, '#9fd4f2');
    items.push(hint);
    this.tweens.add({ targets: hint, alpha: .25, duration: 550, yoyo: true, repeat: -1 });
    this.overlay.add(items);
  }
  private menuItems(): Item[] {
    if (this.state === 'pause') return [
      { label: '▶ CHƠI TIẾP', act: () => this.resumeGame() },
      { label: 'CHƠI LẠI MÀN NÀY', act: () => {
        this.run.players.forEach((pr,i)=>{ const sn=this.stageStartSnap[i];
          if(sn){pr.score=sn.score;pr.lives=sn.lives;pr.nextExtra=sn.nextExtra;}
          pr.weapon='';pr.weaponLv=1;pr.rapid=false; });
        this.scene.restart({ stage: this.stage }); } },
      { label: 'VỀ MENU CHÍNH', act: () => this.toMenu() }];
    if (this.state === 'gameover') {
      const items: Item[] = [];
      if (this.run.continues > 0) items.push({
        label: 'TIẾP TỤC (còn ' + this.run.continues + ' lượt)', act: () => {
          this.run.continues--;
          for (const pr of this.run.players) {
            pr.lives = DIFFS[save.difficulty].lives;
            pr.score = 0; pr.nextExtra = 30000;
            pr.weapon = ''; pr.weaponLv = 1; pr.rapid = false;
          }
          this.run.hyper = Math.max(this.run.hyper, 1);
          this.scene.restart({ stage: this.stage }); } });
      items.push({ label: 'CHƠI LẠI TỪ ĐẦU', act: () => {
        this.registry.set('run', newRun(this.run.coop, this.run.online ?? null));
        this.scene.restart({ stage: 0 }); } });
      items.push({ label: 'VỀ MENU CHÍNH', act: () => this.toMenu() });
      return items;
    }
    return [
      { label: '▶ CHƠI LẠI', act: () => {
        this.registry.set('run', newRun(this.run.coop, this.run.online ?? null));
        this.scene.restart({ stage: 0 }); } },
      { label: 'VỀ MENU CHÍNH', act: () => this.toMenu() }];
  }
  private drawOverlayMenu(title: string, titleColor: string, sub: string, y0: number) {
    this.overlayMenuY = y0;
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
      bg.on('pointerover', (ptr: Phaser.Input.Pointer) => { if (ptr.wasTouch) return; if (this.menuSel !== i) {
        this.menuSel = i; this.refreshOverlay(); } });
      const tap = () => { this.menuSel = i; this.activateMenu(); };
      bg.on('pointerdown', tap); bg.on('pointerup', tap);
      this.overlay.add([bg, label]);
    });
  }
  private refreshOverlay() {
    if (this.state === 'pause') this.drawOverlayMenu('TẠM DỪNG', '#ffd94d', '', 220);
    else if (this.state === 'gameover') this.showEnd(false);
    else if (this.state === 'victory') this.showEnd(true);
  }
  private showEnd(won: boolean) {
    resetTouch();
    document.body.classList.remove('playing', 'inplay');
    if (!won) {
      this.drawOverlayMenu('HẾT MẠNG!', '#ff5a5a',
        'Điểm của bạn: ' + this.run.players[0].score + ' · Cao nhất: ' + save.high, 268);
      return;
    }
    if (this.creditsShown && this.overlayMenuY) return;
    this.creditsShown = true;
    // ending: trực thăng thoát + credits cuộn (chạm/phím để bỏ qua)
    this.overlayMenuY = 0;
    this.overlay.removeAll(true);
    const sky = this.add.rectangle(0, 0, W, H, 0x0a2438, 1).setOrigin(0);
    const sun = this.add.circle(790, 110, 52, 0xffd94d, .9);
    const heli = this.add.image(120, 300, 'boss_heli').setScale(.85).setFlipX(true);
    const hero = this.add.sprite(120, 356, 'player', 0).setScale(.8);
    this.tweens.add({ targets: [heli, hero], x: 760, y: '-=150',
      duration: 5200, ease: 'Sine.easeInOut' });
    this.tweens.add({ targets: heli, y: '+=12', duration: 420,
      yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    const title = this.add.text(W / 2, 74, '🏆 CHIẾN THẮNG! 🏆', {
      fontFamily: 'Arial', fontSize: '44px', color: '#ffd94d',
      fontStyle: 'bold' }).setOrigin(.5)
      .setShadow(3, 3, 'rgba(0,0,0,.6)', 0, true, true);
    const credits = this.add.text(W / 2, 560, [
      'Hang ổ ngoài hành tinh đã bị phá hủy.',
      'Chiến binh thép rút lui bằng trực thăng khi bình minh lên.',
      '',
      'ĐIỂM 1P: ' + this.run.players[0].score +
        (this.run.players[1] ? '   ĐIỂM 2P: ' + this.run.players[1].score : ''),
      'CAO NHẤT: ' + save.high,
      '',
      '— CHIẾN BINH THÉP ' + VERSION.split(' ')[0] + ' —',
      'Thiết kế & lập trình: Phaser 3 + TypeScript',
      'Đồ họa pixel-art gốc · Âm thanh tổng hợp',
      'Cảm ơn bạn đã chơi!',
    ].join('\n'), { fontFamily: 'Arial', fontSize: '20px', color: '#eaf6ff',
      align: 'center', lineSpacing: 10 }).setOrigin(.5, 0);
    this.tweens.add({ targets: credits, y: 150, duration: 6500, ease: 'Linear' });
    this.overlay.add([sky, sun, heli, hero, title, credits]);
    this.time.delayedCall(6800, () => {
      if (this.state === 'victory' && !this.overlayMenuY) this.drawOverlayMenu('🏆 CHIẾN THẮNG! 🏆',
        '#ffd94d', 'ĐIỂM: ' + this.run.players[0].score +
        ' · CAO NHẤT: ' + save.high, 330);
    });
  }
  private activateMenu() {
    if (this.time.now - this.lastMenuActAt < 220) return;  // chống kích hoạt đôi down+up
    this.lastMenuActAt = this.time.now;
    if (this.netRole === 'guest') { netSend({ t: 'act', a: 'enter', sel: this.menuSel }); return; }
    const it = this.menuItems()[this.menuSel];
    if (it) { sfx(this, 'hit', .5); it.act(); }
  }
  private pauseGame() {
    if (this.state !== 'play') return;
    this.state = 'pause'; this.menuSel = 0;
    resetTouch();   // thả mọi ngón đang giữ joystick/nút -> nút menu nhận chạm sạch
    sfx(this, 'hit', .8);
    this.physics.world.pause(); pauseMusic(this);
    document.body.classList.remove('playing', 'inplay');
    this.refreshOverlay();
  }
  private resumeGame() {
    this.state = 'play'; this.overlayMenuY = 0;
    this.physics.world.resume(); resumeMusic(this);
    document.body.classList.add('playing', 'inplay');
    this.overlay.removeAll(true);
  }
  togglePause() {
    if (this.state === 'play') this.pauseGame();
    else if (this.state === 'pause') this.resumeGame();
  }
  private toMenu() {
    persist();
    document.body.classList.remove('playing', 'inplay', 'ingame');
    if (this.netRole) closeNet();
    stopMusic(this);
    this.physics.world.resume();
    this.scene.start('Menu');
  }
  private onKey(code: string) {
    if (this.netRole === 'guest' && code !== 'KeyM' && code !== 'KeyF') {
      if (code === 'KeyP' || code === 'Escape') netSend({ t: 'act', a: 'pause', paused: this.state !== 'pause' });
      else if (code === 'ArrowUp' || code === 'KeyW') netSend({ t: 'act', a: 'up' });
      else if (code === 'ArrowDown' || code === 'KeyS') netSend({ t: 'act', a: 'down' });
      else if (['Enter', 'Space', 'KeyJ', 'KeyK'].includes(code) &&
               this.state !== 'play')
        // v5.7: Space/J/K là phím NHẢY/BẮN khi đang chơi — bản cũ vẫn
        // gửi 'enter' cho chủ phòng, chủ kích hoạt menu CHƠI LẠI giữa
        // trận: nhân vật giật/tele, nhảy như đơ (video người chơi).
        netSend({ t: 'act', a: this.state === 'intro' ? 'begin' : 'enter' });
      return;
    }
    if (code === 'KeyM') {
      save.settings.sound = !save.settings.sound; persist();
      toast(save.settings.sound ? 'Đã bật tiếng' : 'Đã tắt tiếng'); return;
    }
    if (code === 'KeyF') { window.dispatchEvent(new Event('cbt-full')); return; }
    if (this.state === 'intro') {
      if (code === 'Escape' || code === 'KeyP') return;
      if (!this.netRole && this.time.now - this.introAt > 1000) this.beginPlay(); return;
    }
    if (this.state === 'play') {
      if (code === 'KeyP' || code === 'Escape') this.pauseGame(); return;
    }
    if (this.state === 'pause' && (code === 'KeyP' || code === 'Escape')) {
      this.resumeGame(); return;
    }
    if (this.state === 'victory' && !this.overlayMenuY) {
      this.drawOverlayMenu('🏆 CHIẾN THẮNG! 🏆', '#ffd94d',
        'ĐIỂM: ' + this.run.players[0].score + ' · CAO NHẤT: ' + save.high, 330); return; }
    const items = this.menuItems();
    if (code === 'ArrowUp' || code === 'KeyW') {
      this.menuSel = (this.menuSel - 1 + items.length) % items.length; this.refreshOverlay();
    } else if (code === 'ArrowDown' || code === 'KeyS') {
      this.menuSel = (this.menuSel + 1) % items.length; this.refreshOverlay();
    } else if (['Enter', 'Space', 'KeyJ', 'KeyK'].includes(code)) this.activateMenu();
  }


  // ---------------------------------------------------------- online 2 người
  private hostAct(m: any) {
    if (!m || m.t !== 'act') return;
    if (m.a === 'pause') { if (typeof m.paused === 'boolean') { if (m.paused && this.state==='play') this.pauseGame(); else if (!m.paused && this.state==='pause') this.resumeGame(); } else this.togglePause(); }
    else if (m.a === 'readyStage') {
      if (typeof m.stage === 'number') this.guestReadyStage = m.stage;
    }
    else if (m.a === 'begin') { this.guestReadyStage = this.stage; }
    else if (m.a === 'up' || m.a === 'down') {
      const items = this.menuItems();
      this.menuSel = (this.menuSel + (m.a === 'up' ? -1 : 1) + items.length) % items.length;
      this.refreshOverlay();
    } else if (m.a === 'enter') {
      if (this.state === 'play') return;   // v5.7: enter giữa trận = phím nhảy khách
      if (typeof m.sel === 'number') this.menuSel = m.sel;
      if (this.state === 'intro') { this.guestReadyStage = this.stage; this.startCountdown(); } else this.activateMenu();
    }
  }
  private buildSnap() {
    // v5.4 snapshot gọn: chỉ thực thể gần khung hình, mã số thay chuỗi
    // texture/type, sensors/blocks chỉ gửi khi đổi (trước đây gửi toàn bộ
    // địch cả map + mọi block dạng chuỗi 15 lần/giây).
    const cam = this.cameras.main, r = Math.round;
    const vl = this.viewLeft() - 300, vr = this.viewRight() + 300;
    const vt = this.viewTop() - 300, vb = vt + this.viewH() + 600;
    const near = (x: number, y: number) => x > vl && x < vr && y > vt && y < vb;
    const bullets: any[] = [], ebullets: any[] = [], pickups: any[] = [];
    this.bullets.children.each(c => { const b = c as Phaser.Physics.Arcade.Sprite;
      if (b.active && near(b.x, b.y)) bullets.push([TEX_CODE[b.texture.key] ?? 0,
        r(b.x), r(b.y), r(b.rotation * 50), r(b.scaleX * 50)]);
      return true; });
    this.ebullets.children.each(c => { const b = c as Phaser.Physics.Arcade.Sprite;
      if (b.active && near(b.x, b.y))
        ebullets.push([TEX_CODE[b.texture.key] ?? 1, r(b.x), r(b.y)]);
      return true; });
    this.pickups.children.each(c => { const b = c as Phaser.Physics.Arcade.Sprite;
      if (b.active && near(b.x, b.y)) pickups.push([r(b.x), r(b.y), b.getData('letter')]);
      return true; });
    const sensors = this.sensors.map(v => [r(v.img.x), r(v.img.y), v.letter]);
    const blocks = this.blocks.filter(b => b.active).map(b => r(b.x) + ',' + r(b.y));
    const staticSig = sensors.length + ':' + blocks.length + ':' +
      (blocks[0] || '') + (sensors[0] ? sensors[0][0] : '');
    const sendStatic = staticSig !== this.lastStaticSig ||
      (++this.snapCount % 50 === 0);   // làm mới mỗi ~2s phòng mất gói
    if (sendStatic) this.lastStaticSig = staticSig;
    const snap: any = { t: 'snap', stage: this.stage, state: this.state,
      menuSel: this.menuSel, continues: this.run.continues, hyper: this.run.hyper,
      camX: r(cam.scrollX), camY: r(cam.scrollY),
      msg: this.time.now < this.msgUntil ? this.msg : '',
      players: this.players.map((pl, i) => ({ x: r(pl.x), y: r(pl.y), face: pl.face,
        prone: pl.prone, dead: pl.dead, frame: Number(pl.frame.name) || 0,
        alpha: Math.round(pl.alpha * 20) / 20,
        weapon: pl.weapon, lv: pl.weaponLv, rapid: pl.rapid, hp: pl.hp,
        score: this.run.players[i].score, lives: this.run.players[i].lives,
        barrier: this.time.now < pl.barrierUntil, td: pl.tdDir,
        vy: Math.round(pl.body?.velocity.y ?? 0),
        // v5.7: touching.down mới là đứng trên bục/đất (blocked chỉ
        // biên thế giới) — thiếu nó khách không biết host đã đáp bục,
        // dự đoán rơi xuyên bục rồi giật ngược lên.
        gr: !!(pl.body?.blocked.down || pl.body?.touching.down ||
          pl.externalGround) })),
      enemies: this.enemies.filter(e => e.active && near(e.x, e.y)).map(e =>
        [ETYPE_CODE[e.type] ?? 0, r(e.x), r(e.y), e.flipX ? 1 : 0,
         Number(e.frame.name) || 0, r(e.rotation * 50), e.letter || '',
         (e as any)._nid ?? ((e as any)._nid = ++this.netIdSeq),
         e.type === 'sniper' ? r(((e as any).aimAng ?? 0) * 50) : 999,
         e.arm ? r(e.arm.rotation * 50) : 999]),
      bullets, ebullets, pickups,
      boss: this.boss ? { x: r(this.boss.x), y: r(this.boss.y), hp: this.boss.hp,
        max: this.boss.max, dead: this.boss.dead, shield: this.boss.shield,
        coreX: r(this.boss.core.x), coreY: r(this.boss.core.y),
        beam: this.boss.beam ? [this.boss.beam.low ? 1 : 0, r(this.boss.beam.t)] : null,
        warn: this.boss.warnings.map(w => r(w.x)) } : null };
    if (sendStatic) { snap.sensors = sensors; snap.blocks = blocks; }
    return snap;
  }
  private guestUpdate(time: number) {
    // phím: gửi ngay khi đổi + nhịp tim 20Hz (gói bitmask rất nhỏ, mất
    // một gói thì 50ms sau có gói mới — hết trễ phím do chờ nhịp tim cũ)
    const inpNow = this.readInput(0);
    const inpBits = (inpNow.left ? 1 : 0) | (inpNow.right ? 2 : 0) |
      (inpNow.up ? 4 : 0) | (inpNow.down ? 8 : 0) | (inpNow.shoot ? 16 : 0) |
      (inpNow.jump ? 32 : 0) | (inpNow.aimLock ? 64 : 0) |
      ((inpNow as any).proneDown ? 128 : 0);
    if (String(inpBits) !== this.lastInputJson || time >= this.inputAt) {
      this.lastInputJson = String(inpBits);
      // P2P: nhịp tim phím 60Hz; MQTT giữ 20Hz tránh nghẽn broker
      this.inputAt = time + (net.transport === 'p2p' ? 16 : 50);
      netSend({ t: 'input', inp: inpNow });
    }
    // v5.6: báo chủ phòng đã tải xong màn giới thiệu (lặp tới khi đếm)
    if (this.state === 'intro' && !this.countdownUntil &&
        time >= this.readySentAt) {
      this.readySentAt = time + 400;
      netSend({ t: 'act', a: 'readyStage', stage: this.stage });
    }
    if (this.countdownUntil) { this.drawCountdown(time);
      if (time > this.countdownUntil + 900) { this.countdownUntil = 0;
        this.countdownTxt?.destroy(); this.countdownTxt = null; } }
    const latest = this.lastSnap;
    if (!latest) { return; }
    // v5.4 nội suy theo jitter thật + NGOẠI SUY khi gói chậm: bản cũ đệm
    // cố định 110ms, gói tới trễ là hình đứng yên rồi nhảy vọt (rubber-band
    // trong video dù FPS 60). Nay đệm = 70..170ms theo jitter, quá đệm thì
    // đi tiếp theo vận tốc snapshot cuối tối đa 120ms.
    let s = latest;
    const buf = this.snapBuf;
    if (buf.length >= 2 && latest.state === 'play') {
      // v5.6: ping P2P thấp (28-43ms như video) đệm chỉ 30-45ms thay vì
      // 70-170ms cũ — đệm thừa chính là delay cảm nhận dù ping đã thấp.
      const delay = net.transport === 'p2p' && net.rtt < 70
        ? Math.min(45, Math.max(30, 26 + this.snapJitter * .9))
        : Math.min(170, Math.max(70, 65 + this.snapJitter * 1.6));
      const renderAt = performance.now() - delay;
      let a = buf[buf.length - 2], b = buf[buf.length - 1];
      if (renderAt <= buf[0].at) { a = b = buf[0]; }
      else for (let i = 0; i < buf.length - 1; i++)
        if (buf[i].at <= renderAt && buf[i + 1].at >= renderAt) {
          a = buf[i]; b = buf[i + 1]; break;
        }
      if (a.s.stage === b.s.stage) {
        const span = Math.max(1, b.at - a.at);
        // f>1 = ngoại suy. v5.7 giới hạn +40ms (bản cũ +120ms với span
        // 20ms là nhân vận tốc lên 7 lần: nhân vật không ai điều khiển
        // cũng bị ngoại suy trượt đi rồi giật về — "tự di chuyển/tele").
        const f = Math.min(1 + 40 / span, Math.max(0, (renderAt - a.at) / span));
        const lerp = (u: number, v: number) => u + (v - u) * f;
        s = { ...b.s,
          camX: lerp(a.s.camX, b.s.camX), camY: lerp(a.s.camY, b.s.camY),
          players: b.s.players.map((bp: any, i: number) => {
            const ap = a.s.players[i];
            return ap && !bp.dead && !ap.dead
              ? { ...bp, x: lerp(ap.x, bp.x), y: lerp(ap.y, bp.y) } : bp;
          }),
          enemies: b.s.enemies.map((be: any[]) => {
            const ae = a.s._eMap?.get(be[7]);
            return ae ? [be[0], lerp(ae[1], be[1]), lerp(ae[2], be[2]),
              be[3], be[4], be[5], be[6], be[7]] : be;
          }),
          boss: b.s.boss && a.s.boss ? { ...b.s.boss,
            x: lerp(a.s.boss.x, b.s.boss.x), y: lerp(a.s.boss.y, b.s.boss.y),
            coreX: lerp(a.s.boss.coreX, b.s.boss.coreX),
            coreY: lerp(a.s.boss.coreY, b.s.boss.coreY) } : b.s.boss };
      }
    }
    if (s.stage !== this.stage) {
      s.players.forEach((sp: any, i: number) => {
        const pr = this.run.players[i]; if (!pr) return;
        pr.score = sp.score; pr.lives = sp.lives; pr.weapon = sp.weapon;
        pr.weaponLv = sp.lv; pr.rapid = sp.rapid;
      });
      this.run.hyper = s.hyper; this.run.continues = s.continues; this.refreshJumpBtn();
      this.scene.restart({ stage: s.stage });
      return;
    }
    this.run.hyper = s.hyper; this.run.continues = s.continues; this.refreshJumpBtn();
    this.menuSel = s.menuSel;
    const cam = this.cameras.main;
    cam.scrollX = s.camX; cam.scrollY = s.camY;
    if (!this.topDown) {
      this.far.tilePositionX = cam.scrollX * .18;
      if (qual.tier > 0) this.mid.tilePositionX = cam.scrollX * .45;
    }
    const myInp = inpNow;
    s.players.forEach((sp: any, i: number) => {
      const p = this.players[i]; if (!p) return;
      const pr = this.run.players[i];
      pr.score = sp.score; pr.lives = sp.lives;
      p.weapon = sp.weapon; p.weaponLv = sp.lv; p.rapid = sp.rapid; p.hp = sp.hp;
      p.dead = sp.dead; p.face = sp.face; p.tdDir = sp.td;
      if (i === 1 && !sp.dead && s.state === 'play') {
        // v5.4 dự đoán phía khách: nhân vật của mình chạy ngay theo phím
        // (không chờ vòng MQTT), hoà giải dần về vị trí host xác nhận.
        const dt = Math.min(.05, Math.max(0,
          (time - (this.lastGuestT || time)) / 1000));
        if (!this.predInit) { this.predX = sp.x; this.predY = sp.y;
          this.predInit = true; }
        const dx = (myInp.right ? 1 : 0) - (myInp.left ? 1 : 0);
        const dy = (myInp.down ? 1 : 0) - (myInp.up ? 1 : 0);
        const spd = this.topDown ? 318 : 330;
        const m = this.topDown && dx && dy ? spd * .7071 : spd;
        if (!sp.prone) this.predX += dx * m * dt;
        if (this.topDown) this.predY += dy * m * dt;
        else {
          // v5.6 dự đoán NHẢY tại chỗ: bấm nhảy là nhân vật khách bật lên
          // ngay cùng khung hình, không chờ host xác nhận mới thấy nhảy.
          // v5.7: mặt đáp KHÔNG đóng băng ở mặt đất cũ nữa. Bản cũ nhảy
          // lên bục ngang: dự đoán đáp xuống đất cũ (thấp hơn bục) rồi
          // bị gán cứng lên bục = giật/tele, trông như nhảy không lên
          // được bục rồi rớt xuống (video người chơi). Nay host báo đã
          // đứng (sp.gr) ở cao độ nào thì mặt đáp theo cao độ đó, và
          // trong lúc bay chỉ hoà giải Y rất nhẹ khi lệch lớn — dự đoán
          // là chính tới khi đáp, không đánh nhau với host giữa không.
          if (sp.gr && (!this.predJumping || this.predVy > 0))
            this.predGroundY = sp.y;
          if (myInp.jump && !this.predPrevJump && !this.predJumping &&
              (sp.gr || Math.abs(this.predY - this.predGroundY) < 6)) {
            this.predJumping = true;
            this.predVy = -900;
          }
          if (this.predJumping) {
            this.predVy += 2750 * dt;
            this.predY += this.predVy * dt;
            // KHÔNG hoà giải Y giữa không: snapshot host luôn trễ hơn
            // dự đoán, kéo predY về sp.y là đè thấp đỉnh nhảy và giật
            // giật như tele. Dự đoán là chính tới khi đáp (mặt đáp lấy
            // từ sp.gr ở trên); lệch quá lớn đã có snap >220px ở dưới.
            // Đáp: chạm mặt đáp cũ, hoặc host đã đứng trên bục CAO HƠN
            // mặt đất cũ (sp.y nhỏ hơn hẳn) mà dự đoán đã rơi tới đó.
            // Không chờ riêng sp.gr: snapshot thưa/mất gói là dự đoán
            // rơi xuyên bục xuống dưới rồi giật ngược lên (tele).
            if (this.predVy > 0 && sp.y < this.predGroundY - 24 &&
                this.predY >= sp.y) {
              this.predGroundY = sp.y; this.predY = sp.y;
              this.predJumping = false; this.predVy = 0;
            } else if (this.predVy > 0 && this.predY >= this.predGroundY &&
                (sp.gr || sp.y >= this.predGroundY - 20)) {
              this.predY = this.predGroundY; this.predJumping = false;
              this.predVy = 0;
            } else if (sp.gr && this.predVy > 0 &&
                Math.abs(this.predY - sp.y) < 26) {
              this.predY = sp.y; this.predJumping = false; this.predVy = 0;
            }
            // đang rơi mà host ở trên hẳn: không cho dự đoán rơi quá
            // host quá 48px (chống xuyên bục khi snapshot tới thưa)
            if (this.predJumping && this.predVy > 0 && sp.vy >= 0)
              this.predY = Math.min(this.predY, sp.y + 48);
          }
          this.predPrevJump = myInp.jump;
        }
        const errX = sp.x - this.predX, errY = sp.y - this.predY;
        if (Math.hypot(errX, errY) > 220) { this.predX = sp.x; this.predY = sp.y;
          this.predJumping = false; }
        else {
          // v5.7: đang giữ hướng -> hoà giải nhẹ (tránh rubber-band);
          // KHÔNG giữ hướng -> kéo mạnh về vị trí host rồi đứng yên hẳn,
          // không bò dần như tự di chuyển khi máy bỏ không.
          const kx = 1 - Math.exp(-dt * (dx ? 1.8 : 10));
          if (Math.abs(errX) > 1) this.predX += errX * kx;
          else if (!dx) this.predX = sp.x;
          if (this.topDown) {
            const ky = 1 - Math.exp(-dt * (dy ? 1.8 : 10));
            if (Math.abs(errY) > 1) this.predY += errY * ky;
            else if (!dy) this.predY = sp.y;
          } else if (!this.predJumping) {
            // đứng trên mặt đất/bục: bám mặt host xác nhận nhưng qua
            // hoà giải nhanh thay vì gán cứng (gán cứng = giật/tele).
            if (Math.abs(errY) > 1)
              this.predY += errY * (1 - Math.exp(-dt * 14));
            else this.predY = sp.y;
          }
        }
        this.clampPred(!!sp.prone);
        this.predX = Phaser.Math.Clamp(this.predX, this.viewLeft() + 26, this.viewRight() - 26);
        if (this.bossSpawned && !this.topDown) this.predX = Math.max(this.predX, this.built.arenaX + 14);
        p.x = this.predX; p.y = this.predY;
      } else {
        if (i === 1) this.predInit = false;
        p.x = sp.x; p.y = sp.y;
      }
      p.setFlipX(sp.face < 0); p.setAlpha(sp.dead ? .35 : sp.alpha);
      p.setVisible(!sp.dead || sp.alpha > 0);
      if (this.topDown) { p.setFrame(sp.frame); p.arm.setVisible(false); }
      else if (sp.prone) {
        p.setTexture(i ? 'player2_prone' : 'player_prone'); p.rotation = 0;
        p.setScale(1.3);
        p.setOrigin(.5, 1);
        p.arm.setVisible(!sp.dead).setPosition(p.x + sp.face * 20, p.y - 16)
          .setRotation(sp.face > 0 ? 0 : Math.PI).setFlipY(sp.face < 0);
      } else {
        p.setTexture(i ? 'player2' : 'player', sp.frame);
        p.rotation = 0; p.setOrigin(.5, 1); p.setScale(1.3);
        p.arm.setVisible(sp.frame < 9 && !sp.dead).setPosition(p.x + sp.face * 9, p.y - 50)
          .setRotation(sp.face > 0 ? 0 : Math.PI).setFlipY(sp.face < 0);
      }
      p.muzzle.setVisible(false);
    });
    // v5.5: đạn dự đoán của khách (chỉ hình ảnh, sát thương host tính)
    {
      const gp = this.players[1];
      const dtMs = Math.min(50, Math.max(0, time - (this.lastGuestT || time)));
      for (const b of this.predBullets) {
        b.img.x += b.vx * dtMs / 1000; b.img.y += b.vy * dtMs / 1000;
        b.img.setVisible(time < b.until);
      }
      if (gp && !gp.dead && s.state === 'play' && myInp.shoot &&
          time >= this.predShootAt) {
        this.predShootAt = time + (gp.weapon==='M' ? 70 : gp.weapon==='S' ? 170 : gp.weapon==='L' ? 240 : 130);
        let ang: number;
        if (this.topDown) {
          const dx = (myInp.right ? 1 : 0) - (myInp.left ? 1 : 0);
          const dy = (myInp.down ? 1 : 0) - (myInp.up ? 1 : 0);
          ang = (dx || dy) ? Math.atan2(dy, dx)
            : Math.atan2(gp.tdDir?.y ?? -1, gp.tdDir?.x ?? 0);
        } else {
          const dx = (myInp.right ? 1 : 0) - (myInp.left ? 1 : 0) || gp.face;
          const dy = (myInp.up ? -1 : 0) + (myInp.down && !gp.prone ? 1 : 0);
          ang = Math.atan2(dy, dx);
        }
        const mx = gp.x + Math.cos(ang) * 34;
        const my = gp.y - (this.topDown ? 10 : gp.prone ? 16 : 50) +
          Math.sin(ang) * 10;
        let slot = this.predBullets.find(b => time >= b.until);
        if (!slot) {
          slot = { img: this.add.image(0, 0, 'bullet').setDepth(24),
            vx: 0, vy: 0, until: 0 };
          this.predBullets.push(slot);
        }
        slot.img.setTexture(gp.weapon==='L'?'laser':gp.weapon==='F'?'fireball':gp.weapon==='S'?'bullet_s':'bullet').setPosition(mx, my).setRotation(ang).setVisible(true);
        slot.vx = Math.cos(ang) * 920; slot.vy = Math.sin(ang) * 920;
        slot.until = time + 380;
        gp.muzzle.setPosition(mx, my).setRotation(ang).setVisible(true);
        if (qual.tier > 0) this.shellFx.explode(1, mx - Math.cos(ang) * 16, my - 6);
        this.predMuzzleUntil = time + 60;
      } else if (gp && time < this.predMuzzleUntil) gp.muzzle.setVisible(true);
    }
    // địch / đạn / vật phẩm: bể hình ảnh ma theo ảnh chụp host
    const tdTex: Record<string, string> = { runner: 'td_runner',
      shooter: 'td_shooter', sniper: 'td_shooter', turret: 'td_turret',
      tank: 'td_tank', hopper: 'td_hopper', spitter: 'td_spitter',
      drone: 'drone', carrier: 'carrier' };
    const pool = (arr: Phaser.GameObjects.Image[], n: number, tex: string) => {
      while (arr.length < n) arr.push(this.add.image(0, 0, tex).setDepth(18));
      arr.forEach((im, i) => im.setVisible(i < n));
      return arr;
    };
    // v5.9 VFX phía khách: địch biến mất khỏi snapshot gần khung hình
    // (bị hạ) -> nổ tại chỗ, khách cũng thấy hiệu ứng như host.
    if (s.state === 'play') {
      const nowIds = new Set<number>(s.enemies.map((e: any[]) => e[7]));
      for (const [id, pos] of this.guestPrevE)
        if (!nowIds.has(id) && Math.abs(pos[0] - (cam.scrollX + W / 2)) < 430 &&
            Math.abs(pos[1] - (cam.scrollY + H / 2)) < 300)
          this.explodeAt(pos[0], pos[1] - (this.topDown ? 0 : 26));
      this.guestPrevE.clear();
      for (const e of s.enemies) this.guestPrevE.set(e[7], [e[1], e[2]]);
    }
    pool(this.ghostE, s.enemies.length, 'runner').forEach((im, i) => {
      const e = s.enemies[i]; if (!e) return;
      const etype = ETYPE_LIST[e[0]] ?? 'runner';
      const tex = etype === 'carrier' && e[6] ? 'carrier_' + e[6]
        : this.topDown ? (tdTex[etype] ?? 'td_runner') : etype;
      if ((im as any)._tex !== tex || (im as any)._fr !== e[4]) {
        (im as any)._tex = tex; (im as any)._fr = e[4];
        im.setTexture(tex, e[4]);
      }
      im.setOrigin(.5, this.topDown ? .5 : 1)
        .setFlipX(!!e[3]).setRotation((e[5] || 0) / 50);
      im.x = e[1]; im.y = e[2];
    });
    pool(this.ghostB, s.bullets.length, 'bullet').forEach((im, i) => {
      const b = s.bullets[i]; if (!b) return;
      const btex = TEX_LIST[b[0]] ?? 'bullet';
      if ((im as any)._tex !== btex) { (im as any)._tex = btex; im.setTexture(btex); }
      im.setDepth(24).setPosition(b[1], b[2])
        .setRotation(b[3] / 50).setScale(b[4] / 50);
    });
    pool(this.ghostEB, s.ebullets.length, 'ebullet').forEach((im, i) => {
      const b = s.ebullets[i]; if (!b) return;
      const etex = TEX_LIST[b[0]] ?? 'ebullet';
      if ((im as any)._tex !== etex) { (im as any)._tex = etex; im.setTexture(etex); }
      im.setDepth(24).setPosition(b[1], b[2]);
    });
    while (this.ghostPk.length < s.pickups.length)
      this.ghostPk.push(this.add.image(0, 0, 'pickup').setDepth(14));
    this.ghostPk.forEach((img, i) => {
      const pk = s.pickups[i];
      img.setVisible(!!pk);
      if (pk) img.setTexture(this.pickupTex(pk[2])).setPosition(pk[0], pk[1]);
    });
    const aliveSensors = new Set((s.sensors || []).map((v: any) => v[0] + ',' + v[1]));
    for (const sen of this.sensors) {
      const on = aliveSensors.has(Math.round(sen.img.x) + ',' + Math.round(sen.img.y));
      sen.img.setVisible(on); sen.label.setVisible(on);
    }
    const aliveBlocks = new Set(s.blocks || []);
    for (const b of this.blocks)
      b.setVisible(aliveBlocks.has(Math.round(b.x) + ',' + Math.round(b.y)));
    if (s.boss && !this.ghostBoss) {
      this.ghostBoss = this.add.image(s.boss.x, s.boss.y, BOSSES[this.stage].tex)
        .setDepth(16).setOrigin(.5, this.topDown || this.stage === 0 ? .5 : 1);
      this.ghostCore = this.add.image(s.boss.coreX, s.boss.coreY, 'core')
        .setDepth(17).setDisplaySize(80, 80);
    }
    if (this.ghostBoss) {
      this.ghostBoss.setVisible(!!s.boss)
        .setPosition(s.boss?.x ?? 0, s.boss?.y ?? 0)
        .setAlpha(s.boss?.dead ? .45 : 1);
      this.ghostCore?.setVisible(!!s.boss && !s.boss.dead)
        .setPosition(s.boss?.coreX ?? 0, s.boss?.coreY ?? 0)
        .setAlpha(s.boss?.shield ? .3 : 1);
    }
    // tia boss/cảnh báo đá + laser bắn tỉa phía khách (host gửi kèm)
    if (!this.guestFx) this.guestFx = this.add.graphics().setDepth(17);
    this.guestFx.clear();
    if (s.boss?.beam) { const low = s.boss.beam[0], bt = s.boss.beam[1];
      const by = low ? GY - 34 : GY - 120;
      this.guestFx.fillStyle(0x6ef3ff, bt <= 55 ? .22 : .4);
      this.guestFx.fillRect(this.built.arenaX, by, s.boss.x - this.built.arenaX, 30); }
    for (const wx of s.boss?.warn ?? []) {
      this.guestFx.fillStyle(0xff3c3c, .7);
      this.guestFx.fillTriangle(wx - 15, GY, wx + 15, GY, wx, GY - 26); }
    for (const e of s.enemies) if (e[8] !== undefined && e[8] !== 999) {
      const a = e[8] / 50;
      this.guestFx.lineStyle(2, 0xff3c3c, .55);
      this.guestFx.lineBetween(e[1], e[2] - 48, e[1] + Math.cos(a) * 520, e[2] - 48 + Math.sin(a) * 520);
    }
    // khiên + thông báo + trạng thái modal đồng bộ từ host
    this.barrierGfx.clear();
    s.players.forEach((sp: any, i: number) => {
      if (!sp.barrier) return;
      const p = this.players[i];
      this.barrierGfx.lineStyle(3, 0x6ef3ff, .8);
      if (this.topDown) this.barrierGfx.strokeCircle(p.x, p.y, 42);
      else this.barrierGfx.strokeEllipse(p.x, p.y - 30, 84, 100);
    });
    if (s.msg) { this.msg = s.msg; this.msgUntil = time + 300; }
    if (s.state !== this.guestState || s.state !== this.state) {
      this.guestState = s.state; this.state = s.state;
      if (s.state === 'play') { this.overlay.removeAll(true); this.overlayMenuY = 0;
        this.countdownUntil = 0; this.countdownTxt?.destroy();
        this.countdownTxt = null;
        document.body.classList.add('playing', 'inplay'); }
      else if (s.state === 'intro') { document.body.classList.remove('inplay');
        this.showIntro(); }
      else if (s.state === 'pause') { document.body.classList.remove('playing', 'inplay');
        this.refreshOverlay(); }
      else if (s.state === 'gameover') this.showEnd(false);
      else if (s.state === 'victory') this.showEnd(true);
    } else if ((s.state === 'pause' || s.state === 'gameover') &&
               this.menuSel !== (this as any)._guestSel) {
      (this as any)._guestSel = this.menuSel; this.refreshOverlay();
    }
    this.lastGuestT = time;
    if (time >= this.guestHudAt) { this.guestHudAt = time + 120;
      this.emitHudGuest(s); }
  }
  private emitHudGuest(s: any) {
    this.game.events.emit('hud', {
      players: s.players.map((sp: any) => ({ score: sp.score, lives: sp.lives,
        hp: sp.hp, weapon: sp.weapon, weaponLv: sp.lv, rapid: sp.rapid })),
      showHp: DIFFS[save.difficulty].hp > 1, stage: this.stage,
      hyper: s.hyper, bossHp: s.boss && !s.boss.dead ? s.boss.hp : 0,
      bossMax: s.boss && !s.boss.dead ? s.boss.max : 0,
      msg: this.time.now < this.msgUntil ? this.msg : '' });
  }

  // ---------------------------------------------------------- móc kiểm thử
  debugWarpBoss() {
    this.players.forEach((p, i) => {
      if (this.topDown) { p.x = 420 + i * 120; p.y = 760; }
      else { p.x = this.built.arenaX + 220 + i * 70; p.y = GY; }
      p.body!.reset(p.x, p.y);
    });
    if (this.state === 'intro') this.beginPlay();
  }
  debugLayout() {
    return { platforms: this.built.platforms, spawns: this.built.spawns,
      sensors: this.built.sensors, waters: this.built.waters,
      slopes: this.built.slopes, traps: this.built.traps,
      tdObstacles: this.built.tdObstacles, tdSpawns: this.built.tdSpawns,
      arenaX: this.built.arenaX, len: this.built.len,
      mode: this.built.mode, theme: this.built.theme };
  }
  debugWarp(x: number, y = GY) {
    if (this.state === 'intro') this.beginPlay();
    const p = this.player;
    p.x = x; p.y = this.topDown ? y : y; p.face = 1;
    p.body!.reset(x, p.y);
    if (this.topDown) {
      this.cameras.main.scrollY = Phaser.Math.Clamp(y - 300, 0, this.built.len - H);
      this.camMinY = this.cameras.main.scrollY;
    } else { this.cameras.main.centerOn(x + 200, H / 2);
      this.camMinX = this.cameras.main.scrollX; }
  }
  debugGive(letter: string, idx = 0) {
    const pk = this.pickups.get(this.players[idx].x, this.players[idx].y,
      this.pickupTex(letter)) as Phaser.Physics.Arcade.Sprite;
    if (!pk) return;
    pk.enableBody(true, this.players[idx].x, this.players[idx].y, true, true);
    pk.setTexture(this.pickupTex(letter));
    pk.setData('letter', letter); pk.setData('born', this.time.now);
    this.collectPickup(pk, this.players[idx]);
  }
  debugHyper(idx = 0) { this.fireHyper(this.players[idx]); }
  debugState() {
    return { state: this.state, stage: this.stage, topDown: this.topDown,
      sync: { introAt: Math.round(this.introAt), countdownStartAt: Math.round(this.countdownStartAt), beginAt: Math.round(this.beginAt), guestReadyStage: this.guestReadyStage },
      coop: this.run.coop, online: this.netRole, playerCount: this.players.length, netConnected: net.connected, hyper: this.run.hyper,
      score: this.run.players[0].score, lives: this.run.players[0].lives,
      px: Math.round(this.player.x), py: Math.round(this.player.y),
      vx: Math.round(this.player.body!.velocity.x),
      vy: Math.round(this.player.body!.velocity.y),
      lastJumpVel: Math.round(this.player.lastJumpVel),
      enemies: this.enemies.filter(e => e.active).length,
      bullets: this.bullets.countActive(),
      boss: this.boss ? { hp: this.boss.hp, max: this.boss.max, dead: this.boss.dead } : null,
      weapon: this.player.weapon, weaponLv: this.player.weaponLv,
      dead: this.player.dead,
      camX: Math.round(this.cameras.main.scrollX),
      camY: Math.round(this.cameras.main.scrollY),
      zoom: this.cameras.main.zoom,
      view: { l: Math.round(this.viewLeft()), r: Math.round(this.viewRight()),
        w: Math.round(this.viewW()), h: Math.round(this.viewH()) },
      enemyList: this.enemies.filter(e => e.active).map(e =>
        ({ t: e.type, x: Math.round(e.x), y: Math.round(e.y), stuck: e.stuckCount,
           src: e.spawnSource, hp: e.hp })),
      barrierLeft: Math.max(0, Math.round(this.player.barrierUntil - this.time.now)),
      proneH: this.player.body!.height, standH: 48,
      invulnLeft: Math.max(0, Math.round(this.player.invulnUntil - this.time.now)),
      bossShield: this.boss ? this.boss.shield : null,
      remoteInp: { ...net.remoteInput },
      pred: { x: Math.round(this.predX), y: Math.round(this.predY),
        jumping: this.predJumping, groundY: Math.round(this.predGroundY) },
      players: this.players.map((p, i) => ({ x: Math.round(p.x), y: Math.round(p.y),
        dead: p.dead, weapon: p.weapon, weaponLv: p.weaponLv,
        lives: this.run.players[i].lives, score: this.run.players[i].score })) };
  }
}
