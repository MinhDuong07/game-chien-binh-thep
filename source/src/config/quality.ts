import { save } from './save';

/** Chất lượng đồ họa 3 tầng (v5.9): tier 0=Thấp, 1=Trung, 2=Cao.
 *  Cài đặt người chơi: 0=Tự động, 1=Cao, 2=Thấp.
 *  Tự động đo FPS thật (đồng hồ thật, không delta đã làm mượt):
 *  máy yếu bắt đầu Thấp, điện thoại bắt đầu Trung, FPS bền >57 nâng
 *  dần, FPS <50 hạ dần, <38 hạ thẳng Thấp. Ưu tiên mượt + đỡ nóng/pin
 *  trên máy yếu; VFX/parallax/địch co theo tier. */
const iosUA = /iP(hone|ad|od)/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
// iOS Safari kẹp hardwareConcurrency 4/8 ngẫu nhiên: không dùng để kết luận máy yếu
const weakDevice = !iosUA && ((navigator.hardwareConcurrency || 8) <= 4 ||
  ((navigator as unknown as { deviceMemory?: number }).deviceMemory || 8) <= 4);
const mobileUA = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
  (matchMedia('(pointer:coarse)').matches && !matchMedia('(any-pointer:fine)').matches);
const startTier = save.settings.quality === 2 ? 0
  : save.settings.quality === 1 ? 2
  : weakDevice ? 0 : mobileUA ? 1 : 2;
export const qual = {
  tier: startTier,
  low: startTier === 0,
  /** hệ số số hạt VFX theo tier */
  fx: [0.25, 0.6, 1][startTier],
  fps: 60,
  _ema: 60,
  _since: 0, _dir: 0,
  _lastNow: 0,
  _apply(tier: number): boolean {
    tier = Math.max(0, Math.min(2, tier));
    if (tier === this.tier) return false;
    this.tier = tier; this.low = tier === 0;
    this.fx = [0.25, 0.6, 1][tier];
    return true;
  },
  /** gọi mỗi frame; trả true nếu vừa đổi tier */
  update(_deltaMs: number, now: number, allowUpgrade = true): boolean {
    const real = this._lastNow ? now - this._lastNow : 0;
    this._lastNow = now;
    if (real > 1000) this._since = 0;  // pause/chuyển tab dài: bỏ timer cũ
    if (real > 0) {
      const inst = 1000 / Math.min(real, 250);  // kẹp thay vì bỏ: lag nặng vẫn hạ tier
      this._ema += (inst - this._ema) * .05;
      this.fps = Math.round(this._ema);
    }
    const setting = save.settings.quality;
    if (setting === 1) return this._apply(2);
    if (setting === 2) return this._apply(0);
    // tự động: hạ nhanh khi đuối, nâng chậm khi bền (tránh nhảy tier)
    if (this._ema < 38 && this.tier > 0) { this._since = 0; return this._apply(0); }
    if (this._ema < 50 && this.tier > 0) {
      if (!this._since || this._dir !== -1) { this._since = now; this._dir = -1; }
      else if (now - this._since > 2000) { this._since = 0; return this._apply(this.tier - 1); }
    } else if (allowUpgrade && this._ema > 57 && this.tier < (weakDevice ? 1 : 2)) {
      if (!this._since || this._dir !== 1) { this._since = now; this._dir = 1; }
      else if (now - this._since > 5000) { this._since = 0; return this._apply(this.tier + 1); }
    } else this._since = 0;
    return false;
  },
  /** áp dụng ngay khi đổi cài đặt trong menu */
  refresh(): boolean {
    const setting = save.settings.quality;
    return this._apply(setting === 2 ? 0 : setting === 1 ? 2 : this.tier);
  },
  label(): string {
    return ['TỰ ĐỘNG', 'CAO', 'THẤP'][save.settings.quality] +
      (save.settings.quality === 0
        ? ' (' + ['đang thấp', 'đang trung', 'đang cao'][this.tier] + ')' : '');
  },
};

export const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const isMobile = isIOS || /Android|Mobile/i.test(navigator.userAgent) ||
  matchMedia('(pointer:coarse)').matches;
