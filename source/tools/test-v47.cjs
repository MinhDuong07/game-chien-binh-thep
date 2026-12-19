// v4.7: menu cleanup, AI companion bot, anti-stuck/no-pile all 8 stages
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
  async function newPage(vp, extra = {}, init) {
    const ctx = await browser.newContext({ viewport: vp || { width: 960, height: 540 }, ...extra });
    const page = await ctx.newPage();
    if (init) await page.addInitScript(init);
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(() => window.__CBT && __CBT.menu().scene.isActive('Menu'),
      null, { timeout: 60000 });
    await sleep(500); page._ctx = ctx; return page;
  }

  // ---- menu sạch + nút tải chỉ khi chưa cài ----
  const pg = await newPage({ width: 960, height: 540 });
  R.version = await pg.evaluate(() => __CBT.version);
  R.menu = await pg.evaluate(() => {
    const m = __CBT.menu();
    const labels = m.items().map(i => i.label);
    const texts = m.ui.list.filter(o => o.type === 'Text').map(o => o.text);
    return { labels, texts,
      installDisp: getComputedStyle(document.getElementById('btnInstall')).display,
      installText: document.getElementById('btnInstall').textContent };
  });
  await pg.screenshot({ path: path.join(shots, 'v47-menu-clean.png') });

  // standalone (đã cài): nút tải ẩn hẳn, không chữ ĐÃ CÀI
  const st = await newPage({ width: 960, height: 540 }, {}, () => {
    const orig = window.matchMedia.bind(window);
    window.matchMedia = q => q.includes('standalone')
      ? { matches: true, media: q, addEventListener() {}, removeEventListener() {},
          addListener() {}, removeListener() {}, dispatchEvent: () => false, onchange: null }
      : orig(q);
  });
  R.standalone = await st.evaluate(() => ({
    disp: getComputedStyle(document.getElementById('btnInstall')).display,
    text: document.getElementById('btnInstall').textContent,
    state: __CBT.installState() }));
  await st._ctx.close();

  // ---- bot đồng đội: tự tiến, bắn giết, nhảy, nhặt súng ----
  await pg.evaluate(() => { const m = __CBT.menu(); m.startRun(0); });
  await pg.waitForFunction(() => __CBT.scene().scene.isActive('Game'));
  await sleep(300);
  R.botStart = await pg.evaluate(() => {
    const s = __CBT.scene(); s.beginPlay();
    s.players.forEach(p => { p.barrierUntil = s.time.now + 999999; });
    s.run.players.forEach(pr => pr.lives = 99);
    return s.debugState();
  });
  // người chơi đứng yên 6s: bot phải tự bắn địch tràn tới / di chuyển
  await sleep(6000);
  R.botIdle = await pg.evaluate(() => __CBT.scene().debugState());
  // người chơi chạy phải 14s (nhảy định kỳ): bot bám theo, qua dốc/gờ/cầu
  R.botFollow = await pg.evaluate(async () => {
    const s = __CBT.scene(); const sleep2 = ms => new Promise(r => setTimeout(r, ms));
    const x0 = s.players[0].x, bx0 = s.players[1].x;
    let botJumped = false, botMinY = 9999, maxGap = 0;
    s.debugMove = 1;
    for (let i = 0; i < 56; i++) {
      s.debugJump = i % 7 === 3;
      s.players.forEach(p => { p.barrierUntil = s.time.now + 999999; });
      await sleep2(250);
      const b = s.players[1];
      if (!b.dead && b.body.velocity.y < -200) botJumped = true;
      if (!b.dead) { botMinY = Math.min(botMinY, b.y);
        maxGap = Math.max(maxGap, Math.abs(s.players[0].x - b.x)); }
      if (s.state !== 'play') break;
    }
    s.debugMove = 0; s.debugJump = false;
    const d = s.debugState();
    return { humanDx: Math.round(s.players[0].x - x0),
      botDx: Math.round(s.players[1].x - bx0), botJumped, botMinY: Math.round(botMinY),
      maxGap: Math.round(maxGap), state: d.state, bot: d.bot,
      p2score: d.players[1].score, p2weapon: d.players[1].weapon,
      p2dead: d.players[1].dead, px: d.px };
  });
  await pg.screenshot({ path: path.join(shots, 'v47-bot.png') });
  await pg._ctx.close();

  // ---- cả 8 màn: chạy qua + sóng địch không dồn cục ----
  const pg2 = await newPage({ width: 960, height: 540 });
  R.stages = [];
  for (let stage = 0; stage < (process.env.CBT_ONLY === 'bot' ? 0 : 8); stage++) {
    const res = await pg2.evaluate(async (stg) => {
      const sleep2 = ms => new Promise(r => setTimeout(r, ms));
      const m = __CBT.menu();
      if (!m.scene.isActive('Menu')) {
        __CBT.scene().scene.start('Menu'); await sleep2(600);
      }
      __CBT.menu().startRun(stg);
      await sleep2(700);
      const s = __CBT.scene();
      if (s.state === 'intro') s.beginPlay();
      s.players.forEach(p => { p.barrierUntil = s.time.now + 999999; });
      s.run.players.forEach(pr => pr.lives = 99);
      const td = s.topDown;
      const startX = s.players[0].x, startY = s.players[0].y;
      // sóng địch dồn vào vật cản: sinh 8 runner/shooter một phía
      const layout = s.debugLayout();
      let wave = null;
      if (!td) {
        const ledge = layout.platforms.find(p => p.kind === 'ledge' || p.kind === 'wall');
        const wx = ledge ? ledge.x - 420 : 900;
        s.debugWarp(Math.max(120, wx - 260));
        await sleep2(200);
        const spawned = [];
        for (let i = 0; i < 8; i++)
          spawned.push(s.spawnEnemy(i % 2 ? 'shooter' : 'runner', wx + i * 8, 470));
        const x0 = spawned.map(e => e.x);
        await sleep2(7000);
        const aliveE = spawned.filter(e => e.active);
        let maxCluster = 0;
        for (const e of aliveE) {
          const n = aliveE.filter(o => Math.abs(o.x - e.x) < 34 &&
            Math.abs(o.y - e.y) < 50).length;
          maxCluster = Math.max(maxCluster, n);
        }
        wave = { spawned: 8, alive: aliveE.length, maxCluster,
          moved: aliveE.filter((e, i) => Math.abs(e.x - x0[spawned.indexOf(e)]) > 60).length,
          xs: aliveE.map(e => Math.round(e.x)) };
        spawned.forEach(e => { if (e.active) e.destroyAll(); });
        s.enemies = s.enemies.filter(e => e.active);
      } else {
        const wall = layout.tdObstacles.find(o => o.kind === 'wall');
        const wy = wall ? wall.y + 320 : s.built.len - 900;
        s.debugWarp(480, wy + 260);
        await sleep2(200);
        const spawned = [];
        for (let i = 0; i < 8; i++)
          spawned.push(s.spawnEnemy(i % 2 ? 'shooter' : 'runner', 300 + i * 10, wy));
        await sleep2(7000);
        const aliveE = spawned.filter(e => e.active);
        let maxCluster = 0;
        for (const e of aliveE) {
          const n = aliveE.filter(o => Math.hypot(o.x - e.x, o.y - e.y) < 44).length;
          maxCluster = Math.max(maxCluster, n);
        }
        wave = { spawned: 8, alive: aliveE.length, maxCluster,
          moved: aliveE.length, ys: aliveE.map(e => Math.round(e.y)) };
        spawned.forEach(e => { if (e.active) e.destroyAll(); });
        s.enemies = s.enemies.filter(e => e.active);
      }
      // người chơi + bot chạy tiến theo từng chặng checkpoint khắp màn
      let bestProgress = 0, stuckSamples = 0;
      const segs = td ? [0.92, 0.72, 0.52, 0.32].map(f => Math.round(s.built.len * f))
        : [120, 1100, 2100, 3100, 4100];
      for (const seg of segs) {
        s.debugWarp(td ? 480 : seg, td ? seg : 470);
        await sleep2(200);
        const px0 = s.players[0].x, py0 = s.players[0].y;
        let segBest = 0, lastP = 0, sameCount = 0;
        if (td) s.debugMoveY = -1; else s.debugMove = 1;
        for (let i = 0; i < 22; i++) {
          if (!td) s.debugJump = i % 6 === 2;
          s.players.forEach(p => { p.barrierUntil = s.time.now + 999999; });
          await sleep2(250);
          const prog = td ? py0 - s.players[0].y : s.players[0].x - px0;
          segBest = Math.max(segBest, prog);
          if (Math.abs(prog - lastP) < 4 && s.state === 'play' &&
              !s.players[0].dead) { sameCount++; if (sameCount >= 8) stuckSamples++; }
          else sameCount = 0;
          lastP = prog;
          if (s.state !== 'play') break;
        }
        bestProgress = Math.max(bestProgress, segBest);
        if (s.state !== 'play') break;
      }
      s.debugMove = 0; s.debugMoveY = 0; s.debugJump = false;
      const d = s.debugState();
      return { stage: stg + 1, td, wave, progress: Math.round(bestProgress),
        stuckSamples, state: d.state, bot: d.bot,
        p2score: d.players[1] ? d.players[1].score : -1,
        startX: Math.round(startX), startY: Math.round(startY) };
    }, stage);
    R.stages.push(res);
    console.log('stage', JSON.stringify(res));
  }
  await pg2._ctx.close();

  R.errors = errors;
  console.log(JSON.stringify(R, null, 1));
  const menuOk = R.menu.labels.length === 5 &&
    /ĐỒNG ĐỘI MÁY/.test(R.menu.labels[0]) &&
    !R.menu.labels.some(l => /CHỌN MÀN|TẢI GAME|CÙNG MÁY/.test(l)) &&
    !R.menu.texts.some(t => /8 MÀN|WASD\/phím|D-pad chữ thập \+ A/.test(t)) &&
    R.menu.installDisp !== 'none' && /TẢI GAME/.test(R.menu.installText) &&
    R.standalone.disp === 'none' && !/ĐÃ CÀI/.test(R.standalone.text);
  const botOk = R.botStart.bot === true && R.botStart.players.length === 2 &&
    R.botFollow.humanDx > 1200 && R.botFollow.botDx > 900 &&
    R.botFollow.maxGap < 700 && !R.botFollow.p2dead;
  const stagesOk = process.env.CBT_ONLY === 'bot' || R.stages.every(s2 =>
    s2.wave.maxCluster <= 3 && s2.progress > 700 && s2.bot === true);
  const ok = R.version.startsWith('v4.7') && menuOk && botOk && stagesOk &&
    errors.length === 0;
  console.log(JSON.stringify({ menuOk, botOk, stagesOk }));
  console.log(ok ? 'V47 PASS' : 'V47 FAIL');
  await browser.close();
  process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
