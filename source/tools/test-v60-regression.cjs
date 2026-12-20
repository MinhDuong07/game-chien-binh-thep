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
  const host = await newPage({ width: 1280, height: 720 }, null, ['broker.emqx.io'], '', true);
  R.version = await host.evaluate(() => __CBT.version);
  await host.evaluate(() => { __CBT.menu().doHost(); });
  await sleep(1500);
  const code = await host.evaluate(() => __CBT.menu().roomCode);
  R.roomCode = code;
  R.hostWaiting = await host.evaluate(() => __CBT.menu().netMsg);
  const guest = await newPage({ width: 1280, height: 720 }, null, [], '', true);
  const joinAt = Date.now();
  await guest.evaluate(c => { const m = __CBT.menu(); m.mode = 'join';
    m.joinCode = c; m.doJoin(); }, code);
  // v5.6: ghi mốc hai máy vào Game / bắt đầu play (đếm 3-2-1 chung)
  const marks = {};
  const watch = async (pg, key) => {
    await pg.waitForFunction(() => __CBT.scene().scene.isActive('Game') &&
      __CBT.scene().run, null, { timeout: 25000 }).catch(() => {});
    marks[key + 'GameAt'] = Date.now() - joinAt;
    await pg.waitForFunction(() => __CBT.scene().state === 'play', null,
      { timeout: 25000 }).catch(() => {});
    marks[key + 'PlayAt'] = Date.now() - joinAt;
  };
  await Promise.all([watch(host, 'host'), watch(guest, 'guest')]);
  R.sync = { ...marks,
    gameSkewMs: Math.abs(marks.hostGameAt - marks.guestGameAt),
    playSkewMs: Math.abs(marks.hostPlayAt - marks.guestPlayAt) };
  await sleep(600);
  R.online = { host: await state(host), guest: await state(guest) };
  R.syncDebug = { host: await host.evaluate(() => __CBT.scene().debugState().sync), guest: await guest.evaluate(() => __CBT.scene().debugState().sync) };
  // v5.5: kênh WebRTC phải mở (loopback hai trang), snapshot rời MQTT
  await host.waitForFunction(() => __CBT.net.transport === 'p2p', null,
    { timeout: 20000 }).catch(() => {});
  await guest.waitForFunction(() => __CBT.net.transport === 'p2p', null,
    { timeout: 20000 }).catch(() => {});
  await sleep(1500);
  snapStat.count = 0; snapStat.byHost = {};
  await sleep(2000);
  R.p2p = { host: await host.evaluate(() => ({ tr: __CBT.net.transport,
      rtt: __CBT.net.rtt })),
    guest: await guest.evaluate(() => ({ tr: __CBT.net.transport,
      rtt: __CBT.net.rtt })),
    snapViaMqttAfterP2p: snapStat.count };
  // đồng bộ di chuyển: khách giữ phím phải, host thấy 2P đi, khách thấy qua snapshot
  await sleep(300);
  const p2Before = (await state(host)).p2x;
  // khách bấm phải: nhân vật khách phải nhúc nhích ngay (dự đoán tại chỗ)
  const gx0 = (await state(guest)).p2x;
  const pressAt = Date.now();
  await guest.keyboard.down('ArrowRight');
  let gx1 = gx0;
  while (Date.now() - pressAt < 400 && gx1 <= gx0 + 4) {
    gx1 = (await state(guest)).p2x; await sleep(16); }
  await guest.keyboard.up('ArrowRight');
  R.inputImmediate = { movedPx: gx1 - gx0, withinMs: Date.now() - pressAt };
  await sleep(500);
  LAT = 90; JIT = 70;   // ~180-320ms RTT + jitter như 4G/broker xa
  snapStat.count = 0; snapStat.bytes = 0; snapStat.byHost = {};
  const dcSnap0 = await host.evaluate(() => window.__dcSnap || 0);
  const t0 = Date.now();
  await guest.keyboard.down('ArrowRight');
  const samples = [];
  for (let i = 0; i < 40; i++) { samples.push((await state(guest)).p2x);
    await sleep(75); }
  await guest.keyboard.up('ArrowRight');
  const secs = (Date.now() - t0) / 1000;
  let back = 0, stalls = 0;
  for (let i = 1; i < samples.length; i++) {
    if (samples[i] < samples[i - 1] - 4) back++;
    if (samples[i] === samples[i - 1]) stalls++;
  }
  R.latency = { samples, backJumps: back, stalls,
    snapPerSec: +(((await host.evaluate(() => window.__dcSnap || 0)) - dcSnap0) / secs).toFixed(1),
    snapAvgBytes: snapStat.count ? Math.round(snapStat.bytes / snapStat.count) : 0,
    snapByBroker: snapStat.byHost,
    guestRtt: await guest.evaluate(() => __CBT.net ? __CBT.net.rtt : null) };
  LAT = 0; JIT = 0;
  await sleep(800);
  R.moveSync = { hostP2Before: p2Before, host: await state(host), guest: await state(guest) };
  // --- v5.7 (1) máy bỏ không không tự di chuyển ---
  LAT = 0; JIT = 0; await sleep(600);
  const idle0 = await state(host);
  await host.keyboard.down('KeyD'); await sleep(1200);
  await host.keyboard.up('KeyD'); await sleep(800);
  const idle1 = await state(host);
  R.idleGuest = { p2Before: idle0.p2x, p2After: idle1.p2x,
    p1Before: idle0.p1x, p1After: idle1.p1x };
  // gói phím CŨ (seq nhỏ, giữ phải) tới muộn phải bị bỏ
  await guest.evaluate(() => window.__dcSend('fast', JSON.stringify(
    { t: 'input', inp: 2, _sid: 'stale-test', _seq: 1, ver: __CBT.version })));
  await sleep(700);
  const idle2 = await state(host);
  R.staleInput = { p2Before: idle1.p2x, p2After: idle2.p2x,
    remoteRight: await host.evaluate(() =>
      __CBT.scene().debugState().remoteInp.right) };
  // khách giữ phải rồi mất focus (blur) -> phím thả hết, nhân vật dừng
  await guest.keyboard.down('ArrowRight'); await sleep(600);
  await guest.evaluate(() => window.dispatchEvent(new Event('blur')));
  await sleep(900);
  const blur0 = await state(host); await sleep(1200);
  const blur1 = await state(host);
  await guest.keyboard.up('ArrowRight');
  R.blurRelease = { p2AtBlur: blur0.p2x, p2Later: blur1.p2x,
    remoteRight: await host.evaluate(() =>
      __CBT.scene().debugState().remoteInp.right) };
  // --- v5.7 (2+3) khách nhảy lên bục ngang 620..860 y=382, đứng vững,
  // không giật/tele (mẫu y mỗi ~30ms, bước nhảy y tối đa phải nhỏ) ---
  await host.evaluate(() => { const s = __CBT.scene();
    s.players.forEach((p, i) => { p.x = 690 + i * 60; p.y = 470;
      p.body.reset(p.x, 470); p.invulnUntil = s.time.now + 60000; });
    s.cameras.main.scrollX = 260; s.camMinX = 260;
    s.enemies.forEach(e => e.destroy()); s.enemies = []; });
  await sleep(700);
  await host.evaluate(() => { window.__hy = [];
    window.__hyTimer = setInterval(() => { const p = __CBT.scene().players[1];
      window.__hy.push([Math.round(p.x), Math.round(p.y), p.dead ? 1 : 0]); }, 50); });
  await guest.evaluate(() => { window.__ys = [];
    window.__yTimer = setInterval(() => {
      const d = __CBT.scene().debugState();
      window.__ys.push([Math.round(__CBT.scene().players[1].y),
        d.pred.y, d.pred.groundY, d.pred.jumping ? 1 : 0]); }, 16); });
  await guest.evaluate(() => document.getElementById('btnJump')
    .dispatchEvent(new PointerEvent('pointerdown',
      { pointerId: 77, bubbles: true })));
  await sleep(900);
  await guest.evaluate(() => document.getElementById('btnJump')
    .dispatchEvent(new PointerEvent('pointerup',
      { pointerId: 77, bubbles: true })));
  await sleep(2800);
  const gySamples = await guest.evaluate(() => {
    clearInterval(window.__yTimer); return window.__ys; });
  R.guestPlatHostTrail = await host.evaluate(() => {
    clearInterval(window.__hyTimer); return window.__hy; });
  let maxDy = 0;
  for (let i = 1; i < gySamples.length; i++)
    maxDy = Math.max(maxDy, Math.abs(gySamples[i][0] - gySamples[i - 1][0]));
  R.guestPlat = { minY: Math.min(...gySamples.map(s2 => s2[0])),
    finalY: gySamples[gySamples.length - 1][0],
    tail: gySamples.slice(-10), maxDyPerSample: maxDy,
    hostP2y: await host.evaluate(() =>
      Math.round(__CBT.scene().players[1].y)) };
  // --- v5.9 khách chạy đâm tường bunker x=2720: dự đoán + host đều bị chặn ---
  await host.evaluate(() => { const s = __CBT.scene();
    s.players.forEach((p, i) => { p.x = 2520 + i * 70; p.y = 470;
      p.body.reset(p.x, 470); p.invulnUntil = s.time.now + 60000; });
    s.cameras.main.scrollX = 2050; s.camMinX = 2050;
    s.enemies.forEach(e => e.destroy()); s.enemies = []; });
  await sleep(700);
  await guest.keyboard.down('ArrowRight');
  let guestMaxX = 0, hostMaxX = 0;
  for (let i = 0; i < 30; i++) {
    guestMaxX = Math.max(guestMaxX, (await state(guest)).p2x);
    hostMaxX = Math.max(hostMaxX, (await state(host)).p2x);
    await sleep(100); }
  await guest.keyboard.up('ArrowRight');
  R.guestWall = { wallX: 2720, guestMaxX, hostMaxX,
    guestFinal: await state(guest), hostFinal: await state(host) };
  await host.screenshot({ path: path.join(shots, 'v59-online-host.png') });
  await guest.screenshot({ path: path.join(shots, 'v59-online-guest.png') });
  await host._ctx.close(); await guest._ctx.close();

  // 1b) FALLBACK: ép tắt WebRTC (?rtc=off) -> vẫn vào phòng qua MQTT
  const h2 = await newPage({ width: 1280, height: 720 }, null, [], '?rtc=off');
  await h2.evaluate(() => { __CBT.menu().doHost(); });
  await sleep(1200);
  const code2 = await h2.evaluate(() => __CBT.menu().roomCode);
  const g2 = await newPage({ width: 1280, height: 720 }, null, [], '?rtc=off');
  await g2.evaluate(c => { const m = __CBT.menu(); m.mode = 'join';
    m.joinCode = c; m.doJoin(); }, code2);
  await h2.waitForFunction(() => __CBT.scene().scene.isActive('Game') &&
    __CBT.scene().run, null, { timeout: 25000 }).catch(() => {});
  await g2.waitForFunction(() => __CBT.scene().scene.isActive('Game') &&
    __CBT.scene().run, null, { timeout: 25000 }).catch(() => {});
  await sleep(1000);
  R.fallback = { host: await state(h2), guest: await state(g2),
    tr: await g2.evaluate(() => __CBT.net.transport) };
  await h2._ctx.close(); await g2._ctx.close();

  // 2) HỒI QUY solo: menu, CHƠI MỚI 1 người, chết/hồi sinh, pause, controls
  const p1 = await newPage({ width: 844, height: 390 });
  R.menu = await p1.evaluate(() => __CBT.menu().items().map(i => i.label));
  const box = await p1.evaluate(() => {
    const c = document.querySelector('canvas').getBoundingClientRect();
    return { x: c.left + c.width / 2, y: c.top + c.height * 216 / 540 }; });
  await p1.touchscreen.tap(box.x, box.y);
  await p1.waitForFunction(() => __CBT.scene().scene.isActive('Game'), null, { timeout: 15000 });
  await sleep(700);
  R.solo = await state(p1);
  await p1.evaluate(() => { const s = __CBT.scene(); s.beginPlay(); });
  await sleep(400);
  R.controls = await p1.evaluate(() => ({
    dpad: !!document.getElementById('dpad'),
    shoot: document.getElementById('btnShoot').textContent,
    jump: document.getElementById('btnJump').textContent,
    pauseVisible: getComputedStyle(document.getElementById('btnPause')).display !== 'none' }));
  // --- v5.9 joystick nhỏ + trong suốt, vùng chạm ẩn giữ nguyên ---
  R.joystick = await p1.evaluate(() => {
    document.body.classList.add('touch', 'inplay');
    const d = document.getElementById('dpad');
    const r = d.getBoundingClientRect();
    const knob = d.querySelector('.knob').getBoundingClientRect();
    const cs = getComputedStyle(d);
    const a = document.getElementById('btnShoot');
    return { w: Math.round(r.width), h: Math.round(r.height),
      knob: Math.round(knob.width), opacity: cs.opacity,
      left: Math.round(r.left), bottomGap: Math.round(innerHeight - r.bottom),
      shootBg: getComputedStyle(a).backgroundColor }; });
  await p1.screenshot({ path: path.join(shots, 'v59-phone-controls.png') });
  // --- v5.9 solo đâm tường bunker + nhảy vào tường + nằm/đứng sát tường ---
  await p1.evaluate(() => { const s = __CBT.scene();
    s.debugWarp(2580, 470); s.player.invulnUntil = s.time.now + 60000;
    s.enemies.forEach(e => e.destroy()); s.enemies = []; });
  await sleep(400);
  await p1.keyboard.down('KeyD');
  let soloMaxX = 0;
  for (let i = 0; i < 25; i++) { soloMaxX = Math.max(soloMaxX,
    (await state(p1)).p1x); await sleep(100); }
  await p1.keyboard.press('KeyK'); await sleep(900);   // nhảy khi đang đâm tường
  soloMaxX = Math.max(soloMaxX, (await state(p1)).p1x);
  await p1.keyboard.up('KeyD'); await sleep(600);
  R.soloWall = { wallX: 2720, maxX: soloMaxX, final: await state(p1) };
  // nằm sát tường rồi đứng dậy: không lọt vào tường
  await p1.evaluate(() => { const s = __CBT.scene();
    s.debugWarp(2695, 470); s.player.invulnUntil = s.time.now + 60000; });
  await sleep(300);
  await p1.keyboard.down('KeyS'); await sleep(600);
  const proneSt = await p1.evaluate(() => ({ prone: __CBT.scene().player.prone,
    x: Math.round(__CBT.scene().player.x) }));
  await p1.keyboard.up('KeyS'); await sleep(600);
  R.proneStandWall = { proneSt,
    after: await p1.evaluate(() => ({ prone: __CBT.scene().player.prone,
      x: Math.round(__CBT.scene().player.x),
      y: Math.round(__CBT.scene().player.y) })) };
  // bước lên thùng thấp x=1240 vẫn được (bậc thấp có chủ đích), đáp trên mặt thùng
  await p1.evaluate(() => { const s = __CBT.scene();
    s.debugWarp(1140, 470); s.player.invulnUntil = s.time.now + 60000;
    s.enemies.forEach(e => e.destroy()); s.enemies = []; });
  await sleep(300);
  await p1.keyboard.down('KeyD'); await sleep(1600);
  await p1.keyboard.up('KeyD'); await sleep(400);
  R.crateStep = await p1.evaluate(() => ({ x: Math.round(__CBT.scene().player.x),
    y: Math.round(__CBT.scene().player.y) }));
  await p1.keyboard.press('KeyP'); await sleep(500);
  R.pauseState = await p1.evaluate(() => __CBT.scene().state);
  await p1.keyboard.press('KeyP'); await sleep(500);
  R.resumeState = await p1.evaluate(() => __CBT.scene().state);
  const livesBefore = (await state(p1)).lives[0];
  await p1.evaluate(() => { const s = __CBT.scene();
    s.player.invulnUntil = 0; s.player.barrierUntil = 0;
    s.hurtPlayer(s.player, s.player.x + 40); });
  await sleep(2800);
  R.respawn = await state(p1);
  R.respawn.livesBefore = livesBefore;
  // --- v5.7 bục một chiều solo nhiều màn: nhảy lên, đứng, nằm, đi, tụt ---
  R.oneway = [];
  for (const stg of [0, 2, 3, 4, 6]) {
    await p1.evaluate(st => { const s = __CBT.scene();
      s.scene.restart({ stage: st }); }, stg);
    await sleep(900);
    const res = await p1.evaluate(() => { const s = __CBT.scene();
      s.beginPlay();
      const all = s.debugLayout().platforms;
      const plats = all.filter(p => p.type === 'oneway' && all.some(q =>
        q.type === 'solid' && Math.abs(q.y - (p.y + 88)) < 4 &&
        q.x < p.x + p.w / 2 && q.x + q.w > p.x + p.w / 2));
      return plats.length ? { x: plats[0].x, y: plats[0].y, w: plats[0].w } : null; });
    if (!res) { R.oneway.push({ stg, none: true }); continue; }
    await p1.evaluate(pl => { const s = __CBT.scene();
      s.player.x = pl.x + pl.w / 2; s.player.y = pl.y + 88;
      s.player.body.reset(s.player.x, s.player.y);
      s.player.invulnUntil = s.time.now + 60000;
      s.cameras.main.centerOn(s.player.x + 150, 270);
      s.camMinX = s.cameras.main.scrollX; }, res);
    await sleep(500);
    await p1.keyboard.down('Space'); await sleep(900);
    await p1.keyboard.up('Space'); await sleep(1100);
    const landedY = await p1.evaluate(() => Math.round(__CBT.scene().player.y));
    await sleep(1600);   // đứng yên trên bục: không được rớt
    const standY = await p1.evaluate(() => Math.round(__CBT.scene().player.y));
    await p1.keyboard.down('ArrowDown'); await sleep(900);   // nằm trên bục
    const proneY = await p1.evaluate(() => Math.round(__CBT.scene().player.y));
    await p1.keyboard.up('ArrowDown'); await sleep(300);
    await p1.keyboard.down('ArrowRight'); await sleep(700);  // đi dọc bục
    await p1.keyboard.up('ArrowRight');
    const walkY = await p1.evaluate(() => Math.round(__CBT.scene().player.y));
    R.oneway.push({ stg, platY: res.y, landedY, standY, proneY, walkY });
  }
  // tụt bục chỉ khi xuống+nhảy (màn 1, bục 382 -> đất 470)
  await p1.evaluate(() => { const s = __CBT.scene();
    s.scene.restart({ stage: 0 }); });
  await sleep(900);
  await p1.evaluate(() => { const s = __CBT.scene(); s.beginPlay();
    s.player.x = 740; s.player.y = 382; s.player.body.reset(740, 382);
    s.player.invulnUntil = s.time.now + 60000;
    s.cameras.main.centerOn(890, 270); s.camMinX = s.cameras.main.scrollX; });
  await sleep(600);
  await p1.keyboard.down('ArrowDown'); await sleep(250);
  await p1.keyboard.down('Space'); await sleep(200);
  await p1.keyboard.up('Space'); await p1.keyboard.up('ArrowDown');
  await sleep(1000);
  R.dropThroughY = await p1.evaluate(() => Math.round(__CBT.scene().player.y));

  await p1._ctx.close();

  // 3) HỒI QUY màn 2: nút BOM×số bom
  const seed = { unlocked: 2, high: 0, difficulty: 1, v3: true,
    settings: { sound: true, music: false, touchSize: 2, quality: 0, showFps: false } };
  const p2 = await newPage({ width: 844, height: 390 }, seed);
  await p2.keyboard.press('ArrowDown'); await sleep(200);
  await p2.keyboard.press('Enter');
  await p2.waitForFunction(() => __CBT.scene().scene.isActive('Game'), null, { timeout: 15000 });
  await sleep(900);
  R.stage2 = await state(p2);
  R.stage2.bombBtn = await p2.evaluate(() =>
    document.getElementById('btnJump').textContent);
  await p2._ctx.close();

  R.errors = errors;
  const ok = R.version.includes('v6.0')
    && R.online.host.coop === true && R.online.host.scenePlayers === 2
    && R.online.guest.coop === true && R.online.guest.scenePlayers === 2
    && Math.max(...R.latency.samples) - Math.min(...R.latency.samples) > 40
    && Math.abs(R.moveSync.guest.p2x - R.moveSync.host.p2x) < 160
    && R.latency.backJumps <= 2 && R.latency.stalls <= 8
    && R.p2p.host.tr === 'p2p' && R.p2p.guest.tr === 'p2p'
    && R.p2p.snapViaMqttAfterP2p === 0
    && R.latency.snapAvgBytes === 0
    && R.sync.gameSkewMs < 1500 && R.sync.playSkewMs < 1200
    && R.sync.hostPlayAt > 2000
    && R.inputImmediate.movedPx > 4 && R.inputImmediate.withinMs < 700
    && R.latency.snapPerSec > 5
    && R.fallback.host.coop === true && R.fallback.guest.coop === true
    && R.fallback.tr === 'mqtt'
    && R.menu[0] === '▶ CHƠI MỚI · 1 NGƯỜI'
    && R.solo.coop === false && R.solo.scenePlayers === 1
    && R.controls.dpad && R.controls.shoot === 'A' && R.controls.jump === 'B'
    && R.pauseState === 'pause' && R.resumeState === 'play'
    && R.respawn.p1dead === false && R.respawn.lives[0] === R.respawn.livesBefore - 1
    && R.stage2.stage === 1 && /BOM×/.test(R.stage2.bombBtn)
    && Math.abs(R.idleGuest.p2After - R.idleGuest.p2Before) <= 3
    && Math.abs(R.staleInput.p2After - R.staleInput.p2Before) <= 3
    && R.staleInput.remoteRight === false
    && Math.abs(R.blurRelease.p2Later - R.blurRelease.p2AtBlur) <= 20
    && R.blurRelease.remoteRight === false
    && Math.abs(R.guestPlat.finalY - 382) <= 6
    && Math.abs(R.guestPlat.hostP2y - 382) <= 6
    && R.guestPlat.maxDyPerSample <= 75
    && R.oneway.every(o => o.none ||
        (Math.abs(o.landedY - o.platY) <= 6 && Math.abs(o.standY - o.platY) <= 6 &&
         Math.abs(o.proneY - o.platY) <= 8 && Math.abs(o.walkY - o.platY) <= 8))
    && R.dropThroughY >= 440
    && R.guestWall.guestMaxX <= 2725 && R.guestWall.hostMaxX <= 2725
    && R.soloWall.maxX <= 2725
    && R.proneStandWall.after.x <= 2725
    && R.joystick.w <= 100 && R.joystick.knob <= 34
    && parseFloat(R.joystick.opacity) <= .6
    && errors.length === 0;
  console.log(JSON.stringify(R, null, 1));
  console.log(ok ? 'PASS v6.0-regression' : 'FAIL v6.0-regression');
  await browser.close();
  process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); console.log(JSON.stringify(R, null, 1)); process.exit(1); });
