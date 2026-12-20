import mqtt, { MqttClient } from 'mqtt';
import type { InputState } from '../entities/Player';
import { VERSION } from './game';

/** Online 2 người thật qua MQTT-over-WebSocket relay (broker công cộng).
 *  Lý do bỏ WebRTC: mạng 4G/CGNAT ở VN chặn kết nối trực tiếp và cả TURN
 *  relay miễn phí cũng không bắt tay được trên máy thật của người chơi.
 *  MQTT/WSS đi qua cổng 443 như HTTPS thường nên qua được mọi mạng.
 *  Host chạy mô phỏng, khách gửi phím, host gửi ảnh chụp trạng thái.
 *  Topics: cbt/<MÃ>/host (host→khách), cbt/<MÃ>/guest (khách→host),
 *          cbt/<MÃ>/ctl  (hiện diện của chủ phòng, retained).
 *
 *  v5.3 (sửa đúng lỗi không vào phòng được, không đụng gameplay):
 *  Bản cũ nối LẦN LƯỢT từng broker: máy nào chậm/lỗi ở broker đầu thì rơi
 *  sang broker dự phòng, hai máy ở hai broker khác nhau nên không bao giờ
 *  gặp nhau (chủ phòng chờ mãi, khách "chờ chủ phòng xác nhận" mãi).
 *  Nay nối ĐỒNG THỜI cả 3 broker, tin bắt tay gửi qua mọi broker, tin
 *  trùng bị lọc theo số thứ tự; snapshot/phím chỉ gửi qua broker đã thấy
 *  đồng đội để không tốn băng thông gấp ba. */
export type NetRole = 'host' | 'guest' | null;
export const net = {
  role: null as NetRole,
  code: '',
  connected: false,
  remoteInput: { left: false, right: false, up: false, down: false,
    shoot: false, jump: false, aimLock: false } as InputState,
  onMessage: null as null | ((m: any) => void),
  onStatus: null as null | ((s: string) => void),
  onClose: null as null | (() => void),
  client: null as MqttClient | null,
  broker: '',
  rtt: 0,          // ms, ping đo trên đường gameplay hiện tại
  snapBytes: 0,    // kích thước snapshot gần nhất (đo hiệu năng)
  // v5.5: gameplay ưu tiên WebRTC DataChannel trực tiếp (P2P/TURN),
  // MQTT chỉ còn bắt tay + dự phòng khi ICE không qua được.
  transport: 'mqtt' as 'mqtt' | 'p2p',
  remoteInputAt: 0,   // v5.7: mốc nhận phím khách gần nhất (chống kẹt phím)
};

const CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function makeCode(): string {
  let s = '';
  for (let i = 0; i < 6; i++) s += CHARS[Math.floor(Math.random() * CHARS.length)];
  return s;
}
const BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://test.mosquitto.org:8081/mqtt',
  'wss://mqtt.eclipseprojects.io:443/mqtt',
];
function brokerList(): string[] {
  const q = new URLSearchParams(location.search);
  const override = q.get('mqtt');
  return override ? [override] : BROKERS;
}
const topic = (code: string, ch: string) => 'cbt/' + code.toUpperCase() + '/' + ch;
const sid = Math.random().toString(16).slice(2, 10);

let timers: number[] = [];
let peerSid = '';
function later(ms: number, fn: () => void) { const id = window.setTimeout(() => {
  timers = timers.filter(t => t !== id); fn(); }, ms); timers.push(id); }
function every(ms: number, fn: () => void) { timers.push(window.setInterval(fn, ms)); }
function clearTimers() { timers.forEach(t => { clearTimeout(t); clearInterval(t); }); timers = []; }

