// v4.5: fullscreen DOM, enemy/player stuck, iOS/Samsung layout, 360 dpad, wider view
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
    const ctx = await browser.newContext({ viewport: vp || { width: 1280, height: 720 }, ...extra });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(() => window.__CBT && __CBT.menu().scene.isActive('Menu'),
      null, { timeout: 60000 });
    await sleep(500); page._ctx = ctx; return page;
  }
  const start = async (page, stage = 0) => {
    await page.evaluate(st => { const m = __CBT.menu(); m.coop = false; m.startRun(st); }, stage);
    await sleep(900);
    await page.evaluate(() => { const s = __CBT.scene(); s.beginPlay();
      s.player.barrierUntil = s.time.now + 999999; });
    await sleep(300);
  };
  const uiRects = page => page.evaluate(() => {
    const g = id => { const e = document.getElementById(id);
      const r = e.getBoundingClientRect();
      return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width),
        h: Math.round(r.height), right: Math.round(r.right),
        bottom: Math.round(r.bottom), disp: getComputedStyle(e).display }; };
    return { dpad: g('dpad'), A: g('btnShoot'), B: g('btnJump'),
      pause: g('btnPause'), full: g('btnFull'),
      vw: innerWidth, vh: innerHeight,
      vv: window.visualViewport ? [Math.round(visualViewport.width),
        Math.round(visualViewport.height)] : null,
      canvas: (() => { const r = document.querySelector('canvas').getBoundingClientRect();
        return { x: Math.round(r.x), y: Math.round(r.y),
          w: Math.round(r.width), h: Math.round(r.height) }; })() };
  });

  // ---- phone: wider view + smaller controls + screenshot ----
  const ph = await newPage({ width: 844, height: 390 },
    { hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  R.version = await ph.evaluate(() => __CBT.version);
  await start(ph, 0);
  await ph.touchscreen.tap(420, 200); await sleep(400);
  R.phoneUI = await uiRects(ph);
  R.view = await ph.evaluate(() => __CBT.scene().debugState().view);
  R.zoom = await ph.evaluate(() => __CBT.scene().debugState().zoom);
  await ph.screenshot({ path: path.join(shots, 'v45-phone-wide.png') });

  // ---- D-pad 360: circle finger without lifting, collect dirs ----
  const cdp = await ph.context().newCDPSession(ph);
  const touchPt = (type, pts) => cdp.send('Input.dispatchTouchEvent',
    { type, touchPoints: pts.map(([x, y, id]) => ({ x, y, id })) });
  const dc = [R.phoneUI.dpad.x + R.phoneUI.dpad.w / 2,
              R.phoneUI.dpad.y + R.phoneUI.dpad.h / 2];
  const dirs = [];
  await touchPt('touchStart', [[dc[0] + 46, dc[1], 1]]);
  for (let i = 0; i <= 16; i++) {
    const a = i / 16 * Math.PI * 2;
    await touchPt('touchMove', [[dc[0] + Math.cos(a) * 58, dc[1] + Math.sin(a) * 58, 1]]);
    await sleep(70);
    dirs.push(await ph.evaluate(() => document.getElementById('dpad').dataset.dir));
  }
  await touchPt('touchEnd', []);
  R.dpad360 = [...new Set(dirs)];

  // ---- fullscreen x3: element must be HTML (DOM controls inside), visible ----
  R.fullscreen = [];
  for (let i = 0; i < 3; i++) {
    await ph.evaluate(() => __CBT.toggleFullscreen());
    await sleep(700);
    const on = await ph.evaluate(() => ({
      el: document.fullscreenElement ? document.fullscreenElement.tagName : null,
      state: __CBT.scene().debugState() }));
    const rects = await uiRects(ph);
    R.fullscreen.push({ el: on.el, px: on.state.px, ui: rects });
    if (i === 0) await ph.screenshot({ path: path.join(shots, 'v45-fullscreen.png') });
    await ph.evaluate(() => __CBT.toggleFullscreen());
    await sleep(700);
    R.fullscreen[i].afterExit = await ph.evaluate(() =>
      document.fullscreenElement ? document.fullscreenElement.tagName : null);
  }
  await ph._ctx.close();

  // ---- iPhone Safari + Samsung Internet sizes/UA, address-bar shrink ----
  const devices = {
    iphone: { vp: { width: 852, height: 393 },
      ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1' },
    samsung: { vp: { width: 915, height: 412 },
      ua: 'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36' },
  };
  R.devices = {};
  for (const [name, d] of Object.entries(devices)) {
    const pg = await newPage(d.vp, { hasTouch: true, isMobile: true,
      deviceScaleFactor: 2, userAgent: d.ua });
    await start(pg, 0);
    await pg.touchscreen.tap(d.vp.width / 2, d.vp.height / 2); await sleep(400);
    const before = await uiRects(pg);
    // thanh địa chỉ hiện lại: viewport thấp đi 64px
    await pg.setViewportSize({ width: d.vp.width, height: d.vp.height - 64 });
    await sleep(600);
    const after = await uiRects(pg);
    await pg.screenshot({ path: path.join(shots, 'v45-' + name + '.png') });
    R.devices[name] = { before, after };
    await pg._ctx.close();
  }

  // ---- enemy stuck: embedded spawn, shooter cycle, top-down wall ----
  const p1 = await newPage();
  await start(p1, 2); // jungle, ledge 2480..2780 top 382
  R.embedded = await p1.evaluate(async () => {
    const s = __CBT.scene(); s.debugWarp(2300);
    s.player.barrierUntil = s.time.now + 999999;
    const e = s.spawnEnemy('runner', 2620, 470);
    const y0 = e.y;
    await new Promise(r => setTimeout(r, 2500));
    return { y0, x: Math.round(e.x), y: Math.round(e.y), active: e.active };
  });
  await start(p1, 0);
  R.shooterCycle = await p1.evaluate(async () => {
    const s = __CBT.scene(); s.debugWarp(400);
    s.player.barrierUntil = s.time.now + 999999;
    const e = s.spawnEnemy('shooter', 750, 470);
    const x0 = e.x; let minX = e.x, maxX = e.x;
    for (let i = 0; i < 20; i++) { await new Promise(r => setTimeout(r, 250));
      if (e.active) { minX = Math.min(minX, e.x); maxX = Math.max(maxX, e.x); } }
    return { x0, minX: Math.round(minX), maxX: Math.round(maxX),
      x: Math.round(e.x), active: e.active };
  });
  // waves all side stages: spawn every layout enemy, none frozen embedded
  R.waves = await p1.evaluate(async () => {
    const out = {};
    for (const st of [0, 2, 3, 4, 6, 7]) {
      const m = __CBT.menu();
      // restart game scene directly
      const s0 = __CBT.scene(); s0.scene.restart({ stage: st });
      await new Promise(r => setTimeout(r, 900));
      const s = __CBT.scene(); s.beginPlay();
      s.player.barrierUntil = s.time.now + 999999;
      const spawned = [];
      for (const sp of s.built.spawns) {
        if (['turret', 'sniper', 'spitter', 'drone'].includes(sp.type)) continue;
        spawned.push(s.spawnEnemy(sp.type, sp.x, sp.y));
      }
      const before = spawned.map(e => [e.x, e.y]);
      await new Promise(r => setTimeout(r, 3000));
      let frozen = 0, total = 0;
      spawned.forEach((e, i) => { if (!e.active) return; total++;
        if (Math.hypot(e.x - before[i][0], e.y - before[i][1]) < 8) frozen++; });
      out[st] = { total, frozen };
    }
    return out;
  });

  // ---- player stuck spots: crate step, slope->ledge, bunker step ----
  const traverse = async (stage, x0, ms) => {
    await start(p1, stage);
    return p1.evaluate(async ([x, dur]) => {
      const s = __CBT.scene(); s.debugWarp(x);
      s.player.barrierUntil = s.time.now + 999999;
      s.debugMove = 1;
      const t0 = Date.now(); let minY = 999;
      while (Date.now() - t0 < dur) {
        await new Promise(r => setTimeout(r, 200));
        minY = Math.min(minY, s.player.y);
        s.player.barrierUntil = s.time.now + 999999;
        if (Math.abs(s.player.body.velocity.x) < 20 &&
            (s.player.body.blocked.down || s.player.externalGround)) {
          s.debugJump = true;
          await new Promise(r => setTimeout(r, 130));
          s.debugJump = false;
        }
      }
      s.debugMove = 0;
      return { x: Math.round(s.player.x), y: Math.round(s.player.y),
        minY: Math.round(minY), dead: s.player.dead };
    }, [x0, ms]);
  };
  R.crateStep = await traverse(0, 1120, 3500);       // crate 1240 h30
  R.slopeLedge = await traverse(0, 1420, 4500);      // slope 1520 -> ledge 1700/410
  R.bunkerStep = await traverse(0, 2520, 4500);      // step 410 -> bunker 2720
  R.stage0Run = await traverse(0, 90, 16000);
  R.stage2Run = await traverse(2, 90, 16000);
  await p1._ctx.close();

  R.errors = errors;
  console.log(JSON.stringify(R, null, 1));
  await browser.close();
})().catch(e => { console.error('FAIL', e); console.log(JSON.stringify(R, null, 1)); process.exit(1); });
