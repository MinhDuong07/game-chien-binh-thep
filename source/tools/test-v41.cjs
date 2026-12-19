const { chromium } = require('/opt/muse/assets/spaces/ts-runtime/dist/node_modules/playwright-core');
const fs = require('fs'); const crypto = require('crypto'); const path = require('path');
const distRoot = path.join(__dirname, '..', 'dist');
const root = path.join(__dirname, '..', '.test-dist');
fs.rmSync(root, { recursive: true, force: true });
fs.cpSync(distRoot, root, { recursive: true });
const idx = path.join(root, 'index.html');
let html = fs.readFileSync(idx, 'utf8').replace('type="module" ', '').replace('crossorigin ', '');
const mm = html.match(/<script src="[^"]*"><\/script>/);
html = html.replace(mm[0], '').replace('</body>', mm[0] + '</body>');
fs.writeFileSync(idx, html);
const shots = path.join(__dirname, '..', 'shots');
const R = {}; const errors = [];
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

const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const args = ['--disable-sync','--disable-http2','--disable-quic','--allow-file-access-from-files','--disable-web-security','--enable-unsafe-swiftshader',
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
  const local = '?mqtt=ws://127.0.0.1:8883';
  async function newPage(url, touch = false) {
    const ctx = await browser.newContext(touch
      ? { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true }
      : { viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    await page.routeWebSocket(/.*/, brokerHandle);
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
    await page.goto(url);
    await page.waitForFunction(() => window.__CBT && __CBT.menu().scene.isActive('Menu'),
      null, { timeout: 60000 });
    await sleep(600);
    return page;
  }
  async function tapGame(page, gx, gy) {
    const box = await page.evaluate(() => {
      const c = document.querySelector('#game canvas').getBoundingClientRect();
      return { x: c.x, y: c.y, w: c.width, h: c.height };
    });
    await page.touchscreen.tap(box.x + gx / 960 * box.w, box.y + gy / 540 * box.h);
    await sleep(450);
  }
  const menuMode = p => p.evaluate(() => __CBT.menu().mode);
  const gstate = p => p.evaluate(() => __CBT.scene().state);

  // ---------- TOUCH: menu navigation (phone) ----------
  const tp = await newPage(base, true);
  await tapGame(tp, 480, 196 + 2 * 40);           // CHƠI ONLINE (item 3, not preselected)
  R.touchMenuOnline = await menuMode(tp);
  await tapGame(tp, 480, 230 + 58);               // VÀO PHÒNG
  R.touchJoin = await menuMode(tp);
  await tapGame(tp, 480 - 5 * 52, 238);           // keypad A
  await tapGame(tp, 480 - 4 * 52, 238);           // B
  R.keypad = await tp.evaluate(() => __CBT.menu().joinCode);
  await tapGame(tp, 480, 398 + 2 * 48);           // QUAY LẠI
  R.touchBack = await menuMode(tp);
  await tapGame(tp, 480, 230 + 2 * 58);           // QUAY LẠI title
  await tapGame(tp, 480, 196 + 6 * 40);           // CÀI ĐẶT
  R.touchSettings = await menuMode(tp);
  await tapGame(tp, 480, 180);                    // ÂM THANH toggle
  await tapGame(tp, 480, 180 + 4 * 52);           // QUAY LẠI
  R.touchSettingsBack = await menuMode(tp);
  await tp.screenshot({ path: path.join(shots, 'v41-phone-menu.png') });

  // ---------- TOUCH: start game, pause buttons ----------
  await tapGame(tp, 480, 196);                    // CHƠI MỚI
  await sleep(1400);
  await tapGame(tp, 480, 300);                    // intro -> play
  R.touchPlay = await gstate(tp);
  await tp.evaluate(() => document.getElementById('btnPause').click());
  await sleep(500);
  R.paused = await gstate(tp);
  await tp.screenshot({ path: path.join(shots, 'v41-phone-pause.png') });
  await tapGame(tp, 480, 220);                    // CHƠI TIẾP
  R.touchResume = await gstate(tp);
  await tp.evaluate(() => document.getElementById('btnPause').click());
  await sleep(400);
  await tapGame(tp, 480, 220 + 54);               // CHƠI LẠI MÀN NÀY
  await sleep(1200);
  R.touchRestart = await gstate(tp);
  await tapGame(tp, 480, 300);
  await tp.evaluate(() => document.getElementById('btnPause').click());
  await sleep(400);
  await tapGame(tp, 480, 220 + 2 * 54);           // VỀ MENU CHÍNH
  await sleep(600);
  R.touchToMenu = await tp.evaluate(() => __CBT.menu().scene.isActive('Menu'));
  await tp.context().close();

  // ---------- BULLETS hit enemies, all weapons (desktop) ----------
  const p = await newPage(base);
  await p.keyboard.press('Enter');
  await sleep(1500);
  await p.keyboard.press('Enter');
  await sleep(400);
  R.play = await gstate(p);
  async function shootTest(weapon, type, lv = 1) {
    return p.evaluate(async ({ weapon, type, lv }) => {
      const sc = __CBT.scene(), pl = sc.players[0];
      pl.weapon = weapon; pl.weaponLv = lv; pl.x = 200; pl.y = 470; pl.face = 1;
      pl.invulnUntil = sc.time.now + 60000;
      const e = sc.spawnEnemy(type, 460, 470);
      e.hp = 3;
      const before = sc.run.players[0].score;
      const inp = { left:false,right:false,up:false,down:false,shoot:true,jump:false };
      for (let i = 0; i < 40 && e.active; i++) {
        pl.shootAt = 0;
        if (weapon === 'F') { sc.tryShoot(pl, inp); }
        else sc.tryShoot(pl, inp);
        await new Promise(r => setTimeout(r, 120));
      }
      return { dead: !e.active, hpLeft: e.active ? e.hp : 0,
        scoreGain: sc.run.players[0].score - before };
    }, { weapon, type, lv });
  }
  R.bulletNormal = await shootTest('', 'runner');
  R.bulletM = await shootTest('M', 'shooter');
  R.bulletS = await shootTest('S', 'turret');
  R.bulletSLv2 = await shootTest('S', 'shooter', 2);
  R.bulletL = await shootTest('L', 'sniper');
  R.bulletF = await shootTest('F', 'runner');
  // sensor
  R.bulletSensor = await p.evaluate(async () => {
    const sc = __CBT.scene(), pl = sc.players[0];
    const sn = sc.sensors[0]; if (!sn) return 'no-sensor';
    pl.weapon = ''; pl.x = sn.img.x - 260; pl.y = 470; pl.face = 1;
    // aim level at sensor height via prone? sensor center ~395; shoot from ledge
    pl.y = 445;
    const n0 = sc.sensors.length;
    const inp = { left:false,right:false,up:false,down:false,shoot:true,jump:false };
    for (let i = 0; i < 30 && sc.sensors.length === n0; i++) {
      pl.shootAt = 0; sc.tryShoot(pl, inp);
      await new Promise(r => setTimeout(r, 130));
    }
    return { destroyed: sc.sensors.length < n0 };
  });
  // enemy bullet hits player
  R.ebulletHitsPlayer = await p.evaluate(async () => {
    const sc = __CBT.scene(), pl = sc.players[0];
    pl.x = 300; pl.y = 470; pl.invulnUntil = 0; pl.barrierUntil = 0; pl.dead = false;
    const lives0 = sc.run.players[0].lives;
    sc.enemyFire(430, 440, 300, Math.PI);
    await new Promise(r => setTimeout(r, 900));
    return { dead: pl.dead, lives0, lives: sc.run.players[0].lives };
  });
  await sleep(2000); // respawn
  // somersault + prone screenshots
  await p.evaluate(() => { const sc = __CBT.scene(), pl = sc.players[0];
    pl.x = 300; pl.y = 470; pl.invulnUntil = sc.time.now + 60000; });
  await p.keyboard.down('k'); await sleep(260);
  await p.screenshot({ path: path.join(shots, 'v41-somersault.png') });
  await p.keyboard.up('k'); await sleep(900);
  await p.keyboard.down('s'); await sleep(400);
  await p.screenshot({ path: path.join(shots, 'v41-prone.png') });
  await p.keyboard.up('s');
  // boss bullets
  R.bulletBoss = await p.evaluate(async () => {
    const sc = __CBT.scene(), pl = sc.players[0];
    pl.x = sc.built.arenaX + 120; pl.y = 470; pl.weapon = 'S'; pl.weaponLv = 2;
    pl.invulnUntil = sc.time.now + 120000;
    await new Promise(r => setTimeout(r, 600));
    if (!sc.boss) sc.spawnBoss();
    await new Promise(r => setTimeout(r, 800));
    const hp0 = sc.boss.hp;
    const inp = { left:false,right:false,up:true,down:false,shoot:true,jump:false };
    for (let i = 0; i < 50 && sc.boss && !sc.boss.dead; i++) {
      pl.shootAt = 0; sc.tryShoot(pl, inp);
      await new Promise(r => setTimeout(r, 110));
    }
    return { hp0, hp: sc.boss ? sc.boss.hp : null, dead: !!(sc.boss && sc.boss.dead) };
  });
  await p.screenshot({ path: path.join(shots, 'v41-boss1.png') });

  // ---------- stage2 topdown shooting ----------
  const p2 = await newPage(base);
  await p2.evaluate(() => {
    const m = __CBT.menu(); m.coop = false;
    __CBT.game.registry.set('run', { continues: 3, hyper: 1, coop: false, online: null,
      players: [{ score:0, lives:3, nextExtra:20000, weapon:'S', weaponLv:2, rapid:false }] });
    m.scene.start('Game', { stage: 1 });
  });
  await sleep(1600);
  await p2.keyboard.press('Enter'); await sleep(400);
  R.topdown = await p2.evaluate(async () => {
    const sc = __CBT.scene(), pl = sc.players[0];
    pl.invulnUntil = sc.time.now + 60000;
    const e = sc.spawnEnemy('runner', pl.x, pl.y - 240); e.hp = 2;
    const inp = { left:false,right:false,up:true,down:false,shoot:true,jump:false };
    pl.tdDir = { x: 0, y: -1 };
    for (let i = 0; i < 30 && e.active; i++) {
      pl.shootAt = 0; sc.tryShoot(pl, inp);
      await new Promise(r => setTimeout(r, 120));
    }
    return { state: sc.state, enemyDead: !e.active };
  });
  await p2.screenshot({ path: path.join(shots, 'v41-topdown.png') });
  await p2.context().close();

  // ---------- ONLINE local broker: host + guest ----------
  const host = await newPage(base + local);
  await host.evaluate(() => { const m = __CBT.menu(); m.goto('online'); });
  await sleep(300);
  await host.keyboard.press('Enter'); // TẠO PHÒNG
  await host.waitForFunction(() => __CBT.menu().netMsg.includes('sẵn sàng'),
    null, { timeout: 15000 }).catch(() => {});
  const code = await host.evaluate(() => __CBT.menu().roomCode);
  R.onlineCode = code;
  R.hostMsg = await host.evaluate(() => __CBT.menu().netMsg);
  const guest = await newPage(base + local + '&room=' + code);
  await guest.waitForFunction(() => __CBT.scene().scene.isActive('Game'),
    null, { timeout: 20000 }).catch(() => {});
  await host.waitForFunction(() => __CBT.scene().scene.isActive('Game'),
    null, { timeout: 10000 }).catch(() => {});
  await sleep(1500);
  R.onlineHostInGame = await host.evaluate(() => __CBT.scene().scene.isActive('Game'));
  R.onlineGuestInGame = await guest.evaluate(() => __CBT.scene().scene.isActive('Game'));
  R.onlineGuestRole = await guest.evaluate(() => __CBT.net.role);
  await host.keyboard.press('Enter'); await sleep(600);
  const gx0 = await host.evaluate(() => __CBT.scene().players[1]?.x);
  await guest.keyboard.down('d'); await sleep(1200); await guest.keyboard.up('d');
  const gx1 = await host.evaluate(() => __CBT.scene().players[1]?.x);
  R.onlineGuestMoved = { gx0, gx1 };
  await guest.screenshot({ path: path.join(shots, 'v41-online-guest.png') });
  await host.context().close(); await guest.context().close();

  // wrong code -> error, not hang
  const bad = await newPage(base + local + '&room=ZZZZZZ');
  await bad.waitForFunction(() => __CBT.menu().netErr === true,
    null, { timeout: 20000 }).catch(() => {});
  R.wrongCode = await bad.evaluate(() => ({ err: __CBT.menu().netErr, msg: __CBT.menu().netMsg }));
  await bad.screenshot({ path: path.join(shots, 'v41-join-error.png') });
  await bad.context().close();

  R.errors = errors;
  console.log(JSON.stringify(R, null, 1));
  await browser.close();
  process.exit(0);
})().catch(e => { console.error('TEST FAIL', e); console.log(JSON.stringify(R, null, 1)); process.exit(1); });
