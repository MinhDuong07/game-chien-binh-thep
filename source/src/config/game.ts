export const W = 960, H = 540, GY = 470;
export const VERSION = 'v6.2 · Phaser Engine';
/** Zoom camera ra xa: thấy nhiều sân hơn, nhân vật nhỏ tương đối như ảnh tham chiếu */
export const CAM_ZOOM = .78, CAM_ZOOM_TD = .86;

export interface Diff { name: string; hp: number; lives: number; enemyFire: number;
  enemySpeed: number; maxAlive: number; desc: string }
export const DIFFS: Diff[] = [
  { name: 'Dễ', hp: 3, lives: 4, enemyFire: 1.5, enemySpeed: .85, maxAlive: 7,
    desc: '3 tim, REST 04, địch bắn chậm' },
  { name: 'Thường', hp: 1, lives: 3, enemyFire: 1.25, enemySpeed: .92, maxAlive: 8,
    desc: 'REST 03, địch thưa và bắn chậm hơn' },
  { name: 'Khó', hp: 1, lives: 2, enemyFire: .75, enemySpeed: 1.12, maxAlive: 11,
    desc: 'Địch nhanh, đông và bắn dày' },
];

export interface StageCfg { name: string; boss: string; len: number;
  mode: 'side' | 'top'; theme: number }
export const STAGES: StageCfg[] = [
  { name: 'MÀN 1 · KHU CĂN CỨ', boss: 'TRỰC THĂNG CHIẾN ĐẤU', len: 5600, mode: 'side', theme: 0 },
  { name: 'MÀN 2 · TRONG CĂN CỨ', boss: 'XE TĂNG PHÁO ĐÀI', len: 3600, mode: 'top', theme: 1 },
  { name: 'MÀN 3 · RỪNG NHIỆT ĐỚI', boss: 'PHÁO ĐÀI RỪNG', len: 5600, mode: 'side', theme: 2 },
  { name: 'MÀN 4 · HANG ĐỘNG LEO CAO', boss: 'MÁY LÕI XANH', len: 6000, mode: 'side', theme: 3 },
  { name: 'MÀN 5 · SƯỜN NÚI MÁY', boss: 'CỖ MÁY SƯỜN DỐC', len: 6200, mode: 'side', theme: 4 },
  { name: 'MÀN 6 · TỔ QUÁI', boss: 'QUÁI SỌ KHỔNG LỒ', len: 3800, mode: 'top', theme: 5 },
  { name: 'MÀN 7 · KHU HỮU CƠ TÍM', boss: 'TIM MẮT NGOÀI HÀNH TINH', len: 6000, mode: 'side', theme: 6 },
  { name: 'MÀN 8 · LÕI NGOÀI HÀNH TINH', boss: 'MẸ NGOÀI HÀNH TINH', len: 6400, mode: 'side', theme: 7 },
];

export interface Weapon { name: string; cd: number; speed: number; dmg: number; sfx: string }
export const WEAPONS: Record<string, Weapon> = {
  '': { name: 'Súng trường', cd: 130, speed: 750, dmg: 1, sfx: 'shoot' },
  M: { name: 'Súng máy', cd: 85, speed: 800, dmg: 1, sfx: 'shoot_m' },
  S: { name: 'Đạn chùm', cd: 200, speed: 680, dmg: 1, sfx: 'shoot_s' },
  L: { name: 'Tia laser', cd: 280, speed: 920, dmg: 3, sfx: 'shoot_l' },
  F: { name: 'Cầu lửa', cd: 235, speed: 520, dmg: 2, sfx: 'shoot_f' },
};

/** Boss v3: thân nhận sát thương, điểm yếu chí mạng x3. pattern = kiểu đòn. */
export const BOSSES = [
  { tex: 'boss_s1', w: 340, h: 240, hp: 53, pattern: 0, tint: 0xffffff, scale: 1 },
  { tex: 'boss_s2', w: 320, h: 260, hp: 75, pattern: 1, tint: 0xffffff, scale: 1 },
  { tex: 'boss_s3', w: 320, h: 340, hp: 69, pattern: 0, tint: 0xffffff, scale: 1 },
  { tex: 'boss_s4', w: 300, h: 340, hp: 89, pattern: 2, tint: 0xffffff, scale: 1 },
  { tex: 'boss_s5', w: 340, h: 300, hp: 101, pattern: 3, tint: 0xffffff, scale: 1 },
  { tex: 'boss_s6', w: 340, h: 300, hp: 117, pattern: 4, tint: 0xffffff, scale: 1 },
  { tex: 'boss_s7', w: 300, h: 340, hp: 129, pattern: 4, tint: 0xffffff, scale: 1 },
  { tex: 'boss_s8', w: 320, h: 360, hp: 156, pattern: 4, tint: 0xffffff, scale: 1 },
];