// --- trạng thái đa broker (chỉ trong file này) ---
interface Conn { url: string; c: MqttClient; wired?: boolean }
let conns: Conn[] = [];
let peerBrokers = new Set<string>();   // broker đã nhận được tin của đồng đội
// v5.4: gameplay (snapshot/phím) chỉ đi qua MỘT broker nhanh nhất đo bằng
// ping/pong. Bản cũ gửi trùng qua mọi broker đã thấy đồng đội (tới 4 bản
// sao) -> tốn băng thông/CPU điện thoại, broker quá tải, giật/rubber-band
// dù FPS vẫn 60. Bắt tay vẫn gửi mọi broker để không tái phát lỗi v5.3.
let bestBroker = '';
const rttByBroker = new Map<string, number>();
function chooseBest() {
  const cands = conns.filter(x => x.c.connected &&
    (!peerBrokers.size || peerBrokers.has(x.url)));
  if (!cands.length) return;
  const score = (u: string) => rttByBroker.get(u) ?? 9999;
  let best = cands[0];
  for (const x of cands) if (score(x.url) < score(best.url)) best = x;
  const cur = conns.find(x => x.url === bestBroker && x.c.connected);
  // hysteresis: chỉ đổi khi nhanh hơn rõ rệt (>30%) hoặc broker cũ mất nối
  if (!cur || score(best.url) < score(cur.url) * .7 || !peerBrokers.has(bestBroker))
    bestBroker = best.url;
  net.broker = bestBroker;
  if (net.transport !== 'p2p')
    net.rtt = Math.round(rttByBroker.get(bestBroker) ?? 0);
}
let seq = 0;
let seen = new Set<string>();          // lọc tin trùng do gửi qua nhiều broker
let lastStart: object | null = null;   // host: gửi lại start tới khi khách vào game
let startRepeats = 0;
let guestInGame = false;
let startDelivered = false;            // khách: chỉ giao lệnh start một lần
let verWarned = false;
let lastInputSeq = -1;   // v5.7: chỉ nhận gói phím mới hơn gói đã áp

const HANDSHAKE = new Set(['presence', 'hello', 'ack', 'start', 'ready', 'ingame', 'ping', 'rtc']);
// pong KHÔNG thuộc HANDSHAKE: chỉ trả về đúng broker ping đã tới để đo RTT

const INP_BITS = ['left','right','up','down','shoot','jump','aimLock','proneDown'] as const;
function publish(ch: string, m: any, retain = false, onlyUrl = '') {
  if (m.t === 'input' && m.inp && typeof m.inp === 'object') {
    let bits = 0;
    INP_BITS.forEach((k, i) => { if (m.inp[k]) bits |= 1 << i; });
    m = { t: 'input', inp: bits };
  }
  const body = JSON.stringify({ ...m, _sid: sid, _seq: ++seq, ver: VERSION });
  if (m.t === 'snap') net.snapBytes = body.length;
  // v5.5: snapshot/phím/act/ping đi WebRTC khi kênh đã mở (trễ vài chục ms
  // thay vì vòng qua broker công cộng 200-400ms). Bắt tay vẫn qua MQTT.
  if (!retain && !onlyUrl && (m.t === 'snap' || m.t === 'input' ||
      m.t === 'act' || m.t === 'ping')) {
    const dc = m.t === 'act' ? dcRel : dcFast;
    if (dc && dc.readyState === 'open' &&
        ((m.t === 'act' || (dc.bufferedAmount || 0) < 262144))) {
      try { dc.send(body); return; } catch { /* rơi xuống MQTT */ }
    }
  }
  // v5.6: start/ready gửi thêm qua kênh P2P tin cậy (nếu đã mở) để hai máy
  // nhận lệnh gần như cùng lúc; MQTT vẫn gửi dự phòng, phía nhận lọc trùng
  // theo _seq nên không xử lý hai lần.
  if (!retain && !onlyUrl && (m.t === 'start' || m.t === 'ready') &&
      dcRel && dcRel.readyState === 'open') {
    try { dcRel.send(body); } catch { /* MQTT ở dưới vẫn chạy */ }
  }
  const all = retain || HANDSHAKE.has(m.t);
  let targets: Conn[];
  if (onlyUrl) targets = conns.filter(x => x.c.connected && x.url === onlyUrl);
  else if (all) targets = conns.filter(x => x.c.connected);
  else {
    chooseBest();
    targets = conns.filter(x => x.c.connected && x.url === bestBroker);
    if (!targets.length) targets = conns.filter(x => x.c.connected).slice(0, 1);
  }
  for (const x of targets) {
    try { x.c.publish(topic(net.code, ch), body, { qos: 0, retain }); }
    catch { /* bỏ qua */ }
  }
}

