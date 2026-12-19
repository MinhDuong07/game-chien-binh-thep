export const W = 960, H = 540, GY = 470;
export const VERSION = 'v2.1 · Phaser Engine';

export interface Diff { name: string; hp: number; lives: number; enemyFire: number;
  enemySpeed: number; maxAlive: number; desc: string }
export const DIFFS: Diff[] = [
  { name: 'Dễ', hp: 3, lives: 5, enemyFire: 1.5, enemySpeed: .85, maxAlive: 5,
    desc: '3 tim, 5 mạng, địch bắn chậm' },
  { name: 'Thường', hp: 1, lives: 3, enemyFire: 1, enemySpeed: 1, maxAlive: 7,
    desc: 'Kinh điển: 1 phát trúng là mất mạng' },
  { name: 'Khó', hp: 1, lives: 3, enemyFire: .65, enemySpeed: 1.2, maxAlive: 9,
    desc: 'Địch nhanh, đông và bắn dày' },
];

export interface StageCfg { name: string; boss: string; len: number }
export const STAGES: StageCfg[] = [
  { name: 'MÀN 1 · RỪNG NHIỆT ĐỚI', boss: 'PHÁO ĐÀI RỪNG', len: 5600 },
  { name: 'MÀN 2 · CĂN CỨ THÉP', boss: 'LÕI CĂN CỨ', len: 6000 },
  { name: 'MÀN 3 · THÁC NƯỚC', boss: 'TƯỢNG ĐÁ CỔ', len: 6000 },
  { name: 'MÀN 4 · VÙNG TUYẾT', boss: 'LÒ NĂNG LƯỢNG', len: 6200 },
  { name: 'MÀN 5 · HANG Ổ NGOÀI HÀNH TINH', boss: 'MẸ NGOÀI HÀNH TINH', len: 6400 },
];

export interface Weapon { name: string; cd: number; speed: number; dmg: number; sfx: string }
export const WEAPONS: Record<string, Weapon> = {
  '': { name: 'Súng trường', cd: 165, speed: 680, dmg: 1, sfx: 'shoot' },
  M: { name: 'Súng máy', cd: 85, speed: 720, dmg: 1, sfx: 'shoot_m' },
  S: { name: 'Đạn chùm', cd: 200, speed: 680, dmg: 1, sfx: 'shoot_s' },
  L: { name: 'Tia laser', cd: 280, speed: 920, dmg: 3, sfx: 'shoot_l' },
  F: { name: 'Cầu lửa', cd: 235, speed: 520, dmg: 2, sfx: 'shoot_f' },
};

/** Boss v2: HP ~một nửa v1, thân nhận sát thương, điểm yếu chí mạng x3. */
export const BOSSES = [
  { tex: 'boss0', w: 190, h: 300, hp: 34 },
  { tex: 'boss1', w: 210, h: 320, hp: 46 },
  { tex: 'boss2', w: 200, h: 340, hp: 58 },
  { tex: 'boss3', w: 220, h: 310, hp: 70 },
  { tex: 'boss4', w: 230, h: 350, hp: 86 },
];

