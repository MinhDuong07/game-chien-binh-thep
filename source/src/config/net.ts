import { Peer, DataConnection } from 'peerjs';
import type { InputState } from '../entities/Player';

/** Online 2 người thật: WebRTC qua PeerJS cloud broker (miễn phí).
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
function peerOpts(): object {
  const q = new URLSearchParams(location.search);
  const host = q.get('peerhost');
  if (host) return { host, port: Number(q.get('peerport') || 9000),
    path: q.get('peerpath') || '/', secure: q.get('peersecure') === '1' };
  return {};   // PeerJS cloud mặc định
}
function wire(conn: DataConnection) {
  net.conn = conn;
  conn.on('data', (d: any) => {
    if (d && d.t === 'input') net.remoteInput = d.inp;
    else net.onMessage?.(d);
  });
  conn.on('close', () => { net.connected = false; net.onClose?.(); });
  conn.on('error', (e: any) => net.onStatus?.('Lỗi kết nối: ' + (e?.type || e)));
}
export function hostRoom(code: string, onReady: () => void,
                         onGuest: () => void, onErr: (s: string) => void) {
  closeNet();
  net.role = 'host'; net.code = code;
  const peer = new Peer('cbt-' + code.toLowerCase(), peerOpts() as any);
  net.peer = peer;
  peer.on('open', () => onReady());
  peer.on('connection', (conn) => {
    wire(conn);
    conn.on('open', () => { net.connected = true; onGuest(); });
  });
  peer.on('error', (e: any) => onErr(e?.type === 'unavailable-id'
    ? 'Mã phòng trùng, thử tạo lại' : 'Không tạo được phòng (' + (e?.type || e) + ')'));
  peer.on('disconnected', () => { try { peer.reconnect(); } catch { /* bỏ qua */ } });
}
export function joinRoom(code: string, onJoined: () => void,
                         onErr: (s: string) => void) {
  closeNet();
  net.role = 'guest'; net.code = code.toUpperCase();
  const peer = new Peer(peerOpts() as any);
  net.peer = peer;
  peer.on('open', () => {
    const conn = peer.connect('cbt-' + code.toLowerCase(),
      { reliable: true, serialization: 'json' });
    wire(conn);
    conn.on('open', () => { net.connected = true; onJoined(); });
  });
  peer.on('error', (e: any) => onErr(e?.type === 'peer-unavailable'
    ? 'Không thấy phòng ' + code.toUpperCase() + ' — kiểm tra lại mã, chủ phòng phải đang chờ'
    : 'Không vào được phòng (' + (e?.type || e) + ')'));
  peer.on('disconnected', () => { try { peer.reconnect(); } catch { /* bỏ qua */ } });
}
export function netSend(m: object) {
  if (net.conn && net.conn.open) { try { net.conn.send(m); } catch { /* bỏ qua */ } }
}
export function closeNet() {
  try { net.conn?.close(); } catch { /* bỏ qua */ }
  try { net.peer?.destroy(); } catch { /* bỏ qua */ }
  net.peer = null; net.conn = null; net.connected = false; net.role = null;
}
export function roomLink(code: string): string {
  const u = new URL(location.href);
  u.search = '?room=' + code;
  return u.toString();
}
