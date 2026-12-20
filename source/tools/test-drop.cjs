const { chromium } = require('/opt/muse/assets/spaces/ts-runtime/dist/node_modules/playwright-core');
const fs = require('fs'); const crypto = require('crypto'); const path = require('path');
const http = require('http');
const distRoot = path.join(__dirname, '..', 'dist');
const shots = path.join(__dirname, '..', 'shots');
const R = {}; const errors = [];
const sleep = ms => new Promise(r => setTimeout(r, ms));

// --- broker MQTT trong test harness qua routeWebSocket (gói tin MQTT thật) ---
const mqttPacket = require('mqtt-packet');
const subs = new Map();      // ws -> Set(topic)
const retained = new Map();  // topic -> payload Buffer
function brokerHandle(ws) {
  const parser = mqttPacket.parser();
  subs.set(ws, new Set());
  ws.onMessage(msg => {
    const buf = Buffer.isBuffer(msg) ? msg : Buffer.from(msg);
    parser.parse(buf);
  });
  parser.on('packet', pkt => {
    if (pkt.cmd === 'connect') {
      ws.send(mqttPacket.generate({ cmd: 'connack', returnCode: 0 }));
    } else if (pkt.cmd === 'subscribe') {
      const granted = pkt.subscriptions.map(s2 => {
        subs.get(ws).add(s2.topic);
        const r = retained.get(s2.topic);
        if (r) setTimeout(() => { try { ws.send(mqttPacket.generate(
          { cmd: 'publish', topic: s2.topic, payload: r, retain: true })); } catch {} }, 10);
        return s2.qos;
      });
      ws.send(mqttPacket.generate({ cmd: 'suback', messageId: pkt.messageId, granted }));
    } else if (pkt.cmd === 'publish') {
      if (pkt.retain) {
        if (pkt.payload.length) retained.set(pkt.topic, pkt.payload);
        else retained.delete(pkt.topic);
      }
      for (const [other, topics] of subs) {
        if (topics.has(pkt.topic)) {
          try { other.send(mqttPacket.generate({ cmd: 'publish',
            topic: pkt.topic, payload: pkt.payload })); } catch {}
        }
      }
    } else if (pkt.cmd === 'pingreq') {
      ws.send(mqttPacket.generate({ cmd: 'pingresp' }));
    } else if (pkt.cmd === 'disconnect') { subs.delete(ws); }
  });
  ws.onClose(() => subs.delete(ws));
}
// --- dist copy file:// như test v4.1 ---
const root = path.join(__dirname, '..', '.test-dist');
fs.rmSync(root, { recursive: true, force: true });
fs.cpSync(distRoot, root, { recursive: true });
const idx = path.join(root, 'index.html');
let html = fs.readFileSync(idx, 'utf8').replace('type="module" ', '').replace('crossorigin ', '');
const mm = html.match(/<script src="[^"]*"><\/script>/);
html = html.replace(mm[0], '').replace('</body>', mm[0] + '</body>');
fs.writeFileSync(idx, html);

(async () => {
  await sleep(600);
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
  const base = 'file://' + path.join(root, 'index.html');
  const mq = '?mqtt=ws://127.0.0.1:8883';
  async function newPage(url) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    await page.routeWebSocket(/.*/, brokerHandle);
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(() => window.__CBT && __CBT.menu().scene.isActive('Menu'),
      null, { timeout: 60000 });
    await sleep(700);
    return page;
  }

  const page = await newPage(base);
  await page.evaluate(() => { const m = __CBT.menu(); m.coop = false; m.startRun(0); });
  await sleep(900);
  await page.evaluate(() => { const s = __CBT.scene(); s.beginPlay();
    s.player.barrierUntil = s.time.now + 999999;
    const pl = s.oneways[0];
    s.debugWarp(pl.x + pl.width / 2, pl.y);
    s.player.body.reset(pl.x + pl.width / 2, pl.y);
    window.__ev = [];
    const orig = s.player.emit.bind(s.player);
    s.player.emit = (...a) => { window.__ev.push(a[0]); return orig(...a); };
  });
  await sleep(600);
  await page.keyboard.down('ArrowDown');
  await sleep(600);
  console.log('prone', await page.evaluate(() => { const p = __CBT.scene().player;
    return { prone: p.prone, x: Math.round(p.x), y: Math.round(p.y),
      bd: p.body.blocked.down, td: p.body.touching.down, vy: Math.round(p.body.velocity.y) }; }));
  await page.keyboard.down('KeyK');
  for (let i = 0; i < 8; i++) { await sleep(90);
    console.log(i, await page.evaluate(() => { const s = __CBT.scene(); const p = s.player;
      return { prone: p.prone, y: Math.round(p.y), vy: Math.round(p.body.velocity.y),
        inp: s.readInput(0), ev: window.__ev,
        dropUntil: Math.round((p.getData('dropUntil') || 0) - s.time.now) }; }));
  }
  await page.keyboard.up('KeyK'); await page.keyboard.up('ArrowDown');
  console.log('errors', errors);
  await browser.close();
  process.exit(0);
})().catch(e => { console.error('TEST FAIL', e); process.exit(1); });
