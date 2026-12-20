/** Cảm ứng: joystick VÒNG TRÒN 360° (núm theo ngón, chia 8 hướng ngắm,
 *  kéo xuống nằm, xuống+B tụt sàn) + nút A bắn / B nhảy-bom. Đa điểm chạm. */
export const touch = { x: 0, y: 0, rawX: 0, rawY: 0, shoot: false, jump: false, lock: false, used: false };

/** Thả mọi trạng thái cảm ứng (khi mở modal/pause): ngón đang giữ joystick
 *  hay nút bắn mà giao diện ẩn đi thì pointerup không tới -> kẹt phím,
 *  nút menu không nhận chạm. Gọi mỗi lần mở modal. */
export function resetTouch() {
  touch.x = 0; touch.y = 0; touch.rawX = 0; touch.rawY = 0;
  touch.shoot = false; touch.jump = false; touch.lock = false;
  document.querySelectorAll('.tbtn.on').forEach(el => el.classList.remove('on'));
  const dpad = document.getElementById('dpad');
  if (dpad) { dpad.dataset.dir = '';
    const knob = dpad.querySelector('.knob') as HTMLElement | null;
    if (knob) knob.style.transform = 'translate(-50%,-50%)'; }
}

/** Bố cục nút theo visualViewport thật (iOS Safari thanh địa chỉ co/giãn,
 *  Samsung Internet thanh bên, notch): nút không bao giờ bị cắt mép.
 *  position:fixed theo layout viewport là nguyên nhân nút B lòi khỏi màn. */
export function layoutControls() {
  const vv = window.visualViewport;
  const w = vv ? vv.width : innerWidth, h = vv ? vv.height : innerHeight;
  const ox = vv ? vv.offsetLeft : 0, oy = vv ? vv.offsetTop : 0;
  const ts = parseFloat(getComputedStyle(document.documentElement)
    .getPropertyValue('--ts')) || 1;
  const game = document.getElementById('game');
  if (game) { game.style.left = ox + 'px'; game.style.top = oy + 'px';
    game.style.width = w + 'px'; game.style.height = h + 'px';
    game.style.right = 'auto'; game.style.bottom = 'auto'; }
  const place = (id: string, cx: number, cy: number, size?: number) => {
    const el = document.getElementById(id); if (!el) return;
    const ew = size ?? el.offsetWidth, eh = size ?? el.offsetHeight;
    const x = Math.min(Math.max(ox + 4, ox + cx - ew / 2), ox + w - ew - 4);
    const y = Math.min(Math.max(oy + 4, oy + cy - eh / 2), oy + h - eh - 4);
    el.style.left = x + 'px'; el.style.top = y + 'px';
    el.style.right = 'auto'; el.style.bottom = 'auto';
    if (size) { el.style.width = size + 'px'; el.style.height = size + 'px'; }
  };
  const dpad = 92 * ts, btn = 54 * ts; // v5.8: hình nhỏ hơn hẳn, vùng chạm ẩn giữ nguyên
  // v5.9: người chơi muốn cần di chuyển xích ra mép trái cho dễ nhìn map:
  // mép trái vòng cần cách safe-area ~20px (trước ~66px), vùng chạm ẩn
  // vẫn rộng ra ngoài nên vẫn bấm trúng dễ.
  const cs = getComputedStyle(document.documentElement);
  const inset = (v: string) => parseFloat(cs.getPropertyValue(v)) || 0;
  const sal = inset('--sal'), sar = inset('--sar'), sab = inset('--sab'), sat = inset('--sat');
  place('dpad', sal + 20 + dpad / 2, h - sab - 40 - 64 * ts, dpad);
  place('btnShoot', w - sar - 48 - btn - 16 * ts, h - sab - 44 - btn / 2, btn); // A xanh dưới
  place('btnJump', w - sar - 48 - btn / 2, h - sab - 44 - btn - 22 * ts, btn);  // B cam trên
  const pause = document.getElementById('btnPause');
  if (pause) { pause.style.left = (ox + w / 2) + 'px';
    pause.style.top = (oy + 6 + sat) + 'px'; }
  place('btnFull', w - sar - 29, 27 + sat);
  const hint = document.getElementById('rotateHint');
  if (hint) hint.style.top = (oy + 52 + sat) + 'px';
}

