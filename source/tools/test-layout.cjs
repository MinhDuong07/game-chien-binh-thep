const { chromium } = require('/opt/muse/assets/spaces/ts-runtime/dist/node_modules/playwright-core');
const fs = require('fs'); const crypto = require('crypto'); const path = require('path');
const root = path.join(__dirname, '..', 'dist');
const testDist = path.join(__dirname, '..', '.test-dist');
fs.rmSync(testDist, { recursive: true, force: true });
fs.cpSync(root, testDist, { recursive: true });
const idx = path.join(testDist, 'index.html');
let html = fs.readFileSync(idx, 'utf8').replace('type="module" ', '').replace('crossorigin ', '');
const m = html.match(/<script src="[^"]*"><\/script>/);
html = html.replace(m[0], '').replace('</body>', m[0] + '</body>');
fs.writeFileSync(idx, html);

(async () => {
  const args = ['--disable-sync','--disable-http2','--disable-quic','--allow-file-access-from-files',
    '--disable-web-security','--enable-unsafe-swiftshader',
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
  const shots = path.join(__dirname, '..', 'shots');
  const url = 'file://' + path.join(testDist, 'index.html');
  async function newPage(w, h) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h },
      hasTouch: w < 900, isMobile: w < 900 });
    const page = await ctx.newPage();
    page.on('console', mm => { if (mm.type() === 'error') errors.push(mm.text()); });
    page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
    await page.goto(url);
    await page.waitForFunction(() => window.__CBT && __CBT.menu().scene.isActive('Menu'),
      null, { timeout: 20000 });
    await page.waitForTimeout(600);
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
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
  };

  // ---- LOS check mọi màn: không khối đặc chắn làn đạn trước pháo/tỉa/cảm biến ----
  {
    const { ctx, page } = await newPage(1280, 720);
    for (let st = 0; st < 5; st++) {
      await startGame(page, st);
      const res = await page.evaluate(() => {
        const L = __CBT.scene().debugLayout();
        const solids = L.platforms.filter(p => p.type === 'solid');
        const targets = [];
        for (const s of L.spawns) {
          if (s.type === 'turret') targets.push({ kind: 'turret', x: s.x, ty: s.y - 32 });
          if (s.type === 'sniper') targets.push({ kind: 'sniper', x: s.x, ty: s.y - 47 });
        }
        for (const s of L.sensors) targets.push({ kind: 'sensor', x: s.x, ty: s.y + 14 });
        const violations = [];
        for (const t of targets)
          for (const p of solids)
            if (p.x < t.x - 24 && p.x + p.w > t.x - 400 && p.y < t.ty && p.y + p.h > t.ty)
              violations.push({ target: t, blocker: p });
        // khoảng trống mặt đất/cầu trên tuyến chính (nhảy qua được <=150)
        const route = solids.filter(p => p.ground || p.kind === 'bridge')
          .sort((a, b) => a.x - b.x);
        const gaps = [];
        let covered = 0;
        for (const p of route) {
          if (p.x > covered + 150) gaps.push({ from: covered, to: p.x });
          covered = Math.max(covered, p.x + p.w);
        }
        return { targets: targets.length, violations, gaps,
          plats: L.platforms.length, spawns: L.spawns.length, waters: L.waters };
      });
      console.log('LOS stage' + (st + 1), JSON.stringify(res));
    }
    await ctx.close();
  }

  // ---- screenshots màn 1: mở đầu / pháo / cầu / boss + các màn ----
  {
    const { ctx, page } = await newPage(1280, 720);
    await startGame(page, 0);
    await page.evaluate(() => { __CBT.scene().player.invulnUntil = 1e15; });
    await page.screenshot({ path: shots + '/v21-stage1-start.png' });
    await page.evaluate(() => __CBT.scene().debugWarp(950));
    await page.waitForTimeout(900);
    await page.evaluate(() => { __CBT.scene().debugFire = true; });
    await page.waitForTimeout(500);
    await page.screenshot({ path: shots + '/v21-stage1-turret.png' });
    await page.evaluate(() => { __CBT.scene().debugFire = false; __CBT.scene().debugWarp(1350); });
    await page.waitForTimeout(900);
    await page.screenshot({ path: shots + '/v21-stage1-bridge.png' });
    await page.evaluate(() => __CBT.scene().debugWarp(2350, 382));
    await page.waitForTimeout(900);
    await page.screenshot({ path: shots + '/v21-stage1-ledge.png' });
    // qua boss -> màn 2
    await page.evaluate(async () => {
      const s = __CBT.scene(); s.debugWarpBoss();
      await new Promise(r => setTimeout(r, 900));
      s.boss.hp = 1; s.player.weapon = 'S'; s.debugFire = true;
      s.player.x = s.boss.x - 300; s.player.body.reset(s.player.x, 470);
      s.player.invulnUntil = 1e15;
    });
    await page.waitForTimeout(12000);
    console.log('after boss1', JSON.stringify(await page.evaluate(() => __CBT.scene().debugState())));
    await ctx.close();
  }
  for (const st of [1, 2, 3, 4]) {
    const { ctx, page } = await newPage(1280, 720);
    await startGame(page, st);
    await page.evaluate(() => { __CBT.scene().debugWarp(700);
      __CBT.scene().player.invulnUntil = 1e15; });
    await page.waitForTimeout(900);
    await page.screenshot({ path: shots + '/v21-stage' + (st + 1) + '.png' });
    await ctx.close();
  }
  {
    const { ctx, page } = await newPage(844, 390);
    await startGame(page, 0);
    await page.evaluate(() => __CBT.scene().debugWarp(1350));
    await page.waitForTimeout(900);
    await page.screenshot({ path: shots + '/v21-phone-land.png' });
    await ctx.close();
  }
  console.log('CONSOLE ERRORS', errors.length, JSON.stringify(errors.slice(0, 5)));
  await browser.close();
})().catch(e => { console.error('TEST FAIL', e); process.exit(1); });
