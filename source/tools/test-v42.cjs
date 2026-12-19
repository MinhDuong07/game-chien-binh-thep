const { chromium } = require('/opt/muse/assets/spaces/ts-runtime/dist/node_modules/playwright-core');
const fs = require('fs'); const crypto = require('crypto'); const path = require('path');
const http = require('http');
const distRoot = path.join(__dirname, '..', 'dist');
const shots = path.join(__dirname, '..', 'shots');
const R = {}; const errors = [];
const sleep = ms => new Promise(r => setTimeout(r, ms));

// --- broker MQTT trong test harness qua routeWebSocket (gói tin MQTT thật) ---
const mqttPacket = require('mqtt-packet');
const subs = new Map();      // ws -> Set(topic)
const retained = new Map();  // topic -> payload Buffer
function brokerHandle(ws) {
  const parser = mqttPacket.parser();
  subs.set(ws, new Set());
  ws.onMessage(msg => {
    const buf = Buffer.isBuffer(msg) ? msg : Buffer.from(msg);
    parser.parse(buf);
  });
  parser.on('packet', pkt => {
    if (pkt.cmd === 'connect') {
      ws.send(mqttPacket.generate({ cmd: 'connack', returnCode: 0 }));
    } else if (pkt.cmd === 'subscribe') {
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
      for (const [other, topics] of subs) {
        if (topics.has(pkt.topic)) {
          try { other.send(mqttPacket.generate({ cmd: 'publish',
            topic: pkt.topic, payload: pkt.payload })); } catch {}
        }
      }
    } else if (pkt.cmd === 'pingreq') {
      ws.send(mqttPacket.generate({ cmd: 'pingresp' }));
    } else if (pkt.cmd === 'disconnect') { subs.delete(ws); }
  });
  ws.onClose(() => subs.delete(ws));
}
// --- dist copy file:// như test v4.1 ---
const root = path.join(__dirname, '..', '.test-dist');
fs.rmSync(root, { recursive: true, force: true });
fs.cpSync(distRoot, root, { recursive: true });
const idx = path.join(root, 'index.html');
let html = fs.readFileSync(idx, 'utf8').replace('type="module" ', '').replace('crossorigin ', '');
const mm = html.match(/<script src="[^"]*"><\/script>/);
html = html.replace(mm[0], '').replace('</body>', mm[0] + '</body>');
fs.writeFileSync(idx, html);

