# CHIẾN BINH THÉP v2.0 — Phaser Engine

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