export const ESTATS: Record<string, { hp: number; score: number }> = {
  runner: { hp: 1, score: 100 }, shooter: { hp: 2, score: 200 },
  turret: { hp: 4, score: 300 }, sniper: { hp: 2, score: 300 },
  drone: { hp: 2, score: 250 }, hopper: { hp: 2, score: 200 },
  spitter: { hp: 3, score: 300 }, carrier: { hp: 1, score: 500 },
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
export interface BuiltStage { platforms: Plat[]; spawns: Spawn[]; sensors: Sensor[];
  carriers: Carrier[]; waters: Water[]; trickles: Trickle[];
  arenaX: number; len: number }

class Layout {
  platforms: Plat[] = []; spawns: Spawn[] = []; sensors: Sensor[] = [];
  carriers: Carrier[] = []; waters: Water[] = []; trickles: Trickle[] = [];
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
  build(idx: number): BuiltStage {
    const st = STAGES[idx];
    return { platforms: this.platforms, spawns: this.spawns, sensors: this.sensors,
      carriers: this.carriers, waters: this.waters, trickles: this.trickles,
      arenaX: st.len - 960, len: st.len };
  }
}

function stage1(): Layout {           // RỪNG — theo Contra màn 1: rừng, cầu, gờ đất, pháo đài
  const L = new Layout();
  L.ground(0, 1500);                                  // bãi rừng mở đầu
  L.plat(620, 382, 240);                              // bục gỗ trên cây (tuyến phụ)
  L.plat(940, 296, 220);
  L.enemy('runner', 680); L.enemy('runner', 920);
  L.enemy('shooter', 1180);
  L.carrier(520, 'M');                                // hộp súng sớm như Contra
  L.enemy('turret', 1400);                            // tháp pháo cuối bãi, làn trái trống hẳn
  L.bridge(1500, 560, [1720]);                        // cầu ván qua sông, 1 khe
  L.enemy('runner', 1900);
  L.ground(2060, 1340);
  L.enemy('shooter', 2180);
  L.enemy('turret', 2320);                            // pháo mặt đất, không gì chắn trước
  L.ledge(2480, 382, 300);                            // gờ đất cao
  L.enemy('sniper', 2660, 382);                       // bắn tỉa trên gờ
  L.plat(2860, 296, 210);                             // nhảy từ gờ lên bục cây
  L.enemy('runner', 2620);                            // lính chạy dưới gờ
  L.crate(2960);                                      // thùng thấp làm chỗ núp
  L.bunker(3220, 'S');                                // cảm biến S trên tường bunker
  L.enemy('shooter', 3270, 340);                      // lính trên nóc bunker
  L.ground(3400, 560);
  L.enemy('runner', 3520); L.enemy('runner', 3680);
  L.plat(3560, 382, 230); L.plat(3860, 296, 220);
  L.enemy('sniper', 3960, 296);
  L.bridge(3960, 500, [4190]);                        // cầu thứ hai qua sông
  L.enemy('runner', 4330);
  L.carrier(4180, 'S');                               // chắc chắn có S trước boss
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
  L.carrier(560, 'S');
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
  L.carrier(4620, 'S');
  L.bunker(4940, 'B');
  return L;                                           // arena: 5040..6000
}

function stage3(): Layout {           // THÁC NƯỚC — leo bậc đá lên cao từng đoạn
  const L = new Layout();
  L.ground(0, 1250);
  L.enemy('runner', 660); L.enemy('shooter', 980);
  L.carrier(520, 'L');
  L.ledge(1250, 410, 230);                            // bậc đá leo lên
  L.ledge(1530, 340, 230);
  L.ledge(1810, 270, 260);
  L.enemy('turret', 1420, 410);                       // pháo trên bậc thấp
  L.enemy('shooter', 1680, 340);
  L.enemy('sniper', 1980, 270);                       // bắn tỉa trên đỉnh bậc
  L.plat(2140, 200, 210);                             // bục cao nhất, nhảy xuống hồ
  L.bridge(2350, 480, [2560]);                        // cầu qua hồ chân thác
  L.enemy('runner', 2700);
  L.ground(2830, 1170);
  L.ledge(2980, 382, 280);
  L.enemy('turret', 3160, 382);
  L.plat(3340, 296, 230);
  L.enemy('shooter', 3480, 296);
  L.crate(3660);
  L.bunker(3900, 'F');
  L.enemy('sniper', 3950, 340);
  L.ground(4000, 2000);
  L.enemy('runner', 4120); L.enemy('drone', 4280, 250);
  L.enemy('turret', 4480);                            // xa tường bunker, làn trống
  L.carrier(4380, 'M');
  L.ledge(4660, 410, 210);                            // leo bậc cuối trước boss
  L.ledge(4920, 340, 150);
  L.enemy('shooter', 4780, 410);
  return L;                                           // arena: 5040..6000, sân phẳng
}

function stage4(): Layout {           // TUYẾT / NĂNG LƯỢNG — bậc băng, nhà chứa, pháo trên gờ
  const L = new Layout();
  L.ground(0, 1700);
  L.plat(600, 382, 260); L.plat(940, 296, 240);
  L.enemy('runner', 700); L.enemy('drone', 1020, 250);
  L.enemy('sniper', 1080, 296);
  L.carrier(520, 'F');
  L.enemy('turret', 1480);                            // pháo mặt đất, làn trống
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
  L.carrier(4860, 'S');
  L.bunker(5120, 'L');
  return L;                                           // arena: 5240..6200
}

function stage5(): Layout {           // HANG NGOÀI HÀNH TINH — gờ hữu cơ, sinh vật nhảy/phun
  const L = new Layout();
  L.ground(0, 1600);
  L.plat(580, 382, 280); L.plat(940, 296, 240);
  L.enemy('hopper', 720); L.enemy('spitter', 1120);
  L.carrier(520, 'S');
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
  L.carrier(4920, 'L');
  L.bunker(5300, 'M');
  return L;                                           // arena: 5440..6400
}

const BUILDERS = [stage1, stage2, stage3, stage4, stage5];
export function buildStage(idx: number): BuiltStage {
  return BUILDERS[idx]().build(idx);
}
