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
(async () => {
  const args = ['--disable-sync', '--allow-file-access-from-files', '--disable-web-security',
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
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('file://' + idx);
  await page.waitForFunction(() => window.__CBT && __CBT.menu().scene.isActive('Menu'),
    null, { timeout: 25000 });
  await page.evaluate(() => { const m = __CBT.menu(); m.coop = true; m.startRun(5, null); });
  await page.waitForTimeout(1600);
  await page.evaluate(() => __CBT.scene().debugWarpBoss());
  await page.waitForTimeout(2000);
  const st = await page.evaluate(() => __CBT.scene().debugState());
  await page.screenshot({ path: path.join(__dirname, '..', 'shots', 'v4-boss6.png') });
  // lobby screens
  await page.evaluate(() => { __CBT.scene().scene.start('Menu'); });
  await page.waitForTimeout(900);
  await page.evaluate(() => __CBT.menu().goto('online'));
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(__dirname, '..', 'shots', 'v4-online-menu.png') });
  await page.evaluate(() => { const m = __CBT.menu(); m.roomCode = 'ABC234';
    m.netMsg = 'Phòng đã sẵn sàng. Chờ bạn vào…'; m.goto('host'); });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(__dirname, '..', 'shots', 'v4-lobby-host.png') });
  await page.evaluate(() => { const m = __CBT.menu(); m.joinCode = 'ABC2'; m.goto('join'); });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(__dirname, '..', 'shots', 'v4-lobby-join.png') });
  console.log(JSON.stringify({ boss6: st.boss, players: st.players, errors }, null, 1));
  await browser.close();
})();