/** Nối đồng thời mọi broker; xong khi broker đầu tiên nối được.
 *  onConn chạy mỗi lần một broker (nối lại) thành công để đăng ký lại topic. */
function connectAll(onFirst: () => void, onFail: () => void,
                    onConn: (c: MqttClient, url: string) => void,
                    onStep?: (s: string) => void) {
  const list = brokerList();
  let first = false, failed = false;
  onStep?.('Đang nối máy chủ phòng…');
  later(15000, () => { if (!first && !failed) { failed = true; onFail(); } });
  for (const url of list) {
    const c = mqtt.connect(url, {
      clientId: 'cbt-' + sid + '-' + Math.random().toString(16).slice(2, 8),
      connectTimeout: 8000, reconnectPeriod: 3000, clean: true, keepalive: 30,
    });
    const conn: Conn = { url, c };
    conns.push(conn);
    c.on('connect', () => {
      if (!net.client) { net.client = c; net.broker = url; }
      if (!conn.wired) { conn.wired = true; onConn(c, url); }
      else if (net.role === 'host') {   // nối lại: đăng ký + hiện diện lại
        c.subscribe(topic(net.code, 'guest'), { qos: 0 });
        publish('ctl', { t: 'presence', ts: Date.now() }, true);
      } else if (net.role === 'guest') {
        c.subscribe([topic(net.code, 'host'), topic(net.code, 'ctl')], { qos: 0 });
      }
      if (!first) { first = true; onFirst(); }
    });
    c.on('error', () => { /* broker này lỗi: các broker còn lại vẫn chạy, tự nối lại */ });
  }
}

/** Lọc tin trùng + ghi nhớ broker của đồng đội + cảnh báo khác phiên bản.
 *  Trả về tin nếu là tin mới của đồng đội, null nếu trùng/của chính mình. */
function accept(url: string, payload: Buffer, warn: (s: string) => void): any {
  let m: any; try { m = JSON.parse(payload.toString()); } catch { return null; }
  if (!m || m._sid === sid) return null;
  if (peerSid && m._sid !== peerSid && m.t !== 'hello') return null;
  peerBrokers.add(url);
  if (!bestBroker) { bestBroker = url; net.broker = url; }
  if (m._seq != null) {
    const key = m._sid + ':' + m._seq;
    if (seen.has(key)) return null;
    seen.add(key);
    if (seen.size > 4000) seen = new Set([...seen].slice(-2000));
  }
  if (!verWarned && (m.t === 'hello' || m.t === 'presence' || m.t === 'start') &&
      m.ver !== VERSION) {
    verWarned = true;
    warn('⚠ Đồng đội đang dùng bản game khác (' + (m.ver || 'bản cũ') +
      '), máy này là ' + VERSION + '. Nếu không vào được, cả hai đóng game ' +
      'mở lại link để cập nhật cùng bản rồi tạo phòng mới.');
  }
  return m;
}

/** ping/pong đo RTT từng broker: ping gửi mọi broker, pong trả về đúng
 *  broker ping tới -> RTT của broker đó. Chạy cả host lẫn khách. */
function handlePingPong(url: string, m: any, myCh: string): boolean {
  if (m.t === 'ping') {
    publish(myCh, { t: 'pong', ts: m.ts }, false, url);
    return true;
  }
  if (m.t === 'pong' && typeof m.ts === 'number') {
    const sample = Math.max(1, Date.now() - m.ts);
    const prev = rttByBroker.get(url);
    rttByBroker.set(url, prev == null ? sample : prev * .6 + sample * .4);
    chooseBest();
    return true;
  }
  return false;
}
const sendPing = (ch: string) => publish(ch, { t: 'ping', ts: Date.now() });


