import mqtt, { MqttClient } from 'mqtt';
import type { InputState } from '../entities/Player';

/** Online 2 người thật qua MQTT-over-WebSocket relay (broker công cộng).
 *  Lý do bỏ WebRTC: mạng 4G/CGNAT ở VN chặn kết nối trực tiếp và cả TURN
 *  relay miễn phí cũng không bắt tay được trên máy thật của người chơi.
 *  MQTT/WSS đi qua cổng 443 như HTTPS thường nên qua được mọi mạng.
 *  Host chạy mô phỏng, khách gửi phím, host gửi ảnh chụp trạng thái.
 *  Topics: cbt/<MÃ>/host (host→khách), cbt/<MÃ>/guest (khách→host),
 *          cbt/<MÃ>/ctl  (hiện diện của chủ phòng, retained). */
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

/** Nối lần lượt từng broker, mỗi broker chờ tối đa 7 giây. */
function connectAny(onOk: (c: MqttClient, broker: string) => void,
                    onFail: () => void, onStep?: (s: string) => void) {
  const list = brokerList();
  let i = 0, done = false;
  const attempt = () => {
    if (done) return;
    if (i >= list.length) { done = true; onFail(); return; }
    const url = list[i++];
    onStep?.('Đang nối máy chủ phòng' + (i > 1 ? ' dự phòng ' + i : '') + '…');
    const c = mqtt.connect(url, {
      clientId: 'cbt-' + sid + '-' + Math.random().toString(16).slice(2, 8),
      connectTimeout: 6500, reconnectPeriod: 0, clean: true, keepalive: 30,
    });
    net.client = c;
    const to = window.setTimeout(() => {
      if (done) return;
      try { c.end(true); } catch { /* bỏ qua */ }
      attempt();
    }, 7500);
    c.on('connect', () => {
      if (done) { try { c.end(true); } catch { /* bỏ qua */ } return; }
      done = true; clearTimeout(to); net.broker = url;
      // sau khi đã nối: tự nối lại nếu rớt mạng
      (c as any).options.reconnectPeriod = 2500;
      onOk(c, url);
    });
    c.on('error', () => {
      if (done) return;
      clearTimeout(to);
      try { c.end(true); } catch { /* bỏ qua */ }
      attempt();
    });
  };
  attempt();
}

function publish(ch: string, m: object, retain = false) {
  const c = net.client;
  if (!c || !c.connected) return;
  try {
    c.publish(topic(net.code, ch), JSON.stringify({ ...m, _sid: sid }),
      { qos: 0, retain });
  } catch { /* bỏ qua */ }
}

export function hostRoom(code: string, onReady: () => void,
                         onGuest: () => void, onErr: (s: string) => void,
                         _onCode?: (c: string) => void) {
  closeNet();
  net.role = 'host'; net.code = code.toUpperCase();
  let guestSeen = false, lastGuestAt = 0, closedFired = false;
  connectAny((c) => {
    c.subscribe(topic(code, 'guest'), { qos: 0 });
    const presence = () => publish('ctl',
      { t: 'presence', ts: Date.now() }, true);
    presence();
    every(3000, presence);
    onReady();
    c.on('message', (_t, payload) => {
      let m: any; try { m = JSON.parse(payload.toString()); } catch { return; }
      if (!m || m._sid === sid) return;
      lastGuestAt = Date.now();
      if (m.t === 'input') { net.remoteInput = m.inp; return; }
      if (m.t === 'ping') return;
      if (m.t === 'hello' && !guestSeen) {
        guestSeen = true; net.connected = true; onGuest();
      }
      net.onMessage?.(m);
    });
    every(2000, () => {
      if (guestSeen && !closedFired && Date.now() - lastGuestAt > 9000) {
        closedFired = true; net.connected = false; net.onClose?.();
      }
    });
    c.on('offline', () => net.onStatus?.('Mất mạng tạm thời, đang nối lại máy chủ phòng…'));
    c.on('connect', () => { c.subscribe(topic(code, 'guest'), { qos: 0 }); presence(); });
  }, () => onErr('Không nối được máy chủ phòng nào — kiểm tra mạng rồi THỬ LẠI.'));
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
  onStep?.('Đang tìm phòng ' + code + '…');
  connectAny((c) => {
    c.subscribe([topic(code, 'host'), topic(code, 'ctl')], { qos: 0 });
    onStep?.('Đã nối máy chủ, đang chờ chủ phòng xác nhận…');
    // phòng không tồn tại: không thấy presence retained trong 12 giây
    later(12000, () => fail('Không thấy phòng ' + code +
      ' — mã sai, hoặc chủ phòng đã thoát/chưa tạo xong. Kiểm tra lại mã rồi THỬ LẠI.'));
    const hello = () => { if (!started) publish('guest', { t: 'hello' }); };
    c.on('message', (_t, payload) => {
      let m: any; try { m = JSON.parse(payload.toString()); } catch { return; }
      if (!m || m._sid === sid) return;
      if (m.t === 'presence') {
        lastHostAt = Date.now();
        if (!joined) {
          joined = true; net.connected = true;
          onStep?.('Đã thấy phòng, đang vào…');
          hello();
          every(1200, hello);            // gửi lại tới khi nhận start
          onJoined();
        }
        return;
      }
      lastHostAt = Date.now();
      if (m.t === 'start') started = true;
      net.onMessage?.(m);
    });
    every(3000, () => publish('guest', { t: 'ping' }));
    every(2000, () => {
      if (joined && !closedFired && lastHostAt &&
          Date.now() - lastHostAt > 10000) {
        closedFired = true; net.connected = false; net.onClose?.();
      }
    });
    c.on('connect', () => {
      c.subscribe([topic(code, 'host'), topic(code, 'ctl')], { qos: 0 });
      if (joined && !started) hello();
    });
  }, () => fail('Không nối được máy chủ phòng nào — kiểm tra mạng rồi THỬ LẠI.'),
  onStep);
}

export function netSend(m: object) {
  if (!net.role) return;
  publish(net.role === 'host' ? 'host' : 'guest', m);
}
export function closeNet() {
  clearTimers();
  const c = net.client;
  if (c) {
    if (net.role === 'host' && c.connected) {
      try {
        c.publish(topic(net.code, 'ctl'), '', { qos: 0, retain: true });
      } catch { /* bỏ qua */ }
    }
    try { c.end(true); } catch { /* bỏ qua */ }
  }
  net.client = null; net.connected = false; net.role = null; net.broker = '';
}
export function roomLink(code: string): string {
  const u = new URL(location.href);
  u.search = '?room=' + code;
  return u.toString();
}
