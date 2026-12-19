// v4.6: capsule freeze/emblem letters, controls inset, pause visibility, install button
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
  async function newPage(vp, extra = {}, init) {
    const ctx = await browser.newContext({ viewport: vp || { width: 844, height: 390 }, ...extra });
    const page = await ctx.newPage();
    if (init) await page.addInitScript(init);
    page.on('pageerror', e => errors.push(e.message + ' @ ' + (e.stack||'').split('\n')[1]));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(() => window.__CBT && __CBT.menu().scene.isActive('Menu'),
      null, { timeout: 60000 });
    await sleep(500); page._ctx = ctx; return page;
  }
  const disp = (page, id) => page.evaluate(i =>
    getComputedStyle(document.getElementById(i)).display, id);

  // ---- menu: pause hidden, install visible; screenshot ----
  const ph = await newPage({ width: 844, height: 390 },
    { hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  R.version = await ph.evaluate(() => __CBT.version);
  R.menuPause = await disp(ph, 'btnPause');
  R.menuInstall = await ph.evaluate(() => ({
    disp: getComputedStyle(document.getElementById('btnInstall')).display,
    text: document.getElementById('btnInstall').textContent,
    state: __CBT.installState() }));
  await ph.screenshot({ path: path.join(shots, 'v46-menu-install.png') });

  // ---- install: mock beforeinstallprompt, click -> prompt called ----
  R.installPrompt = await ph.evaluate(async () => {
    window.__prompted = 0;
    const ev = new Event('beforeinstallprompt');
    ev.prompt = async () => { window.__prompted++; };
    ev.userChoice = Promise.resolve({ outcome: 'accepted' });
    window.dispatchEvent(ev);
    const before = __CBT.installState();
    document.getElementById('btnInstall')
      .dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    await new Promise(r => setTimeout(r, 300));
    return { before, prompted: window.__prompted, after: __CBT.installState() };
  });

  // ---- start: intro pause hidden, play pause visible, controls inset ----
  await ph.evaluate(() => { const m = __CBT.menu(); m.coop = false;
    __CBT.game.scene.keys.Game.events.once('create', () => {
      __CBT.scene().introAt = __CBT.scene().time.now + 999999; });
    m.startRun(0); });
  await ph.waitForFunction(() => __CBT.scene().scene.isActive('Game'));
  R.introState = await ph.evaluate(() => __CBT.scene().debugState().state);
  R.introPause = await disp(ph, 'btnPause');
  R.introInstall = await disp(ph, 'btnInstall');
  await ph.evaluate(() => { const s = __CBT.scene(); s.beginPlay();
    s.player.barrierUntil = s.time.now + 999999; });
  await sleep(400);
  await ph.touchscreen.tap(420, 180); await sleep(300);
  R.playPause = await disp(ph, 'btnPause');
  R.controls = await ph.evaluate(() => {
    const g = id => { const r = document.getElementById(id).getBoundingClientRect();
      return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width),
        h: Math.round(r.height), right: Math.round(innerWidth - r.right),
        bottom: Math.round(innerHeight - r.bottom) }; };
    return { dpad: g('dpad'), A: g('btnShoot'), B: g('btnJump'),
      vw: innerWidth, vh: innerHeight };
  });
  await ph.screenshot({ path: path.join(shots, 'v46-phone-controls.png') });

  // ---- capsule: real bullets kill carrier per letter, drop, land, collect ----
  R.capsules = await ph.evaluate(async () => {
    const s = __CBT.scene(); const out = [];
    const sleep2 = ms => new Promise(r => setTimeout(r, ms));
    for (const letter of ['R', 'M', 'S', 'L', 'F', 'B', 'H']) {
      const t0 = s.time.now, px0 = s.player.x;
      s.run.players[0].lives = 99;
      s.player.barrierUntil = s.time.now + 999999;
      s.pickups.children.each(c => { c.disableBody(true, true); return true; });
      s.debugWarp(400 + out.length * 350);
      await sleep2(150);
      const e = s.spawnEnemy('carrier', s.player.x + 324, 118, letter);
      const carrierTex = e.texture.key;
      for (let i = 0; i < 90 && e.active; i++) {
        e.x = s.player.x + 300 + (i % 5) * 12; e.body.reset(e.x, 118);
        s.player.face = 1; s.player.barrierUntil = s.time.now + 999999;
        s.tryShoot(s.player, { right: true, up: true, shoot: true, jump: false });
        await sleep2(90);
      }
      const killed = !e.active;
      let pk = null;
      for (let i = 0; i < 30 && !pk; i++) { await sleep2(100);
        pk = s.pickups.children.entries.find(c => c.active); }
      const tex = pk ? pk.texture.key : null;
      // chờ rơi chạm đất/bục (vy ~ 0) tối đa 3s, frame vẫn chạy
      let landed = false;
      for (let i = 0; i < 30 && pk && pk.active; i++) { await sleep2(100);
        if (Math.abs(pk.body.velocity.y) < 5 && pk.y > 150) { landed = true; break; } }
      const dropY = pk ? Math.round(pk.y) : null;
      for (let i = 0; i < 12 && pk && pk.active; i++) {
        s.player.x = pk.x; s.player.y = pk.y + 24;
        s.player.body.reset(pk.x, pk.y + 24); await sleep2(150); }
      out.push({ letter, carrierTex, killed, tex, landed, dropY,
        dt: Math.round(s.time.now - t0), state: s.state,
        weapon: s.player.weapon, rapid: s.player.rapid,
        barrier: s.player.barrierUntil > s.time.now, hyper: s.run.hyper,
        pickupsLeft: s.pickups.countActive() });
      s.player.weapon = ''; s.player.weaponLv = 1;
      void px0;
      await sleep2(200);
    }
    return out;
  });

  // ---- sensor: shoot wall sensor, drop + collect, no freeze ----
  R.sensor = await ph.evaluate(async () => {
    const s = __CBT.scene(); const sleep2 = ms => new Promise(r => setTimeout(r, ms));
    const sen = s.sensors[0];
    if (!sen) return { none: true };
    const letter = sen.letter, sx = sen.img.x, sy = sen.img.y;
    s.debugWarp(sx - 260); s.player.y = sy + 60; s.player.body.reset(sx - 260, sy + 60);
    await sleep2(200);
    for (let i = 0; i < 50 && s.sensors.includes(sen); i++) {
      s.player.face = 1; s.player.y = sy + 60; s.player.body.reset(sx - 260, sy + 60);
      s.tryShoot(s.player, { right: true, shoot: true, jump: false });
      await sleep2(90);
    }
    let pk = null;
    for (let i = 0; i < 30 && !pk; i++) { await sleep2(100);
      pk = s.pickups.children.entries.find(c => c.active); }
    const tex = pk ? pk.texture.key : null;
    await sleep2(1500);
    for (let i = 0; i < 12 && pk && pk.active; i++) {
      s.player.x = pk.x; s.player.y = pk.y + 24;
      s.player.body.reset(pk.x, pk.y + 24); await sleep2(150); }
    return { letter, destroyed: !s.sensors.includes(sen), tex, state: s.state,
      weapon: s.player.weapon, pickupsLeft: s.pickups.countActive() };
  });

  // ---- pause modal: pause btn hidden again ----
  await ph.evaluate(() => __CBT.scene().togglePause());
  await sleep(400);
  R.pauseModalPauseBtn = await disp(ph, 'btnPause');
  await ph.evaluate(() => __CBT.scene().togglePause());
  await sleep(300);
  R.resumedPauseBtn = await disp(ph, 'btnPause');
  await ph._ctx.close();

  // ---- iOS Safari: guide modal with Share steps ----
  const ios = await newPage({ width: 852, height: 393 },
    { hasTouch: true, isMobile: true,
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1' });
  R.iosInstall = await ios.evaluate(async () => {
    document.getElementById('btnInstall')
      .dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    await new Promise(r => setTimeout(r, 300));
    const g = document.getElementById('installGuide');
    return { shown: g.classList.contains('show'),
      text: document.getElementById('installGuideBody').textContent,
      zip: document.getElementById('installZip').getAttribute('href'),
      state: __CBT.installState() };
  });
  await ios.screenshot({ path: path.join(shots, 'v46-ios-guide.png') });
  await ios._ctx.close();

  // ---- standalone (đã cài): button says ĐÃ CÀI ----
  const st = await newPage({ width: 844, height: 390 }, {}, () => {
    const orig = window.matchMedia.bind(window);
    window.matchMedia = q => q.includes('standalone')
      ? { matches: true, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false, onchange: null }
      : orig(q);
  });
  R.standalone = await st.evaluate(() => ({...__CBT.installState(), disp: getComputedStyle(document.getElementById('btnInstall')).display}));
  await st._ctx.close();

  R.errors = errors;
  console.log(JSON.stringify(R, null, 1));
  const ok = R.version.startsWith('v4.7') &&
    R.menuPause === 'none' && R.introPause === 'none' &&
    R.playPause !== 'none' && R.pauseModalPauseBtn === 'none' &&
    R.resumedPauseBtn !== 'none' && R.introInstall === 'none' &&
    R.controls.dpad.x >= 28 && R.controls.B.right >= 28 &&
    R.controls.A.bottom >= 28 && R.controls.dpad.bottom >= 22 &&
    R.installPrompt.prompted === 1 &&
    R.capsules.every(c => c.killed && c.tex === 'pickup_' + c.letter &&
      c.carrierTex === 'carrier_' + c.letter && c.state === 'play' &&
      c.pickupsLeft === 0) &&
    R.sensor.destroyed && R.sensor.tex === 'pickup_' + R.sensor.letter &&
    R.iosInstall.shown && /Thêm vào Màn hình chính/.test(R.iosInstall.text) &&
    R.standalone.disp === 'none' && !/ĐÃ CÀI/.test(R.standalone.btn) && errors.length === 0;
  console.log(ok ? 'V46 PASS' : 'V46 FAIL');
  await browser.close();
  process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