export const ESTATS: Record<string, { hp: number; score: number }> = {
  runner: { hp: 1, score: 100 }, shooter: { hp: 1, score: 200 },
  turret: { hp: 4, score: 300 }, sniper: { hp: 2, score: 300 },
  drone: { hp: 1, score: 250 }, hopper: { hp: 2, score: 200 },
  spitter: { hp: 3, score: 300 }, carrier: { hp: 1, score: 500 },
  tank: { hp: 14, score: 1000 },
};


/**
 * Layout thủ công theo phong cách Contra gốc (v2.1) — KHÔNG sinh ngẫu nhiên.
 * Quy tắc cứng: không khối đặc nào chắn làn đạn ngang trước tháp pháo /
 * bắn tỉa / cảm biến / điểm yếu boss; thùng chắn chỉ cao 30px (bắn qua khi
 * đứng) và phá được; bục tạo thành tuyến đường có chủ đích, khoảng nhảy
 * ngang <=150px, lên cao <=110px (nhảy cao ~143px, bay ~0.69s ở 276px/s).
 */
export interface Plat { x: number; y: number; w: number; h: number;
  type: 'solid' | 'oneway'; ground?: boolean; block?: boolean;
  kind?: 'ground' | 'ledge' | 'bridge' | 'wall' | 'crate'; hp?: number }
export interface Spawn { x: number; y: number; type: string; done: boolean }
export interface Sensor { x: number; y: number; letter: string }
export interface Carrier { x: number; letter: string; done: boolean }
export interface Water { x: number; w: number }
export interface Trickle { x: number; y: number; type: string;
  triggerX: number; everyMs: number; max: number; nextAt: number; spawned: number }
export interface Slope { x: number; y: number; w: number; h: number; dir: 1 | -1 }
export interface Trap { x: number; y: number; kind: 'flame' | 'rock' | 'spike'; phase: number }
export interface TdObstacle { x: number; y: number; w: number; h: number;
  kind: 'wall' | 'crate'; hp?: number }
export interface TdSpawn { x: number; y: number; type: string; done: boolean }
export interface TdPickup { x: number; y: number; letter: string }
export interface TdTrap { x: number; y: number; w: number; h: number;
  kind: 'sink' | 'spike'; phase: number }
export interface BuiltStage { platforms: Plat[]; spawns: Spawn[]; sensors: Sensor[];
  carriers: Carrier[]; waters: Water[]; trickles: Trickle[];
  slopes: Slope[]; traps: Trap[];
  tdObstacles: TdObstacle[]; tdSpawns: TdSpawn[]; tdPickups: TdPickup[]; tdTraps: TdTrap[];
  arenaX: number; len: number; mode: 'side' | 'top'; theme: number }

