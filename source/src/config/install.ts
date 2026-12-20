/** Nút TẢI GAME: cài như ứng dụng trên mọi trình duyệt.
 *  Chrome/Edge/Samsung: beforeinstallprompt. iOS Safari: hướng dẫn
 *  Chia sẻ → Thêm vào Màn hình chính. Còn lại: tải gói offline .zip. */
import { toast } from './touch';

interface BIPEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: string }>;
}
let deferred: BIPEvent | null = null;
let installed = false;

export function isStandalone() {
  return matchMedia('(display-mode: standalone)').matches ||
    matchMedia('(display-mode: fullscreen)').matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true;
}
export function isIOSDevice() {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}
function refreshBtn() {
  const b = document.getElementById('btnInstall');
  if (!b) return;
  if (installed || isStandalone()) {
    b.style.display = 'none';   // đã tải/cài rồi: không hiện gì hết
    b.textContent = '';
  } else {
    b.style.display = '';
    b.textContent = '⬇ TẢI GAME';
    b.classList.remove('done');
  }
}
function showGuide() {
  const g = document.getElementById('installGuide');
  if (!g) return;
  const ios = isIOSDevice();
  const body = document.getElementById('installGuideBody');
  if (body) body.innerHTML = ios
    ? 'Trên <b>iPhone/iPad (Safari)</b>:<br>1. Bấm nút <b>Chia sẻ</b> ⬆ trên thanh trình duyệt<br>' +
      '2. Chọn <b>Thêm vào Màn hình chính</b><br>3. Bấm <b>Thêm</b> — biểu tượng game hiện ' +
      'trên màn hình, mở là chơi toàn màn hình; đã tải đủ một lần thì chơi được cả khi mất mạng.'
    : 'Trình duyệt này chưa hỗ trợ cài trực tiếp.<br>' +
      'Bạn có thể <b>tải gói game offline (.zip)</b> bên dưới, giải nén rồi mở ' +
      '<b>index.html</b> để chơi không cần mạng.<br>' +
      'Hoặc mở link bằng <b>Chrome / Edge / Samsung Internet</b> rồi bấm TẢI GAME để cài như ứng dụng.';
  g.classList.add('show');
}
export async function doInstall() {
  if (installed || isStandalone()) { refreshBtn(); return; }
  if (deferred) {
    const ev = deferred; deferred = null;
    try {
      await ev.prompt();
      const choice = await ev.userChoice;
      if (choice.outcome === 'accepted') { installed = true; refreshBtn(); }
      else refreshBtn();
    } catch { showGuide(); }
    return;
  }
  showGuide();
}
export function bindInstall() {
  addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    deferred = e as BIPEvent;
    refreshBtn();
  });
  addEventListener('appinstalled', () => { installed = true; refreshBtn(); });
  document.getElementById('btnInstall')?.addEventListener('pointerdown', e => {
    e.preventDefault(); doInstall();
  });
  addEventListener('cbt-install', () => doInstall());
  const closeGuide = () =>
    document.getElementById('installGuide')?.classList.remove('show');
  document.getElementById('installClose')?.addEventListener('pointerdown', e => {
    e.preventDefault(); closeGuide();
  });
  document.getElementById('installGuide')?.addEventListener('pointerdown', e => {
    if (e.target === e.currentTarget) closeGuide();
  });
  addEventListener('keydown', e => { if (e.code === 'Escape') closeGuide(); });
  refreshBtn();
}
export const installState = () => ({
  standalone: isStandalone(), ios: isIOSDevice(),
  canPrompt: !!deferred, installed,
  btn: document.getElementById('btnInstall')?.textContent ?? '',
});
