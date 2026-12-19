/** Cảm ứng kiểu máy 4 nút: D-pad chữ thập 8 hướng (trượt chéo được)
 *  + nút A (bắn) / B (nhảy, màn trên xuống = bom). Đa điểm chạm. */
export const touch = { x: 0, y: 0, rawX: 0, rawY: 0, shoot: false, jump: false, lock: false, used: false };

/** Thả mọi trạng thái cảm ứng (khi mở modal/pause): ngón đang giữ joystick
 *  hay nút bắn mà giao diện ẩn đi thì pointerup không tới -> kẹt phím,
 *  nút menu không nhận chạm. Gọi mỗi lần mở modal. */
export function resetTouch() {
  touch.x = 0; touch.y = 0; touch.rawX = 0; touch.rawY = 0;
  touch.shoot = false; touch.jump = false; touch.lock = false;
  document.querySelectorAll('.tbtn.on').forEach(el => el.classList.remove('on'));
  const dpad = document.getElementById('dpad');
  if (dpad) dpad.dataset.dir = '';
}

export function bindTouch(onFirstTouch: () => void) {
  const dpad = document.getElementById('dpad')!;
  let dpadId: number | null = null;
  const move = (e: PointerEvent) => {
    const r = dpad.getBoundingClientRect();
    let dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
    let dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
    const m = Math.hypot(dx, dy);
    if (m > 1) { dx /= m; dy /= m; }
    touch.rawX = dx; touch.rawY = dy;
    if (m < .22) { touch.x = 0; touch.y = 0; dpad.dataset.dir = ''; return; }
    // chia 8 cung 45°: trượt ngón quanh tâm là đổi hướng/chéo mượt
    const sector = Math.round(Math.atan2(dy, dx) / (Math.PI / 4));
    const dirs: [number, number, string][] = [
      [1, 0, 'r'], [1, 1, 'dr'], [0, 1, 'd'], [-1, 1, 'dl'],
      [-1, 0, 'l'], [-1, -1, 'ul'], [0, -1, 'u'], [1, -1, 'ur']];
    const d = dirs[((sector % 8) + 8) % 8];
    touch.x = d[0]; touch.y = d[1]; dpad.dataset.dir = d[2];
  };
  dpad.addEventListener('pointerdown', e => { e.preventDefault(); onFirstTouch();
    dpadId = e.pointerId;
    try { dpad.setPointerCapture(e.pointerId); } catch { /* noop */ }
    move(e); });
  dpad.addEventListener('pointermove', e => { if (e.pointerId === dpadId) move(e); });
  const end = (e: PointerEvent) => { if (e.pointerId === dpadId) {
    dpadId = null; touch.x = 0; touch.y = 0; touch.rawX = 0; touch.rawY = 0;
    dpad.dataset.dir = ''; } };
  dpad.addEventListener('pointerup', end); dpad.addEventListener('pointercancel', end);
  dpad.addEventListener('lostpointercapture', () => {
    dpadId = null; touch.x = 0; touch.y = 0; touch.rawX = 0; touch.rawY = 0;
    dpad.dataset.dir = ''; });
  const btn = (id: string, set: (v: boolean) => void) => {
    const el = document.getElementById(id)!;
    el.addEventListener('pointerdown', e => { e.preventDefault(); onFirstTouch();
      try { el.setPointerCapture(e.pointerId); } catch { /* noop */ }
      el.classList.add('on'); set(true); });
    const off = () => { el.classList.remove('on'); set(false); };
    el.addEventListener('pointerup', off); el.addEventListener('pointercancel', off);
    el.addEventListener('lostpointercapture', off);
  };
  btn('btnShoot', v => touch.shoot = v);   // nút A
  btn('btnJump', v => touch.jump = v);     // nút B
  addEventListener('pointerdown', e => {
    if (e.pointerType === 'touch') { document.body.classList.add('touch'); touch.used = true; }
  }, { passive: true });
  // ngón tay rời màn hình ở bất cứ đâu cũng thả trạng thái (chống kẹt)
  addEventListener('pointerup', () => {
    if (!document.body.classList.contains('playing')) resetTouch();
  }, { passive: true });
  if (matchMedia('(pointer:coarse)').matches) document.body.classList.add('touch');
}
export function toast(msg: string) {
  const t = document.getElementById('toast')!;
  t.textContent = msg; t.style.opacity = '1';
  clearTimeout((t as unknown as { _h: number })._h);
  (t as unknown as { _h: number })._h =
    window.setTimeout(() => t.style.opacity = '0', 2400);
}
