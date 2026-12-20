const { chromium } = require('/opt/muse/assets/spaces/ts-runtime/dist/node_modules/playwright-core');
const fs = require('fs'); const crypto = require('crypto'); const path = require('path');
// bản test file://
const testDist = path.join(__dirname, '..', '.test-dist');
fs.rmSync(testDist, { recursive: true, force: true });
fs.cpSync(path.join(__dirname, '..', 'dist'), testDist, { recursive: true });
const idx = path.join(testDist, 'index.html');
let html = fs.readFileSync(idx, 'utf8').replace('type="module" ', '').replace('crossorigin ', '');
const m = html.match(/<script src="[^"]*"><\/script>/);
html = html.replace(m[0], '').replace('</body>', m[0] + '</body>');
fs.writeFileSync(idx, html);
(async () => {
  const policyPath = '/var/lib/hatch-browser/rootfs-base/usr/share/hatch/chromium/webgl-allowed-domains.txt';
  const args = ['--allow-file-access-from-files','--disable-web-security',
    '--enable-unsafe-swiftshader',
    '--hatch-sandbox-read=/home/hatch/workspace/game-chien-binh-thep-phaser'];
  if (fs.existsSync(policyPath)) {
    args.push('--hatch-webgl-allowed-domains-file=' + policyPath);
    args.push('--hatch-webgl-allowed-domains-sha256=' +
      crypto.createHash('sha256').update(fs.readFileSync(policyPath)).digest('hex'));
  }
  const browser = await chromium.launch({ headless: true,
    executablePath: '/opt/hatch/bin/hatch-chromium-sandbox', chromiumSandbox: true, args });
  const errors = [];
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('console', mm => { if (mm.type() === 'error') errors.push(mm.text()); });
  page.on('pageerror', e => errors.push('PAGEERROR ' + e.message));
  await page.goto('file://' + idx);
  await page.waitForFunction(() => window.__CBT && __CBT.menu().scene.isActive('Menu'),
    null, { timeout: 20000 });
  async function startStage(stage) {
    await page.evaluate(s => {
      const g = __CBT.game;
      g.registry.set('run', { score: 0, lives: 3, continues: 3, nextExtra: 20000,
        weapon: '', rapid: false });
      g.scene.stop('Menu'); g.scene.stop('Game'); g.scene.start('Game', { stage: s });
    }, stage);
    await page.waitForTimeout(900);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
  }
  async function ttk(weapon) {
    return page.evaluate(async (w) => {
      const s = __CBT.scene();
      const iv = setInterval(() => { s.player.invulnUntil = s.time.now + 99999; }, 30);
      if (!s.boss) { s.debugWarpBoss(); await new Promise(r => setTimeout(r, 900)); }
      s.boss.hp = s.boss.max; s.boss.dead = false;
      s.player.weapon = w; s.player.face = 1;
      s.player.x = s.boss.x - 330; s.player.y = 470;
      s.player.body.reset(s.player.x, 470);
      const t0 = s.time.now, r0 = performance.now();
      s.debugFire = true;
      while (performance.now() - r0 < 60000) {
        if (s.boss.dead) break;
        await new Promise(r => setTimeout(r, 40));
      }
      s.debugFire = false; clearInterval(iv);
      return { weapon: w || 'default', ttkGameSec: +((s.time.now - t0) / 1000).toFixed(2),
        bossDead: s.boss.dead, hpLeft: s.boss.hp };
    }, weapon);
  }
  for (const w of ['', 'M', 'S', 'L', 'F']) {
    await startStage(0);
    console.log('TTK boss1', JSON.stringify(await ttk(w)));
  }
  await startStage(4);
  console.log('TTK boss5 S', JSON.stringify(await ttk('S')));
  await startStage(4);
  console.log('TTK boss5 default', JSON.stringify(await ttk('')));
  await page.waitForTimeout(4000);
  console.log('after boss5', JSON.stringify(await page.evaluate(() => __CBT.scene().debugState())));
  await page.screenshot({ path: path.join(__dirname, '..', 'shots', 'v2-victory.png') });
  console.log('CONSOLE ERRORS:', errors.length ? errors : 'none');
  await browser.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