// ================= v5.5 WebRTC DataChannel (gameplay trực tiếp) ============
// Broker MQTT công cộng RTT 200-400ms: nội suy/dự đoán không cứu nổi game
// bắn súng (video người chơi: di chuyển/bắn đều delay dù FPS 60, chất lượng
// Thấp). Nay: vào phòng vẫn bằng MQTT như cũ (game bắt đầu ngay, không chờ),
// đồng thời host mở WebRTC offer qua chính kênh MQTT đó; kênh dữ liệu mở
// được thì snapshot/phím chuyển sang P2P (hoặc TURN relay khi 4G CGNAT),
// ICE thất bại sau 8 giây thì cứ chơi tiếp qua MQTT như v5.4.
let pc: RTCPeerConnection | null = null;
let dcFast: RTCDataChannel | null = null;  // unordered, no-retransmit: snap/phím
let dcRel: RTCDataChannel | null = null;   // reliable: act (pause/enter)
let peerDeliver: ((m: any) => void) | null = null;
let iceQueue: RTCIceCandidateInit[] = [];
let rtcRetries = 0;
const rtcOff = () => new URLSearchParams(location.search).get('rtc') === 'off';
const myChan = () => net.role === 'host' ? 'host' : 'guest';
const ICE_SERVERS: RTCIceServer[] = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302',
           'stun:stun.cloudflare.com:3478'] },
  // Open Relay (Metered) miễn phí: nhiều cổng kể cả 443/tcp cho 4G CGNAT
  { urls: ['turn:openrelay.metered.ca:80',
           'turn:openrelay.metered.ca:443',
           'turn:openrelay.metered.ca:443?transport=tcp',
           'turns:openrelay.metered.ca:443?transport=tcp'],
    username: 'openrelayproject', credential: 'openrelayproject' },
];
function wireDc(dc: RTCDataChannel) {
  if (dc.label === 'fast') dcFast = dc; else dcRel = dc;
  dc.onopen = () => {
    if (dc.label === 'fast') {
      net.transport = 'p2p';
      net.onStatus?.('Đã nối trực tiếp P2P — độ trễ thấp');
    }
  };
  dc.onclose = () => { if (dc.label === 'fast') net.transport = 'mqtt'; };
  dc.onmessage = ev => {
    let m: any; try { m = JSON.parse(ev.data); } catch { return; }
    if (!m || m._sid === sid) return;
    if (peerSid && m._sid !== peerSid) return;
    if (m._seq != null) {           // lọc trùng start/ready gửi cả 2 đường
      const key = m._sid + ':' + m._seq;
      if (seen.has(key)) return;
      seen.add(key);
    }
    if (m.t === 'ping') {   // pong trả ngay trên kênh P2P để đo ping thật
      try { dc.send(JSON.stringify({ t: 'pong', ts: m.ts, _sid: sid })); }
      catch { /* bỏ qua */ }
      return;
    }
    if (m.t === 'pong' && typeof m.ts === 'number') {
      const sample = Math.max(1, Date.now() - m.ts);
      net.rtt = Math.round(net.transport === 'p2p' && net.rtt
        ? net.rtt * .6 + sample * .4 : sample);
      return;
    }
    peerDeliver?.(m);
  };
}
function setupPc(): RTCPeerConnection | null {
  if (pc || rtcOff() || typeof RTCPeerConnection === 'undefined') return pc;
  try { pc = new RTCPeerConnection({ iceServers: ICE_SERVERS }); }
  catch { return null; }
  pc.onicecandidate = e => {
    if (e.candidate)
      publish(myChan(), { t: 'rtc', kind: 'ice', cand: e.candidate.toJSON() });
  };
  pc.ondatachannel = e => wireDc(e.channel);
  pc.oniceconnectionstatechange = () => {
    if (!pc) return;
    if (pc.iceConnectionState === 'connected' ||
        pc.iceConnectionState === 'completed') rtcRetries = 0;
    if (pc.iceConnectionState === 'disconnected') {
      net.transport = 'mqtt';
      try { pc.restartIce(); } catch { /* MQTT dự phòng */ }
    }
    if (pc.iceConnectionState === 'failed' ||
        pc.iceConnectionState === 'closed') {
      net.transport = 'mqtt';   // dự phòng MQTT, game không gián đoạn
      if (net.role === 'host' && rtcRetries < 2) {
        rtcRetries++;
        later(1500, () => { closePc(); startRtcHost(); });
      }
    }
  };
  return pc;
}
function closePc() {
  try { dcFast?.close(); } catch { /* bỏ qua */ }
  try { dcRel?.close(); } catch { /* bỏ qua */ }
  try { pc?.close(); } catch { /* bỏ qua */ }
  pc = null; dcFast = null; dcRel = null; iceQueue = [];
  net.transport = 'mqtt';
}
async function startRtcHost() {
  const p = setupPc(); if (!p || net.role !== 'host') return;
  if (!dcFast) {
    wireDc(p.createDataChannel('fast', { ordered: false, maxRetransmits: 0 }));
    wireDc(p.createDataChannel('rel', { ordered: true }));
  }
  try {
    const offer = await p.createOffer();
    await p.setLocalDescription(offer);
    publish('host', { t: 'rtc', kind: 'offer', sdp: p.localDescription });
  } catch { /* ICE lỗi: ở lại MQTT */ return; }
  // 8 giây không mở được kênh -> coi như ICE thất bại, chơi tiếp qua MQTT
  // (thử lại tối đa 2 lần ở nền, mở được lúc nào nâng cấp lúc đó)
  later(8000, () => {
    if (net.transport !== 'p2p' && net.role === 'host' && rtcRetries < 2) {
      rtcRetries++; closePc(); startRtcHost();
    }
  });
}
async function handleRtc(m: any) {
  if (rtcOff()) return;
  try {
    if (m.kind === 'offer' && net.role === 'guest') {
      if (pc && (pc.iceConnectionState === 'failed' ||
          pc.iceConnectionState === 'closed')) closePc();
      const p = setupPc(); if (!p) return;
      await p.setRemoteDescription(m.sdp);
      for (const c of iceQueue) await p.addIceCandidate(c).catch(() => {});
      iceQueue = [];
      const ans = await p.createAnswer();
      await p.setLocalDescription(ans);
      publish('guest', { t: 'rtc', kind: 'answer', sdp: p.localDescription });
    } else if (m.kind === 'answer' && net.role === 'host' && pc) {
      await pc.setRemoteDescription(m.sdp);
      for (const c of iceQueue) await pc.addIceCandidate(c).catch(() => {});
      iceQueue = [];
    } else if (m.kind === 'ice' && m.cand) {
      if (pc && pc.remoteDescription)
        await pc.addIceCandidate(m.cand).catch(() => {});
      else iceQueue.push(m.cand);
    }
  } catch { /* signaling lỗi: MQTT vẫn chạy */ }
}

