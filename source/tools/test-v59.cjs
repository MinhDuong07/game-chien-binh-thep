// v5.7: idle không tự chạy + bục một chiều + nhảy không tele (kèm hồi quy v5.6 bắt đầu đồng bộ (lobby chờ sẵn sàng+P2P, đếm 3-2-1 chung) + đệm nội suy thấp/snapshot 50Hz P2P.
// Broker giả lập TÁCH RIÊNG theo hostname như broker thật; phía host bị
// chặn broker EMQX (mô phỏng máy thật chậm/lỗi broker đầu -> bản cũ rơi
// sang HiveMQ trong khi khách ở EMQX, không bao giờ gặp nhau).
const { chromium } = require('/opt/muse/assets/spaces/ts-runtime/dist/node_modules/playwright-core');
const fs = require('fs'); const crypto = require('crypto'); const path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const mqttPacket = require('mqtt-packet');
const brokers = new Map();   // hostname -> {subs, retained}
let LAT = 0, JIT = 0;          // trễ một chiều giả lập (ms) + jitter
const snapStat = { count: 0, bytes: 0, byHost: {} };
function brokerFor(host) {
  if (!brokers.has(host)) brokers.set(host, { subs: new Map(), retained: new Map() });
  return brokers.get(host);
}
function makeHandler(blocked) {
  return ws => {
    const host = new URL(ws.url()).hostname;
    if (blocked.includes(host)) { try { ws.close(); } catch {} return; }
    const B = brokerFor(host);
    const parser = mqttPacket.parser(); B.subs.set(ws, new Set());
    ws.onMessage(msg => parser.parse(Buffer.isBuffer(msg) ? msg : Buffer.from(msg)));
    parser.on('packet', pkt => {
      if (pkt.cmd === 'connect') ws.send(mqttPacket.generate({ cmd: 'connack', returnCode: 0 }));
      else if (pkt.cmd === 'subscribe') {
        const granted = pkt.subscriptions.map(s2 => {
          B.subs.get(ws).add(s2.topic);
          const r = B.retained.get(s2.topic);
          if (r) setTimeout(() => { try { ws.send(mqttPacket.generate(
            { cmd: 'publish', topic: s2.topic, payload: r, retain: true })); } catch {} }, 10);
          return s2.qos;
        });
        ws.send(mqttPacket.generate({ cmd: 'suback', messageId: pkt.messageId, granted }));
      } else if (pkt.cmd === 'publish') {
        if (pkt.retain) {
          if (pkt.payload.length) B.retained.set(pkt.topic, pkt.payload);
          else B.retained.delete(pkt.topic);
        }
        try { const m = JSON.parse(pkt.payload.toString());
          if (m.t === 'snap') { snapStat.count++;
            snapStat.bytes += pkt.payload.length;
            snapStat.byHost[host] = (snapStat.byHost[host] || 0) + 1; } } catch {}
        for (const [other, topics] of B.subs)
          if (topics.has(pkt.topic)) {
            const deliver = () => { try { other.send(mqttPacket.generate(
              { cmd: 'publish', topic: pkt.topic, payload: pkt.payload })); }
              catch {} };
            const d = LAT + (JIT ? Math.random() * JIT : 0);
            if (d > 0) setTimeout(deliver, d); else deliver();
          }
      } else if (pkt.cmd === 'pingreq') ws.send(mqttPacket.generate({ cmd: 'pingresp' }));
      else if (pkt.cmd === 'disconnect') B.subs.delete(ws);
    });
    ws.onClose(() => B.subs.delete(ws));
  };
}

