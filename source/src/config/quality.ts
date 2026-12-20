import { save } from './save';

/** Chất lượng đồ họa: 0=Tự động, 1=Cao, 2=Thấp (cài đặt người chơi).
 *  Tự động: FPS trung bình <45 trong ~2,5 giây -> hạ xuống Thấp
 *  (ít hạt, tắt lớp nền giữa, tắt rung màn hình, địch ít hơn).
 *  Điện thoại yếu/iOS Safari được ưu tiên mượt hơn đẹp. */
const weakDevice = (navigator.hardwareConcurrency || 8) <= 4 ||
  ((navigator as unknown as { deviceMemory?: number }).deviceMemory || 8) <= 4;
// v5.4: điện thoại (Android/iOS) mặc định Tự động = Thấp trước, mượt đã
// rồi tự nâng Cao khi FPS bền >55 — trước đây máy 8 nhân vẫn chạy Cao và
// giật dù FPS counter hiện 59-60 (frame time không đều).
const mobileUA = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
  matchMedia('(pointer:coarse)').matches;
export const qual = {
  // máy yếu mặc định chạy mức thấp ngay từ đầu (cài đặt Tự động)
  low: (weakDevice || mobileUA) && save.settings.quality === 0,
  fps: 60,
  _ema: 60,
  _lowSince: 0,
  _highSince: 0,
  _decided: false,
  /** gọi mỗi frame với delta ms; trả true nếu vừa đổi mức chất lượng */
  _lastNow: 0,
  update(_deltaMs: number, now: number): boolean {
    // đo bằng đồng hồ thật (delta của Phaser bị smoothStep làm mượt, che lag)
    const real = this._lastNow ? now - this._lastNow : 0;
    this._lastNow = now;
    if (real > 0 && real < 250) {
      const inst = 1000 / real;
      this._ema += (inst - this._ema) * .05;
      this.fps = Math.round(this._ema);
    }
    const setting = save.settings.quality;
    let want = this.low;
    if (setting === 1) want = false;
    else if (setting === 2) want = true;
    else if (!this.low) {
      if (this._ema < 45) {
        if (!this._lowSince) this._lowSince = now;
        else if (now - this._lowSince > 2000) want = true;
      } else this._lowSince = 0;
    } else if (!weakDevice && this._ema > 55) {
      if (!this._highSince) this._highSince = now;
      else if (now - this._highSince > 4000) want = false;
    } else this._highSince = 0;
    if (want !== this.low) { this.low = want; this._decided = true; return true; }
    return false;
  },
  /** áp dụng ngay khi đổi cài đặt trong menu */
  refresh(): boolean {
    const setting = save.settings.quality;
    const want = setting === 2 ? true : setting === 1 ? false : this.low;
    if (want !== this.low) { this.low = want; return true; }
    return false;
  },
  label(): string {
    return ['TỰ ĐỘNG', 'CAO', 'THẤP'][save.settings.quality] +
      (save.settings.quality === 0 && this.low ? ' (đang thấp)' : '');
  },
};

export const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const isMobile = isIOS || /Android|Mobile/i.test(navigator.userAgent) ||
  matchMedia('(pointer:coarse)').matches;
