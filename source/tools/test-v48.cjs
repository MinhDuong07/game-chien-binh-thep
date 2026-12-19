// v4.7: menu cleanup, AI companion bot, anti-stuck/no-pile all 8 stages
const { chromium } = require('/opt/muse/assets/spaces/ts-runtime/dist/node_modules/playwright-core');
const fs = require('fs'); const crypto = require('crypto'); const path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const root = path.join(__dirname, '..', '.test-dist');
fs.rmSync(root, { recursive: true, force: true });
fs.cpSync(path.join(__dirname, '..', 'dist'), root, { recursive: true });
const idx = path.join(root, 'index.html');
let html = fs.readFileSync(idx, 'utf8').replace('type="module" ', '').replace('crossorigin ', '');
const mm = html.match(/<script src="[^"]*"><\/script>/);
html = html.replace(mm[0], '').replace('</body>', mm[0] + '</body>');
fs.writeFileSync(idx, html);
const shots = path.join(__dirname, '..', 'shots');
const R = {}; const errors = [];
// v4.8: respawn an toàn mọi màn, joystick tròn 360, ẩn nút ngoài trận, đa khổ máy
(async () => {
  const args = ['--disable-sync', '--disable-http2', '--disable-quic',
    '--allow-file-access-from-files', '--disable-web-security',
    '--enable-unsafe-swiftshader',
    '--hatch-sandbox-read=/home/hatch/workspace/game-chien-binh-thep-phaser'];
  const policyPath = '/var/lib/hatch-browser/rootfs-base/usr/share/hatch/chromium/webgl-allowed-domains.txt';
  if (fs.existsSync(policyPath)) {
    args.push('--hatch-webgl-allowed-domains-file=' + policyPath);
    args.push('--hatch-webgl-allowed-domains-sha256=' +
      crypto.createHash('sha256').update(fs.readFileSync(policyPath)).digest('hex'));
  }
  const browser = await chromium.launch({ headless: true,
    executablePath: '/opt/hatch/bin/hatch-chromium-sandbox', chromiumSandbox: true, args });
  const base = 'file://' + idx;
  async function newPage(vp, extra = {}) {
    const ctx = await browser.newContext({ viewport: vp, hasTouch: true, isMobile: true, ...extra });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(() => window.__CBT && __CBT.menu().scene.isActive('Menu'),
      null, { timeout: 60000 });
    await sleep(500); page._ctx = ctx; return page;
  }
  const disp = pg => pg.evaluate(() => ['dpad','btnShoot','btnJump','btnPause'].map(id =>
    getComputedStyle(document.getElementById(id)).display));

  // ---- joystick tròn + ẩn/hiện nút theo trạng thái ----
  const pg = await newPage({ width: 844, height: 390 });
  R.version = await pg.evaluate(() => __CBT.version);
  R.menuDisp = await disp(pg);
  await pg.evaluate(() => __CBT.menu().startRun(0));
  await pg.waitForFunction(() => __CBT.scene().scene.isActive('Game'));
  await sleep(400);
  R.introDisp = await disp(pg);
  await pg.evaluate(() => { const s = __CBT.scene(); s.beginPlay();
    s.players.forEach(p => p.barrierUntil = s.time.now + 999999); });
  await sleep(400);
  R.playDisp = await disp(pg);
  R.joy = await pg.evaluate(async () => {
    const el = document.getElementById('dpad');
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2, rad = r.width / 2 - 6;
    const dirs = [];
    const fire = (type, x, y) => el.dispatchEvent(new PointerEvent(type,
      { pointerId: 7, clientX: x, clientY: y, bubbles: true, pointerType: 'touch' }));
    fire('pointerdown', cx + rad, cy);
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      fire('pointermove', cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
      await new Promise(r2 => setTimeout(r2, 60));
      dirs.push(el.dataset.dir);
    }
    const knob = el.querySelector('.knob').getBoundingClientRect();
    fire('pointerup', cx, cy);
    const a = document.getElementById('btnShoot').getBoundingClientRect();
    const b = document.getElementById('btnJump').getBoundingClientRect();
    return { dirs, shape: { w: Math.round(r.width), h: Math.round(r.height),
        radius: getComputedStyle(el).borderRadius,
        arms: el.querySelectorAll('.arm').length },
      inset: { left: Math.round(r.left), bottom: Math.round(innerHeight - r.bottom),
        aRight: Math.round(innerWidth - a.right), bRight: Math.round(innerWidth - b.right),
        aBottom: Math.round(innerHeight - a.bottom) },
      knobIn: knob.left >= r.left - 2 && knob.right <= r.right + 2 };
  });
  await pg.screenshot({ path: path.join(shots, 'v48-joystick.png') });
  // gameover: nút ẩn
  await pg.evaluate(() => { const s = __CBT.scene();
    s.run.players.forEach(pr => pr.lives = 0);
    s.players.forEach(p => { p.barrierUntil = 0; p.invulnUntil = 0; s.killPlayer(p, false); }); });
  await sleep(1800);
  R.gameoverDisp = await disp(pg);
  R.gameoverState = await pg.evaluate(() => __CBT.scene().debugState().state);
  await pg._ctx.close();

  // ---- rơi vực mọi màn ngang: hồi sinh 1 lần trên mặt đỡ, camera thấy người ----
  const pg2 = await newPage({ width: 960, height: 540 });
  R.falls = [];
  for (const stage of [0, 2, 3, 4, 6, 7]) {
    const res = await pg2.evaluate(async (stg) => {
      const sleep2 = ms => new Promise(r => setTimeout(r, ms));
      if (!__CBT.menu().scene.isActive('Menu')) {
        __CBT.scene().scene.start('Menu'); await sleep2(600); }
      __CBT.menu().startRun(stg); await sleep2(700);
      const s = __CBT.scene(); s.beginPlay();
      s.run.players[0].lives = 5; if (s.run.players[1]) s.run.players[1].lives = 99;
      s.players.forEach(p => p.barrierUntil = s.time.now + 999999);
      // đứng trên bục/đất thật để ghi điểm an toàn; màn 4: bot trên bục leo cao
      const plats = s.built.platforms.filter(p => !p.block && p.w >= 200);
      const home = stg === 3 ? plats.find(p => p.y === 38) : plats[0];
      const hx = home.x + 70;
      s.players[0].body.reset(hx, home.y);
      if (s.players[1]) s.players[1].body.reset(
        stg === 3 ? home.x + 150 : hx + 90, home.y);
      s.snapCameraTo(hx, home.y);
      await sleep2(600);
      const safe = { x: Math.round(s.players[0].safeX), y: Math.round(s.players[0].safeY) };
      // tìm điểm vực thật (không mặt đỡ) gần đó rồi thả rơi
      let pitX = null;
      for (let x = 300; x < s.built.len - 1100; x += 20)
        if (s.supportTop(x, 300, 400) === null) { pitX = x; break; }
      const lives0 = s.run.players[0].lives;
      s._kills = []; const _kp = (s._origKill ??= s.killPlayer.bind(s));
      s.killPlayer = (pl, fell) => { s._kills.push({ idx: pl.idx, fell,
        x: Math.round(pl.x), y: Math.round(pl.y),
        barrier: Math.round(pl.barrierUntil - s.time.now) }); _kp(pl, fell); };
      s.players[0].body.reset(pitX ?? hx + 400, 520);
      s.players[0].setVelocity(0, 300);
      // chờ hồi sinh theo trạng thái (máy test chậm), giữ khiên để địch
      // không bắn chết lần hai làm nhiễu phép đo vòng rơi
      let mid = null;
      for (let i = 0; i < 40; i++) {
        await sleep2(300);
        s.players.forEach(p => p.barrierUntil = s.time.now + 999999);
        if (s.run.players[1]) s.run.players[1].lives = 99; // bot không mượn mạng người
        s.ebullets.children.each(c => { c.destroy(); return true; });
        if (!s.players[0].dead && s.run.players[0].lives === lives0 - 1) {
          mid = { dead: false, lives: s.run.players[0].lives,
            x: Math.round(s.players[0].x), y: Math.round(s.players[0].y) };
          break;
        }
      }
      for (let i = 0; i < 10; i++) {   // 3s sau hồi sinh: không rơi chết tiếp
        await sleep2(300);
        s.players.forEach(p => p.barrierUntil = s.time.now + 999999);
        if (s.run.players[1]) s.run.players[1].lives = 99; // bot không mượn mạng người
        s.ebullets.children.each(c => { c.destroy(); return true; });
      }
      const p = s.players[0];
      const d = s.debugState();
      return { stage: stg + 1, pitX, safe, lives0, mid,
        after: { dead: p.dead, lives: s.run.players[0].lives,
          x: Math.round(p.x), y: Math.round(p.y),
          support: s.supportTop(p.x, p.y - 10, 60),
          inView: p.x >= d.view.l && p.x <= d.view.r &&
            p.y >= s.viewTop() && p.y <= s.viewTop() + d.view.h,
          camY: d.camY, kills: s._kills } };
    }, stage);
    R.falls.push(res);
  }
  // màn trên-xuống: chết -> hồi sinh cạnh đồng đội, không vòng lặp
  R.topDown = [];
  for (const stage of [1, 5]) {
    const res = await pg2.evaluate(async (stg) => {
      const sleep2 = ms => new Promise(r => setTimeout(r, ms));
      __CBT.scene().scene.start('Menu'); await sleep2(600);
      __CBT.menu().startRun(stg); await sleep2(700);
      const s = __CBT.scene(); s.beginPlay();
      s.run.players.forEach(pr => pr.lives = 5);
      s.players[0].barrierUntil = 0; s.players[0].invulnUntil = 0;
      s.killPlayer(s.players[0], false);
      await sleep2(2200);
      return { stage: stg + 1, dead: s.players[0].dead,
        lives: s.run.players[0].lives, state: s.state };
    }, stage);
    R.topDown.push(res);
  }
  await pg2._ctx.close();

  // ---- khổ máy giả lập: nút trong khung, lùi mép ----
  R.sizes = [];
  for (const [name, vp] of [['iphone', { width: 852, height: 393 }],
      ['samsung', { width: 915, height: 412 }], ['android', { width: 844, height: 390 }],
      ['portrait', { width: 390, height: 844 }]]) {
    const p3 = await newPage(vp);
    await p3.evaluate(() => __CBT.menu().startRun(0));
    await p3.waitForFunction(() => __CBT.scene().scene.isActive('Game'));
    await sleep(300);
    await p3.evaluate(() => __CBT.scene().beginPlay());
    await sleep(300);
    R.sizes.push(await p3.evaluate((nm) => {
      const ids = ['dpad', 'btnShoot', 'btnJump', 'btnPause'];
      const rects = ids.map(id => { const r = document.getElementById(id).getBoundingClientRect();
        return { id, l: Math.round(r.left), r: Math.round(r.right),
          t: Math.round(r.top), b: Math.round(r.bottom) }; });
      return { name: nm, w: innerWidth, h: innerHeight, rects,
        inside: rects.every(r => r.l >= 0 && r.t >= 0 && r.r <= innerWidth && r.b <= innerHeight) };
    }, name));
    await p3._ctx.close();
  }

  R.errors = errors;
  console.log(JSON.stringify(R, null, 1));
  const ok = R.version.includes('v4.8') &&
    R.menuDisp.every(d => d === 'none') && R.introDisp.every(d => d === 'none') &&
    R.playDisp.every(d => d !== 'none') && R.gameoverDisp.every(d => d === 'none') &&
    JSON.stringify(R.joy.dirs) === JSON.stringify(['r','dr','d','dl','l','ul','u','ur']) &&
    R.joy.shape.arms === 0 && R.joy.inset.left >= 44 && R.joy.inset.bRight >= 44 &&
    R.falls.every(f => !f.after.dead && f.after.lives === f.lives0 - 1 &&
      f.after.support !== null && Math.abs(f.after.support - f.after.y) <= 30 && f.after.inView) &&
    R.topDown.every(t => !t.dead && t.lives === 4) &&
    R.sizes.every(s => s.inside) && errors.length === 0;
  console.log(ok ? 'PASS v4.8' : 'FAIL v4.8');
  await browser.close();
  process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
