export interface SaveData { unlocked: number; high: number; difficulty: number; v3?: boolean;
  settings: { sound: boolean; music: boolean; touchSize: number;
    quality: number; showFps: boolean } }
const KEY = 'chienBinhThep.v1';
export const save: SaveData = { unlocked: 1, high: 0, difficulty: 1,
  settings: { sound: true, music: true, touchSize: 2, quality: 0, showFps: false } };
try {
  const s = JSON.parse(localStorage.getItem(KEY) || 'null');
  if (s && typeof s === 'object') {
    save.unlocked = Math.min(8, Math.max(1, s.unlocked | 0 || 1));
    if (!s.v3) { // chuyển đổi save v2 (5 màn) sang v3 (8 màn)
      save.unlocked = [1, 3, 4, 5, 8][Math.min(5, Math.max(1, s.unlocked | 0 || 1)) - 1];
      save.v3 = true;
    }
    save.high = Math.max(0, Math.floor(Number(s.high) || 0));
    save.difficulty = Math.min(2, Math.max(0, (s.difficulty ?? 1) | 0));
    if (s.settings) {
      save.settings.sound = s.settings.sound !== false;
      save.settings.music = s.settings.music !== false;
      save.settings.touchSize = Math.min(2, Math.max(0, (s.settings.touchSize ?? 2) | 0));
      save.settings.quality = Math.min(2, Math.max(0, s.settings.quality | 0));
      save.settings.showFps = s.settings.showFps === true;
    }
  }
} catch { /* dữ liệu hỏng -> mặc định */ }
export function persist() { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* */ } }
addEventListener('pagehide', persist);
export function applyTouchSize() {
  document.documentElement.style.setProperty('--ts', String([.72, .88, 1.05][save.settings.touchSize]));
}
