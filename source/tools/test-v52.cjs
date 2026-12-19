// v5.2: địch còn sống KHÔNG biến mất sau khi người chơi chết/hồi sinh.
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
  const seed = { unlocked: 8, high: 65150, difficulty: 1, v3: true,
    settings: { sound: true, music: false, touchSize: 2, quality: 0, showFps: false } };
  async function newPage() {
    const ctx = await browser.newContext({ viewport: { width: 844, height: 390 },
      hasTouch: true, isMobile: true });
    await ctx.addInitScript(s => localStorage.setItem('chienBinhThep.v1', JSON.stringify(s)), seed);
    const page = await ctx.newPage();
    await page.routeWebSocket(/.*/, brokerHandle);
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(() => window.__CBT && __CBT.menu().scene.isActive('Menu'),
      null, { timeout: 60000 });
    await sleep(500);
    page._ctx = ctx; return page;
  }
  const enemies = page => page.evaluate(() => __CBT.scene().debugState().enemyList);
  const killP = (page, i = 0) => page.evaluate(i2 => { const s = __CBT.scene();
    const p = s.players[i2]; p.invulnUntil = 0; p.barrierUntil = 0;
    s.hurtPlayer(p, p.x + 40); return p.dead; }, i);

  const page = await newPage();
  R.version = await page.evaluate(() => __CBT.version);

  // Màn 2 sân xe tăng: địch y>800 (vùng dọn cũ) + quân boss
  await page.evaluate(() => __CBT.menu().startRun(1));
  await page.waitForFunction(() => __CBT.scene().stage === 1 &&
    __CBT.scene().scene.isActive('Game'), null, { timeout: 15000 });
  await sleep(700);
  await page.evaluate(() => { const s = __CBT.scene(); s.beginPlay();
    s.player.invulnUntil = s.time.now + 120000;
    s.player.setPosition(480, 800); s.player.setVelocity(0, 0); });
  await sleep(1300);
  R.arena = await page.evaluate(() => { const s = __CBT.scene();
    return { bossSpawned: s.bossSpawned, bossHp: s.boss && s.boss.hp,
      camY: Math.round(s.cameras.main.scrollY) }; });
  await page.evaluate(() => { const s = __CBT.scene();
    s.spawnEnemy('runner', 300, 850, undefined, 'fixed');
    s.spawnEnemy('shooter', 660, 900, undefined, 'boss');
    s.spawnEnemy('turret', 200, 620, undefined, 'fixed'); });
  await sleep(400);
  R.beforeDeath = await enemies(page);
  R.died = await killP(page);
  await sleep(2800);
  R.afterRespawn = await enemies(page);
  R.respawnState = await page.evaluate(() => { const s = __CBT.scene();
    return { dead: s.player.dead, py: Math.round(s.player.y),
      bossHp: s.boss && s.boss.hp, ebullets: s.ebullets.countActive() }; });
  await page.evaluate(() => { const s = __CBT.scene();
    s.player.invulnUntil = s.time.now + 120000; });
  await sleep(1800);
  R.afterRespawnVisible = await enemies(page);
  await page.screenshot({ path: path.join(shots, 'v52-stage2-arena-adds.png') });

  // giết sạch quân boss -> boss gọi thêm quân mới trong ~8s
  await page.evaluate(() => { const s = __CBT.scene();
    [...s.enemies].filter(e => e.spawnSource === 'boss')
      .forEach(e => s.killEnemy(e, 0)); });
  let newAdds = [];
  for (let i = 0; i < 16; i++) {
    await sleep(500);
    newAdds = (await enemies(page)).filter(e => e.src === 'boss');
    if (newAdds.length) break;
  }
  R.newBossAdds = newAdds;

  // Màn ngang 1
  await page.evaluate(() => __CBT.menu().startRun(0));
  await page.waitForFunction(() => __CBT.scene().stage === 0 &&
    __CBT.scene().scene.isActive('Game'), null, { timeout: 15000 });
  await sleep(700);
  await page.evaluate(() => { const s = __CBT.scene(); s.beginPlay();
    s.player.invulnUntil = s.time.now + 120000;
    s.spawnEnemy('turret', s.player.x + 420, 470, undefined, 'fixed');
    s.spawnEnemy('shooter', s.player.x + 300, 470, undefined, 'fixed'); });
  await sleep(400);
  R.sideBefore = await enemies(page);
  R.sideDied = await killP(page);
  await sleep(2800);
  R.sideAfter = await enemies(page);
  R.sideState = await page.evaluate(() => ({ dead: __CBT.scene().player.dead }));
  await page._ctx.close();

  // Online: khách chết/hồi sinh, địch phía host không biến mất
  const host = await newPage();
  await host.evaluate(() => { __CBT.menu().doHost(); });
  await sleep(1200);
  const code = await host.evaluate(() => __CBT.menu().roomCode);
  const guest = await newPage();
  await guest.evaluate(c => { const m = __CBT.menu(); m.mode = 'join';
    m.joinCode = c; m.doJoin(); }, code);
  await host.waitForFunction(() => __CBT.scene().scene.isActive('Game') &&
    __CBT.scene().run, null, { timeout: 20000 }).catch(() => {});
  await guest.waitForFunction(() => __CBT.scene().scene.isActive('Game') &&
    __CBT.scene().run, null, { timeout: 20000 }).catch(() => {});
  await sleep(1500);
  await host.evaluate(() => { const s = __CBT.scene(); s.beginPlay();
    s.players.forEach(p => { p.invulnUntil = s.time.now + 120000; });
    s.spawnEnemy('turret', s.player.x + 420, 470, undefined, 'fixed');
    s.spawnEnemy('shooter', s.player.x + 300, 470, undefined, 'boss'); });
  await sleep(400);
  R.onlineBefore = await enemies(host);
  R.onlineGuestDied = await killP(host, 1);
  await sleep(3000);
  R.onlineAfter = await enemies(host);
  R.onlineState = await host.evaluate(() => __CBT.scene().debugState().players);
  await host._ctx.close(); await guest._ctx.close();

  R.errors = errors;
  const cnt = (list, src) => list.filter(e => e.src === src).length;
  const ok = R.version.includes('v5.2')
    && R.arena.bossSpawned && R.arena.camY === 0
    && cnt(R.beforeDeath, 'fixed') >= 2 && cnt(R.beforeDeath, 'boss') >= 1
    && R.died === true && R.respawnState.dead === false
    && cnt(R.afterRespawn, 'fixed') >= 2 && cnt(R.afterRespawn, 'boss') >= 1
    && R.afterRespawn.length >= 3
    && R.newBossAdds.length >= 1
    && cnt(R.sideBefore, 'fixed') >= 2 && R.sideDied === true
    && R.sideState.dead === false && cnt(R.sideAfter, 'fixed') >= 2
    && cnt(R.onlineBefore, 'fixed') >= 1 && R.onlineGuestDied === true
    && cnt(R.onlineAfter, 'fixed') >= 1 && cnt(R.onlineAfter, 'boss') >= 1
    && errors.length === 0;
  console.log(JSON.stringify(R, null, 1));
  console.log(ok ? 'PASS v5.2' : 'FAIL v5.2');
  await browser.close();
  process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); console.log(JSON.stringify(R, null, 1)); process.exit(1); });
