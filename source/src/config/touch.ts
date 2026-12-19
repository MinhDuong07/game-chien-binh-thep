/** Trạng thái cảm ứng dùng chung: D-pad 8 hướng + nút BẮN/NHẢY đa điểm chạm. */
export const touch = { x: 0, y: 0, rawX: 0, rawY: 0, shoot: false, jump: false, lock: false, used: false };
export function bindTouch(onFirstTouch: () => void) {
  const dpad = document.getElementById('dpad')!;
  const knob = document.getElementById('dpadKnob')!;
  let dpadId: number | null = null;
  const move = (e: PointerEvent) => {
    const r = dpad.getBoundingClientRect();
    let dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
    let dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
    const m = Math.hypot(dx, dy); if (m > 1) { dx /= m; dy /= m; }
    touch.rawX = dx; touch.rawY = dy;
    knob.style.left = (50 + dx * 30) + '%'; knob.style.top = (50 + dy * 30) + '%';
    if (m < .16) { touch.x = 0; touch.y = 0; }
    else {
      touch.x = Math.abs(dx) > .27 ? Math.sign(dx) : 0;
      touch.y = Math.abs(dy) > .27 ? Math.sign(dy) : 0;
    }
  };
  dpad.addEventListener('pointerdown', e => { e.preventDefault(); onFirstTouch();
    dpadId = e.pointerId; dpad.setPointerCapture(e.pointerId); move(e); });
  dpad.addEventListener('pointermove', e => { if (e.pointerId === dpadId) move(e); });
  const end = (e: PointerEvent) => { if (e.pointerId === dpadId) {
    dpadId = null; touch.x = 0; touch.y = 0; touch.rawX = 0; touch.rawY = 0; knob.style.left = '50%'; knob.style.top = '50%'; } };
  dpad.addEventListener('pointerup', end); dpad.addEventListener('pointercancel', end);
  const btn = (id: string, set: (v: boolean) => void) => {
    const el = document.getElementById(id)!;
    el.addEventListener('pointerdown', e => { e.preventDefault(); onFirstTouch();
      el.setPointerCapture(e.pointerId); el.classList.add('on'); set(true); });
    const off = () => { el.classList.remove('on'); set(false); };
    el.addEventListener('pointerup', off); el.addEventListener('pointercancel', off);
  };
  btn('btnShoot', v => touch.shoot = v);
  btn('btnJump', v => touch.jump = v);
  const lockEl = document.getElementById('btnLock');
  if (lockEl) btn('btnLock', v => touch.lock = v);
  addEventListener('pointerdown', e => {
    if (e.pointerType === 'touch') { document.body.classList.add('touch'); touch.used = true; }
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
