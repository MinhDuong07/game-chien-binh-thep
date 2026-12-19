// v5.1: màn 2/6 top-down — hồi sinh checkpoint/cửa sân boss (không sát xe tăng),
// nút B hiện 💣×số bom, bom hyper boss -14 (không một phát chết từ đầy máu)
const { chromium } = require('/opt/muse/assets/spaces/ts-runtime/dist/node_modules/playwright-core');
const fs = require('fs'); const crypto = require('crypto'); const path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));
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
  const seed = { unlocked: 2, high: 65150, difficulty: 1, v3: true,
    settings: { sound: true, music: false, touchSize: 2, quality: 0, showFps: false } };
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 },
    hasTouch: true, isMobile: true });
  await ctx.addInitScript(s => localStorage.setItem('chienBinhThep.v1', JSON.stringify(s)), seed);
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => window.__CBT && __CBT.menu().scene.isActive('Menu'),
    null, { timeout: 60000 });
  await sleep(500);
  R.version = await page.evaluate(() => __CBT.version);
  const state = () => page.evaluate(() => { const s = __CBT.scene(); return {
    stage: s.stage, topDown: s.topDown, px: Math.round(s.player.x), py: Math.round(s.player.y),
    safeX: Math.round(s.player.safeX), safeY: Math.round(s.player.safeY),
    dead: s.player.dead, lives: s.run.players[0].lives, hyper: s.run.hyper,
    bossSpawned: s.bossSpawned,
    boss: s.boss ? { x: Math.round(s.boss.x), y: Math.round(s.boss.y),
      hp: s.boss.hp, max: s.boss.max, dead: s.boss.dead } : null,
    bossDist: s.boss ? Math.round(Math.hypot(s.player.x - s.boss.x, s.player.y - s.boss.y)) : null,
    camY: Math.round(s.cameras.main.scrollY),
    invulnLeft: Math.max(0, Math.round(s.player.invulnUntil - s.time.now)),
    btnJump: document.getElementById('btnJump').textContent,
    btnTitle: document.getElementById('btnJump').title }; });
  const kill = () => page.evaluate(() => { const s = __CBT.scene();
    s.player.invulnUntil = 0; s.player.barrierUntil = 0;
    s.hurtPlayer(s.player, s.player.x + 40); return s.player.dead; });

  // vào màn 2 bằng TIẾP TỤC
  await page.keyboard.press('ArrowDown'); await sleep(200);
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => __CBT.scene().scene.isActive('Game'), null, { timeout: 15000 });
  await sleep(700);
  await page.evaluate(() => __CBT.scene().beginPlay());
  await sleep(300);
  R.stage2Start = await state();

  // tiến tới y=2400 vùng trống -> checkpoint ghi; đi tiếp y=2100 rồi chết
  await page.evaluate(() => { const s = __CBT.scene();
    s.enemies.forEach(e => e.destroyAll()); s.enemies = [];
    s.player.setPosition(480, 2400); s.player.setVelocity(0, 0); });
  await sleep(600);
  R.checkpoint = await state();
  await page.evaluate(() => { const s = __CBT.scene();
    s.enemies.forEach(e => e.destroyAll()); s.enemies = [];
    s.player.setPosition(480, 2100); s.player.setVelocity(0, 0); });
  await sleep(200);
  R.diedPreBoss = await kill();
  await sleep(2600);
  R.respawnPreBoss = await state();

  // vào sân boss xe tăng, bom hyper: 48 -> 34, nhãn nút cập nhật
  await page.evaluate(() => { const s = __CBT.scene();
    s.player.invulnUntil = s.time.now + 60000;
    s.player.setPosition(480, 800); s.player.setVelocity(0, 0); });
  await sleep(1200);
  R.bossArena = await state();
  await page.evaluate(() => { const s = __CBT.scene(); s.fireHyper(s.player); });
  await sleep(400);
  R.afterBomb = await state();
  await page.evaluate(() => { const s = __CBT.scene();
    s.run.hyper = 2; s.refreshJumpBtn(); });
  R.bombLabel2 = await state();
  await page.screenshot({ path: path.join(shots, 'v51-stage2-bomb.png') });

  // chết trong sân boss -> hồi sinh cửa vào y=540, xa boss, camera 0
  R.diedArena = await kill();
  await sleep(2600);
  R.respawnArena = await state();
  await sleep(1500);
  R.respawnArenaAlive = await state();
  await page.screenshot({ path: path.join(shots, 'v51-stage2-respawn.png') });

  // màn 6 top-down cùng cơ chế
  await page.evaluate(() => __CBT.menu().startRun(5));
  await page.waitForFunction(() => __CBT.scene().stage === 5 &&
    __CBT.scene().scene.isActive('Game'), null, { timeout: 15000 });
  await sleep(700);
  await page.evaluate(() => { const s = __CBT.scene(); s.beginPlay();
    s.player.invulnUntil = s.time.now + 60000;
    s.player.setPosition(480, 800); s.player.setVelocity(0, 0); });
  await sleep(1200);
  R.stage6Boss = await state();
  await page.evaluate(() => { const s = __CBT.scene(); s.fireHyper(s.player); });
  await sleep(400);
  R.stage6AfterBomb = await state();
  R.stage6Died = await kill();
  await sleep(2600);
  R.stage6Respawn = await state();

  // màn ngang nút B trở lại chữ B
  await page.evaluate(() => __CBT.menu().startRun(0));
  await page.waitForFunction(() => __CBT.scene().stage === 0 &&
    __CBT.scene().scene.isActive('Game'), null, { timeout: 15000 });
  await sleep(700);
  R.sideBtn = await state();

  R.errors = errors;
  const ok = R.version.includes('v5.1')
    && R.stage2Start.stage === 1 && R.stage2Start.topDown
    && R.stage2Start.btnJump.includes('BOM') && R.stage2Start.btnJump.includes('×1')
    && R.checkpoint.safeY === 2400
    && R.diedPreBoss === true
    && Math.abs(R.respawnPreBoss.py - 2400) <= 70 && !R.respawnPreBoss.bossSpawned
    && R.respawnPreBoss.invulnLeft > 0
    && R.bossArena.bossSpawned && R.bossArena.boss.hp === 48 && R.bossArena.boss.max === 48
    && R.afterBomb.boss.hp === 34 && !R.afterBomb.boss.dead
    && R.afterBomb.hyper === 0 && R.afterBomb.btnJump.includes('×0')
    && R.bombLabel2.btnJump.includes('BOM') && R.bombLabel2.btnJump.includes('×2')
    && R.diedArena === true
    && R.respawnArena.py >= 500 && R.respawnArena.py <= 560
    && R.respawnArena.bossDist >= 230 && R.respawnArena.camY === 0
    && R.respawnArenaAlive.dead === false
    && R.stage6Boss.stage === 5 && R.stage6Boss.boss.hp === 80
    && R.stage6AfterBomb.boss.hp === 66 && !R.stage6AfterBomb.boss.dead
    && R.stage6Respawn.py >= 500 && R.stage6Respawn.py <= 560
    && R.stage6Respawn.bossDist >= 230 && R.stage6Respawn.camY === 0
    && R.sideBtn.btnJump === 'B'
    && errors.length === 0;
  console.log(JSON.stringify(R, null, 1));
  console.log(ok ? 'PASS v5.1' : 'FAIL v5.1');
  await browser.close();
  process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); console.log(JSON.stringify(R, null, 1)); process.exit(1); });