export function hostRoom(code: string, onReady: () => void,
                         onGuest: () => void, onErr: (s: string) => void,
                         _onCode?: (c: string) => void) {
  const keepMsg = net.onMessage, keepStatus = net.onStatus;
  closeNet(); net.onMessage = keepMsg; net.onStatus = keepStatus;
  net.role = 'host'; net.code = code.toUpperCase();
  let guestSeen = false, lastGuestAt = 0, closedFired = false;
  const presence = () => publish('ctl', { t: 'presence', ts: Date.now() }, true);
  connectAll(() => {
    presence();
    every(3000, presence);
    every(1000, () => sendPing('host'));
    onReady();
    every(2000, () => {
      if (guestSeen && !closedFired && Date.now() - lastGuestAt > 12000) {
        closedFired = true; net.connected = false; net.onClose?.();
      }
    });
    // v5.7: máy khách khóa màn hình/chuyển app/đứng hình thì nhịp tim
    // phím ngừng; quá 400ms không có gói phím mới -> phím về 0, nhân vật
    // khách đứng yên thay vì chạy mãi theo phím cuối cùng.
    every(200, () => {
      if (guestInGame && net.remoteInputAt &&
          Date.now() - net.remoteInputAt > 400)
        net.remoteInput = { left: false, right: false, up: false,
          down: false, shoot: false, jump: false, aimLock: false };
    });
  }, () => onErr('Không nối được máy chủ phòng nào — kiểm tra mạng rồi THỬ LẠI.'),
  (c, url) => {
    c.subscribe(topic(code, 'guest'), { qos: 0 });
    presence();
    peerDeliver = (m: any) => {
      lastGuestAt = Date.now();
      if (m.t === 'input') {
        // v5.7: kênh fast unordered/no-retransmit: gói phím CŨ (đang giữ
        // phải) có thể tới SAU gói mới (đã thả) và ghi đè -> máy bỏ không
        // vẫn tự di chuyển (video người chơi). Bỏ mọi gói không mới hơn.
        if (typeof m._seq === 'number') {
          if (m._seq <= lastInputSeq) return;
          lastInputSeq = m._seq;
        }
        net.remoteInputAt = Date.now();
        if (typeof m.inp === 'number') {
          const inp: any = {};
          INP_BITS.forEach((k, i) => inp[k] = !!(m.inp & (1 << i)));
          net.remoteInput = inp;
        } else net.remoteInput = m.inp;
        guestInGame = true; return;
      }
      if (m.t === 'ingame' || m.t === 'act') guestInGame = true;
      if (m.t === 'hello') {
        publish('host', { t: 'ack' });
        if (!guestSeen) { guestSeen = true; peerSid = m._sid || '';
          net.connected = true; onGuest(); startRtcHost(); }
        else if (closedFired && m._sid && m._sid !== peerSid) {
          // khách vào lại sau rớt mạng: phiên mới, gửi lại start hiện tại
          peerSid = m._sid; closedFired = false; net.connected = true;
          lastInputSeq = -1; guestInGame = false; closePc(); startRtcHost();
          if (lastStart) publish('host', lastStart);
          net.onStatus?.('Đồng đội đã vào lại phòng');
        } else return;
      }
      net.onMessage?.(m);
    };
    c.on('message', (_t, payload) => {
      const m = accept(url, payload, s => net.onStatus?.(s));
      if (!m) return;
      lastGuestAt = Date.now();
      if (m.t === 'rtc') { handleRtc(m); return; }
      if (handlePingPong(url, m, 'host')) return;
      peerDeliver?.(m);
    });
    c.on('offline', () => net.onStatus?.('Mất mạng tạm thời, đang nối lại máy chủ phòng…'));
  });
}