export function bindTouch(onFirstTouch: () => void) {
  layoutControls();
  let layoutTimer = 0;
  const relayout = () => { layoutControls();
    clearTimeout(layoutTimer);
    layoutTimer = window.setTimeout(layoutControls, 120); };
  addEventListener('resize', relayout);
  addEventListener('orientationchange', relayout);
  window.visualViewport?.addEventListener('resize', relayout);
  window.visualViewport?.addEventListener('scroll', relayout);
  const dpad = document.getElementById('dpad')!;
  const knobEl = dpad.querySelector('.knob') as HTMLElement | null;
  let dpadId: number | null = null;
  let dpadRect: DOMRect | null = null;   // cache: getBoundingClientRect mỗi
  // pointermove ép layout lại trên điện thoại -> giật khi giữ cần
  const move = (e: PointerEvent) => {
    const r = dpadRect ?? (dpadRect = dpad.getBoundingClientRect());
    let dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
    let dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
    const m = Math.hypot(dx, dy);
    if (m > 1) { dx /= m; dy /= m; }
    touch.rawX = dx; touch.rawY = dy;
    // núm theo ngón qua transform (compositor, không repaint bóng đổ)
    if (knobEl) knobEl.style.transform =
      `translate(calc(-50% + ${dx * r.width * .29}px), calc(-50% + ${dy * r.width * .29}px))`;
    if (m < .18) { touch.x = 0; touch.y = 0; dpad.dataset.dir = ''; return; }
    // chia 8 cung 45°: trượt ngón quanh tâm là đổi hướng/chéo mượt
    const sector = Math.round(Math.atan2(dy, dx) / (Math.PI / 4));
    const dirs: [number, number, string][] = [
      [1, 0, 'r'], [1, 1, 'dr'], [0, 1, 'd'], [-1, 1, 'dl'],
      [-1, 0, 'l'], [-1, -1, 'ul'], [0, -1, 'u'], [1, -1, 'ur']];
    const d = dirs[((sector % 8) + 8) % 8];
    touch.x = d[0]; touch.y = d[1]; dpad.dataset.dir = d[2];
  };
  dpad.addEventListener('pointerdown', e => { e.preventDefault(); onFirstTouch();
    dpadId = e.pointerId; dpadRect = dpad.getBoundingClientRect(); dpad.classList.add('on');
    try { dpad.setPointerCapture(e.pointerId); } catch { /* noop */ }
    move(e); });
  // v5.6: lấy mẫu chạm mới nhất trong loạt coalesced events (Android
  // Chrome/Samsung gom nhiều mẫu vào một sự kiện — lấy mẫu đầu là thêm
  // trễ cảm ứng; iOS Safari không có API này thì dùng chính sự kiện).
  const latest = (e: PointerEvent) => {
    const evs = (e as any).getCoalescedEvents?.();
    return evs && evs.length ? evs[evs.length - 1] : e;
  };
  dpad.addEventListener('pointermove', e => {
    if (e.pointerId === dpadId) move(latest(e)); });
  addEventListener('pointermove', e => {
    if (dpadId !== null && e.pointerId === dpadId) move(latest(e));
  }, { passive: false });
  const end = (e: PointerEvent) => { if (e.pointerId === dpadId) {
    dpadId = null; dpad.classList.remove('on'); touch.x = 0; touch.y = 0; touch.rawX = 0; touch.rawY = 0;
    dpad.dataset.dir = ''; if (knobEl) knobEl.style.transform = 'translate(-50%,-50%)'; } };
  dpad.addEventListener('pointerup', end); dpad.addEventListener('pointercancel', end);
  dpad.addEventListener('lostpointercapture', () => {
    dpadId = null; dpad.classList.remove('on'); touch.x = 0; touch.y = 0; touch.rawX = 0; touch.rawY = 0;
    dpad.dataset.dir = ''; });
  const btn = (id: string, set: (v: boolean) => void) => {
    const el = document.getElementById(id)!; const ids = new Set<number>();
    el.addEventListener('pointerdown', e => { e.preventDefault(); onFirstTouch();
      ids.add(e.pointerId);
      try { el.setPointerCapture(e.pointerId); } catch { /* noop */ }
      el.classList.add('on'); set(true); });
    const off = (e: PointerEvent) => { ids.delete(e.pointerId);
      if (!ids.size) { el.classList.remove('on'); set(false); } };
    el.addEventListener('pointerup', off); el.addEventListener('pointercancel', off);
    el.addEventListener('lostpointercapture', off);
  };
  for (const id of ['dpad', 'btnShoot', 'btnJump', 'btnPause', 'btnFull']) {
    const el = document.getElementById(id);
    el?.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
    el?.addEventListener('touchmove', e => e.preventDefault(), { passive: false });
  }
  btn('btnShoot', v => touch.shoot = v);   // nút A
  btn('btnJump', v => touch.jump = v);     // nút B
  // last-input modality: laptop cảm ứng chạm 1 lần không dính nút cảm ứng
  // vĩnh viễn; gõ phím/dùng chuột là ẩn, chạm màn hình là hiện lại.
  addEventListener('pointerdown', e => {
    if (e.pointerType === 'touch') { document.body.classList.add('touch'); touch.used = true; }
    else if (e.pointerType === 'mouse') document.body.classList.remove('touch');
  }, { passive: true });
  addEventListener('keydown', () => document.body.classList.remove('touch'));
  // ngón tay rời màn hình ở bất cứ đâu cũng thả trạng thái (chống kẹt)
  addEventListener('pointerup', () => {
    if (!document.body.classList.contains('playing')) resetTouch();
  }, { passive: true });
  if (matchMedia('(pointer:coarse)').matches && !matchMedia('(any-pointer:fine)').matches) document.body.classList.add('touch');
  // v5.7: khóa màn hình/chuyển app/mất focus giữa lúc giữ cần: pointerup
  // không bao giờ tới, touch.x kẹt hướng cũ và nhịp tim phím gửi hướng đó
  // mãi -> máy bỏ không nhân vật vẫn tự chạy. Mất focus là thả hết.
  const releaseAll = () => { dpadId = null; dpad.classList.remove('on'); resetTouch(); };
  addEventListener('blur', releaseAll);
  addEventListener('pagehide', releaseAll);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) releaseAll();
  });
}
export function toast(msg: string) {
  const t = document.getElementById('toast'); if (!t) return;
  t.textContent = msg; t.style.opacity = '1';
  clearTimeout((t as unknown as { _h: number })._h);
  (t as unknown as { _h: number })._h =
    window.setTimeout(() => t.style.opacity = '0', 2400);
}
