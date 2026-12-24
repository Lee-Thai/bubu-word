# Bubu Word: kế hoạch triển khai

Trạng thái: chốt để bắt đầu (19/12/2026). Thiết kế: `design/` (artifact Word Clone - Design).

## 1. Mục tiêu

Soạn thảo văn bản .docx cho hợp đồng, biểu mẫu hành chính và đơn từ. Ưu tiên mở file nhanh và app nhẹ. Chạy offline, giao diện tiếng Việt, không gửi dữ liệu người dùng đi đâu.

Nền tảng: macOS (arm64) và Windows (x64), giống bubu-excel.

## 2. Stack

| Tầng | Công nghệ |
|---|---|
| Desktop | Tauri 2 (Rust) |
| Frontend | React + TypeScript + Vite + Zustand |
| Editor | TipTap trên ProseMirror. Schema phải map hai chiều với .docx |
| Đọc/ghi .docx | Crate Rust riêng, không phụ thuộc Tauri: `zip` + `quick-xml`, có reader và writer |
| Ảnh | Tauri custom protocol, không nhúng Base64 vào JSON. Lưu ý URL trên Windows có dạng `http://<tên>.localhost` |
| Font hệ thống | Liệt kê ở Rust bằng `font-kit`, truyền sang frontend. WebKit (macOS) không có `queryLocalFonts` |
| In và PDF | Hộp thoại in native, xuất PDF qua WebView |
| Cập nhật | `tauri-plugin-updater` + `tauri-plugin-process`, ký minisign, `latest.json` trên GitHub Releases |
| CI/CD | GitHub Actions, build khi push tag `v*` |
| Tài liệu | `CLAUDE.md`, `docs/decisions/` (ADR), `docs/plan.md` |

## 3. Cấu trúc repo

```
bubu-word/
├─ CLAUDE.md
├─ Cargo.toml                    # workspace
├─ crates/
│  ├─ bubu-docx-model/           # mô hình trung gian: đoạn, run, bảng, ảnh, style
│  ├─ bubu-docx/                 # reader + writer .docx (không phụ thuộc Tauri)
│  ├─ bubu-doc/                  # đổi .doc cũ sang .docx trong bộ nhớ (chỉ đọc)
│  ├─ bubu-storage/              # ghi file an toàn, bản khôi phục
│  ├─ bubu-cli/                  # lệnh roundtrip để kiểm đọc và ghi
│  └─ bubu-layout/               # phân trang (Phase 3)
├─ app/
│  ├─ src-tauri/                 # Tauri: commands mỏng, gọi crates
│  │  └─ src/{commands/,printing/,session.rs,menu.rs,error.rs}
│  └─ src/
│     ├─ app/                    # bootstrap, providers, layout gốc
│     ├─ features/
│     │  ├─ document/            # mới, mở, lưu, autosave
│     │  ├─ editor/              # TipTap setup
│     │  │  ├─ extensions/       # mỗi extension một file
│     │  │  └─ ime/             # composition tiếng Việt
│     │  ├─ ribbon/              # thanh công cụ, tab Trang chủ / Chèn / Bố cục / Tham chiếu / Xem
│     │  ├─ menu/                # menu Tệp, Trợ giúp
│     │  ├─ ruler/
│     │  ├─ find-replace/
│     │  ├─ page-layout/         # khổ giấy, lề, hướng trang
│     │  ├─ update/              # kiểm tra và cài cập nhật
│     │  └─ about/               # thông tin ứng dụng
│     ├─ ipc/                    # wrapper typed cho invoke()
│     ├─ shared/
│     │  ├─ api/
│     │  ├─ i18n/vi.ts          # toàn bộ chuỗi giao diện
│     │  ├─ state/
│     │  └─ ui/
│     └─ styles/tokens.css      # token màu, cỡ chữ, khoảng cách
├─ tests/
│  └─ fixtures/                  # .docx tự tạo bằng dữ liệu giả, không có file thật
├─ docs/
│  ├─ plan.md
│  ├─ design-tokens.md
│  ├─ decisions/
│  └─ release-notes/
└─ .github/workflows/          # ci.yml, release.yml
```

Quy tắc phụ thuộc: `features → ipc → commands → crates`. Feature không import feature khác. Chiều ngược lại không được có.

## 4. Các phase

### Phase 0: Nền tảng