export function joinRoom(code: string, onJoined: () => void,
                         onErr: (s: string) => void,
                         onStep?: (s: string) => void) {
  const keepMsg = net.onMessage, keepStatus = net.onStatus;
  closeNet(); net.onMessage = keepMsg; net.onStatus = keepStatus;
  code = code.toUpperCase();
  net.role = 'guest'; net.code = code;
  let joined = false, failed = false, started = false, readyLoop = false;
  let lastHostAt = 0, closedFired = false;
  const fail = (s: string) => { if (!joined && !failed) { failed = true; onErr(s); } };
  const markJoined = () => {
    if (joined) return;
    joined = true; net.connected = true; onJoined();
    // v5.6: báo SẴN SÀNG lặp lại tới khi nhận start — chủ phòng chờ tín
    // hiệu này (và kênh P2P mở) mới bắt đầu, hai máy vào trận cùng lúc
    // thay vì chủ vào trước, khách nhập mã vào sau như người chơi báo.
    if (!readyLoop) { readyLoop = true;
      const rd = () => { if (!started) publish('guest', { t: 'ready' }); };
      rd(); every(700, rd);
    }
  };
  onStep?.('Đang tìm phòng ' + code + '…');
  const hello = () => { if (!started) publish('guest', { t: 'hello' }); };
  connectAll(() => {
    onStep?.('Đã nối máy chủ, đang chờ chủ phòng xác nhận…');
    hello();
    every(1200, hello);               // gửi lại tới khi nhận start
    every(1000, () => sendPing('guest'));
    // phòng không tồn tại: không thấy presence/ack/start trong 20 giây.
    // Vẫn tiếp tục gửi hello sau đó: chủ phòng vào muộn vẫn bắt được.
    later(20000, () => fail('Chưa thấy phòng ' + code + ' — kiểm tra: mã đúng chưa, ' +
      'chủ phòng còn đang chờ không, và cả hai đã đóng/mở lại link để cùng bản ' +
      VERSION + ' chưa. Sửa xong bấm THỬ LẠI.'));
    every(2000, () => {
      if (joined && !closedFired && lastHostAt &&
          Date.now() - lastHostAt > 15000) {
        closedFired = true; net.connected = false; net.onClose?.();
      }
    });
  }, () => fail('Không nối được máy chủ phòng nào — kiểm tra mạng rồi THỬ LẠI.'),
  (c, url) => {
    c.subscribe([topic(code, 'host'), topic(code, 'ctl')], { qos: 0 });
    if (!started) hello();
    peerDeliver = (m: any) => {
      lastHostAt = Date.now();
      if (m.t === 'presence') { markJoined(); return; }
      if (m.t === 'ack') { markJoined(); return; }
      if (m.t === 'start') {
        peerSid = m._sid || peerSid; started = true; markJoined();
        // báo chủ phòng đã vào game để ngừng gửi lại start
        publish('guest', { t: 'ingame' });
        later(600, () => publish('guest', { t: 'ingame' }));
        later(1500, () => publish('guest', { t: 'ingame' }));
        if (startDelivered) return;   // start lặp: không khởi động lại game
        startDelivered = true;
      }
      net.onMessage?.(m);
    };
    c.on('message', (_t, payload) => {
      const m = accept(url, payload, s => onStep?.(s));
      if (!m) return;
      lastHostAt = Date.now();
      if (m.t === 'rtc') { handleRtc(m); return; }
      if (handlePingPong(url, m, 'guest')) return;
      peerDeliver?.(m);
    });
  }, onStep);
}

