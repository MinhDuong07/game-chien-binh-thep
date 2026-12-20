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
function later(ms: number, fn: () => void) { timers.push(window.setTimeout(fn, ms)); }
function every(ms: number, fn: () => void) { timers.push(window.setInterval(fn, ms)); }
function clearTimers() { timers.forEach(t => { clearTimeout(t); clearInterval(t); }); timers = []; }

// --- trạng thái đa broker (chỉ trong file này) ---
interface Conn { url: string; c: MqttClient; wired?: boolean }
let conns: Conn[] = [];
let peerBrokers = new Set<string>();   // broker đã nhận được tin của đồng đội
let seq = 0;
let seen = new Set<string>();          // lọc tin trùng do gửi qua nhiều broker
let lastStart: object | null = null;   // host: gửi lại start tới khi khách vào game
let startRepeats = 0;
let guestInGame = false;
let startDelivered = false;            // khách: chỉ giao lệnh start một lần
let verWarned = false;

const HANDSHAKE = new Set(['presence', 'hello', 'ack', 'start', 'ingame', 'ping']);

function publish(ch: string, m: any, retain = false) {
  const body = JSON.stringify({ ...m, _sid: sid, _seq: ++seq, ver: VERSION });
  const all = retain || HANDSHAKE.has(m.t);
  let targets = conns.filter(x => x.c.connected &&
    (all || !peerBrokers.size || peerBrokers.has(x.url)));
  if (!targets.length) targets = conns.filter(x => x.c.connected);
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
  peerBrokers.add(url);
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

export function hostRoom(code: string, onReady: () => void,
                         onGuest: () => void, onErr: (s: string) => void,
                         _onCode?: (c: string) => void) {
  closeNet();
  net.role = 'host'; net.code = code.toUpperCase();
  let guestSeen = false, lastGuestAt = 0, closedFired = false;
  const presence = () => publish('ctl', { t: 'presence', ts: Date.now() }, true);
  connectAll(() => {
    presence();
    every(3000, presence);
    onReady();
    every(2000, () => {
      if (guestSeen && !closedFired && Date.now() - lastGuestAt > 12000) {
        closedFired = true; net.connected = false; net.onClose?.();
      }
    });
  }, () => onErr('Không nối được máy chủ phòng nào — kiểm tra mạng rồi THỬ LẠI.'),
  (c, url) => {
    c.subscribe(topic(code, 'guest'), { qos: 0 });
    presence();
    c.on('message', (_t, payload) => {
      const m = accept(url, payload, s => net.onStatus?.(s));
      if (!m) return;
      lastGuestAt = Date.now();
      if (m.t === 'input') { net.remoteInput = m.inp; guestInGame = true; return; }
      if (m.t === 'ping') return;
      if (m.t === 'ingame' || m.t === 'act') guestInGame = true;
      if (m.t === 'hello') {
        publish('host', { t: 'ack' });          // xác nhận ngay, mọi broker
        if (!guestSeen) { guestSeen = true; net.connected = true; onGuest(); }
        else return;                            // hello lặp: không giao lại
      }
      net.onMessage?.(m);
    });
    c.on('offline', () => net.onStatus?.('Mất mạng tạm thời, đang nối lại máy chủ phòng…'));
  });
}

export function joinRoom(code: string, onJoined: () => void,
                         onErr: (s: string) => void,
                         onStep?: (s: string) => void) {
  closeNet();
  code = code.toUpperCase();
  net.role = 'guest'; net.code = code;
  let joined = false, failed = false, started = false;
  let lastHostAt = 0, closedFired = false;
  const fail = (s: string) => { if (!joined && !failed) { failed = true; onErr(s); } };
  const markJoined = () => {
    if (joined) return;
    joined = true; net.connected = true; onJoined();
  };
  onStep?.('Đang tìm phòng ' + code + '…');
  const hello = () => { if (!started) publish('guest', { t: 'hello' }); };
  connectAll(() => {
    onStep?.('Đã nối máy chủ, đang chờ chủ phòng xác nhận…');
    hello();
    every(1200, hello);               // gửi lại tới khi nhận start
    every(3000, () => publish('guest', { t: 'ping' }));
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
    c.on('message', (_t, payload) => {
      const m = accept(url, payload, s => onStep?.(s));
      if (!m) return;
      lastHostAt = Date.now();
      if (m.t === 'presence') { markJoined(); return; }
      if (m.t === 'ack') { markJoined(); return; }
      if (m.t === 'start') {
        started = true; markJoined();
        // báo chủ phòng đã vào game để ngừng gửi lại start
        publish('guest', { t: 'ingame' });
        later(600, () => publish('guest', { t: 'ingame' }));
        later(1500, () => publish('guest', { t: 'ingame' }));
        if (startDelivered) return;   // start lặp: không khởi động lại game
        startDelivered = true;
      }
      net.onMessage?.(m);
    });
  }, onStep);
}

export function netSend(m: any) {
  if (!net.role) return;
  publish(net.role === 'host' ? 'host' : 'guest', m);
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
  for (const x of conns) {
    if (net.role === 'host' && x.c.connected) {
      try { x.c.publish(topic(net.code, 'ctl'), '', { qos: 0, retain: true }); }
      catch { /* bỏ qua */ }
    }
    try { x.c.end(true); } catch { /* bỏ qua */ }
  }
  conns = []; peerBrokers = new Set(); seen = new Set();
  lastStart = null; guestInGame = false; startDelivered = false; verWarned = false;
  net.client = null; net.connected = false; net.role = null; net.broker = '';
}
export function roomLink(code: string): string {
  const u = new URL(location.href);
  u.search = '?room=' + code;
  return u.toString();
}