class Layout {
  platforms: Plat[] = []; spawns: Spawn[] = []; sensors: Sensor[] = [];
  carriers: Carrier[] = []; waters: Water[] = []; trickles: Trickle[] = [];
  slopes: Slope[] = []; traps: Trap[] = [];
  /** mặt đất chính (top = GY) */
  ground(x: number, w: number) {
    this.platforms.push({ x, y: GY, w, h: H - GY, type: 'solid', ground: true, kind: 'ground' });
  }
  /** gờ đất/đá đặc, mặt trên ở y, thân xuống tới GY — bậc thang kiểu Contra */
  ledge(x: number, y: number, w: number) {
    this.platforms.push({ x, y, w, h: GY - y, type: 'solid', kind: 'ledge' });
  }
  /** bục nhảy qua được (ván gỗ / lối đi kim loại / cành cây) */
  plat(x: number, y: number, w: number) {
    this.platforms.push({ x, y, w, h: 16, type: 'oneway' });
  }
  /** cầu qua nước: mặt cầu ngang mặt đất, các đoạn ván cách nhau khe nhảy */
  bridge(x: number, w: number, gaps: number[] = []) {
    this.waters.push({ x, w });
    let cx = x;
    for (const g of [...gaps].sort((a, b) => a - b)) {
      if (g > cx) this.platforms.push({ x: cx, y: GY, w: g - cx, h: 18,
        type: 'solid', ground: true, kind: 'bridge' });
      cx = g + 90;   // khe 90px: nhảy qua dễ, rơi xuống nước là chết
    }
    if (cx < x + w) this.platforms.push({ x: cx, y: GY, w: x + w - cx, h: 18,
      type: 'solid', ground: true, kind: 'bridge' });
  }
  /** tường/bunker đặc: cảm biến gắn mặt trước, nhảy qua nóc bằng bậc thấp */
  bunker(x: number, letter: string, topY = 340) {
    this.ledge(x - 150, 410, 110);                       // bậc thấp, dưới làn đạn cảm biến
    this.platforms.push({ x, y: topY, w: 100, h: GY - topY, type: 'solid', kind: 'wall' });
    this.sensors.push({ x: x - 14, y: 381, letter });    // tâm cảm biến ~395, làn trái trống
  }
  /** thùng chắn thấp phá được: đứng bắn qua được, nằm thì núp sau nó */
  crate(x: number, floorY = GY) {
    this.platforms.push({ x, y: floorY - 30, w: 52, h: 30, type: 'solid',
      block: true, kind: 'crate', hp: 3 });
  }
  enemy(type: string, x: number, y = GY) {
    this.spawns.push({ x, y, type, done: false });
  }
  carrier(x: number, letter: string) { this.carriers.push({ x, letter, done: false }); }
  trickle(x: number, type: string, triggerX: number, everyMs = 4200, max = 4, y = GY) {
    this.trickles.push({ x, y, type, triggerX, everyMs, max, nextAt: 0, spawned: 0 });
  }
  slope(x: number, w: number, h: number, dir: 1 | -1 = 1, baseY = GY) {
    this.slopes.push({ x, y: baseY, w, h, dir });
  }
  trap(kind: Trap['kind'], x: number, y = GY) {
    this.traps.push({ x, y, kind, phase: (x % 1700) / 1700 });
  }
  build(idx: number): BuiltStage {
    const st = STAGES[idx];
    return { platforms: this.platforms, spawns: this.spawns, sensors: this.sensors,
      carriers: this.carriers, waters: this.waters, trickles: this.trickles,
      slopes: this.slopes, traps: this.traps,
      tdObstacles: [], tdSpawns: [], tdPickups: [], tdTraps: [],
      arenaX: st.len - 960, len: st.len, mode: st.mode, theme: st.theme };
  }
}

function stage1(): Layout {           // RỪNG — theo Contra màn 1: rừng, cầu, gờ đất, pháo đài
  const L = new Layout();
  L.ground(0, 1500);                                  // bãi rừng mở đầu
  L.plat(620, 382, 240);                              // bục gỗ trên cây (tuyến phụ)
  L.plat(940, 296, 220);
  L.enemy('runner', 680); L.enemy('runner', 920);
  L.enemy('shooter', 1180);
  L.carrier(520, 'M'); L.carrier(760, 'M');           // M trùng -> nâng cấp Lv2
  L.enemy('turret', 1400);                            // tháp pháo cuối bãi, làn trái trống hẳn
  L.bridge(1500, 560, [1720]);                        // cầu ván qua sông, 1 khe
  L.enemy('runner', 1900);
  L.ground(2060, 1340);
  L.enemy('shooter', 2180);
  L.enemy('turret', 2320);                            // pháo mặt đất, không gì chắn trước
  L.ledge(2480, 382, 300);                            // gờ đất cao
  L.enemy('sniper', 2660, 382);                       // bắn tỉa trên gờ
  L.plat(2860, 296, 210);                             // nhảy từ gờ lên bục cây
  L.enemy('runner', 2400);                            // lính chạy trước gờ
  L.crate(2960);                                      // thùng thấp làm chỗ núp
  L.bunker(3220, 'S');                                // cảm biến S trên tường bunker
  L.enemy('shooter', 3270, 340);                      // lính trên nóc bunker
  L.ground(3400, 560);
  L.enemy('runner', 3520); L.enemy('runner', 3620); L.enemy('runner', 3680); L.enemy('shooter', 3820);
  L.plat(3560, 382, 230); L.plat(3860, 296, 220);
  L.enemy('sniper', 3960, 296);
  L.bridge(3960, 500, [4190]);                        // cầu thứ hai qua sông
  L.enemy('runner', 4330); L.trickle(3000, 'drone', 2100, 4600, 4, 300); L.enemy('drone', 2600, 300);
  L.carrier(3980, 'S'); L.carrier(4180, 'S');         // S trùng trước boss -> Lv2
  L.ground(4460, 1140);                               // sân pháo đài phẳng, trống
  L.bunker(4580, 'M');
  L.enemy('shooter', 4630, 340);
  return L;                                           // arena boss: 4640..5600
}

