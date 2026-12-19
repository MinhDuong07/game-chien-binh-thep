import Phaser from 'phaser';
import { W, H, GY, STAGES, DIFFS, VERSION } from '../config/game';
import { save, persist, applyTouchSize } from '../config/save';
import { sfx, startMusic } from '../config/audio';

interface Item { label: string; act: () => void; disabled?: boolean }

export class MenuScene extends Phaser.Scene {
  private mode: 'title' | 'levels' | 'help' | 'settings' = 'title';
  private sel = 0;
  private ui!: Phaser.GameObjects.Container;
  private far!: Phaser.GameObjects.TileSprite;
  private mid!: Phaser.GameObjects.TileSprite;

  constructor() { super('Menu'); }

  create(data: { mode?: MenuScene['mode'] }) {
    this.mode = data.mode ?? 'title'; this.sel = 0;
    document.body.classList.remove('playing');
    this.far = this.add.tileSprite(0, 0, W, H, 'bg0_far').setOrigin(0).setDepth(-3);
    this.mid = this.add.tileSprite(0, 0, W, H, 'bg0_mid').setOrigin(0).setDepth(-2);
    const ground = this.add.tileSprite(0, GY, W, H - GY, 'ground0').setOrigin(0).setDepth(-1);
    ground.tilePositionY = 0;
    // lính minh họa hai bên
    const hero = this.add.sprite(128, GY, 'player', 3).setOrigin(.5, 1).setScale(1.5).setDepth(2);
    hero.play('player-run');
    const arm = this.add.image(140, GY - 70, 'arm').setOrigin(.1, .5).setScale(1.5)
      .setRotation(-.5).setDepth(3);
    this.tweens.add({ targets: arm, rotation: -.38, duration: 900, yoyo: true, repeat: -1 });
    this.add.sprite(832, GY, 'shooter', 0).setOrigin(.5, 1).setScale(1.5)
      .setFlipX(true).setDepth(2);
    this.add.image(820, GY - 70, 'arm').setOrigin(.1, .5).setScale(1.5)
      .setRotation(Math.PI - .15).setFlipY(true).setDepth(3);
    this.ui = this.add.container(0, 0).setDepth(10);
    this.draw();
    this.input.keyboard?.on('keydown', (e: KeyboardEvent) => this.onKey(e.code));
    this.input.once('pointerdown', () => { if (save.settings.music) startMusic(this, 0); });
  }
  update(_t: number, delta: number) {
    this.far.tilePositionX += delta * .012;
    this.mid.tilePositionX += delta * .03;
  }
  private items(): Item[] {
    const s = save.settings;
    switch (this.mode) {
      case 'title': return [
        { label: '▶ CHƠI MỚI', act: () => this.startRun(0) },
        { label: 'CHỌN MÀN', act: () => this.goto('levels') },
        { label: 'ĐỘ KHÓ: ' + DIFFS[save.difficulty].name.toUpperCase(), act: () => {
          save.difficulty = (save.difficulty + 1) % 3; persist(); this.draw(); } },
        { label: 'HƯỚNG DẪN', act: () => this.goto('help') },
        { label: 'CÀI ĐẶT', act: () => this.goto('settings') }];
      case 'levels': {
        const items: Item[] = STAGES.map((st, i) => ({
          label: (i + 1 <= save.unlocked ? '' : '🔒 ') + st.name,
          disabled: i + 1 > save.unlocked, act: () => this.startRun(i) }));
        items.push({ label: '← QUAY LẠI', act: () => this.goto('title', 1) });
        return items;
      }
      case 'help': return [{ label: '← QUAY LẠI', act: () => this.goto('title', 3) }];
      case 'settings': return [
        { label: 'ÂM THANH: ' + (s.sound ? 'BẬT' : 'TẮT'), act: () => {
          s.sound = !s.sound; persist(); this.draw(); } },
        { label: 'NHẠC NỀN: ' + (s.music ? 'BẬT' : 'TẮT'), act: () => {
          s.music = !s.music; persist();
          if (s.music) startMusic(this, 0); else this.registry.get('music')?.stop();
          this.draw(); } },
        { label: 'NÚT CẢM ỨNG: ' + ['NHỎ', 'VỪA', 'TO'][s.touchSize], act: () => {
          s.touchSize = (s.touchSize + 1) % 3; persist(); applyTouchSize(); this.draw(); } },
        { label: 'ĐỘ KHÓ: ' + DIFFS[save.difficulty].name.toUpperCase(), act: () => {
          save.difficulty = (save.difficulty + 1) % 3; persist(); this.draw(); } },
        { label: '← QUAY LẠI', act: () => this.goto('title', 4) }];
    }
  }
  private goto(mode: MenuScene['mode'], sel = 0) { this.mode = mode; this.sel = sel; this.draw(); }
  private startRun(stage: number) {
    const d = DIFFS[save.difficulty];
    this.registry.set('run', { score: 0, lives: d.lives, continues: 3,
      nextExtra: 20000, weapon: '', rapid: false });
    sfx(this, 'pickup');
    this.scene.start('Game', { stage });
  }
  private txt(x: number, y: number, s: string, size: number, color = '#ffffff',
              bold = true) {
    const t = this.add.text(x, y, s, { fontFamily: '"Segoe UI",Arial,sans-serif',
      fontSize: size + 'px', color, fontStyle: bold ? 'bold' : 'normal' })
      .setOrigin(.5).setShadow(2, 2, 'rgba(0,0,0,.55)', 0, true, true);
    this.ui.add(t); return t;
  }
  private drawMenu(items: Item[], y0: number, gap: number, size = 21) {
    items.forEach((it, i) => {
      const y = y0 + i * gap, sel = i === this.sel;
      const bg = this.add.rectangle(W / 2, y, 440, gap - 8,
        sel ? 0xffb428 : 0x061826, sel ? .94 : .8)
        .setStrokeStyle(sel ? 3 : 1, sel ? 0xfff2cc : 0x3d6a8a);
      const label = this.add.text(W / 2, y, it.label, {
        fontFamily: '"Segoe UI",Arial,sans-serif', fontSize: size + 'px', fontStyle: 'bold',
        color: it.disabled ? '#7d8a99' : sel ? '#3a2200' : '#eaf6ff' }).setOrigin(.5);
      bg.setInteractive({ useHandCursor: true });
      bg.on('pointerover', () => { if (this.sel !== i) { this.sel = i; this.draw(); } });
      bg.on('pointerdown', () => { this.sel = i; this.activate(); });
      this.ui.add([bg, label]);
    });
  }
  private draw() {
    this.ui.removeAll(true);
    this.add; // (giữ tree-shaking yên)
    if (this.mode === 'title') {
      this.txt(W / 2, 92, 'CHIẾN BINH THÉP', 58, '#ffd94d');
      this.txt(W / 2, 138, 'BẮN SÚNG ĐI CẢNH · 5 MÀN · 5 TRÙM CUỐI MÀN', 18, '#bfe8ff');
      this.txt(W - 196, 26, VERSION, 15, '#ffe27a');
      if (save.high > 0) this.txt(W / 2, 166, 'ĐIỂM CAO NHẤT: ' + save.high, 16, '#ffe27a');
      this.drawMenu(this.items(), 222, 47);
      this.txt(W / 2, 492, 'PC: ←→↑↓/WASD di chuyển & ngắm · J bắn · K/Space nhảy · P tạm dừng · F toàn màn hình', 15, '#cfe9f7');
      this.txt(W / 2, 516, 'Điện thoại: D-pad 8 hướng + nút BẮN / NHẢY · ↓ nằm bắn · ↓+NHẢY tụt xuống bục', 15, '#cfe9f7');
    } else if (this.mode === 'levels') {
      this.txt(W / 2, 84, 'CHỌN MÀN', 38, '#ffd94d');
      this.txt(W / 2, 122, 'Qua màn để mở khóa màn tiếp theo', 17, '#bfe8ff');
      this.drawMenu(this.items(), 182, 52, 20);
    } else if (this.mode === 'help') {
      const panel = this.add.rectangle(W / 2, 256, 740, 412, 0x04121e, .88)
        .setStrokeStyle(2, 0x8cdcff, .5);
      this.ui.add(panel);
      this.txt(W / 2, 92, 'HƯỚNG DẪN CHƠI', 32, '#ffd94d');
      const lines = [
        'Di chuyển & ngắm 8 hướng: phím ←→↑↓ hoặc WASD / D-pad cảm ứng',
        'Bắn: J hoặc Z (giữ để bắn liên tục) · Nhảy: K, X hoặc Space (giữ = nhảy cao)',
        'Nằm bắn: giữ ↓ trên mặt đất — đạn bay thấp, tránh đạn địch bay cao',
        'Tụt xuống bục: giữ ↓ rồi bấm Nhảy · Ngắm xuống chỉ khi đang nhảy',
        'Bắn hạ tàu bay & cảm biến đỏ để lấy vũ khí: M súng máy · S đạn chùm',
        'L laser xuyên thấu · F cầu lửa xoắn · R bắn nhanh · B khiên bất tử',
        'Chết sẽ mất vũ khí đặc biệt. Đạt mốc điểm để thêm mạng.',
        'Cuối mỗi màn có TRÙM: bắn thân cũng mất máu, điểm yếu đỏ chí mạng x3!',
        'Độ khó Thường/Khó: trúng 1 phát là mất mạng — như kinh điển.',
        'Tay cầm chơi game cũng dùng được. P tạm dừng · M tắt tiếng · F toàn màn hình.'];
      lines.forEach((l, i) => this.txt(W / 2, 140 + i * 31, l, 16.5, '#eaf6ff', false));
      this.drawMenu(this.items(), 492, 46, 20);
    } else {
      this.txt(W / 2, 96, 'CÀI ĐẶT', 38, '#ffd94d');
      this.drawMenu(this.items(), 180, 52);
      this.txt(W / 2, 458, DIFFS[save.difficulty].desc, 16, '#9fd4f2');
    }
  }
  private activate() {
    const items = this.items(), it = items[this.sel];
    if (!it) return;
    if (it.disabled) { sfx(this, 'hit'); return; }
    sfx(this, 'hit', .5); it.act();
  }
  private onKey(code: string) {
    const items = this.items();
    if (code === 'ArrowUp' || code === 'KeyW') {
      this.sel = (this.sel - 1 + items.length) % items.length; this.draw();
    } else if (code === 'ArrowDown' || code === 'KeyS') {
      this.sel = (this.sel + 1) % items.length; this.draw();
    } else if (['Enter', 'Space', 'KeyJ', 'KeyK'].includes(code)) this.activate();
    else if (code === 'Escape' && this.mode !== 'title') this.goto('title');
    else if (['ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD'].includes(code)) {
      const it = items[this.sel];
      if (it && /ĐỘ KHÓ|ÂM THANH|NHẠC|NÚT/.test(it.label)) this.activate();
    }
  }
}
