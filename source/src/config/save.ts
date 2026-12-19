export interface SaveData { unlocked: number; high: number; difficulty: number;
  settings: { sound: boolean; music: boolean; touchSize: number } }
const KEY = 'chienBinhThep.v1';
export const save: SaveData = { unlocked: 1, high: 0, difficulty: 1,
  settings: { sound: true, music: true, touchSize: 2 } };
try {
  const s = JSON.parse(localStorage.getItem(KEY) || 'null');
  if (s && typeof s === 'object') {
    save.unlocked = Math.min(5, Math.max(1, s.unlocked | 0 || 1));
    save.high = Math.max(0, s.high | 0);
    save.difficulty = Math.min(2, Math.max(0, s.difficulty | 0));
    if (s.settings) {
      save.settings.sound = s.settings.sound !== false;
      save.settings.music = s.settings.music !== false;
      save.settings.touchSize = Math.min(2, Math.max(0, s.settings.touchSize | 0));
    }
  }
} catch { /* dữ liệu hỏng -> mặc định */ }
export function persist() { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* */ } }
export function applyTouchSize() {
  document.documentElement.style.setProperty('--ts', String([.72, .88, 1.05][save.settings.touchSize]));
}