(async () => {
  await sleep(600);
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
  const base = 'file://' + path.join(root, 'index.html');
  const mq = '?mqtt=ws://127.0.0.1:8883';
  async function newPage(url) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    await page.routeWebSocket(/.*/, brokerHandle);
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(() => window.__CBT && __CBT.menu().scene.isActive('Menu'),
      null, { timeout: 60000 });
    await sleep(700);
    return page;
  }

  // ============ ONLINE: 2 trang, tạo phòng + vào phòng qua MQTT ============
  const host = await newPage(base + mq);
  const guest = await newPage(base + mq);
  R.version = await host.evaluate(() => __CBT.version);
  await host.evaluate(() => __CBT.menu().doHost());
  await sleep(1500);
  R.hostMsg = await host.evaluate(() => __CBT.menu().netMsg);
  R.roomCode = await host.evaluate(() => __CBT.menu().roomCode);
  await guest.evaluate(code => { const m = __CBT.menu(); m.joinCode = code; m.goto('join'); m.doJoin(); }, R.roomCode);
  // chờ cả hai vào Game
  for (let i = 0; i < 30; i++) {
    await sleep(500);
    const hs = await host.evaluate(() => __CBT.scene().scene.isActive('Game'));
    const gs = await guest.evaluate(() => __CBT.scene().scene.isActive('Game'));
    if (hs && gs) break;
  }
  R.hostInGame = await host.evaluate(() => __CBT.scene().scene.isActive('Game'));
  R.guestInGame = await guest.evaluate(() => __CBT.scene().scene.isActive('Game'));
  R.hostNet = await host.evaluate(() => ({ role: __CBT.net.role, connected: __CBT.net.connected, broker: __CBT.net.broker }));
  R.guestNet = await guest.evaluate(() => ({ role: __CBT.net.role, connected: __CBT.net.connected, broker: __CBT.net.broker }));
  await sleep(1200);
  await host.evaluate(() => { const s = __CBT.scene(); s.beginPlay();
    s.players.forEach(p => { p.barrierUntil = s.time.now + 999999;
      p.invulnUntil = s.time.now + 999999; }); });
  await sleep(600);
  // khách giữ phím phải -> nhân vật 2P trên máy host phải di chuyển
  const p2before = await host.evaluate(() => __CBT.scene().players[1].x);
  await guest.keyboard.down('ArrowRight');
  await sleep(1600);
  await guest.keyboard.up('ArrowRight');
  const p2after = await host.evaluate(() => __CBT.scene().players[1].x);
  R.guestMovedP2OnHost = { before: Math.round(p2before), after: Math.round(p2after) };
  R.guestSeesP2 = await guest.evaluate(() => Math.round(__CBT.scene().players[1].x));
  R.hostState = await host.evaluate(() => __CBT.scene().state);
  R.guestState = await guest.evaluate(() => __CBT.scene().state);
  await host.screenshot({ path: path.join(shots, 'v42-online-host.png') });
  await guest.screenshot({ path: path.join(shots, 'v42-online-guest.png') });

  // ============ GAMEPLAY 1P ============
  const page = await newPage(base);
  await page.evaluate(() => { const m = __CBT.menu(); m.coop = false; m.startRun(0); });
  await sleep(900);
  await page.evaluate(() => __CBT.scene().beginPlay());
  await sleep(500);

  // --- nhảy lộn vòng: chụp chuỗi khung ---
  const god = () => page.evaluate(() => { const s = __CBT.scene();
    s.player.barrierUntil = s.time.now + 999999; s.player.invulnUntil = s.time.now + 999999;
    s.enemies.forEach(e => e.destroyAll()); s.enemies = []; });
  await page.evaluate(() => { const s = __CBT.scene(); s.debugWarp(300); });
  await god();
  await sleep(400);
  await page.keyboard.down('ArrowRight');
  await page.keyboard.press('KeyK');
  const jumpFrames = [];
  for (let i = 0; i < 6; i++) {
    await sleep(110);
    jumpFrames.push(await page.evaluate(() => {
      const p = __CBT.scene().player;
      return { frame: Number(p.frame.name), rot: +p.rotation.toFixed(2),
        y: Math.round(p.y), vy: Math.round(p.body.velocity.y) };
    }));
    if (i === 0 || i === 1)
      await page.screenshot({ path: path.join(shots, 'v42-jump' + i + '.png') });
  }
  await page.keyboard.up('ArrowRight');
  R.jumpFrames = jumpFrames;
  await sleep(900);

  // --- nằm trên đất đặc (↓ một mình) ---
  await page.evaluate(() => __CBT.scene().debugWarp(300)); await god();
  await sleep(400);
  const yBefore = await page.evaluate(() => __CBT.scene().player.y);
  await page.keyboard.down('ArrowDown');
  await sleep(700);
  R.proneSolid = await page.evaluate(y0 => {
    const p = __CBT.scene().player;
    return { prone: p.prone, y: Math.round(p.y), y0: Math.round(y0), dead: p.dead };
  }, yBefore);
  await page.screenshot({ path: path.join(shots, 'v42-prone.png') });
  await page.keyboard.up('ArrowDown');
  await sleep(300);
  R.standAfterProne = await page.evaluate(() => __CBT.scene().player.prone);

  // --- chạy ngắm chéo xuống (→+↓): không nằm ---
  await page.keyboard.down('ArrowRight'); await page.keyboard.down('ArrowDown');
  await sleep(600);
  R.diagRun = await page.evaluate(() => {
    const p = __CBT.scene().player;
    return { prone: p.prone, vx: Math.round(p.body.velocity.x) };
  });
  await page.keyboard.up('ArrowRight'); await page.keyboard.up('ArrowDown');
  await sleep(400);

  // --- nằm trên sàn một chiều + ↓+NHẢY tụt xuống có chủ đích ---
  const plat = await page.evaluate(() => {
    const L = __CBT.scene().debugLayout();
    const pl = L.platforms.find(p => !p.kind && !p.ground && !p.block && p.w > 150);
    return pl ? { x: pl.x, y: pl.y, w: pl.w } : null;
  });
  R.onewayPlat = plat;
  if (plat) {
    await page.evaluate(pl => { const s = __CBT.scene();
      s.debugWarp(pl.x + pl.w / 2, pl.y); s.player.body.reset(pl.x + pl.w / 2, pl.y); }, plat); await god();
    await sleep(500);
    await page.keyboard.down('ArrowDown');
    await sleep(600);
    R.proneOneway = await page.evaluate(pl => {
      const p = __CBT.scene().player;
      return { prone: p.prone, y: Math.round(p.y), platY: pl.y, dead: p.dead };
    }, plat);
    R.dropDebug = await page.evaluate(() => { const s = __CBT.scene(); const p = s.player;
      return { px: Math.round(p.x), py: Math.round(p.y), prone: p.prone, state: s.state,
        oneways: s.oneways.map(pl => [Math.round(pl.x), Math.round(pl.y), Math.round(pl.width)]) }; });
    await page.keyboard.down('KeyK'); await sleep(90);
    R.dropInput = await page.evaluate(() => { const s = __CBT.scene();
      return { inp: s.readInput(0), jumpBuf: Math.round(s.player.jumpBufUntil - s.time.now),
        prone: s.player.prone, y: Math.round(s.player.y),
        blockedDown: s.player.body.blocked.down, touchingDown: s.player.body.touching.down }; });
    await sleep(120); await page.keyboard.up('KeyK'); // ↓+NHẢY = tụt
    await sleep(700);
    R.dropThrough = await page.evaluate(pl => {
      const p = __CBT.scene().player;
      return { y: Math.round(p.y), platY: pl.y, below: p.y > pl.y + 30 };
    }, plat);
    await page.keyboard.up('ArrowDown');
  }

  // --- địch cầm súng bắn: trang mới, warp gần shooter đầu tiên (x~1180) ---
  const page2 = await newPage(base);
  await page2.evaluate(() => { const m = __CBT.menu(); m.coop = false; m.startRun(0); });
  await sleep(900);
  await page2.evaluate(() => { const s = __CBT.scene(); s.beginPlay();
    s.player.barrierUntil = s.time.now + 999999; s.debugWarp(1000); });
  const pageOrig = page;
  let maxEB = 0, sawShooter = false;
  for (let i = 0; i < 40; i++) {
    await sleep(250);
    const st = await page2.evaluate(() => {
      const s = __CBT.scene();
      return { eb: s.ebullets.countActive(),
        types: s.enemies.filter(e => e.active).map(e => e.type),
        hp: s.player.hp, dead: s.player.dead, lives: s.debugState().lives };
    });
    maxEB = Math.max(maxEB, st.eb);
    if (st.types.includes('shooter')) sawShooter = true;
    if (maxEB > 0 && i > 10) { R.enemyFireState = st; break; }
  }
  R.enemyBulletsMax = maxEB; R.sawShooter = sawShooter;
  await page2.screenshot({ path: path.join(shots, 'v42-enemy-fire.png') });

  R.errors = errors.filter(e => !/mqtt|WebSocket|ERR_/i.test(e));
  R.allErrors = errors;
  console.log(JSON.stringify(R, null, 1));
  await browser.close();
  
  process.exit(0);
})().catch(e => { console.error('TEST FAIL', e); process.exit(1); });
