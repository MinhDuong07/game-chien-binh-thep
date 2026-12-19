// Đo FPS với CPU throttle 4x, viewport điện thoại ngang, DPR 3 (như máy thật)
const { chromium } = require('/opt/muse/assets/spaces/ts-runtime/dist/node_modules/playwright-core');
const fs = require('fs'); const crypto = require('crypto'); const path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));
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
  const errors = [];
  async function measure(label, opts) {
    const ctx = await browser.newContext({ viewport: opts.viewport,
      deviceScaleFactor: opts.dsf, isMobile: true, hasTouch: true,
      userAgent: opts.ua });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(label + ': ' + e.message));
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: opts.throttle });
    await page.goto('file://' + idx, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(() => window.__CBT && __CBT.menu().scene.isActive('Menu'),
      null, { timeout: 60000 });
    await sleep(800);
    await page.evaluate(() => { const m = __CBT.menu(); m.coop = false; m.startRun(0); });
    await sleep(1000);
    await page.evaluate(() => { const s = __CBT.scene(); s.beginPlay();
      s.player.barrierUntil = s.time.now + 999999;
      s.player.invulnUntil = s.time.now + 999999; });
    await page.keyboard.down('ArrowRight');
    await page.keyboard.down('KeyJ');
    const res = await page.evaluate(() => new Promise(done => {
      let frames = 0; const t0 = performance.now(); let worst = 0, last = t0;
      const tick = now => {
        frames++; worst = Math.max(worst, now - last); last = now;
        if (now - t0 < 6000) requestAnimationFrame(tick);
        else {
          const c = document.querySelector('#game canvas');
          done({ fps: +(frames / ((now - t0) / 1000)).toFixed(1),
            worstFrameMs: Math.round(worst),
            canvas: c ? c.width + 'x' + c.height : '?',
            cssW: c ? Math.round(c.getBoundingClientRect().width) : 0,
            dpr: window.devicePixelRatio,
            quality: window.__CBT.quality ? window.__CBT.quality() : 'n/a',
            enemies: __CBT.scene().enemies.filter(e => e.active).length });
        }
      };
      requestAnimationFrame(tick);
    }));
    await page.keyboard.up('ArrowRight'); await page.keyboard.up('KeyJ');
    if (opts.shot) await page.screenshot({ path: path.join(__dirname, '..', 'shots', opts.shot) });
    console.log(label, JSON.stringify(res));
    await ctx.close();
    return res;
  }
  const UA_ANDROID = 'Mozilla/5.0 (Linux; Android 13; SM-A325F) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36';
  const UA_IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
  const out = {};
  out.androidLand = await measure('android-land-4x', { viewport: { width: 844, height: 390 }, dsf: 3, throttle: 4, ua: UA_ANDROID, shot: 'v43-phone-land.png' });
  out.iphoneLand = await measure('iphone-land-4x', { viewport: { width: 844, height: 390 }, dsf: 3, throttle: 4, ua: UA_IOS, shot: 'v43-iphone-land.png' });
  out.iphonePort = await measure('iphone-port-4x', { viewport: { width: 390, height: 844 }, dsf: 3, throttle: 4, ua: UA_IOS, shot: 'v43-iphone-port.png' });
  console.log('ERRORS', JSON.stringify(errors));
  await browser.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
