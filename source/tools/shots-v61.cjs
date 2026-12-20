const { chromium } = require('/opt/muse/assets/spaces/ts-runtime/dist/node_modules/playwright-core');
const fs = require('fs'); const path = require('path'); const crypto = require('crypto');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const root = path.join(__dirname, '..', '.test-dist');
fs.rmSync(root, { recursive: true, force: true });
fs.cpSync(path.join(__dirname, '..', 'dist'), root, { recursive: true });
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
  if (fs.existsSync(policyPath)) { args.push('--hatch-webgl-allowed-domains-file=' + policyPath);
    args.push('--hatch-webgl-allowed-domains-sha256=' +
      crypto.createHash('sha256').update(fs.readFileSync(policyPath)).digest('hex')); }
  const browser = await chromium.launch({ headless: true,
    executablePath: '/opt/hatch/bin/hatch-chromium-sandbox', chromiumSandbox: true, args });
  const shots = path.join(__dirname, '..', 'shots');
  // laptop menu + guide
  let ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  let page = await ctx.newPage();
  await page.goto('file://' + idx, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => window.__CBT && __CBT.menu().scene.isActive('Menu'), null, { timeout: 60000 });
  await sleep(1200);
  await page.screenshot({ path: path.join(shots, 'v61-laptop-menu.png') });
  await page.evaluate(() => __CBT.menu().goto('help'));
  await sleep(600);
  await page.screenshot({ path: path.join(shots, 'v61-guide.png') });
  await ctx.close();
  // iPhone-size touch gameplay
  ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' });
  page = await ctx.newPage();
  await page.goto('file://' + idx, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => window.__CBT && __CBT.menu().scene.isActive('Menu'), null, { timeout: 60000 });
  await sleep(800);
  await page.evaluate(() => { __CBT.menu().startRun(0, null, true); });
  await page.waitForFunction(() => __CBT.scene().scene.isActive('Game'), null, { timeout: 30000 });
  await sleep(2500);
  await page.evaluate(() => { __CBT.scene().beginPlay(); __CBT.scene().debugWarp(1500); __CBT.scene().debugFire = true; });
  await sleep(2500);
  await page.screenshot({ path: path.join(shots, 'v61-iphone.png') });
  console.log('shots done', await page.evaluate(() => ({ touch: document.body.classList.contains('touch'),
    dpad: getComputedStyle(document.getElementById('dpad')).display })));
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
