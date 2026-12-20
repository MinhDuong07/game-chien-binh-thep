const { chromium } = require('/opt/muse/assets/spaces/ts-runtime/dist/node_modules/playwright-core');
const fs = require('fs'); const crypto = require('crypto');
const http = require('http'); const path = require('path');

const root = path.join(__dirname, '..', 'dist');
// Chromium sandbox không vào được localhost -> test qua file:// (bỏ type=module)
const testDist = path.join(__dirname, '..', '.test-dist');
fs.rmSync(testDist, { recursive: true, force: true });
fs.cpSync(root, testDist, { recursive: true });
const idx = path.join(testDist, 'index.html');
let html = fs.readFileSync(idx, 'utf8').replace('type="module" ', '').replace('crossorigin ', '');
const m = html.match(/<script src="[^"]*"><\/script>/);
html = html.replace(m[0], '').replace('</body>', m[0] + '</body>');
fs.writeFileSync(idx, html);
const MIME = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css',
  '.png':'image/png', '.jpg':'image/jpeg', '.wav':'audio/wav',
  '.webmanifest':'application/manifest+json', '.txt':'text/plain' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/index.html';
  const file = path.join(root, p);
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end('nf'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
});

(async () => {
  await new Promise(r => server.listen(0, r));
  const port = server.address().port;
  const url = 'file://' + path.join(testDist, 'index.html');
  const policyPath = '/var/lib/hatch-browser/rootfs-base/usr/share/hatch/chromium/webgl-allowed-domains.txt';
  const args = ['--disable-sync','--disable-http2','--disable-quic','--allow-file-access-from-files','--disable-web-security','--enable-unsafe-swiftshader',
    '--hatch-sandbox-read=/home/hatch/workspace/game-chien-binh-thep-phaser'];
  if (fs.existsSync(policyPath)) {
    args.push('--hatch-webgl-allowed-domains-file=' + policyPath);
    args.push('--hatch-webgl-allowed-domains-sha256=' +
      crypto.createHash('sha256').update(fs.readFileSync(policyPath)).digest('hex'));
  }
  const browser = await chromium.launch({ headless: true,
    executablePath: '/opt/hatch/bin/hatch-chromium-sandbox', chromiumSandbox: true, args });
  const errors = [];
  const shots = path.join(__dirname, '..', 'shots');
  fs.mkdirSync(shots, { recursive: true });

  async function newPage(w, h) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h },
      hasTouch: w < 900, isMobile: w < 900 });
    const page = await ctx.newPage();
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
    await page.goto(url);
    await page.waitForFunction(() => window.__CBT && __CBT.menu().scene.isActive('Menu'),
      null, { timeout: 20000 });
    await page.waitForTimeout(700);
    return { ctx, page };
  }
  const startGame = async (page, stage = 0) => {
    await page.evaluate(s => {
      const g = __CBT.game;
      g.registry.set('run', { score: 0, lives: 3, continues: 3, nextExtra: 20000,
        weapon: '', rapid: false });
      g.scene.stop('Menu'); g.scene.start('Game', { stage: s });
    }, stage);
    await page.waitForFunction(() => __CBT.scene().scene.isActive('Game'));
    await page.waitForTimeout(500);
    await page.keyboard.press('Enter'); // qua intro
    await page.waitForTimeout(300);
  };

  // ---- screenshots ----
  {
    const { ctx, page } = await newPage(1280, 720);
    await page.screenshot({ path: shots + '/v2-title.png' });
    await startGame(page, 0);
    await page.evaluate(() => { __CBT.scene().debugMove = 1; __CBT.scene().debugFire = true; });
    await page.waitForTimeout(1600);
    await page.screenshot({ path: shots + '/v2-play.png' });
    console.log('play state', JSON.stringify(await page.evaluate(() => __CBT.scene().debugState())));
    await page.evaluate(() => { const s = __CBT.scene(); s.debugMove = 0; s.debugFire = false;
      s.debugWarpBoss(); });
    await page.waitForTimeout(1400);
    await page.evaluate(() => { __CBT.scene().player.weapon = 'S'; __CBT.scene().debugFire = true; });
    await page.waitForTimeout(700);
    await page.screenshot({ path: shots + '/v2-boss.png' });
    console.log('boss state', JSON.stringify(await page.evaluate(() => __CBT.scene().debugState())));
    await ctx.close();
  }
  {
    const { ctx, page } = await newPage(844, 390);
    await startGame(page, 0);
    await page.evaluate(() => { __CBT.scene().debugMove = 1; });
    await page.waitForTimeout(1200);
    await page.screenshot({ path: shots + '/v2-phone-land.png' });
    await ctx.close();
  }
  {
    const { ctx, page } = await newPage(390, 844);
    await page.screenshot({ path: shots + '/v2-phone-port.png' });
    await ctx.close();
  }
  for (const st of [1, 2, 3, 4]) {
    const { ctx, page } = await newPage(1280, 720);
    await startGame(page, st);
    await page.evaluate(() => { __CBT.scene().debugMove = 1; __CBT.scene().debugFire = true; });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: shots + '/v2-stage' + (st + 1) + '.png' });
    await ctx.close();
  }

  // ---- movement measurement ----
  {
    const { ctx, page } = await newPage(1280, 720);
    await startGame(page, 0);
    const move = await page.evaluate(async () => {
      const s = __CBT.scene();
      s.player.x = 120; s.player.body.reset(120, 470); s.player.invulnUntil = s.time.now + 99999;
      const x0 = s.player.x, t0 = s.time.now;
      s.debugMove = 1;
      await new Promise(r => setTimeout(r, 2000));
      s.debugMove = 0;
      const dx = s.player.x - x0, dt = (s.time.now - t0) / 1000;
      // jump
      s.player.body.reset(s.player.x, 470);
      await new Promise(r => setTimeout(r, 250));
      const y0 = s.player.y; let minY = y0; const jt0 = s.time.now; const jr0 = performance.now();
s.debugJump = true;
      while (performance.now() - jr0 < 9000) {
        minY = Math.min(minY, s.player.y);
        if (s.player.body.blocked.down && s.time.now - jt0 > 300) break;
        await new Promise(r => setTimeout(r, 16));
      }
      s.debugJump = false;
      return { dx: Math.round(dx), dt: +dt.toFixed(2), speed: Math.round(dx / dt),
        screenCross: +(960 / (dx / dt)).toFixed(2),
        jumpHeight: Math.round(y0 - minY),
        airtime: +((s.time.now - jt0) / 1000).toFixed(2) };
    });
    console.log('MOVEMENT', JSON.stringify(move));
    await ctx.close();
  }

  // ---- boss TTK simulation (đứng bắn điểm yếu, bất tử) ----
  for (const weapon of ['', 'M', 'S']) {
    const { ctx, page } = await newPage(1280, 720);
    await startGame(page, 0);
    const ttk = await page.evaluate(async (w) => {
      const s = __CBT.scene();
      const iv = setInterval(() => { s.player.invulnUntil = s.time.now + 99999; }, 30);
      s.debugWarpBoss();
      await new Promise(r => setTimeout(r, 900));
      s.player.weapon = w;
      s.player.x = s.boss.x - 330; s.player.y = 470; s.player.face = 1;
      s.player.body.reset(s.player.x, 470);
      const t0 = s.time.now; const r0 = performance.now();
      s.debugFire = true;
      while (performance.now() - r0 < 90000) {
        s.player.invulnUntil = s.time.now + 99999;
        if (s.boss.dead) break;
        await new Promise(r => setTimeout(r, 50));
      }
      s.debugFire = false; clearInterval(iv);
      return { weapon: w || 'default', ttk: +((s.time.now - t0) / 1000).toFixed(2),
        bossDead: s.boss.dead };
    }, weapon);
    console.log('TTK boss1', JSON.stringify(ttk));
    await ctx.close();
  }
  // TTK boss 5 súng S
  {
    const { ctx, page } = await newPage(1280, 720);
    await startGame(page, 4);
    const ttk = await page.evaluate(async () => {
      const s = __CBT.scene();
      const iv = setInterval(() => { s.player.invulnUntil = s.time.now + 99999; }, 30);
      s.debugWarpBoss();
      await new Promise(r => setTimeout(r, 900));
      s.player.weapon = 'S';
      s.player.x = s.boss.x - 330; s.player.y = 470; s.player.face = 1;
      s.player.body.reset(s.player.x, 470);
      const t0 = s.time.now; const r0 = performance.now(); s.debugFire = true;
      while (performance.now() - r0 < 90000) {
        s.player.invulnUntil = s.time.now + 99999;
        if (s.boss.dead) break;
        await new Promise(r => setTimeout(r, 50));
      }
      s.debugFire = false; clearInterval(iv);
      return { ttk: +((s.time.now - t0) / 1000).toFixed(2), bossDead: s.boss.dead };
    });
    console.log('TTK boss5 S', JSON.stringify(ttk));
    // giết boss 5 -> victory
    await page.waitForTimeout(12000);
    console.log('after boss5', JSON.stringify(await page.evaluate(() => __CBT.scene().debugState())));
    await ctx.close();
  }
  // ---- boss1 kill -> stage2, death/respawn, prone ----
  {
    const { ctx, page } = await newPage(1280, 720);
    await startGame(page, 0);
    await page.evaluate(async () => {
      const s = __CBT.scene(); s.debugWarpBoss();
      await new Promise(r => setTimeout(r, 900));
      s.boss.hp = 1; s.player.weapon = 'S'; s.debugFire = true;
      s.player.x = s.boss.x - 300; s.player.body.reset(s.player.x, 470);
    });
    await page.waitForTimeout(14000);
    console.log('after boss1', JSON.stringify(await page.evaluate(() => __CBT.scene().debugState())));
    await page.keyboard.press('Enter');
    await page.waitForTimeout(400);
    const death = await page.evaluate(async () => {
      const s = __CBT.scene();
      const lives0 = s.debugState().lives;
      s.player.invulnUntil = 0; s.player.barrierUntil = 0;
      s.hurtPlayer ? s.hurtPlayer(s.player.x + 50) : null;
      await new Promise(r => setTimeout(r, 9000));
      return { lives0, after: s.debugState() };
    });
    console.log('DEATH', JSON.stringify(death));
    await ctx.close();
  }

  console.log('CONSOLE ERRORS:', errors.length ? errors : 'none');
  await browser.close(); server.close();
})().catch(e => { console.error('TEST FAIL', e); process.exit(1); });
