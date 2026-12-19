// v4.4: freeze-on-hit (shake recursion), pause race, D-pad cross A/B, 1P/2P rules, online
const { chromium } = require('/opt/muse/assets/spaces/ts-runtime/dist/node_modules/playwright-core');
const fs = require('fs'); const crypto = require('crypto'); const path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const mqttPacket = require('mqtt-packet');
const subs = new Map(); const retained = new Map();
function brokerHandle(ws) {
  const parser = mqttPacket.parser(); subs.set(ws, new Set());
  ws.onMessage(msg => parser.parse(Buffer.isBuffer(msg) ? msg : Buffer.from(msg)));
  parser.on('packet', pkt => {
    if (pkt.cmd === 'connect') ws.send(mqttPacket.generate({ cmd: 'connack', returnCode: 0 }));
    else if (pkt.cmd === 'subscribe') {
      const granted = pkt.subscriptions.map(s2 => {
        subs.get(ws).add(s2.topic);
        const r = retained.get(s2.topic);
        if (r) setTimeout(() => { try { ws.send(mqttPacket.generate(
          { cmd: 'publish', topic: s2.topic, payload: r, retain: true })); } catch {} }, 10);
        return s2.qos;
      });
      ws.send(mqttPacket.generate({ cmd: 'suback', messageId: pkt.messageId, granted }));
    } else if (pkt.cmd === 'publish') {
      if (pkt.retain) {
        if (pkt.payload.length) retained.set(pkt.topic, pkt.payload);
        else retained.delete(pkt.topic);
      }
      for (const [other, topics] of subs)
        if (topics.has(pkt.topic)) {
          try { other.send(mqttPacket.generate({ cmd: 'publish',
            topic: pkt.topic, payload: pkt.payload })); } catch {}
        }
    } else if (pkt.cmd === 'pingreq') ws.send(mqttPacket.generate({ cmd: 'pingresp' }));
    else if (pkt.cmd === 'disconnect') subs.delete(ws);
  });
  ws.onClose(() => subs.delete(ws));
}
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
  async function newPage(vp, extra = {}, saveData) {
    const ctx = await browser.newContext({ viewport: vp || { width: 1280, height: 720 }, ...extra });
    if (saveData) await ctx.addInitScript(d =>
      localStorage.setItem('chienBinhThep.v1', JSON.stringify(d)), saveData);
    const page = await ctx.newPage();
    await page.routeWebSocket(/.*/, brokerHandle);
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(() => window.__CBT && __CBT.menu().scene.isActive('Menu'),
      null, { timeout: 60000 });
    await sleep(600);
    page._ctx = ctx; return page;
  }
  const start = async (page, coop, stage = 0) => {
    await page.evaluate(([c, st]) => { const m = __CBT.menu(); m.coop = c; m.startRun(st); }, [coop, stage]);
    await sleep(900);
    await page.evaluate(() => __CBT.scene().beginPlay());
    await sleep(300);
  };
  const hurt = page => page.evaluate(() => {
    const s = __CBT.scene(); const p = s.player;
    p.invulnUntil = 0; p.barrierUntil = 0; s.clearAt = 0;
    const before = { lives: s.run.players[0].lives, hp: p.hp, weapon: p.weapon };
    s.hurtPlayer(p, p.x + 40);
    return { before, dead: p.dead, hp: p.hp };
  });

  // ---- BUG A: Normal chết vì đạn -> hồi sinh, mất mạng, mất súng ----
  const p1 = await newPage();
  R.version = await p1.evaluate(() => __CBT.version);
  await start(p1, false);
  await p1.evaluate(() => __CBT.scene().debugGive('S'));
  R.normalHit = await hurt(p1);
  await sleep(1900);
  R.normalRespawn = await p1.evaluate(() => __CBT.scene().debugState());
  // contact lần nữa
  R.contactHit = await p1.evaluate(() => {
    const s = __CBT.scene(); s.player.invulnUntil = 0; s.player.barrierUntil = 0;
    s.hurtPlayer(s.player, s.player.x - 40); return s.player.dead; });
  await sleep(1900);
  R.contactRespawn = await p1.evaluate(() => __CBT.scene().debugState().lives);
  // watchdog: giết mà hủy timer thường vẫn hồi sinh
  R.watchdog = await p1.evaluate(async () => {
    const s = __CBT.scene(); s.player.invulnUntil = 0; s.player.barrierUntil = 0;
    s.killPlayer(s.player, false);
    s.time.removeAllEvents();           // phá timer hồi sinh thường
    s.deadAt[0] = s.time.now - 5000;    // giả lập kẹt lâu
    return s.player.dead;
  });
  await sleep(700);
  R.watchdogRespawn = await p1.evaluate(() => __CBT.scene().debugState());
  // boss S +33% + hạ boss +1 mạng; extra 25k
  R.bossRules = await p1.evaluate(async () => {
    const s = __CBT.scene(); s.debugGive('S'); s.debugWarpBoss();
    await new Promise(r => setTimeout(r, 400));
    const hpS = s.boss ? { hp: s.boss.hp, max: s.boss.max } : null;
    const lives0 = s.run.players[0].lives;
    if (s.boss) { s.boss.hp = 1; s.killBoss(0); }
    const livesAfterBoss = s.run.players[0].lives;
    s.addScore(25000, undefined, undefined, 0);
    return { hpS, lives0, livesAfterBoss, livesAfterScore: s.run.players[0].lives,
      nextExtra: s.run.players[0].nextExtra };
  });
  await p1._ctx.close();

  // ---- Easy: trúng đạn mất HP, không đơ, không chết ngay ----
  const pe = await newPage(null, {}, { unlocked: 8, high: 0, difficulty: 0, v3: true,
    settings: { sound: false, music: false, touchSize: 2, quality: 0, showFps: false } });
  await start(pe, false);
  R.easyHit = await hurt(pe);
  await sleep(600);
  R.easyAlive = await pe.evaluate(() => __CBT.scene().debugState());
  await pe._ctx.close();

  // ---- Top-down stage 2 death/respawn ----
  const pt = await newPage(null, {}, { unlocked: 8, high: 0, difficulty: 1, v3: true,
    settings: { sound: false, music: false, touchSize: 2, quality: 0, showFps: false } });
  await start(pt, false, 1);
  R.tdHit = await hurt(pt);
  await sleep(1900);
  R.tdRespawn = await pt.evaluate(() => __CBT.scene().debugState());
  await pt._ctx.close();

  // ---- Điện thoại: UI mới + pause 20 lần khi giữ nút + D-pad ----
  const ph = await newPage({ width: 844, height: 390 },
    { hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await start(ph, false);
  await ph.touchscreen.tap(420, 200); // chạm để hiện touch UI
  await sleep(400);
  R.ui = await ph.evaluate(() => {
    const g = id => { const e = document.getElementById(id);
      if (!e) return null; const r = e.getBoundingClientRect();
      return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width),
        h: Math.round(r.height), txt: e.textContent,
        disp: getComputedStyle(e).display }; };
    return { dpad: g('dpad'), A: g('btnShoot'), B: g('btnJump'),
      pause: g('btnPause'), full: g('btnFull'), lock: g('btnLock') };
  });
  await ph.screenshot({ path: path.join(shots, 'v44-phone-ui.png') });
  // giữ D-pad phải + nút A bằng pointer thật qua CDP touch
  const cdp = await ph.context().newCDPSession(ph);
  const touchPt = (type, pts) => cdp.send('Input.dispatchTouchEvent',
    { type, touchPoints: pts.map(([x, y, id]) => ({ x, y, id })) });
  const dpadC = [R.ui.dpad.x + R.ui.dpad.w / 2, R.ui.dpad.y + R.ui.dpad.h / 2];
  const aC = [R.ui.A.x + R.ui.A.w / 2, R.ui.A.y + R.ui.A.h / 2];
  const bC = [R.ui.B.x + R.ui.B.w / 2, R.ui.B.y + R.ui.B.h / 2];
  const pauseC = [R.ui.pause.x + R.ui.pause.w / 2, R.ui.pause.y + R.ui.pause.h / 2];
  // chéo lên-phải
  await touchPt('touchStart', [[dpadC[0] + 38, dpadC[1] - 38, 1]]);
  await sleep(350);
  R.diag = await ph.evaluate(() => ({ dir: document.getElementById('dpad').dataset.dir,
    vx: __CBT.scene().debugState().vx }));
  await touchPt('touchEnd', []);
  // nằm: kéo xuống
  await touchPt('touchStart', [[dpadC[0], dpadC[1] + 48, 1]]);
  await sleep(500);
  R.prone = await ph.evaluate(() => ({ dir: document.getElementById('dpad').dataset.dir,
    prone: __CBT.scene().player.prone, dead: __CBT.scene().player.dead }));
  // xuống + B trên đất đặc = nhảy (không rớt chết)
  await touchPt('touchStart', [[dpadC[0], dpadC[1] + 48, 1], [bC[0], bC[1], 2]]);
  await sleep(250);
  R.downB = await ph.evaluate(() => ({ vy: __CBT.scene().debugState().vy,
    dead: __CBT.scene().player.dead }));
  await touchPt('touchEnd', []); await sleep(900);
  // A bắn
  const bullets0 = await ph.evaluate(() => __CBT.scene().debugState().bullets);
  await touchPt('touchStart', [[aC[0], aC[1], 3]]);
  await sleep(450);
  R.aShoot = { before: bullets0,
    after: await ph.evaluate(() => __CBT.scene().debugState().bullets) };
  await touchPt('touchEnd', []);
  // pause 20 lần: giữ D-pad+A rồi chạm pause, chạm CHƠI TIẾP (giữa màn hình)
  await ph.evaluate(() => { const s=__CBT.scene(); s.player.barrierUntil=s.time.now+999999; });
  let pauseOk = 0;
  for (let i = 0; i < 20; i++) {
    await touchPt('touchStart', [[dpadC[0] + 46, dpadC[1], 1], [aC[0], aC[1], 2]]);
    await sleep(90);
    await touchPt('touchStart', [[dpadC[0] + 46, dpadC[1], 1], [aC[0], aC[1], 2],
      [pauseC[0], pauseC[1], 3]]);
    await sleep(160);
    await touchPt('touchEnd', []);
    await sleep(160);
    const st = await ph.evaluate(() => __CBT.scene().debugState().state);
    if (st !== 'pause') { R['pauseFailAt'] = i; break; }
    // nút CHƠI TIẾP ở giữa canvas: tính tọa độ màn hình từ canvas rect
    const btn = await ph.evaluate(() => {
      const r = document.querySelector('canvas').getBoundingClientRect();
      return [r.x + r.width * (480 / 960), r.y + r.height * (220 / 540)]; });
    await ph.touchscreen.tap(btn[0], btn[1]);
    await sleep(220);
    const st2 = await ph.evaluate(() => __CBT.scene().debugState().state);
    if (st2 === 'play') pauseOk++;
    else { R['resumeFailAt'] = i; R.resumeFailState = st2; break; }
  }
  R.pause20 = pauseOk;
  await ph.screenshot({ path: path.join(shots, 'v44-phone-play.png') });
  await ph._ctx.close();

  // ---- Online 2 trang: vào phòng, khách chết/hồi sinh phía host ----
  const host = await newPage();
  await host.evaluate(() => { const m = __CBT.menu(); m.doHost(); });
  await sleep(1200);
  const code = await host.evaluate(() => __CBT.menu().roomCode);
  R.roomCode = code;
  const guest = await newPage();
  await guest.evaluate(c => { const m = __CBT.menu(); m.mode='join'; m.joinCode = c; m.doJoin(); }, code);
  await host.waitForFunction(() => __CBT.scene().scene.isActive('Game') && __CBT.scene().run, null, {timeout:20000}).catch(()=>{});
  await guest.waitForFunction(() => __CBT.scene().scene.isActive('Game') && __CBT.scene().run, null, {timeout:20000}).catch(()=>{});
  await sleep(1500);
  R.onlineDiag = { hostMode: await host.evaluate(() => __CBT.menu().mode),
    guestMode: await guest.evaluate(() => __CBT.menu().mode),
    guestMsg: await guest.evaluate(() => __CBT.menu().netMsg) };
  R.online = {
    host: await host.evaluate(() => __CBT.scene().debugState()),
    guest: await guest.evaluate(() => __CBT.scene().debugState()),
  };
  await host.evaluate(() => { const s = __CBT.scene(); s.beginPlay();
    s.players[1].invulnUntil = 0; s.players[1].barrierUntil = 0;
    s.hurtPlayer(s.players[1], s.players[1].x + 40); });
  await sleep(2200);
  R.onlineGuestDeath = {
    host: await host.evaluate(() => __CBT.scene().debugState().players),
    guest: await guest.evaluate(() => __CBT.scene().debugState().players),
  };
  await host._ctx.close(); await guest._ctx.close();

  R.errors = errors;
  console.log(JSON.stringify(R, null, 1));
  await browser.close();
})().catch(e => { console.error('FAIL', e); console.log(JSON.stringify(R, null, 1)); process.exit(1); });