Làm: Tauri skeleton, React + TS + Vite, TipTap mẫu, crate `bubu-docx` đọc được một .docx đơn giản (đoạn, run, B/I/U), CI build hai nền tảng, `tokens.css` lấy từ `design/`.

Hoàn thành khi:
- Build được trên macOS arm64 và Windows x64 bằng CI.
- Mở một .docx mẫu và hiện đúng chữ và định dạng cơ bản.
- Font và line-height của cùng một file hiển thị gần giống nhau trên hai nền tảng. Lệch thì ghi vào ADR.

### Phase 1: MVP soạn thảo

Làm:
- Tệp: Mới, Mở, Lưu, Lưu thành (.docx, .txt), Xuất PDF, In, Thoát.
- Autosave vào file khôi phục riêng, không ghi đè file người dùng.
- Phông chữ hệ thống, cỡ chữ, B, I, U, S, chỉ số trên/dưới, màu chữ (có bảng chọn màu tự do), highlight, xóa định dạng.
- Đoạn: căn lề (Trái, Giữa, Phải, Đều), bullet và số nhiều cấp, giãn dòng, khoảng cách đoạn, thụt lề.
- Kiểu: Bình thường, Tiêu đề 1 đến Tiêu đề 6, Trích dẫn.
- Gõ tiếng Việt và CJK không mất dấu, undo/redo, copy/paste (có paste không định dạng).
- Tìm và thay thế (có phân biệt hoa thường), chọn tất cả.
- Thước kẻ, zoom, đếm từ, ký tự, ngôn ngữ ở thanh trạng thái.
- Cập nhật: xem mục 6.
- Trợ giúp → Thông tin ứng dụng (tên, phiên bản, người làm).
- Hiển thị dạng cuộn liên tục, chưa chia trang.

Hoàn thành khi:
- Mở, sửa, lưu được một hợp đồng mẫu có tiếng Việt, rồi mở lại .docx đó trong Word, không mất định dạng cơ bản.
- Gõ tiếng Việt bằng Unikey và EVKey không nhảy con trỏ, không mất dấu.
- Phần cập nhật: code và test xong. Tạo khóa ký, phát hành và thử cập nhật thật dời sang cuối Phase 3 (chốt 19/12/2026).

### Phase 2: Văn phòng cơ bản

Làm:
- Chèn: Bảng (thêm/xóa hàng cột, chỉnh độ rộng, viền, màu nền ô, căn chữ trong ô, bảng không viền, gộp ô đơn giản), Hình ảnh (inline, resize, crop cơ bản), Hyperlink, Đường kẻ ngang, Ký tự đặc biệt, Ngắt trang.
- Bố cục: Lề, Khổ giấy (A4, Letter), Hướng trang (dọc, ngang), Đầu trang và chân trang kèm số trang.
- Trang chủ: Format Painter, thước có thụt đầu dòng và tab stops.
- Tham chiếu: Mục lục (có số trang gần đúng cho tới Phase 3).

Hoàn thành khi: các mục trên hoạt động, và mục lục tự cập nhật khi tiêu đề thay đổi.

### Phase 3: Phân trang và bố cục

Làm:
- Phân trang thật (WYSIWYG), tính chiều cao để đẩy sang trang mới khớp bản in. Đây là `bubu-layout`.
- Bảng ngắt qua trang, lặp dòng tiêu đề.
- Con dấu, chữ ký, logo đặt tự do phía trước hoặc phía sau chữ. Chữ chảy vòng quanh ảnh thì bỏ (chốt 22/12/2026).
- Mở file `.doc` cũ, làm sau con dấu và chữ ký. App tự đọc, không nhờ Word hay LibreOffice; chỉ đọc, lưu ra `.docx` (chốt 22/12/2026).
- Ngắt phân đoạn (section breaks), trộn portrait và landscape trong một file.
- Số trang và mục lục chính xác.

Hoàn thành khi:
- Một hợp đồng 20 trang in ra khớp bố cục trên màn hình.
- Phát hành bản đầu tiên cho cả 3 phase. Từ bản N cài được bản N+1 trên cả hai nền tảng, dữ liệu và file autosave còn nguyên.

### Phase 4: Làm sau hoặc bỏ

Có thể làm: chia cột kiểu báo chí (Bố cục), gộp ô nhiều tầng, virtualization (chỉ làm nếu đo được chậm với tài liệu hàng trăm trang), comments (Chèn/Xem).

