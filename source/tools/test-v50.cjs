// v5.0: bỏ đồng đội máy — CHƠI MỚI/TIẾP TỤC solo 1 người, online 2 người giữ nguyên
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
  async function newPage(vp, saveObj) {
    const ctx = await browser.newContext({ viewport: vp, hasTouch: true, isMobile: true });
    if (saveObj) await ctx.addInitScript(s =>
      localStorage.setItem('chienBinhThep.v1', JSON.stringify(s)), saveObj);
    const page = await ctx.newPage();
    await page.routeWebSocket(/.*/, brokerHandle);
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(() => window.__CBT && __CBT.menu().scene.isActive('Menu'),
      null, { timeout: 60000 });
    await sleep(500); page._ctx = ctx; return page;
  }
  const labels = pg => pg.evaluate(() => __CBT.menu().items().map(i => i.label));
  const soloState = pg => pg.evaluate(() => { const s = __CBT.scene(); return {
    stage: s.stage, coop: s.run.coop, online: s.run.online ?? null,
    runPlayers: s.run.players.length, scenePlayers: s.players.length,
    activePlayers: s.players.filter(p => p.active && !p.dead).length,
    lives: s.run.players.map(p => p.lives),
    scores: s.run.players.map(p => p.score), continues: s.run.continues,
    debug: s.debugState() }; });

  // 1) CHƠI MỚI solo: menu không còn đồng đội máy, chỉ 1 nhân vật
  const p1 = await newPage({ width: 844, height: 390 });
  R.version = await p1.evaluate(() => __CBT.version);
  R.menuFresh = await labels(p1);
  await p1.screenshot({ path: path.join(shots, 'v50-menu.png') });
  const box = await p1.evaluate(() => {
    const c = document.querySelector('canvas').getBoundingClientRect();
    return { x: c.left + c.width / 2, y: c.top + c.height * 216 / 540 }; });
  await p1.touchscreen.tap(box.x, box.y);
  await p1.waitForFunction(() => __CBT.scene().scene.isActive('Game'), null, { timeout: 15000 });
  await sleep(700);
  R.newGame = await soloState(p1);
  // vào chơi thật, đi + bắn vài giây: vẫn đúng 1 nhân vật, tối đa 1 cục bay
  await p1.evaluate(() => { const s = __CBT.scene(); s.beginPlay();
    s.debugMove = 1; s.debugFire = true; });
  await sleep(3500);
  R.soloPlay = await p1.evaluate(() => { const s = __CBT.scene(); return {
    players: s.players.length,
    carriers: s.enemies.filter(e => e.active && e.type === 'carrier').length,
    px: Math.round(s.player.x), dead: s.player.dead }; });
  await p1.evaluate(() => { const s = __CBT.scene(); s.debugMove = 0; s.debugFire = false; });
  await p1.screenshot({ path: path.join(shots, 'v50-solo.png') });
  // chết -> hồi sinh đất an toàn, trừ đúng 1 mạng, vẫn 1 người (không mượn mạng)
  R.soloDeath = await p1.evaluate(() => { const s = __CBT.scene();
    s.player.invulnUntil = 0; s.player.barrierUntil = 0;
    const before = s.run.players[0].lives;
    s.hurtPlayer(s.player, s.player.x + 40);
    return { before, dead: s.player.dead }; });
  await sleep(2600);
  R.soloRespawn = await soloState(p1);
  await p1._ctx.close();

  // 2) TIẾP TỤC MÀN 4 solo
  const seed = { unlocked: 4, high: 65150, difficulty: 1, v3: true,
    settings: { sound: true, music: false, touchSize: 2, quality: 0, showFps: false } };
  const p2 = await newPage({ width: 844, height: 390 }, seed);
  R.menuContinue = await labels(p2);
  await p2.keyboard.press('ArrowDown'); await sleep(200);
  await p2.keyboard.press('Enter');
  await p2.waitForFunction(() => __CBT.scene().scene.isActive('Game'), null, { timeout: 15000 });
  await sleep(700);
  R.continueGame = await soloState(p2);
  await p2._ctx.close();

  // 3) Hướng dẫn không còn nhắc đồng đội máy
  const p3 = await newPage({ width: 844, height: 390 });
  R.helpHasBot = await p3.evaluate(() => {
    const m = __CBT.menu(); m.goto('help');
    return m.ui.list.some(o => o.text && /ĐỒNG ĐỘI MÁY/.test(o.text)); });
  await p3._ctx.close();

  // 4) Online 2 trang vẫn 2 người thật như cũ
  const host = await newPage({ width: 1280, height: 720 });
  await host.evaluate(() => { __CBT.menu().doHost(); });
  await sleep(1200);
  const code = await host.evaluate(() => __CBT.menu().roomCode);
  const guest = await newPage({ width: 1280, height: 720 });
  await guest.evaluate(c => { const m = __CBT.menu(); m.mode = 'join';
    m.joinCode = c; m.doJoin(); }, code);
  await host.waitForFunction(() => __CBT.scene().scene.isActive('Game') &&
    __CBT.scene().run, null, { timeout: 20000 }).catch(() => {});
  await guest.waitForFunction(() => __CBT.scene().scene.isActive('Game') &&
    __CBT.scene().run, null, { timeout: 20000 }).catch(() => {});
  await sleep(1500);
  R.online = { host: await soloState(host), guest: await soloState(guest) };
  await host._ctx.close(); await guest._ctx.close();

  R.errors = errors;
  const ok = R.version.includes('v5.0')
    && R.menuFresh[0] === '▶ CHƠI MỚI · 1 NGƯỜI'
    && !R.menuFresh.some(l => /ĐỒNG ĐỘI|MÁY/.test(l))
    && R.newGame.stage === 0 && R.newGame.coop === false && !R.newGame.online
    && R.newGame.runPlayers === 1 && R.newGame.scenePlayers === 1
    && R.newGame.activePlayers === 1 && R.newGame.continues === 3
    && R.soloPlay.players === 1 && R.soloPlay.carriers <= 1 && R.soloPlay.px > 150
    && R.soloDeath.dead === true
    && R.soloRespawn.scenePlayers === 1 && R.soloRespawn.activePlayers === 1
    && R.soloRespawn.lives[0] === R.soloDeath.before - 1
    && /TIẾP TỤC MÀN 4 · 1 NGƯỜI/.test(R.menuContinue[1])
    && R.continueGame.stage === 3 && R.continueGame.coop === false
    && R.continueGame.runPlayers === 1 && R.continueGame.scenePlayers === 1
    && R.helpHasBot === false
    && R.online.host.coop === true && R.online.host.scenePlayers === 2
    && R.online.guest.coop === true && R.online.guest.scenePlayers === 2
    && errors.length === 0;
  console.log(JSON.stringify(R, null, 1));
  console.log(ok ? 'PASS v5.0' : 'FAIL v5.0');
  await browser.close();
  process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); console.log(JSON.stringify(R, null, 1)); process.exit(1); });
