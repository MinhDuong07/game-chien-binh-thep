// v4.3: capsule theo số người, scale nằm, cài đặt chất lượng, iPhone, online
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
  async function newPage(url, vp, extra = {}) {
    const ctx = await browser.newContext({ viewport: vp || { width: 1280, height: 720 }, ...extra });
    const page = await ctx.newPage();
    await page.routeWebSocket(/.*/, brokerHandle);
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(() => window.__CBT && __CBT.menu().scene.isActive('Menu'),
      null, { timeout: 60000 });
    await sleep(600);
    page._ctx = ctx; return page;
  }

  // ---- 1P: tối đa 1 cục bay; nằm scale 1.3 ----
  const p1 = await newPage(base);
  R.version = await p1.evaluate(() => __CBT.version);
  await p1.evaluate(() => { const m = __CBT.menu(); m.coop = false; m.startRun(0); });
  await sleep(900);
  await p1.evaluate(() => { const s = __CBT.scene(); s.beginPlay();
    s.player.barrierUntil = s.time.now + 999999;
    s.player.invulnUntil = s.time.now + 999999; s.debugWarp(200); });
  let maxCarriers1P = 0;
  for (let i = 0; i < 24; i++) {
    await sleep(250);
    maxCarriers1P = Math.max(maxCarriers1P, await p1.evaluate(() =>
      __CBT.scene().enemies.filter(e => e.active && e.type === 'carrier').length));
  }
  R.maxCarriers1P = maxCarriers1P;
  await p1.evaluate(() => __CBT.scene().debugWarp(300));
  await sleep(500);
  await p1.keyboard.down('ArrowDown'); await sleep(700);
  R.prone = await p1.evaluate(() => { const p = __CBT.scene().player;
    return { prone: p.prone, scaleX: +p.scaleX.toFixed(2), scaleY: +p.scaleY.toFixed(2),
      dispW: Math.round(p.displayWidth), dispH: Math.round(p.displayHeight) }; });
  await p1.screenshot({ path: path.join(shots, 'v43-prone.png') });
  await p1.keyboard.up('ArrowDown');

  await p1._ctx.close().catch(()=>{});
  // ---- 2P cùng máy: tối đa 2 cục ----
  const p2 = await newPage(base);
  await p2.evaluate(() => { const m = __CBT.menu(); m.coop = true; m.startRun(0); });
  await sleep(900);
  await p2.evaluate(() => { const s = __CBT.scene(); s.beginPlay();
    s.players.forEach(p => { p.barrierUntil = s.time.now + 999999;
      p.invulnUntil = s.time.now + 999999; }); s.debugWarp(200); });
  let maxCarriers2P = 0;
  for (let i = 0; i < 24; i++) {
    await sleep(250);
    maxCarriers2P = Math.max(maxCarriers2P, await p2.evaluate(() =>
      __CBT.scene().enemies.filter(e => e.active && e.type === 'carrier').length));
  }
  R.maxCarriers2P = maxCarriers2P;

  await p2._ctx.close().catch(()=>{});
  // ---- cài đặt chất lượng + FPS ----
  const pm = await newPage(base);
  R.settings = await pm.evaluate(() => {
    const m = __CBT.menu(); m.goto('settings');
    const labels = m.items().map(i => i.label);
    const qi = labels.findIndex(l => l.includes('CHẤT LƯỢNG'));
    m.sel = qi; m.activate();
    const after = m.items().map(i => i.label);
    return { labels, afterQuality: after[qi], quality: __CBT.quality() };
  });
  await pm.screenshot({ path: path.join(shots, 'v43-settings.png') });

  await pm._ctx.close().catch(()=>{});
  // ---- iPhone ngang + dọc ----
  const UA_IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
  const pi = await newPage(base, { width: 844, height: 390 },
    { deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: UA_IOS });
  await pi.evaluate(() => { const m = __CBT.menu(); m.coop = false; m.startRun(0); });
  await sleep(900);
  await pi.evaluate(() => __CBT.scene().beginPlay());
  await sleep(800);
  R.iphone = await pi.evaluate(() => {
    const r = id => { const b = document.getElementById(id).getBoundingClientRect();
      return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }; };
    const lock = r('btnLock'), pause = r('btnPause'), shoot = r('btnShoot'), jump = r('btnJump');
    const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
    return { lock, pause, shoot, jump,
      lockOverlapsPause: overlap(lock, pause),
      lockOverlapsShoot: overlap(lock, shoot),
      lockOverlapsJump: overlap(lock, jump),
      canvas: document.querySelector('#game canvas').width };
  });
  await pi.screenshot({ path: path.join(shots, 'v43-iphone-land.png') });
  const pp = await newPage(base, { width: 390, height: 844 },
    { deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: UA_IOS });
  await pp.screenshot({ path: path.join(shots, 'v43-iphone-port.png') });

  await pi._ctx.close().catch(()=>{}); await pp._ctx.close().catch(()=>{});
  // ---- online 2 trang vẫn vào được ----
  const mq = '?mqtt=ws://127.0.0.1:8883';
  const host = await newPage(base + mq);
  const guest = await newPage(base + mq);
  await host.evaluate(() => __CBT.menu().doHost());
  await sleep(1500);
  const code = await host.evaluate(() => __CBT.menu().roomCode);
  await guest.evaluate(c => { const m = __CBT.menu(); m.joinCode = c; m.goto('join'); m.doJoin(); }, code);
  for (let i = 0; i < 30; i++) {
    await sleep(500);
    if (await host.evaluate(() => __CBT.scene().scene.isActive('Game')) &&
        await guest.evaluate(() => __CBT.scene().scene.isActive('Game'))) break;
  }
  R.online = {
    host: await host.evaluate(() => __CBT.scene().scene.isActive('Game')),
    guest: await guest.evaluate(() => __CBT.scene().scene.isActive('Game')),
  };
  await host.evaluate(() => { const s = __CBT.scene(); s.beginPlay();
    s.players.forEach(p => { p.barrierUntil = s.time.now + 999999;
      p.invulnUntil = s.time.now + 999999; }); });
  await sleep(800);
  const before = await host.evaluate(() => __CBT.scene().players[1].x);
  await guest.keyboard.down('ArrowRight'); await sleep(1500);
  await guest.keyboard.up('ArrowRight');
  R.online.guestMoved = { before: Math.round(before),
    after: Math.round(await host.evaluate(() => __CBT.scene().players[1].x)),
    guestSees: Math.round(await guest.evaluate(() => __CBT.scene().players[1].x)) };
  await guest.screenshot({ path: path.join(shots, 'v43-online-guest.png') });

  R.errors = errors.filter(e => !/mqtt|WebSocket|ERR_/i.test(e));
  console.log(JSON.stringify(R, null, 1));
  await browser.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