### Ngoài phạm vi

Kiểm tra chính tả (bỏ khỏi Phase 2, chốt 22/12/2026). Chữ chảy vòng quanh ảnh (bỏ khỏi Phase 3, chốt 22/12/2026).

Chú thích chân trang và cuối trang, VBA, trộn thư (mail merge), SmartArt, công thức toán (Equation Editor), track changes nâng cao, chế độ sáng/tối, mục "Gần đây", chú thích hình và bảng, tham chiếu chéo, mục lục từ khóa, trích dẫn và thư mục.

## 5. Thiết kế

Thiết kế nằm trong `design/`:

| File | Màn hình | Ghi chú |
|---|---|---|
| `Main.dc.html` | Màn hình soạn thảo, 1440×900 | Tab Trang chủ đã vẽ. Các tab Chèn, Bố cục, Xem sẽ vẽ sau |
| `FileMenu.dc.html` | Menu Tệp | Mới, Mở, Lưu, Lưu thành, Xuất PDF, In, Thoát |
| `Update.dc.html` | Hộp thoại có bản cập nhật | Chỉ có tiêu đề, phiên bản đang dùng và phiên bản mới, nút Để sau và Cập nhật ngay |
| `About.dc.html` | Thông tin ứng dụng | Tên, phiên bản, người làm, nút Kiểm tra cập nhật và Đóng |
| `Tokens.dc.html` | Bảng màu token | Tên token và mã hex |
| `canvas.json` | Chỉ mục canvas | Giữ nguyên, không cần sửa |

Các artboard dùng token dạng CSS variable (`var(--color-primary)`). Giá trị token nằm trong `docs/design-tokens.md`. Khi viết `app/src/styles/tokens.css` thì copy từ bảng đó. Không gõ mã hex trong component.

File `.dc.html` là mockup HTML tĩnh. Không copy nguyên xi vào app. Phải dựng lại bằng component React, theo đúng bố cục và token.

## 6. Cập nhật ứng dụng

Chỉ kiểm tra khi người dùng bấm, không tự kiểm khi mở app và không kiểm định kỳ.

Luồng:
1. Trợ giúp → Kiểm tra cập nhật… (hoặc nút trong About).
2. Rust gọi `tauri-plugin-updater` tới `latest.json` trên GitHub Releases, timeout 30 giây.
3. Không có bản mới thì báo "Không có gì để cập nhật".
4. Có bản mới thì hiện hộp thoại: phiên bản đang dùng, phiên bản mới, nút Để sau và Cập nhật ngay.
5. Bấm Cập nhật ngay: nếu có thay đổi chưa lưu thì hỏi Lưu, Không lưu, Huỷ. Sau đó tải bản cài, kiểm chữ ký minisign, cài và khởi động lại.
6. Trên Windows bộ cài chạy ở chế độ passive, app tự đóng.

Quy tắc bắt buộc:
- Chỉ cài bản có chữ ký hợp lệ. Public key nằm trong `tauri.conf.json`. Bật `requireSignedVersion`.
- Chỉ Rust gọi mạng. Webview không có quyền updater, CSP chặn mọi kết nối khác.
- Request chỉ có URL cố định, không gửi tên file hay nội dung tài liệu.
- Private key chỉ nằm trong GitHub Secrets (environment `release`) và trên máy chủ dự án. Không commit, không đưa vào chat.
- Release tạo ở trạng thái nháp, chủ dự án kiểm tra rồi mới publish.

Bản cập nhật đầu tiên có nút này phải cài tay. Từ bản đó trở đi mới tự cập nhật được.

Quyết định chi tiết: `docs/decisions/0001-update-check.md` (sao chép từ bubu-excel ADR 0026, đổi tên repo).

## 7. Việc cần chốt trước khi bắt đầu

1. Tên repo GitHub và owner (hiện đang ghi `bubu-word`, owner chưa biết).
2. Đã có Apple Developer ID và Windows code signing cert chưa. Nếu chưa, bản cài sẽ bị cảnh báo khi cài (giống bubu-excel, ADR 0014).
3. Tạo khóa ký minisign mới cho app này, không dùng chung khóa của bubu-excel.
4. Tên artifact thiết kế: đang là "Word Clone - Design". Có đổi thành "Bubu Word - Design" không.
