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
const shots = path.join(__dirname, '..', 'shots');
fs.mkdirSync(shots, { recursive: true });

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
  const startGame = async (page, stage = 0, coop = false) => {
    await page.evaluate(({ s, coop }) => {
      const g = __CBT.game;
      const mk = () => ({ score: 0, lives: 3, nextExtra: 20000, weapon: '', weaponLv: 1, rapid: false });
      g.registry.set('run', { continues: 3, hyper: 2, coop,
        players: coop ? [mk(), mk()] : [mk()] });
      g.scene.stop('Menu'); g.scene.stop('Game'); g.scene.start('Game', { stage: s });
    }, { s: stage, coop });
    await page.waitForFunction(() => __CBT.scene().scene.isActive('Game'));
    await page.waitForTimeout(500);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    await page.evaluate(() => { for (const p of __CBT.scene().players) p.invulnUntil = 1e15; });
  };
  const state = page => page.evaluate(() => __CBT.scene().debugState());

  // menu screenshot (1P/2P choice)
  {
    const { ctx, page } = await newPage(1280, 720);
    await page.screenshot({ path: shots + '/v3-menu.png' });
    console.log('VERSION', await page.evaluate(() => __CBT.version));
    await ctx.close();
  }

  // LOS side stages + layout summary all 8
  {
    const { ctx, page } = await newPage(1280, 720);
    for (let st = 0; st < 8; st++) {
      await startGame(page, st);
      const res = await page.evaluate(() => {
        const L = __CBT.scene().debugLayout();
        if (L.mode === 'top') {
          // khe đi: mỗi hàng chướng ngại không bịt kín 960px
          const rows = {};
          for (const o of L.tdObstacles) (rows[o.y] = rows[o.y] || []).push(o);
          let sealed = 0;
          for (const y in rows) {
            const covered = rows[y].reduce((a, o) => a + o.w, 0);
            if (covered > 960 - 180) sealed++;
          }
          return { mode: 'top', obstacles: L.tdObstacles.length,
            spawns: L.tdSpawns.length, sealed };
        }
        const solids = L.platforms.filter(p => p.type === 'solid' && p.kind !== 'crate');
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
        return { mode: 'side', targets: targets.length, violations: violations.length,
          slopes: L.slopes.length, traps: L.traps.length, spawns: L.spawns.length };
      });
      console.log('LAYOUT stage' + (st + 1), JSON.stringify(res));
    }
    await ctx.close();
  }

  // weapon stacking S Lv1->Lv2 projectile count + jump heights
  {
    const { ctx, page } = await newPage(1280, 720);
    await startGame(page, 2);
    const stack = await page.evaluate(async () => {
      const s = __CBT.scene();
      s.debugGive('S');
      const lv1 = s.player.weaponLv;
      s.debugFire = true;
      await new Promise(r => setTimeout(r, 120));
      const b1 = s.debugState().bullets;
      s.debugFire = false;
      await new Promise(r => setTimeout(r, 1300));
      s.debugGive('S');
      const lv2 = s.player.weaponLv;
      s.player.shootAt = 0; s.debugFire = true;
      await new Promise(r => setTimeout(r, 120));
      const b2 = s.debugState().bullets;
      s.debugFire = false;
      return { lv1, b1, lv2, b2 };
    });
    console.log('STACK', JSON.stringify(stack));
    const jumps = {};
    for (const [name, keys] of [['normal', ['KeyK']], ['high', ['KeyW', 'KeyK']],
                                ['low', ['KeyS', 'KeyD', 'KeyK']]]) {
      await page.evaluate(() => { const s = __CBT.scene();
        s.debugWarp(300); s.player.setVelocity(0, 0); });
      await page.waitForTimeout(700);
      for (const k of keys) await page.keyboard.down(k);
      await page.waitForTimeout(120);
      jumps[name] = (await state(page)).lastJumpVel;
      for (const k of keys) await page.keyboard.up(k);
      await page.waitForTimeout(900);
    }
    console.log('JUMPS', JSON.stringify(jumps));
    await page.screenshot({ path: shots + '/v3-stage3-jungle.png' });
    await ctx.close();
  }

  // stage1 side + boss TTK with S Lv2, kill -> stage2 topdown
  {
    const { ctx, page } = await newPage(1280, 720);
    await startGame(page, 0);
    await page.evaluate(() => __CBT.scene().debugWarp(900));
    await page.waitForTimeout(800);
    await page.screenshot({ path: shots + '/v3-stage1-side.png' });
    const ttk = await page.evaluate(async () => {
      const s = __CBT.scene();
      s.debugWarpBoss();
      await new Promise(r => setTimeout(r, 900));
      s.debugGive('S'); s.debugGive('S');
      s.player.x = s.boss.x - 340; s.player.y = 470;
      s.player.body.reset(s.player.x, 470);
      s.player.invulnUntil = 1e15;
      const t0 = performance.now();
      s.debugFire = true;
      while (s.boss && !s.boss.dead && performance.now() - t0 < 20000)
        await new Promise(r => setTimeout(r, 100));
      s.debugFire = false;
      return { sec: Math.round((performance.now() - t0) / 100) / 10,
        bossDead: !!(s.boss && s.boss.dead) };
    });
    console.log('TTK boss1 S Lv2', JSON.stringify(ttk));
    await page.waitForTimeout(6000);
    console.log('AFTER BOSS1', JSON.stringify(await state(page)));
    await page.screenshot({ path: shots + '/v3-stage2-topdown.png' });
    await ctx.close();
  }

  // top-down: move 8-dir, shoot, hyper clears
  {
    const { ctx, page } = await newPage(1280, 720);
    await startGame(page, 1);
    const before = await state(page);
    await page.keyboard.down('KeyW'); await page.keyboard.down('KeyD');
    await page.waitForTimeout(900);
    await page.keyboard.up('KeyW'); await page.keyboard.up('KeyD');
    const after = await state(page);
    console.log('TD MOVE', JSON.stringify({ before: [before.px, before.py],
      after: [after.px, after.py], topDown: after.topDown }));
    await page.evaluate(() => { __CBT.scene().debugWarp(480, 2100); });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: shots + '/v3-stage2-td-action.png' });
    const hyper = await page.evaluate(async () => {
      const s = __CBT.scene();
      const onScreen = () => s.enemies.filter(e => e.active &&
        e.y > s.cameras.main.scrollY - 60 &&
        e.y < s.cameras.main.scrollY + 600).length;
      const e0 = onScreen(), h0 = s.debugState().hyper;
      s.debugHyper(0);
      const e1 = onScreen();
      await new Promise(r => setTimeout(r, 300));
      const st = s.debugState();
      return { e0, e1, h0, h1: st.hyper };
    });
    console.log('HYPER', JSON.stringify(hyper));
    await ctx.close();
  }

  // stage6 topdown screenshot + final boss -> victory
  {
    const { ctx, page } = await newPage(1280, 720);
    await startGame(page, 5);
    await page.evaluate(() => __CBT.scene().debugWarp(480, 2400));
    await page.waitForTimeout(1200);
    await page.screenshot({ path: shots + '/v3-stage6-topdown.png' });
    await startGame(page, 7);
    await page.evaluate(async () => {
      const s = __CBT.scene(); s.debugWarpBoss();
      await new Promise(r => setTimeout(r, 900));
      s.boss.hp = 1; s.debugGive('S'); s.debugGive('S'); s.debugFire = true;
      s.player.x = s.boss.x - 300; s.player.body.reset(s.player.x, 470);
      s.player.invulnUntil = 1e15;
    });
    await page.waitForTimeout(7000);
    console.log('FINAL', JSON.stringify(await state(page)));
    await page.screenshot({ path: shots + '/v3-victory.png' });
    await ctx.close();
  }

  // co-op 2P side + topdown
  {
    const { ctx, page } = await newPage(1280, 720);
    await startGame(page, 2, true);
    const c0 = await state(page);
    await page.keyboard.down('KeyD'); await page.keyboard.down('ArrowRight');
    await page.keyboard.down('KeyJ'); await page.keyboard.down('Comma');
    await page.waitForTimeout(1100);
    for (const k of ['KeyD', 'ArrowRight', 'KeyJ', 'Comma']) await page.keyboard.up(k);
    const c1 = await state(page);
    console.log('COOP SIDE', JSON.stringify({ coop: c1.coop,
      p1: [c0.players[0].x, c1.players[0].x], p2: [c0.players[1].x, c1.players[1].x],
      bullets: c1.bullets }));
    await page.screenshot({ path: shots + '/v3-coop-side.png' });
    await startGame(page, 1, true);
    await page.keyboard.down('KeyW'); await page.keyboard.down('ArrowUp');
    await page.waitForTimeout(900);
    await page.keyboard.up('KeyW'); await page.keyboard.up('ArrowUp');
    const c2 = await state(page);
    console.log('COOP TD', JSON.stringify({ topDown: c2.topDown,
      p1y: c2.players[0].y, p2y: c2.players[1].y }));
    await page.screenshot({ path: shots + '/v3-coop-topdown.png' });
    await ctx.close();
  }


  // ---- spec bổ sung: mã bí mật, intro, prone, i-frames, camera lock,
  //      F charge, B 20s, mượn mạng, lõi boss, continue ----
  {
    const { ctx, page } = await newPage(1280, 720);
    for (const k of ['ArrowUp','ArrowUp','ArrowDown','ArrowDown','ArrowLeft',
                     'ArrowRight','ArrowLeft','ArrowRight','KeyJ','KeyK'])
      await page.keyboard.press(k);
    await page.waitForTimeout(400);
    await page.screenshot({ path: shots + '/v3-secret.png' });
    const secret = await page.evaluate(() => __CBT.menu().secret10);
    await page.keyboard.press('Enter');   // CHƠI MỚI với 10 mạng
    await page.waitForTimeout(900);
    await page.screenshot({ path: shots + '/v3-intro.png' });
    const intro = await state(page);
    console.log('SECRET+INTRO', JSON.stringify({ secret,
      state: intro.state, lives: intro.lives }));
    await page.keyboard.press('Enter');
    await page.waitForTimeout(400);
    // prone hitbox + camera lock + barrier + F charge
    const misc = await page.evaluate(async () => {
      const s = __CBT.scene();
      s.player.invulnUntil = 0;
      return {};
    });
    await page.keyboard.down('KeyS');
    await page.waitForTimeout(500);
    const prone = await state(page);
    await page.keyboard.up('KeyS');
    // camera lock: chạy phải xa rồi chạy trái, camera không lùi
    await page.evaluate(() => { __CBT.scene().player.invulnUntil = 1e15; });
    await page.keyboard.down('KeyD'); await page.waitForTimeout(2600);
    await page.keyboard.up('KeyD');
    const cam1 = (await state(page)).camX;
    await page.keyboard.down('KeyA'); await page.waitForTimeout(1600);
    await page.keyboard.up('KeyA');
    const camState = await state(page);
    // B barrier 20s + F charge
    const bf = await page.evaluate(async () => {
      const s = __CBT.scene();
      s.debugGive('B');
      const barrierLeft = s.debugState().barrierLeft;
      s.debugGive('F');
      return { barrierLeft };
    });
    await page.keyboard.down('KeyJ');
    await page.waitForTimeout(1400);
    await page.keyboard.up('KeyJ');
    await page.waitForTimeout(80);
    const fstate = await page.evaluate(() => {
      const s = __CBT.scene();
      let giant = 0;
      s.bullets.children.each(c => {
        if (c.active && c.getData('dmg') === 14) giant++;
        return true;
      });
      return { giant };
    });
    console.log('PRONE/CAM/B/F', JSON.stringify({
      proneH: prone.proneH, standH: prone.standH, cam1,
      cam2: camState.camX, px: camState.px,
      barrierLeft: bf.barrierLeft, giant: fstate.giant }));
    await ctx.close();
  }
  {
    // mượn mạng co-op + lõi boss đóng/mở + continue limit
    const { ctx, page } = await newPage(1280, 720);
    await startGame(page, 2, true);
    const borrow = await page.evaluate(async () => {
      const s = __CBT.scene();
      const run = s.registry.get('run');
      run.players[1].lives = 0;
      s.players[1].invulnUntil = 0; s.players[1].barrierUntil = 0;
      s.players[0].invulnUntil = 1e15;
      const p2livesBefore = run.players[0].lives;
      // giết 2P bằng đạn địch giả lập qua hurtPlayer nội bộ: dùng debugState vòng ngoài
      return { p2livesBefore };
    });
    // giết 2P: tắt bất tử rồi cho đứng vào địch/đạn — dùng phím: đặt 2P cạnh runner
    await page.evaluate(() => {
      const s = __CBT.scene();
      s.players[1].invulnUntil = 0;
      s.spawnEnemy('runner', s.players[1].x + 10, 470);
    });
    await page.waitForTimeout(2600);
    const deadState = await state(page);
    await page.keyboard.down('Comma'); await page.keyboard.down('Period');
    await page.waitForTimeout(600);
    await page.keyboard.up('Comma'); await page.keyboard.up('Period');
    await page.waitForTimeout(2200);
    const afterBorrow = await state(page);
    console.log('BORROW', JSON.stringify({
      p2dead: deadState.players[1].dead,
      p1lives: afterBorrow.players[0].lives,
      p2deadAfter: afterBorrow.players[1].dead,
      p2lives: afterBorrow.players[1].lives }));
    // boss core open/closed damage
    await startGame(page, 0);
    const core = await page.evaluate(async () => {
      const s = __CBT.scene();
      s.debugWarpBoss();
      await new Promise(r => setTimeout(r, 900));
      s.player.invulnUntil = 1e15;
      s.debugGive('S'); s.debugGive('S');
      s.player.x = s.boss.x - 340; s.player.body.reset(s.player.x, 470);
      const hp0 = s.boss.hp;
      s.debugFire = true;
      await new Promise(r => setTimeout(r, 2500));
      s.debugFire = false;
      return { hp0, hp1: s.boss.hp, shield: s.debugState().bossShield };
    });
    console.log('BOSS CORE', JSON.stringify(core));
    await ctx.close();
  }

  // phone landscape topdown
  {
    const { ctx, page } = await newPage(844, 390);
    await startGame(page, 1);
    await page.waitForTimeout(800);
    await page.screenshot({ path: shots + '/v3-phone-land.png' });
    const label = await page.evaluate(() => document.getElementById('btnJump').textContent);
    console.log('PHONE jumpBtn label', label);
    await ctx.close();
  }

  console.log('CONSOLE ERRORS', errors.length, JSON.stringify(errors.slice(0, 5)));
  await browser.close();
})().catch(e => { console.error('TEST FAIL', e); process.exit(1); });
