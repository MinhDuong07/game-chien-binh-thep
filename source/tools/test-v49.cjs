// v4.9: khôi phục CHƠI MỚI + TIẾP TỤC MÀN X trong menu chính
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
  async function newPage(vp, saveObj) {
    const ctx = await browser.newContext({ viewport: vp, hasTouch: true, isMobile: true });
    if (saveObj) await ctx.addInitScript(s =>
      localStorage.setItem('chienBinhThep.v1', JSON.stringify(s)), saveObj);
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(() => window.__CBT && __CBT.menu().scene.isActive('Menu'),
      null, { timeout: 60000 });
    await sleep(500); page._ctx = ctx; return page;
  }
  const labels = pg => pg.evaluate(() => __CBT.menu().items().map(i => i.label));
  const saved = pg => pg.evaluate(() =>
    JSON.parse(localStorage.getItem('chienBinhThep.v1') || 'null'));

  // 1) Chưa có tiến trình: 5 dòng, CHƠI MỚI đầu, không TIẾP TỤC
  const p1 = await newPage({ width: 844, height: 390 });
  R.version = await p1.evaluate(() => __CBT.version);
  R.menuFresh = await labels(p1);
  // chạm thật vào dòng CHƠI MỚI (giữa màn hình, dòng đầu y=216/540)
  const box = await p1.evaluate(() => {
    const c = document.querySelector('canvas').getBoundingClientRect();
    return { x: c.left + c.width / 2, y: c.top + c.height * 216 / 540 }; });
  await p1.touchscreen.tap(box.x, box.y);
  await p1.waitForFunction(() => __CBT.scene().scene.isActive('Game'), null, { timeout: 15000 });
  await sleep(600);
  R.newGame = await p1.evaluate(() => { const s = __CBT.scene(); return {
    stage: s.stage, bot: s.run.bot, coop: s.run.coop, continues: s.run.continues,
    scores: s.run.players.map(p => p.score), lives: s.run.players.map(p => p.lives) }; });
  await p1._ctx.close();

  // 2) Có tiến trình màn 4 + điểm cao: 6 dòng, TIẾP TỤC MÀN 4, vừa khung điện thoại ngang
  const seed = { unlocked: 4, high: 65150, difficulty: 1, v3: true,
    settings: { sound: true, music: false, touchSize: 2, quality: 0, showFps: false } };
  const p2 = await newPage({ width: 844, height: 390 }, seed);
  R.menuContinue = await labels(p2);
  await p2.screenshot({ path: path.join(shots, 'v49-menu.png') });
  // điều hướng phím: xuống tới TIẾP TỤC rồi Enter (tránh mã bí mật: chỉ ArrowDown/Enter)
  await p2.keyboard.press('ArrowDown'); await sleep(200);
  R.selAfterDown = await p2.evaluate(() => __CBT.menu().sel);
  await p2.keyboard.press('Enter');
  await p2.waitForFunction(() => __CBT.scene().scene.isActive('Game'), null, { timeout: 15000 });
  await sleep(600);
  R.continueGame = await p2.evaluate(() => { const s = __CBT.scene(); return {
    stage: s.stage, bot: s.run.bot, continues: s.run.continues,
    scores: s.run.players.map(p => p.score) }; });
  R.saveAfterContinue = await saved(p2);   // tiến trình vẫn nguyên khi tiếp tục
  await p2._ctx.close();

  // 3) CHƠI MỚI khi đang có tiến trình: về màn 1, tiến trình reset, điểm cao giữ
  const p3 = await newPage({ width: 844, height: 390 }, seed);
  await p3.evaluate(() => { const m = __CBT.menu(); m.sel = 0; m.activate(); });
  await p3.waitForFunction(() => __CBT.scene().scene.isActive('Game'), null, { timeout: 15000 });
  await sleep(600);
  R.newOverProgress = await p3.evaluate(() => ({ stage: __CBT.scene().stage }));
  R.saveAfterNew = await saved(p3);
  await p3._ctx.close();

  R.errors = errors;
  const ok = R.version.includes('v4.9')
    && R.menuFresh.length === 5 && /CHƠI MỚI/.test(R.menuFresh[0])
    && !R.menuFresh.some(l => /TIẾP TỤC MÀN/.test(l))
    && R.newGame.stage === 0 && R.newGame.bot === true && R.newGame.continues === 3
    && R.newGame.scores.every(v => v === 0)
    && R.menuContinue.length === 6 && /CHƠI MỚI/.test(R.menuContinue[0])
    && /TIẾP TỤC MÀN 4/.test(R.menuContinue[1])
    && /ONLINE/.test(R.menuContinue[2]) && /ĐỘ KHÓ/.test(R.menuContinue[3])
    && R.selAfterDown === 1 && R.continueGame.stage === 3 && R.continueGame.bot === true
    && R.saveAfterContinue.unlocked === 4 && R.saveAfterContinue.high === 65150
    && R.newOverProgress.stage === 0
    && R.saveAfterNew.unlocked === 1 && R.saveAfterNew.high === 65150
    && errors.length === 0;
  console.log(JSON.stringify(R, null, 1));
  console.log(ok ? 'PASS v4.9' : 'FAIL v4.9');
  await browser.close();
  process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