function stage2(): Layout {           // CĂN CỨ — lối đi kim loại, pháo trên bục, lính tràn ra
  const L = new Layout();
  L.ground(0, 2680);
  L.plat(680, 382, 440);                              // lối đi trên cao
  L.plat(1200, 296, 360);
  L.enemy('runner', 720); L.enemy('shooter', 1050);
  L.enemy('turret', 980, 382);                        // pháo trên lối đi, làn trái trống
  L.enemy('sniper', 1420, 296);
  L.carrier(560, 'S'); L.carrier(820, 'S'); L.trap('flame', 1560); L.trap('flame', 3320);
  L.bunker(1920, 'M');
  L.enemy('shooter', 1970, 340);
  L.plat(2120, 382, 420);
  L.enemy('turret', 2480, 382);
  L.ground(2760, 1440);                               // hố 2600..2760 dưới lối đi
  L.enemy('turret', 2920);                            // pháo mặt đất sau hố
  L.plat(3080, 296, 440);
  L.enemy('shooter', 3360, 296);
  L.trickle(3560, 'runner', 3050, 4200, 4);           // lính tràn từ cửa căn cứ
  L.ledge(3680, 382, 200);
  L.enemy('turret', 3800, 382);
  L.bunker(4300, 'L');
  L.enemy('drone', 4380, 250);
  L.ground(4460, 1540);                               // hố 4200..4460 có bục qua
  
  L.enemy('runner', 4560);
  L.plat(4600, 382, 260);
  L.enemy('turret', 4820, 382);                       // pháo trên lối đi, làn trái trống
  L.carrier(4420, 'S'); L.carrier(4620, 'S');
  L.bunker(4940, 'B');
  return L;                                           // arena: 5040..6000
}

function stage3(): Layout {           // HANG ĐỘNG — leo dọc lên cao kiểu màn 4 video
  const L = new Layout();
  L.ground(0, 1500);
  L.enemy('runner', 660); L.enemy('shooter', 980);
  L.carrier(520, 'L'); L.carrier(760, 'L');
  L.enemy('turret', 1340);                            // pháo cuối bãi hang, làn trống
  // đoạn leo dọc: bục xanh zigzag lên tới y=-280, camera cuộn lên
  L.plat(1560, 382, 240); L.plat(1880, 296, 240); L.plat(2200, 210, 240);
  L.plat(2520, 124, 240); L.plat(2840, 38, 240); L.plat(3160, -48, 240);
  L.plat(3480, -134, 240); L.plat(3800, -220, 280);
  L.enemy('sniper', 2320, 210); L.enemy('shooter', 2960, 38);
  L.enemy('turret', 3600, -134); L.enemy('drone', 2700, -60);
  L.sensors.push({ x: 3920, y: -290, letter: 'F' });  // cảm biến trên vách đỉnh
  L.trickle(3980, 'drone', 2400, 5200, 3, -40);       // mắt đỏ bay vòng khi leo
  // tụt xuống sân boss
  L.plat(4160, -120, 220); L.plat(4440, -20, 220); L.plat(4720, 90, 220);
  L.enemy('shooter', 4830, 90);
  L.ground(4380, 1620);
  L.enemy('runner', 4560); L.trap('rock', 4750);
  L.carrier(4520, 'M'); L.carrier(4720, 'M');
  L.bunker(5120, 'B');
  return L;                                           // arena: 5040..6000
}

