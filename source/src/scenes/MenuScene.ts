import Phaser from 'phaser';
import { W, H, GY, DIFFS, VERSION } from '../config/game';
import { save, persist, applyTouchSize } from '../config/save';
import { sfx, startMusic, stopMusic } from '../config/audio';
import { net, makeCode, hostRoom, joinRoom, netSend, closeNet, roomLink } from '../config/net';
import { qual } from '../config/quality';

interface Item { label: string; act: () => void; disabled?: boolean }

export class MenuScene extends Phaser.Scene {
  private mode: 'title' | 'help' | 'settings' | 'online' | 'host' | 'join' = 'title';
  roomCode = ''; joinCode = ''; netMsg = ''; netErr = false; private guestIn = false;
  private sel = 0; coop = false; secret10 = false; private codeBuf: string[] = []; private codeAt = 0; private confirmNew = false; private padPrev = '';
  private ui!: Phaser.GameObjects.Container;
  private far!: Phaser.GameObjects.TileSprite;
  private mid!: Phaser.GameObjects.TileSprite;

  constructor() { super('Menu'); }

  create(data: { mode?: MenuScene['mode'] }) {
    this.mode = data.mode ?? 'title'; this.sel = 0;
    this.netMsg = ''; this.netErr = false; this.joinCode = ''; this.codeBuf = [];
    this.confirmNew = false;
    document.body.classList.remove('playing', 'inplay', 'ingame');
    this.far = this.add.tileSprite(0, 0, W, H, 'bg0_far').setOrigin(0).setDepth(-3);
    this.mid = this.add.tileSprite(0, 0, W, H, 'bg0_mid').setOrigin(0).setDepth(-2)
      .setVisible(!qual.low);
    const ground = this.add.tileSprite(0, GY, W, H - GY, 'ground0').setOrigin(0).setDepth(-1);
    ground.tilePositionY = 0;
    // lính minh họa hai bên
    const hero = this.add.sprite(128, GY, 'player', 3).setOrigin(.5, 1).setScale(1.5).setDepth(2);
    hero.play('player-run');
    const arm = this.add.image(140, GY - 70, 'arm').setOrigin(.1, .5).setScale(1.5)
      .setRotation(-.5).setDepth(3);
    this.tweens.add({ targets: arm, rotation: -.38, duration: 900, yoyo: true, repeat: -1 });
    this.add.sprite(832, GY, 'player2', 0).setOrigin(.5, 1).setScale(1.5)
      .setFlipX(true).setDepth(2);
    this.add.image(820, GY - 70, 'arm2').setOrigin(.1, .5).setScale(1.5)
      .setRotation(Math.PI - .15).setFlipY(true).setDepth(3);
    this.ui = this.add.container(0, 0).setDepth(10);
    const roomParam = new URLSearchParams(location.search).get('room');
    if (roomParam && this.mode === 'title' && !this.registry.get('roomUsed')) {
      this.registry.set('roomUsed', true);
      try { history.replaceState(null, '', location.pathname); } catch { /* */ }
      this.mode = 'join'; this.joinCode = roomParam.toUpperCase().slice(0, 6);
      this.time.delayedCall(400, () => this.doJoin());
    }
    this.draw();
    this.input.keyboard?.on('keydown', (e: KeyboardEvent) => this.onKey(e.code));
    const onPaste = (e: ClipboardEvent) => {
      if (this.mode !== 'join') return;
      const txt = (e.clipboardData?.getData('text') || '').toUpperCase()
        .replace(/[^ABCDEFGHJKMNPQRSTUVWXYZ23456789]/g, '').slice(0, 6);
      if (txt) { this.joinCode = txt; this.draw(); }
    };
    addEventListener('paste', onPaste);
    this.events.once('shutdown', () => removeEventListener('paste', onPaste));
    this.input.once('pointerdown', () => { if (save.settings.music) startMusic(this, 0); });
  }
  update(t: number, delta: number) {
    qual.update(delta, t, false);
    const pad = this.input.gamepad?.getAll().find(p => p?.connected);
    if (pad) {
      const ax = pad.axes[1]?.getValue() ?? 0;
      const cur = (pad.up || ax < -.5 ? 'U' : '') + (pad.down || ax > .5 ? 'D' : '') +
        (pad.A ? 'A' : '') + (pad.B ? 'B' : '');
      if (cur && cur !== this.padPrev) {
        if (cur.includes('U')) this.onKey('ArrowUp');
        else if (cur.includes('D')) this.onKey('ArrowDown');
        else if (cur.includes('A')) this.onKey('Enter');
        else if (cur.includes('B')) this.onKey('Escape');
      }
      this.padPrev = cur;
    }
    if (!qual.low) {   // nền cuộn 2 lớp chỉ ở chất lượng cao
      this.far.tilePositionX += delta * .012;
      this.mid.tilePositionX += delta * .03;
    }
  }
  private items(): Item[] {
    const s = save.settings;
    switch (this.mode) {
      case 'title': return [
        { label: this.confirmNew ? '⚠ CHƠI MỚI SẼ XÓA TIẾN TRÌNH — BẤM LẠI ĐỂ XÁC NHẬN' : '▶ CHƠI MỚI · 1 NGƯỜI',
          act: () => { if (save.unlocked > 1 && !this.confirmNew) {
              this.confirmNew = true; this.draw(); return; }
            this.confirmNew = false; this.startRun(0, null, true); } },
        ...(save.unlocked > 1 ? [{ label: '↻ TIẾP TỤC MÀN ' + save.unlocked +
          ' · 1 NGƯỜI', act: () => this.startRun(save.unlocked - 1) }] : []),
        { label: '🌐 CHƠI ONLINE 2 NGƯỜI (TẠO PHÒNG)', act: () => this.goto('online') },
        { label: 'ĐỘ KHÓ: ' + DIFFS[save.difficulty].name.toUpperCase(), act: () => {
          save.difficulty = (save.difficulty + 1) % 3; persist(); this.draw(); } },
        { label: 'HƯỚNG DẪN', act: () => this.goto('help') },
        { label: 'CÀI ĐẶT', act: () => this.goto('settings') }];
      case 'online': return [
        { label: '🏠 TẠO PHÒNG (LẤY MÃ MỜI BẠN)', act: () => this.doHost() },
        { label: '🔑 VÀO PHÒNG (NHẬP MÃ)', act: () => { this.joinCode = ''; this.netMsg = ''; this.goto('join'); } },
        { label: '← QUAY LẠI', act: () => this.goto('title', save.unlocked > 1 ? 2 : 1) }];
      case 'host': return [
        ...(this.netErr ? [{ label: '↻ THỬ LẠI TẠO PHÒNG', act: () => this.doHost() }] : []),
        { label: '📋 SAO CHÉP LINK MỜI', act: () => {
          navigator.clipboard?.writeText(roomLink(this.roomCode)).catch(() => {});
          this.netMsg = 'Đã sao chép link mời! Gửi cho bạn bè.'; this.draw(); } },
        { label: '✕ HỦY PHÒNG', act: () => { closeNet(); this.goto('online'); } }];
      case 'join': return [
        { label: this.netErr ? '↻ THỬ LẠI VÀO PHÒNG' : '▶ VÀO PHÒNG', act: () => this.doJoin() },
        { label: '⌫ XÓA MÃ', act: () => { this.joinCode = ''; this.draw(); } },
        { label: '← QUAY LẠI', act: () => { closeNet(); this.goto('online'); } }];
      case 'help': return [{ label: '← QUAY LẠI', act: () => this.goto('title', save.unlocked > 1 ? 4 : 3) }];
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
        { label: 'CHẤT LƯỢNG: ' + qual.label(), act: () => {
          s.quality = (s.quality + 1) % 3; persist(); qual.refresh(); this.draw(); } },
        { label: 'HIỆN FPS: ' + (s.showFps ? 'BẬT' : 'TẮT'), act: () => {
          s.showFps = !s.showFps; persist(); this.draw(); } },
        { label: '← QUAY LẠI', act: () => this.goto('title', save.unlocked > 1 ? 5 : 4) }];
    }
  }
  private goto(mode: MenuScene['mode'], sel = 0) { this.mode = mode; this.sel = sel; this.draw(); }
  private startRun(stage: number, online: 'host' | 'guest' | null = null,
                   fresh = false) {
    if (fresh) { save.unlocked = 1; persist(); }  // CHƠI MỚI: xóa tiến trình màn, giữ điểm cao/cài đặt
    const d = DIFFS[save.difficulty];
    const mk = () => ({ score: 0, lives: this.secret10 ? 9 : d.lives, nextExtra: 30000,
      weapon: '', weaponLv: 1, rapid: false });
    // CHƠI MỚI / TIẾP TỤC = solo 1 người (1 nhân vật); online = 2 người thật
    this.coop = !!online;
    this.registry.set('run', { continues: 3, hyper: 1, coop: !!online,
      online, players: online ? [mk(), mk()] : [mk()] });
    sfx(this, 'pickup');
    this.scene.start('Game', { stage });
  }
  private doHost() {
    this.roomCode = makeCode(); this.netErr = false; this.guestIn = false;
    this.netMsg = 'Đang tạo phòng…';
    this.goto('host');
    // v5.6 BẮT ĐẦU ĐỒNG BỘ: chủ phòng Ở LẠI lobby chờ khách báo sẵn sàng
    // và kênh P2P mở xong (tối đa ~4,5 giây, không mở được thì đi MQTT như
    // cũ) rồi mới ra lệnh start — hết cảnh chủ vào trận trước, khách nhập
    // mã vào sau. Vào màn giới thiệu còn đếm 3-2-1 chung (GameScene).
    let guestAt = 0, guestReady = false;
    const begin = () => {
      if (this.guestIn) return; this.guestIn = true;
      netSend({ t: 'start', diff: save.difficulty, secret: this.secret10 });
      this.coop = true;
      // chờ một nhịp cho khách nhận start + tải màn, hai máy hiện cùng lúc
      this.time.delayedCall(net.transport === 'p2p' ? 80 : 350,
        () => this.startRun(0, 'host'));
    };
    const tryBegin = () => {
      if (this.guestIn || !guestAt || this.mode !== 'host') return;
      const waited = Date.now() - guestAt;
      if (guestReady && (net.transport === 'p2p' || waited > 4500)) begin();
      else if (waited > 9000) begin();       // dự phòng: không kẹt lobby
      else this.time.delayedCall(200, tryBegin);
    };
    net.onMessage = (m: any) => {
      if (!m) return;
      if (m.t === 'hello' && !guestAt) {
        guestAt = Date.now();
        this.netMsg = 'Bạn đã vào! Đang nối trực tiếp P2P…';
        if (this.mode === 'host') this.draw();
        tryBegin();
      } else if (m.t === 'ready') { guestReady = true; tryBegin(); }
    };
    net.onStatus = (s2) => { this.netMsg = s2; if (this.mode === 'host') this.draw(); };
    hostRoom(this.roomCode,
      () => { this.netMsg = 'Phòng đã sẵn sàng. Chờ bạn vào…'; if (this.mode === 'host') this.draw(); },
      () => { if (!guestAt) { guestAt = Date.now(); tryBegin(); }
        this.netMsg = 'Bạn đã vào! Đang nối trực tiếp P2P…';
        if (this.mode === 'host') this.draw(); },  // dự phòng nếu mất hello
      (e) => { this.netErr = true; this.netMsg = '⚠ ' + e; if (this.mode === 'host') this.draw(); },
      (c) => { this.roomCode = c; this.netMsg = 'Mã trùng, đã đổi mã mới. Chờ bạn vào…';
        if (this.mode === 'host') this.draw(); });
  }
  private doJoin() {
    if (this.joinCode.length < 4) { this.netMsg = 'Nhập mã phòng 6 ký tự trước đã'; this.draw(); return; }
    this.netErr = false;
    net.onMessage = (m: any) => {   // gắn trước khi nối, không mất lệnh start
      if (m && m.t === 'start' && this.mode === 'join') {
        save.difficulty = Math.min(2, Math.max(0, (m.diff ?? save.difficulty) | 0));
        this.secret10 = !!m.secret; this.coop = true;
        this.startRun(0, 'guest');
      }
    };
    joinRoom(this.joinCode,
      () => { this.netMsg = 'Đã vào phòng! Đang nối trực tiếp, chờ đếm 3-2-1…';
        if (this.mode === 'join') this.draw(); },
      (e) => { this.netErr = true; this.netMsg = '⚠ ' + e;
        if (this.mode === 'join') this.draw(); },
      (step) => { this.netMsg = step; if (this.mode === 'join') this.draw(); });
    this.draw();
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
      bg.on('pointerover', (ptr: Phaser.Input.Pointer) => { if (ptr.wasTouch) return; if (this.sel !== i) { this.sel = i; this.draw(); } });
      bg.on('pointerdown', () => { this.sel = i; this.activate(); });
      this.ui.add([bg, label]);
    });
  }
  private draw() {
    this.ui.removeAll(true);
    this.add; // (giữ tree-shaking yên)
    if (this.mode === 'title') {
      this.txt(W / 2, 110, 'CHIẾN BINH THÉP', 58, '#ffd94d');
      this.txt(W - 196, 26, VERSION, 15, '#ffe27a');
      if (save.high > 0) this.txt(W / 2, 158, 'ĐIỂM CAO NHẤT: ' + save.high, 16, '#ffe27a');
      const n = this.items().length;
      this.drawMenu(this.items(), n > 5 ? 200 : 216, n > 5 ? 48 : 54, n > 5 ? 20 : 22);
    } else if (this.mode === 'online') {
      this.txt(W / 2, 96, '🌐 CHƠI ONLINE 2 NGƯỜI', 38, '#ffd94d');
      this.txt(W / 2, 140, 'Hai người thật, hai máy khác nhau — tạo phòng lấy mã, gửi bạn nhập mã là chơi cùng', 16, '#bfe8ff');
      this.drawMenu(this.items(), 230, 58, 20);
      this.txt(W / 2, 440, 'Chủ phòng là 1P (quần xanh), khách là 2P (quần đỏ). Cả hai dùng phím, cảm ứng hoặc tay cầm.', 15, '#cfe9f7');
    } else if (this.mode === 'host') {
      this.txt(W / 2, 84, '🏠 PHÒNG CỦA BẠN', 36, '#ffd94d');
      this.txt(W / 2, 140, 'MÃ PHÒNG', 18, '#bfe8ff');
      this.txt(W / 2, 196, this.roomCode.split('').join(' '), 64, '#ffe27a');
      this.txt(W / 2, 248, 'Gửi mã này (hoặc link mời) cho bạn. Hai máy sẵn sàng là đếm 3-2-1 vào trận cùng lúc!', 16, '#eaf6ff');
      this.txt(W / 2, 282, this.netMsg, 15, '#8cdcff').setWordWrapWidth(860);
      this.drawMenu(this.items(), 350, 56, 19);
    } else if (this.mode === 'join') {
      this.txt(W / 2, 64, '🔑 VÀO PHÒNG', 36, '#ffd94d');
      this.txt(W / 2, 112, 'Nhập mã phòng bạn bè gửi (gõ phím hoặc bấm bàn phím dưới)', 16, '#bfe8ff');
      const shown = (this.joinCode + '______').slice(0, 6).split('').join(' ');
      this.txt(W / 2, 158, shown, 52, '#ffe27a');
      this.txt(W / 2, 200, this.netMsg, 14, '#8cdcff').setWordWrapWidth(880);
      const keys = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
      keys.split('').forEach((ch, i) => {
        const x = W / 2 - 5 * 52 + (i % 11) * 52, y = 238 + Math.floor(i / 11) * 46;
        const bg = this.add.rectangle(x, y, 46, 40, 0x061826, .85)
          .setStrokeStyle(1, 0x3d6a8a).setInteractive({ useHandCursor: true });
        const lb = this.add.text(x, y, ch, { fontFamily: 'Arial', fontSize: '19px',
          fontStyle: 'bold', color: '#eaf6ff' }).setOrigin(.5);
        bg.on('pointerdown', () => {
          if (this.joinCode.length < 6) { this.joinCode += ch; sfx(this, 'hit', .4); this.draw(); } });
        this.ui.add([bg, lb]);
      });
      this.drawMenu(this.items(), 398, 48, 18);
    } else if (this.mode === 'help') {
      const panel = this.add.rectangle(W / 2, 262, 820, 452, 0x04121e, .88)
        .setStrokeStyle(2, 0x8cdcff, .5);
      this.ui.add(panel);
      this.txt(W / 2, 92, 'HƯỚNG DẪN CHƠI', 32, '#ffd94d');
      const lines = [
        'CHƠI MỚI / TIẾP TỤC: chơi 1 người, bạn là 1P xanh (WASD/phím mũi tên · J bắn · K nhảy)',
        'ONLINE 2 NGƯỜI: hai người thật hai máy, tạo phòng lấy mã gửi bạn vào chơi cùng',
        'Nhảy cao: giữ Lên+Nhảy · Nhảy thấp: Xuống+hướng+Nhảy · Nằm: giữ Xuống · Tụt bục: Xuống+Nhảy',
        'Màn 2 & 6 NHÌN TỪ TRÊN XUỐNG: di chuyển/bắn 8 hướng, không nhảy/nằm',
        'Màn trên xuống KHÔNG có nhảy: nút B hiện 💣×số bom = BOM HYPER (xóa địch, boss -14 máu)',
        'Cảm ứng: Cần tròn 360° · A xanh = BẮN · B cam = NHẢY (màn ngang) / 💣 BOM (màn trên xuống)',
        'Luật 1P/2P: cùng màn/boss; online 2P địch dày hơn, màn hình chỉ cuộn khi cả hai cùng tiến',
        'Ai cầm súng S thì máu boss +33% · Mỗi 25.000 điểm +1 mạng · Hạ boss +1 mạng',
        'Cục bay vũ khí = số người chơi (1P: 1 cục, online 2P: 2 cục) · Continue 3 lượt',
        'F giữ 1-2 giây rồi thả = cầu lửa khổng lồ · B khiên bất tử 20 giây · R đạn nhanh hơn',
        'Nhặt trùng vũ khí để CỘNG DỒN lên Lv2 ★: S 3 tia→5 tia · M nhanh hơn',
        'L laser dày mạnh hơn · F cầu lửa to hơn · R bắn nhanh · B khiên · H bom hyper',
        'Chết mất vũ khí về súng thường. Bom hyper giữ qua các màn trên xuống.',
        'Cuối mỗi màn có TRÙM: bắn thân mất máu, điểm yếu đỏ chí mạng x3!',
        'ONLINE: hết mạng mà đồng đội còn mạng dự trữ: bấm Bắn+Nhảy cùng lúc để MƯỢN 1 MẠNG.',
        'ONLINE: menu CHƠI ONLINE → TẠO PHÒNG lấy mã/link gửi bạn, bạn VÀO PHÒNG nhập mã.',
        'P tạm dừng · M tắt tiếng · F toàn màn hình.'];
      lines.forEach((l, i) => this.txt(W / 2, 126 + i * 22, l, 14, '#eaf6ff', false));
      this.drawMenu(this.items(), 512, 42, 19);
    } else {
      this.txt(W / 2, 96, 'CÀI ĐẶT', 38, '#ffd94d');
      this.drawMenu(this.items(), 168, 46, 20);
      this.txt(W / 2, 500, DIFFS[save.difficulty].desc, 15, '#9fd4f2');
    }
  }
  private activate() {
    const items = this.items(), it = items[this.sel];
    if (!it) return;
    if (it.disabled) { sfx(this, 'hit'); return; }
    sfx(this, 'hit', .5); it.act();
  }
  private onKey(code: string) {
    if (code === 'KeyF') { window.dispatchEvent(new Event('cbt-full')); return; }
    if (code === 'KeyM') { save.settings.sound = !save.settings.sound;
      if (!save.settings.sound) stopMusic(this); persist(); return; }
    if (this.mode === 'join') {
      const ch = /^Key[A-Z]$/.test(code) ? code.slice(3)
        : /^Digit[0-9]$/.test(code) ? code.slice(5) : '';
      if (ch && 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'.includes(ch) &&
          this.joinCode.length < 6) { this.joinCode += ch; this.draw(); return; }
      if (code === 'Backspace') { this.joinCode = this.joinCode.slice(0, -1); this.draw(); return; }
      if (code === 'Enter') { this.doJoin(); return; }
      if (code === 'Escape') { closeNet(); this.goto('online'); return; }
      return;
    }
    if (this.mode === 'host' && code === 'Escape') { closeNet(); this.goto('online'); return; }
    // mã bí mật kiểu Super C: Lên Lên Xuống Xuống Trái Phải Trái Phải Bắn Nhảy
    if (this.mode === 'title') {
      const norm = code === 'ArrowUp' || code === 'KeyW' ? 'U'
        : code === 'ArrowDown' || code === 'KeyS' ? 'D'
        : code === 'ArrowLeft' || code === 'KeyA' ? 'L'
        : code === 'ArrowRight' || code === 'KeyD' ? 'R'
        : code === 'KeyJ' || code === 'KeyZ' ? 'B'
        : code === 'KeyK' || code === 'Space' ? 'A' : '';
      const SEQ = 'UUDDLRLRBA';
      if (norm) {
        if (Date.now() - this.codeAt > 2500) this.codeBuf = [];
        this.codeAt = Date.now();
        const trial = [...this.codeBuf, norm].join('');
        if (SEQ.startsWith(trial)) {
          this.codeBuf.push(norm);
          if (trial === SEQ && !this.secret10) {
            this.secret10 = true; this.sel = 0;
            sfx(this, 'extra');
            this.draw();
            const t = this.add.text(W / 2, 196, '★ MÃ BÍ MẬT: 10 MẠNG! ★', {
              fontFamily: 'Arial', fontSize: '24px', color: '#ffe27a',
              fontStyle: 'bold' }).setOrigin(.5).setDepth(20)
              .setShadow(2, 2, 'rgba(0,0,0,.7)', 0, true, true);
            this.tweens.add({ targets: t, scale: 1.15, duration: 300, yoyo: true });
          }
          /* điều hướng menu vẫn chạy song song: mã bí mật không nuốt phím */
        } else this.codeBuf = norm === 'U' ? ['U'] : [];
      }
    }
    const items = this.items();
    if (code === 'ArrowUp' || code === 'KeyW') {
      this.sel = (this.sel - 1 + items.length) % items.length; this.draw();
    } else if (code === 'ArrowDown' || code === 'KeyS') {
      this.sel = (this.sel + 1) % items.length; this.draw();
    } else if (['Enter', 'Space', 'KeyJ', 'KeyK'].includes(code)) this.activate();
    else if (code === 'Escape' && this.mode !== 'title') this.goto('title');
    else if (['ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD'].includes(code)) {
      const it = items[this.sel];
      if (it && /ĐỘ KHÓ|ÂM THANH|NHẠC|NÚT|CHẤT LƯỢNG|FPS/.test(it.label)) this.activate();
    }
  }
}
