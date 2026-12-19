# CHIẾN BINH THÉP v2.1 — Phaser Engine

Game bắn súng đi cảnh (run-and-gun) 5 màn, 5 boss, chạy PC / Android / iOS / máy tính bảng.
Tên, hình vẽ và nhạc gốc 100% (sinh bằng `tools/gen_assets.py`), không dùng tài nguyên của hãng nào.

## Công nghệ
- **Phaser 3.90** (engine game 2D chuyên dụng) + **TypeScript** + **Vite**
- Arcade Physics, sprite animation, tileSprite parallax, particles, camera follow
- PWA: cài như ứng dụng, chơi offline, cập nhật network-first

## Chạy / build
```bash
npm install
npm run dev      # chơi thử khi phát triển
npm run build    # xuất dist/ để đưa lên hosting
python3 tools/gen_assets.py   # sinh lại toàn bộ assets
```

## Cấu trúc
- `src/scenes/` Boot (tải assets) · Menu · Game · UI (HUD)
- `src/entities/` Player · Enemy · Boss
- `src/config/` cân bằng game, save, cảm ứng, âm thanh
- `tools/gen_assets.py` sinh sprite sheet, boss, tileset, background, âm thanh

## v2.1 — Map kiểu Contra gốc
Layout 5 màn bố trí thủ công trong `src/config/game.ts` (không sinh ngẫu nhiên):
rừng + cầu qua sông + gờ đất + bunker cảm biến + sân pháo đài (màn 1),
lối đi kim loại căn cứ, bậc đá leo thác nước, bậc băng, gờ hữu cơ hang alien.
Quy tắc: không khối đặc chắn làn đạn trước tháp pháo/bắn tỉa/cảm biến;
thùng chắn thấp 30px, đứng bắn qua được và phá được.
Mã nguồn TypeScript nằm trong thư mục `source/` của repo GitHub;
thư mục gốc repo là bản build (dist) phục vụ GitHub Pages.


## Chơi online 2 người (v4.0)
Menu **CHƠI ONLINE 2 NGƯỜI** → **TẠO PHÒNG** lấy mã 6 ký tự/link mời gửi bạn;
bạn mở link hoặc **VÀO PHÒNG** nhập mã là chơi cùng nhau qua WebRTC (PeerJS).
Chủ phòng là 1P quần xanh chạy mô phỏng, khách là 2P quần đỏ.