function stage4(): Layout {           // TUYẾT / NĂNG LƯỢNG — bậc băng, nhà chứa, pháo trên gờ
  const L = new Layout();
  L.ground(0, 1700);
  L.plat(600, 382, 260); L.plat(940, 296, 240);
  L.enemy('runner', 700); L.enemy('drone', 1020, 250);
  L.enemy('sniper', 1080, 296);
  L.carrier(520, 'F'); L.carrier(760, 'F'); L.trap('spike', 1320);
  L.enemy('turret', 1480);                            // pháo mặt đất, làn trống
  L.slope(1600, 160, 60, 1);                          // dốc băng
  L.ledge(1760, 410, 220);                            // bậc băng
  L.ledge(2030, 340, 220);
  L.enemy('shooter', 2180, 340);
  L.ground(2250, 1350);
  L.bunker(2680, 'S');
  L.enemy('turret', 3300);                            // pháo mặt đất, xa tường bunker
  L.plat(2860, 382, 300);
  L.enemy('sniper', 3040, 382);
  L.bridge(3600, 460, [3800]);                        // cầu qua mặt hồ đóng băng nứt
  L.enemy('runner', 3960);
  L.ground(4060, 2140);
  L.ledge(4240, 382, 280);
  L.enemy('turret', 4420, 382);
  L.plat(4600, 296, 230);
  L.enemy('shooter', 4740, 296);
  L.crate(4920);
  L.carrier(4660, 'S'); L.carrier(4860, 'S'); L.trap('spike', 5020);
  L.bunker(5120, 'L');
  return L;                                           // arena: 5240..6200
}

function stage5(): Layout {           // HANG NGOÀI HÀNH TINH — gờ hữu cơ, sinh vật nhảy/phun
  const L = new Layout();
  L.ground(0, 1600);
  L.plat(580, 382, 280); L.plat(940, 296, 240);
  L.enemy('hopper', 720); L.enemy('spitter', 1120);
  L.carrier(520, 'S'); L.carrier(760, 'S'); L.trap('spike', 1240);
  L.enemy('turret', 1420);
  L.ledge(1660, 410, 220);
  L.ledge(1930, 340, 230);
  L.enemy('spitter', 2100, 340);
  L.ground(2160, 1440);
  L.bunker(2580, 'F');
  L.enemy('hopper', 2720); L.enemy('hopper', 2900);
  L.plat(2820, 382, 320);
  L.enemy('turret', 3120, 382);
  L.trickle(3400, 'hopper', 2950, 4600, 4);           // sinh vật tràn ra từ hang
  L.bridge(3600, 500, [3820]);                        // cầu qua hồ axit
  L.enemy('drone', 3980, 250);
  L.ground(4100, 2300);
  L.ledge(4280, 382, 280);
  L.enemy('spitter', 4460, 382);
  L.plat(4640, 296, 240);
  L.enemy('sniper', 4780, 296);
  L.crate(4980);
  L.carrier(4720, 'L'); L.carrier(4920, 'L');
  L.bunker(5300, 'M');
  return L;                                           // arena: 5440..6400
}

function stageBaseOut(): Layout {     // MÀN 1 CĂN CỨ NGOÀI — sân bê tông, bunker, trực thăng boss
  const L = new Layout();
  L.ground(0, 1700);
  L.plat(620, 382, 300); L.plat(1020, 296, 280);
  L.enemy('runner', 660); L.enemy('runner', 780); L.enemy('shooter', 1120);
  L.carrier(500, 'S'); L.carrier(740, 'S');           // S rồi S trùng -> Lv2 sớm
  L.enemy('turret', 1460);                            // pháo mặt đất, làn trống
  L.crate(1240);
  L.slope(1520, 180, 60, 1); L.ledge(1700, 410, 240); L.slope(1820, 170, 70, 1, 410); L.ledge(1990, 340, 240); // dốc mái căn cứ
  L.enemy('sniper', 2140, 340); L.enemy('runner', 1860, 410);
  L.ground(2230, 1370);
  L.bunker(2720, 'M'); L.enemy('shooter', 2770, 340);
  L.trap('flame', 2920); L.trap('flame', 3180);       // tia lửa nhà chứa nhiên liệu
  L.plat(2960, 382, 380); L.enemy('turret', 3290, 382);
  L.enemy('runner', 3380); L.enemy('runner', 3480);
  L.bridge(3600, 480, [3820]);                        // hào nước quanh căn cứ
  L.carrier(3700, 'M'); L.carrier(3920, 'M');
  L.ground(4080, 1520);                               // sân đáp trực thăng phẳng
  L.bunker(4380, 'R'); L.enemy('shooter', 4430, 340);
  L.enemy('drone', 4200, 250);
  return L;                                           // arena 4640..5600
}

/** Layout top-down thủ công: cuộn dọc lên trên, chướng ngại làm chỗ nấp
 *  nhưng không bịt làn (luôn chừa khe >=180px hai bên). */
