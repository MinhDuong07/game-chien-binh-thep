import { Peer, DataConnection } from 'peerjs';
import type { InputState } from '../entities/Player';

/** Online 2 người thật: WebRTC qua PeerJS cloud broker + TURN relay dự phòng
 *  (mạng 4G/CGNAT không nối trực tiếp được thì đi qua relay).
 *  Host chạy mô phỏng, khách gửi phím bấm, host gửi ảnh chụp trạng thái. */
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
  peer: null as Peer | null,
  conn: null as DataConnection | null,
};

const CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function makeCode(): string {
  let s = '';
  for (let i = 0; i < 6; i++) s += CHARS[Math.floor(Math.random() * CHARS.length)];
  return s;
}
const ICE = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
  { urls: 'turn:openrelay.metered.ca:80',
    username: 'openrelayproject', credential: 'openrelayproject' },
  { urls: 'turn:openrelay.metered.ca:443',
    username: 'openrelayproject', credential: 'openrelayproject' },
  { urls: 'turns:openrelay.metered.ca:443',
    username: 'openrelayproject', credential: 'openrelayproject' },
];
function peerOpts(): object {
  const q = new URLSearchParams(location.search);
  const host = q.get('peerhost');
  const base: any = { debug: 1, config: { iceServers: ICE } };
  if (host) return { ...base, host, port: Number(q.get('peerport') || 9000),
    path: q.get('peerpath') || '/', secure: q.get('peersecure') === '1' };
  return base;
}
let timers: number[] = [];
function later(ms: number, fn: () => void) { timers.push(window.setTimeout(fn, ms)); }
function clearTimers() { timers.forEach(clearTimeout); timers = []; }
function wire(conn: DataConnection) {
  net.conn = conn;
  conn.on('data', (d: any) => {
    if (d && d.t === 'input') net.remoteInput = d.inp;
    else net.onMessage?.(d);
  });
  conn.on('close', () => { net.connected = false; net.onClose?.(); });
  conn.on('error', (e: any) => net.onStatus?.('Lỗi kết nối: ' + (e?.type || e)));
}
const errText = (e: any, code = '') =>
  e?.type === 'peer-unavailable'
    ? 'Không thấy phòng ' + code + ' — mã sai, hoặc chủ phòng đã thoát. Kiểm tra lại mã rồi THỬ LẠI.'
  : e?.type === 'unavailable-id' ? 'Mã phòng trùng, đang đổi mã khác…'
  : ['network', 'server-error', 'socket-error', 'socket-closed'].includes(e?.type)
    ? 'Không nối được máy chủ phòng (mạng yếu/chặn). Kiểm tra mạng rồi THỬ LẠI.'
  : 'Không kết nối được (' + (e?.type || e) + '). Bấm THỬ LẠI.';

export function hostRoom(code: string, onReady: () => void,
                         onGuest: () => void, onErr: (s: string) => void,
                         onCode?: (c: string) => void, attempt = 0) {
  closeNet();
  net.role = 'host'; net.code = code;
  const peer = new Peer('cbt-' + code.toLowerCase(), peerOpts() as any);
  net.peer = peer;
  let opened = false;
  later(15000, () => {
    if (!opened && net.peer === peer)
      onErr('Tạo phòng quá lâu (15 giây) — mạng tới máy chủ phòng bị chặn. Bấm THỬ LẠI hoặc đổi mạng Wi-Fi/4G.');
  });
  peer.on('open', () => { opened = true; onReady(); });
  peer.on('connection', (conn) => {
    wire(conn);
    conn.on('open', () => { net.connected = true; onGuest(); });
  });
  peer.on('error', (e: any) => {
    if (e?.type === 'unavailable-id' && attempt < 3) {
      const c = makeCode(); onCode?.(c);
      hostRoom(c, onReady, onGuest, onErr, onCode, attempt + 1);
      return;
    }
    onErr(errText(e, code));
  });
  peer.on('disconnected', () => {
    net.onStatus?.('Mất tín hiệu máy chủ phòng, đang nối lại…');
    try { peer.reconnect(); } catch { /* bỏ qua */ }
  });
}
export function joinRoom(code: string, onJoined: () => void,
                         onErr: (s: string) => void,
                         onStep?: (s: string) => void) {
  closeNet();
  code = code.toUpperCase();
  net.role = 'guest'; net.code = code;
  onStep?.('Đang tìm phòng ' + code + '…');
  const peer = new Peer(peerOpts() as any);
  net.peer = peer;
  let joined = false, failed = false;
  const fail = (s: string) => { if (!joined && !failed) { failed = true; onErr(s); } };
  later(15000, () => fail(
    'Kết nối quá 15 giây chưa vào được phòng — mạng của một trong hai máy đang chặn kết nối. ' +
    'Bấm THỬ LẠI, hoặc đổi mạng (Wi-Fi/4G) rồi thử lại. Chủ phòng phải giữ màn hình chờ.'));
  peer.on('open', () => {
    onStep?.('Đã nối máy chủ phòng, đang bắt tay với chủ phòng…');
    const conn = peer.connect('cbt-' + code.toLowerCase(),
      { reliable: true, serialization: 'json' });
    wire(conn);
    conn.on('open', () => {
      joined = true; net.connected = true; clearTimers();
      onStep?.('Đã vào phòng!');
      netSend({ t: 'hello' });   // bắt tay: chủ phòng nhận hello mới gửi start
      onJoined();
    });
    conn.on('error', (e: any) => fail(errText(e, code)));
  });
  peer.on('error', (e: any) => fail(errText(e, code)));
  peer.on('disconnected', () => {
    if (!joined) { try { peer.reconnect(); } catch { /* bỏ qua */ } }
  });
}
export function netSend(m: object) {
  if (net.conn && net.conn.open) { try { net.conn.send(m); } catch { /* bỏ qua */ } }
}
export function closeNet() {
  clearTimers();
  try { net.conn?.close(); } catch { /* bỏ qua */ }
  try { net.peer?.destroy(); } catch { /* bỏ qua */ }
  net.peer = null; net.conn = null; net.connected = false; net.role = null;
}
export function roomLink(code: string): string {
  const u = new URL(location.href);
  u.search = '?room=' + code;
  return u.toString();
}