const allPages = [];
const FAKE_RTC = () => {
  window.__pcs = [];
  class FakeDC {
    constructor(label) { this.label = label; this.readyState = 'connecting'; }
    send(d) { window.__dcN=(window.__dcN||0)+1; try{const m=JSON.parse(d); if(m.t==='snap') window.__dcSnap=(window.__dcSnap||0)+1;}catch(e){} window.__dcSend(this.label, d); }
    close() { this.readyState = 'closed'; this.onclose && this.onclose(); }
  }
  class FakePC {
    constructor() { this._chans = {}; this.iceConnectionState = 'new';
      window.__pcs.push(this); }
    createDataChannel(label) { const dc = new FakeDC(label);
      this._chans[label] = dc; return dc; }
    async createOffer() { return { type: 'offer', sdp: 'fake-offer' }; }
    async createAnswer() { return { type: 'answer', sdp: 'fake-answer' }; }
    async setLocalDescription(d) { this.localDescription = d;
      if (d.type === 'answer') {
        for (const dc of Object.values(this._chans)) {
          dc.readyState = 'open'; dc.onopen && dc.onopen(); }
        window.__dcSend('__open', '');
      } }
    async setRemoteDescription(d) { this.remoteDescription = d;
      if (d.type === 'offer') for (const label of ['fast', 'rel']) {
        const dc = new FakeDC(label); this._chans[label] = dc;
        this.ondatachannel && this.ondatachannel({ channel: dc }); } }
    async addIceCandidate() {}
    close() { this.iceConnectionState = 'closed'; }
  }
  window.__dcRecv = (label, data) => {
    const pc = window.__pcs[window.__pcs.length - 1]; if (!pc) return;
    if (label === '__open') { for (const dc of Object.values(pc._chans)) {
      dc.readyState = 'open'; dc.onopen && dc.onopen(); } return; }
    const dc = pc._chans[label];
    if (dc && dc.onmessage) dc.onmessage({ data });
  };
  window.RTCPeerConnection = FakePC;
};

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
  async function newPage(vp, saveObj, blocked = [], query = '', fakeRtc = false) {
    const ctx = await browser.newContext({ viewport: vp, hasTouch: true, isMobile: true });
    if (saveObj) await ctx.addInitScript(s =>
      localStorage.setItem('chienBinhThep.v1', JSON.stringify(s)), saveObj);
    const page = await ctx.newPage();
    const myIdx = allPages.length; allPages.push(page);
    if (fakeRtc) {
      await page.exposeFunction('__dcSend', (label, data) => {
        const partner = allPages[myIdx ^ 1];
        if (partner) partner.evaluate(([l, d]) => window.__dcRecv(l, d),
          [label, data]).catch(() => {});
      });
      await ctx.addInitScript(FAKE_RTC);
    }
    await page.routeWebSocket(/.*/, makeHandler(blocked));
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(base + query, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(() => window.__CBT && __CBT.menu().scene.isActive('Menu'),
      null, { timeout: 60000 });
    await sleep(500); page._ctx = ctx; return page;
  }
  const state = pg => pg.evaluate(() => { const s = __CBT.scene(); return {
    stage: s.stage, coop: s.run.coop, online: s.run.online ?? null,
    scenePlayers: s.players.length, state: s.state,
    lives: s.run.players.map(p => p.lives),
    p1x: Math.round(s.players[0].x),
    p2x: s.players[1] ? Math.round(s.players[1].x) : null,
    p1dead: s.players[0].dead }; });

  // 1) ONLINE lệch broker: host bị chặn EMQX, khách nối đủ -> vẫn vào game
  // v5.9: joystick sát mép trái + tier + VFX pooled + iPhone viewport + perf bóp CPU
  const pg = await newPage({ width: 844, height: 390 }, null);
  R.version = await pg.evaluate(() => __CBT.version);
  await pg.evaluate(() => { const m = __CBT.menu(); m.sel = 0; m.activate(); });
  await pg.waitForFunction(() => __CBT.scene().scene.isActive('Game'), null, { timeout: 20000 }).catch(()=>{});
  await pg.waitForFunction(() => __CBT.scene().state === 'play', null, { timeout: 20000 }).catch(()=>{});
  await sleep(800);
  R.state = await state(pg).catch(e => String(e));
  R.joystick = await pg.evaluate(() => { const d = document.getElementById('dpad');
    const r = d.getBoundingClientRect();
    return { left: Math.round(r.left), width: Math.round(r.width),
      opacity: getComputedStyle(d).opacity,
      display: getComputedStyle(d).display }; });
  R.quality = await pg.evaluate(() => __CBT.quality());
  // bắn + nổ VFX rồi chụp
  await pg.evaluate(() => { const s = __CBT.scene(); s.debugFire = true; });
  await sleep(700);
  await pg.evaluate(() => { const s = __CBT.scene();
    s.explodeAt(s.players[0].x + 260, s.players[0].y - 90, true);
    s.explodeAt(s.players[0].x + 380, s.players[0].y - 50, false);
    s.sparks(s.players[0].x + 180, s.players[0].y - 60, 0xffe9a8, 16);
    s.ringFx(s.players[0].x + 120, s.players[0].y - 40);
    s.splashFx.explode(24, s.players[0].x + 460, s.players[0].y - 4);
  });
  await sleep(160);
  await pg.screenshot({ path: path.join(shots, 'v59-vfx-joystick.png') });
  R.vfx = await pg.evaluate(() => { const s = __CBT.scene(); return {
    boomPool: s.boomPool.length, ringPool: s.ringPool.length,
    floatPool: s.floatPool.length,
    emitters: ['burstFx','sparkFx','smokeFx','shellFx','splashFx']
      .map(k => !!s[k]) }; });
  await pg.evaluate(() => { __CBT.scene().debugFire = false; });
  // iPhone viewport: canvas phủ màn, model frame hợp lệ
  const ip = await newPage({ width: 852, height: 393 }, null);
  await ip.evaluate(() => { const m = __CBT.menu(); m.sel = 0; m.activate(); });
  await ip.waitForFunction(() => __CBT.scene().state === 'play', null, { timeout: 20000 }).catch(()=>{});
  await sleep(600);
  R.iphone = await ip.evaluate(() => { const c = document.querySelector('#game canvas');
    const r = c.getBoundingClientRect();
    const tex = __CBT.game.textures;
    const frames = {};
    for (const k of ['player','player2','runner','shooter','sniper','td_player','explosion'])
      frames[k] = tex.get(k).frameTotal;
    return { canvas: [Math.round(r.width), Math.round(r.height)],
      inner: [innerWidth, innerHeight], frames,
      dpadLeft: Math.round(document.getElementById('dpad').getBoundingClientRect().left) }; });
  await ip.screenshot({ path: path.join(shots, 'v59-iphone.png') });
  // perf: bóp CPU 4x, đo FPS thật 4 giây khi bắn/di chuyển
  const cdp = await pg.context().newCDPSession(pg);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await pg.evaluate(() => { const s = __CBT.scene();
    s.debugFire = true; s.debugMove = 1; window.__frames = 0;
    const loop = () => { window.__frames++; requestAnimationFrame(loop); };
    requestAnimationFrame(loop); });
  await sleep(4000);
  R.perfThrottled4x = await pg.evaluate(() => ({ frames4s: window.__frames,
    fps: Math.round(window.__frames / 4), quality: __CBT.quality() }));
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  console.log(JSON.stringify({ R, errors }, null, 1));
  await browser.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