function buildTopDown(idx: number): BuiltStage {
  const st = STAGES[idx], alien = idx === 5;
  const obstacles: TdObstacle[] = [], spawns: TdSpawn[] = [], pickups: TdPickup[] = [];
  const wall = (x: number, y: number, w: number, h = 56) =>
    obstacles.push({ x, y, w, h, kind: 'wall' });
  const crate = (x: number, y: number) =>
    obstacles.push({ x, y, w: 56, h: 56, kind: 'crate', hp: 4 });
  const foe = (type: string, x: number, y: number) => spawns.push({ x, y, type, done: false });
  const len = st.len;
  // các hàng chướng ngại xen kẽ trái/phải, khe đi luôn rộng
  const rows = alien
    ? [len-700, len-1150, len-1600, len-2050, len-2500, len-2950]
    : [len-650, len-1100, len-1550, len-2000, len-2450, len-2900];
  rows.forEach((y, i) => {
    if (i % 2 === 0) { wall(70, y, 300); crate(560, y); crate(640, y); }
    else { wall(590, y, 300); crate(250, y); crate(330, y); }
  });
  // cửa phòng phá được (kiểu Super C): vách ngang + cửa thùng HP cao ở giữa,
  // màn 6 lệch cửa sang bên để không trùng hình màn 2
  const doorY = [len - 1325, len - 2225];
  doorY.forEach((y, i) => {
    const dx = alien ? (i ? 700 : 260) : 480;
    wall(70, y, dx - 98); wall(dx + 28, y, 890 - dx - 28);
    obstacles.push({ x: dx - 28, y, w: 56, h: 56, kind: 'crate', hp: alien ? 10 : 7 });
  });
  wall(70, 620, 240); wall(650, 620, 240);            // cổng vào sân boss
  crate(250, len-480);                                // thùng giữa đường đầu màn
  const kinds = alien
    ? ['hopper','runner','spitter','hopper','turret','runner','spitter','tank','hopper','runner','turret','spitter']
    : ['runner','shooter','runner','turret','shooter','runner','tank','shooter','turret','runner','shooter','tank'];
  kinds.forEach((k, i) => {
    const y = len - 620 - i * 235;
    foe(k, i % 3 === 0 ? 200 : i % 3 === 1 ? 760 : 480, y);
    if (i % 2 === 0) foe(alien ? 'hopper' : 'runner', i % 4 === 0 ? 820 : 140, y - 90);
  });
  for (const s of spawns) for (const o of obstacles)
    if (s.x > o.x - 20 && s.x < o.x + o.w + 20 && s.y > o.y - 20 && s.y < o.y + o.h + 20) s.x = 480;
  // vật phẩm: hyper shell + vũ khí trùng để cộng dồn
  pickups.push({ x: 480, y: len - 560, letter: 'H' });
  pickups.push({ x: 180, y: len - 1400, letter: alien ? 'F' : 'S' });
  pickups.push({ x: 780, y: len - 1850, letter: alien ? 'F' : 'S' });
  pickups.push({ x: 480, y: len - 2300, letter: 'H' });
  pickups.push({ x: 200, y: 1050, letter: 'H' });
  pickups.push({ x: 480, y: 900, letter: alien ? 'L' : 'M' });
  const tdTraps: TdTrap[] = alien
    ? [{ x: 330, y: len - 980, w: 300, h: 90, kind: 'spike', phase: 0 },
       { x: 130, y: len - 1900, w: 280, h: 90, kind: 'spike', phase: .5 },
       { x: 550, y: len - 2750, w: 280, h: 90, kind: 'spike', phase: .25 }]
    : [{ x: 330, y: len - 980, w: 300, h: 110, kind: 'sink', phase: 0 },
       { x: 130, y: len - 2050, w: 280, h: 110, kind: 'sink', phase: .5 }];
  return { platforms: [], spawns: [], sensors: [], carriers: [], waters: [],
    trickles: [], slopes: [], traps: [], tdObstacles: obstacles,
    tdSpawns: spawns, tdPickups: pickups, tdTraps,
    arenaX: 0, len, mode: 'top', theme: st.theme };
}

const BUILDERS: (null | (() => Layout))[] =
  [stageBaseOut, null, stage1, stage3, stage4, null, stage2, stage5];
export function buildStage(idx: number): BuiltStage {
  if (STAGES[idx].mode === 'top') return buildTopDown(idx);
  return BUILDERS[idx]!().build(idx);
}
