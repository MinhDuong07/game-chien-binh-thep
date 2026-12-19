const { chromium } = require('/opt/muse/assets/spaces/ts-runtime/dist/node_modules/playwright-core');
const fs = require('fs'); const crypto = require('crypto'); const path = require('path');
const root = path.join(__dirname, '..', '.test-dist');
fs.rmSync(root, { recursive: true, force: true });
fs.cpSync(path.join(__dirname, '..', 'dist'), root, { recursive: true });
const idx = path.join(root, 'index.html');
let html = fs.readFileSync(idx, 'utf8').replace('type="module" ', '').replace('crossorigin ', '');
const mm = html.match(/<script src="[^"]*"><\/script>/);
fs.writeFileSync(idx, html.replace(mm[0], '').replace('</body>', mm[0] + '</body>'));
const shots = path.join(__dirname, '..', 'shots');
const R = {}; const errors = [];
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const args = ['--disable-sync','--allow-file-access-from-files','--disable-web-security','--enable-unsafe-swiftshader',
    '--hatch-sandbox-read=/home/hatch/workspace/game-chien-binh-thep-phaser'];
  const pp = '/var/lib/hatch-browser/rootfs-base/usr/share/hatch/chromium/webgl-allowed-domains.txt';
  if (fs.existsSync(pp)) { args.push('--hatch-webgl-allowed-domains-file=' + pp);
    args.push('--hatch-webgl-allowed-domains-sha256=' + crypto.createHash('sha256').update(fs.readFileSync(pp)).digest('hex')); }
  const browser = await chromium.launch({ headless: true,
    executablePath: '/opt/hatch/bin/hatch-chromium-sandbox', chromiumSandbox: true, args });
  const base = 'file://' + path.join(root, 'index.html');
  async function newPage(touch=false) {
    const ctx = await browser.newContext(touch
      ? { viewport:{width:844,height:390}, hasTouch:true, isMobile:true }
      : { viewport:{width:1280,height:720} });
    const page = await ctx.newPage();
    page.on('console', m => { if (m.type()==='error') errors.push(m.text()); });
    page.on('pageerror', e => errors.push('PAGEERROR '+e.message));
    await page.goto(base);
    await page.waitForFunction(() => window.__CBT && __CBT.menu().scene.isActive('Menu'), null, {timeout:25000});
    await sleep(600); return page;
  }
  async function tapGame(page,gx,gy){ const b=await page.evaluate(()=>{const c=document.querySelector('#game canvas').getBoundingClientRect();return{x:c.x,y:c.y,w:c.width,h:c.height};});
    await page.touchscreen.tap(b.x+gx/960*b.w,b.y+gy/540*b.h); await sleep(500); }

  const p = await newPage();
  await p.keyboard.press('Enter'); await sleep(1500); await p.keyboard.press('Enter'); await sleep(500);
  // poses visual: clear enemies, no blink
  await p.evaluate(() => { const sc=__CBT.scene();
    sc.enemies.forEach(e=>e.destroyAll()); sc.enemies=[];
    sc.runnerAt = sc.time.now + 999999;
    const pl=sc.players[0]; pl.body.reset(300,470); pl.invulnUntil=0; pl.setAlpha(1); });
  await sleep(400);
  await p.keyboard.down('d'); await sleep(500);
  await p.screenshot({path:path.join(shots,'v41-run.png')});
  await p.evaluate(()=>{const sc=__CBT.scene();const pl=sc.players[0];pl.body.reset(260,360);pl.anims.stop();pl.setFrame(9);pl.setOrigin(.5,.68);pl.rotation=.9;pl.arm.setVisible(false);sc.physics.world.pause();}); await sleep(60);
  await p.screenshot({path:path.join(shots,'v41-somersault.png')});
  R.airPose = await p.evaluate(()=>{const sc=__CBT.scene(),pl=sc.players[0];
    return {rot:pl.rotation, armVisible:pl.arm.visible, y:Math.round(pl.y), frame:pl.frame.name, vy:Math.round(pl.body.velocity.y), blocked:pl.body.blocked.down, touching:pl.body.touching.down, state:sc.state, jumpAt:pl.jumpAt, now:sc.time.now};});
  await p.evaluate(()=>{const sc=__CBT.scene();sc.physics.world.resume();sc.players[0].rotation=0;sc.players[0].setOrigin(.5,1);}); await p.keyboard.up('d'); await sleep(1000);
  await p.evaluate(()=>{const sc=__CBT.scene(),pl=sc.players[0];
    sc.enemies.forEach(e=>e.destroyAll()); sc.enemies=[]; pl.body.reset(340,470); pl.setAlpha(1);});
  await sleep(300);
  await p.keyboard.down('s'); await sleep(450);
  await p.screenshot({path:path.join(shots,'v41-prone.png')});
  R.prone = await p.evaluate(()=>{const pl=__CBT.scene().players[0];
    return {prone:pl.prone,y:Math.round(pl.y),armY:Math.round(pl.arm.y)};});
  await p.keyboard.up('s'); await sleep(300);
  // boss close range diagonal
  R.boss = await p.evaluate(async () => {
    const sc=__CBT.scene(), pl=sc.players[0];
    sc.enemies.forEach(e=>e.destroyAll()); sc.enemies=[];
    pl.body.reset(sc.built.arenaX+430,470); pl.weapon='S'; pl.weaponLv=2; pl.face=1;
    pl.invulnUntil=sc.time.now+120000;
    await new Promise(r=>setTimeout(r,700));
    if(!sc.boss) sc.spawnBoss();
    await new Promise(r=>setTimeout(r,700));
    const hp0=sc.boss.hp, bx=Math.round(sc.boss.x), by=Math.round(sc.boss.y);
    const inp={left:false,right:true,up:true,down:false,shoot:true,jump:false};
    const t0=Date.now();
    for(let i=0;i<80 && sc.boss && !sc.boss.dead;i++){ pl.shootAt=0; sc.tryShoot(pl,inp);
      await new Promise(r=>setTimeout(r,100)); }
    return {hp0,hp:sc.boss?sc.boss.hp:null,dead:!!(sc.boss&&sc.boss.dead),bx,by,secs:(Date.now()-t0)/1000};
  });
  await p.screenshot({path:path.join(shots,'v41-boss1.png')});
  await p.context().close();

  // 2P local + gameover continue touch
  const t = await newPage(true);
  await t.evaluate(()=>{const m=__CBT.menu(); m.coop=true; m.startRun(0);});
  await sleep(1500); await tapGame(t,480,300); await sleep(400);
  R.coop = await t.evaluate(()=>({players:__CBT.scene().players.length,state:__CBT.scene().state}));
  await t.evaluate(()=>{const sc=__CBT.scene();
    sc.run.players.forEach(pr=>pr.lives=0);
    sc.players.forEach(pl=>{pl.invulnUntil=0;pl.barrierUntil=0;sc.killPlayer(pl,false);});});
  await sleep(2200);
  R.gameover = await t.evaluate(()=>__CBT.scene().state);
  await t.screenshot({path:path.join(shots,'v41-phone-gameover.png')});
  await tapGame(t,480,268); // TIẾP TỤC
  await sleep(1200);
  R.continueTap = await t.evaluate(()=>({state:__CBT.scene().state,
    continues:__CBT.scene().run.continues, lives:__CBT.scene().run.players[0].lives}));
  await t.context().close();
  R.errors=errors;
  console.log(JSON.stringify(R,null,1));
  await browser.close(); process.exit(0);
})().catch(e=>{console.error('FAIL',e);console.log(JSON.stringify(R,null,1));process.exit(1);});