export function netSend(m: any) {
  if (!net.role) return;
  publish(net.role === 'host' ? 'host' : 'guest', m);
  if (m.t === 'act' && (m.a === 'pause' || m.a === 'enter')) {
    later(250, () => { if (net.role) publish(net.role === 'host' ? 'host' : 'guest', m); });
    later(600, () => { if (net.role) publish(net.role === 'host' ? 'host' : 'guest', m); });
  }
  // Host gửi lại lệnh start mỗi giây tới khi khách xác nhận đã vào game
  // (khách gửi ingame/phím), tối đa 40 lần — mất một gói không kẹt phòng.
  if (net.role === 'host' && m.t === 'start' && !lastStart) {
    lastStart = m; startRepeats = 0;
    every(1000, () => {
      if (guestInGame || !lastStart || ++startRepeats > 40) return;
      publish('host', lastStart);
    });
  }
}
export function closeNet() {
  clearTimers();
  closePc(); peerDeliver = null; rtcRetries = 0;
  for (const x of conns) {
    if (net.role === 'host' && x.c.connected) {
      try { x.c.publish(topic(net.code, 'ctl'), '', { qos: 0, retain: true }); }
      catch { /* bỏ qua */ }
    }
    try { x.c.end(true); } catch { /* bỏ qua */ }
  }
  conns = []; peerBrokers = new Set(); seen = new Set();
  bestBroker = ''; rttByBroker.clear(); net.rtt = 0;
  lastStart = null; guestInGame = false; startDelivered = false; verWarned = false;
  lastInputSeq = -1; net.remoteInputAt = 0;
  net.remoteInput = { left: false, right: false, up: false, down: false,
    shoot: false, jump: false, aimLock: false };
  net.client = null; net.connected = false; net.role = null; net.broker = '';
  peerSid = ''; net.onMessage = null; net.onClose = null; net.onStatus = null;
}
export function roomLink(code: string): string {
  const u = new URL(location.href);
  u.search = '?room=' + code;
  return u.toString();
}
