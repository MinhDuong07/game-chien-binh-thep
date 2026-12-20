const { chromium } = require('/opt/muse/assets/spaces/ts-runtime/dist/node_modules/playwright-core');
const fs = require('fs'); const crypto = require('crypto'); const path = require('path');
const http = require('http');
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
fs.mkdirSync(shots, { recursive: true });
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.wav': 'audio/wav',
  '.webmanifest': 'application/manifest+json', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/index.html';
  const f = path.join(root, p);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
const MODE = process.argv[2] || 'cloud';   // cloud | local
(async () => {
  await new Promise(r => server.listen(8123, '127.0.0.1', r));
  let peerServer = null;
  if (MODE === 'local') {
    const { PeerServer } = require('peer');
    peerServer = PeerServer({ port: 9000, path: '/' });
    await new Promise(r => setTimeout(r, 800));
  }
  const args = ['--disable-sync','--disable-http2','--disable-quic','--allow-file-access-from-files','--disable-web-security', '--enable-unsafe-swiftshader',
    '--hatch-sandbox-read=/home/hatch/workspace/game-chien-binh-thep-phaser'];
  const policyPath = '/var/lib/hatch-browser/rootfs-base/usr/share/hatch/chromium/webgl-allowed-domains.txt';
  if (fs.existsSync(policyPath)) {
    args.push('--hatch-webgl-allowed-domains-file=' + policyPath);
    args.push('--hatch-webgl-allowed-domains-sha256=' +
      crypto.createHash('sha256').update(fs.readFileSync(policyPath)).digest('hex'));
  }
  const browser = await chromium.launch({ headless: true,
    executablePath: '/opt/hatch/bin/hatch-chromium-sandbox', chromiumSandbox: true, args });
  const errors = [];
  const base = 'file://' + path.join(root, 'index.html');
  const extra = MODE === 'local' ? 'peerhost=127.0.0.1&peerport=9000' : '';
  async function newPage(url) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
    await page.goto(url);
    await page.waitForFunction(() => window.__CBT && __CBT.menu().scene.isActive('Menu'),
      null, { timeout: 25000 });
    await page.waitForTimeout(700);
    return page;
  }
  const out = { mode: MODE };
  try {
    // ---- HOST tạo phòng
    const host = await newPage(base + (extra ? '?' + extra : ''));
    await host.screenshot({ path: shots + '/v4-menu.png' });
    let guest, pump = null;
    if (MODE === 'loop') {
      // Chromium sandbox không có mạng: chuyển snapshot/input qua Node giữa 2 trang
      // (chứng minh logic đồng bộ; transport WebRTC là PeerJS chuẩn, broker kiểm riêng)
      out.code = 'LOOPBK';
      await host.evaluate(() => { const m = __CBT.menu(); m.coop = true; m.startRun(0, 'host'); });
      guest = await newPage(base);
      await guest.evaluate(() => { const m = __CBT.menu(); m.coop = true; m.startRun(0, 'guest'); });
      pump = setInterval(async () => {
        try {
          const inp = await guest.evaluate(() => __CBT.scene().readInput(0));
          await host.evaluate((i) => { __CBT.net.remoteInput = i; }, inp);
          const snap = await host.evaluate(() => __CBT.scene().buildSnap());
          await guest.evaluate((sn) => { __CBT.scene().lastSnap = sn; }, snap);
        } catch (e) { /* trang đang chuyển màn */ }
      }, 90);
      await host.screenshot({ path: shots + '/v4-lobby-host.png' });
      await guest.screenshot({ path: shots + '/v4-lobby-guest.png' });
    } else {
      await host.evaluate(() => __CBT.menu().doHost());
      await host.waitForTimeout(2500);
      const code = await host.evaluate(() => __CBT.menu().roomCode);
      out.code = code;
      out.hostMsg = await host.evaluate(() => __CBT.menu().netMsg);
      await host.screenshot({ path: shots + '/v4-lobby-host.png' });
      guest = await newPage(base + '?room=' + code + (extra ? '&' + extra : ''));
      await guest.screenshot({ path: shots + '/v4-lobby-guest.png' });
    }
    await host.waitForFunction(() => __CBT.scene().scene.isActive('Game'),
      null, { timeout: 30000 });
    await guest.waitForFunction(() => __CBT.scene().scene.isActive('Game'),
      null, { timeout: 30000 });
    await host.waitForTimeout(1200);
    out.hostState = await host.evaluate(() => __CBT.scene().debugState());
    out.guestState = await guest.evaluate(() => __CBT.scene().debugState());
    await host.screenshot({ path: shots + '/v4-intro-host.png' });
    // bắt đầu chơi (host bấm phím), cả hai cùng chạy + bắn
    await host.keyboard.press('Enter');
    await host.waitForTimeout(600);
    await host.keyboard.down('KeyD'); await host.keyboard.down('KeyJ');
    await guest.keyboard.down('ArrowRight'); await guest.keyboard.down('KeyJ');
    await host.waitForTimeout(2600);
    await host.keyboard.up('KeyD'); await host.keyboard.up('KeyJ');
    await guest.keyboard.up('ArrowRight'); await guest.keyboard.up('KeyJ');
    out.hostAfter = await host.evaluate(() => __CBT.scene().debugState());
    out.guestAfter = await guest.evaluate(() => __CBT.scene().debugState());
    await host.screenshot({ path: shots + '/v4-online-host.png' });
    await guest.screenshot({ path: shots + '/v4-online-guest.png' });
    // nhảy lộn vòng + pause đồng bộ từ khách
    await guest.keyboard.press('KeyK');
    await host.waitForTimeout(350);
    await guest.screenshot({ path: shots + '/v4-somersault.png' });
    if (MODE === 'loop') await host.evaluate(() => __CBT.scene().hostAct({ t: 'act', a: 'pause' }));
    else await guest.keyboard.press('KeyP');
    await host.waitForTimeout(700);
    out.pauseSync = {
      host: await host.evaluate(() => __CBT.scene().debugState().state),
      guest: await guest.evaluate(() => __CBT.scene().debugState().state) };
    if (MODE === 'loop') await host.evaluate(() => __CBT.scene().hostAct({ t: 'act', a: 'pause' }));
    else await guest.keyboard.press('KeyP');
    await host.waitForTimeout(500);
    if (pump) clearInterval(pump);
    // ---- chụp từng màn + boss (trang host, warp)
    for (let i = 0; i < 8; i++) {
      await host.evaluate((st) => { const sc = __CBT.scene();
        sc.run.players.forEach(pr => pr.lives = 9);
        sc.scene.restart({ stage: st }); }, i);
      await host.waitForTimeout(1500);
      await host.evaluate(() => { const s = __CBT.scene(); s.debugWarp(s.topDown ? 480 : 1500, s.topDown ? 2600 : 470); });
      await host.waitForTimeout(900);
      await host.screenshot({ path: shots + '/v4-stage' + (i + 1) + '.png' });
      await host.evaluate(() => __CBT.scene().debugWarpBoss());
      await host.waitForTimeout(1400);
      await host.screenshot({ path: shots + '/v4-boss' + (i + 1) + '.png' });
      out['stage' + (i + 1)] = await host.evaluate(() => __CBT.scene().debugState());
    }
    // TTK boss1 súng S Lv2
    await host.evaluate(() => { const sc = __CBT.scene();
      sc.run.players.forEach(pr => pr.lives = 9);
      sc.scene.restart({ stage: 0 }); });
    await host.waitForTimeout(1500);
    const ttk = await host.evaluate(async () => {
      const s = __CBT.scene(); s.debugWarpBoss(); s.players.forEach(p => p.invulnUntil = s.time.now + 30000);
      s.debugGive('S', 0); s.debugGive('S', 0);
      const t0 = performance.now(); s.debugFire = true;
      while (performance.now() - t0 < 20000) {
        await new Promise(r => setTimeout(r, 200));
        const d = s.debugState();
        if (!d.boss || d.boss.dead) break;
      }
      s.debugFire = false;
      return (performance.now() - t0) / 1000;
    });
    out.boss1TTK_S_Lv2 = Math.round(ttk * 10) / 10;
  } catch (e) {
    out.fatal = String(e && e.message || e);
  }
  out.errors = errors.slice(0, 20);
  const slim = { mode: out.mode, code: out.code, hostMsg: out.hostMsg,
    hostAfter: out.hostAfter && { state: out.hostAfter.state, players: out.hostAfter.players, enemies: out.hostAfter.enemies },
    guestAfter: out.guestAfter && { state: out.guestAfter.state, players: out.guestAfter.players },
    pauseSync: out.pauseSync, boss1TTK_S_Lv2: out.boss1TTK_S_Lv2,
    stages: [1,2,3,4,5,6,7,8].map(i => out['stage'+i] && ({ stage: i,
      bossHp: out['stage'+i].boss && out['stage'+i].boss.hp,
      players: out['stage'+i].players.map(p => p.dead ? 'dead' : p.x + ',' + p.y) })),
    fatal: out.fatal, errors: out.errors };
  console.log(JSON.stringify(slim, null, 1));
  await browser.close(); server.close();
  if (peerServer) process.exit(0);
})();
