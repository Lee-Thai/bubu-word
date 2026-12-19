# Bubu Word

App soạn thảo .docx thay cho Word, dùng cá nhân và cho công việc văn phòng: hợp đồng, biểu mẫu hành chính, đơn từ. Tauri 2 (Rust) + React/TypeScript/Vite. Mac M1 (aarch64) và Windows x64. Chạy offline. Giao diện tiếng Việt. Đọc ghi .docx giữ được định dạng cơ bản để mở lại bằng Word không bị lỗi.

## Đọc gì trước khi làm
- `docs/plan.md`: phạm vi, stack, các phase, mục "Hoàn thành khi".
- `docs/design-tokens.md`: màu và token. `design/`: mockup tham chiếu (HTML tĩnh, không copy nguyên xi).
- `docs/decisions/`: quyết định đã chốt. Không làm ngược lại nếu chưa có quyết định mới.
- `docs/plan.md` mục 4: chỉ làm phase đang được giao. Không làm việc của phase khác.

## Quy ước

- Logic tài liệu (mô hình, đọc/ghi .docx, phân trang) nằm trong `crates/`, không viết trong frontend.
- Phụ thuộc một chiều: `bubu-docx-model` ← `bubu-docx` ← `app/src-tauri`. `bubu-layout` chỉ phụ thuộc `bubu-docx-model`. Không phụ thuộc ngược.
- Frontend chia theo tính năng: `app/src/features/<tên>/`. Dùng chung ở `app/src/shared/`. Feature không import feature khác.
- Màu, cỡ chữ, khoảng cách lấy từ `app/src/styles/tokens.css`. Không gõ cứng mã màu hay px trong component.
- Mọi chuỗi giao diện tiếng Việt đặt trong `app/src/shared/i18n/vi.ts`. Không viết chuỗi tiếng Việt thẳng vào component.
- Commit message và comment trong code viết bằng tiếng Anh. Chuỗi giao diện vẫn tiếng Việt (trong `vi.ts`). Tài liệu trong `docs/` và `CLAUDE.md` viết tiếng Việt.
- Mỗi file dưới khoảng 400 dòng. Dài hơn thì tách.
- Hàm xử lý .docx mới phải có test. Test dùng file .docx tự tạo bằng dữ liệu giả, đặt trong `tests/fixtures/`.
- Quyết định kỹ thuật mới (thư viện mới, đổi cấu trúc, đổi cách làm) thì thêm file vào `docs/decisions/`, đánh số tăng dần.
- Mỗi phase làm trên một nhánh riêng. CI xanh và đạt đủ mục "Hoàn thành khi" thì mới gộp vào `main`.
- Xong phase: chạy app thật, kiểm từng mục "Hoàn thành khi" và báo mục nào chưa đạt. Còn lỗi thì không commit, báo lại trước.

## Kiểm thử kỹ sau mỗi lần làm

Áp dụng cho mọi thay đổi, kể cả sửa nhỏ. Chưa làm đủ các bước này thì chưa được báo là xong.

1. Viết test cho phần mới hoặc lỗi vừa sửa. Lỗi người dùng báo phải có test tái hiện lỗi đó, nếu viết được.
2. Chạy toàn bộ: `cd app && npx tsc --noEmit && npx vitest run`. Có sửa Rust thì thêm `cargo test --workspace`, `cargo clippy --workspace --all-targets`, `cargo fmt --check`.
3. Build rồi thao tác trong app thật, không chỉ dựa vào test. Chụp màn hình và nhìn kết quả.
4. Thử cả trường hợp dễ hỏng, không chỉ trường hợp đúng: ô trống, giá trị sai hoặc quá lớn, chọn tất cả, nhiều đoạn, dòng trống, danh sách, bảng, hoàn tác và làm lại, bàn phím và chuột, gõ tiếng Việt có dấu, lưu rồi mở lại.
5. Thử lại các tính năng nằm cạnh phần vừa sửa để chắc không làm hỏng.
6. Tính năng soạn thảo: so với Microsoft Word thật khi có thể. Khác Word thì sửa, hoặc nói rõ vì sao để khác.
7. Khi báo cáo: nói rõ đã thử gì, kết quả ra sao và chưa thử được gì.

- Mỗi phần một commit. Test xong phần này mới làm phần tiếp theo.
- File thử chỉ để trong `~/Desktop/bubu-test`. Thử xong thì đóng app thử và xoá dữ liệu thử do mình tạo.

## Dữ liệu và file thật

- Không commit file .docx, .doc, .pdf hay tài liệu thật của người dùng vào repo, kể cả trong `tests/` hay `fixtures/`. Test dùng file tự tạo.
- Không đưa file thật vào CI, log, issue, PR hay artifact. Không in nội dung tài liệu ra terminal khi debug. Chỉ in cấu trúc (số đoạn, số bảng, tên style).
- Trước mỗi commit: kiểm tra không có file .docx, .pdf hay dữ liệu thật trong thay đổi.

## Cập nhật ứng dụng (docs/decisions/0001-update-check.md)

- Chỉ kiểm tra khi người dùng bấm "Kiểm tra cập nhật…". Không tự kiểm khi mở app, không kiểm định kỳ.
- Chỉ Rust được gọi mạng. Webview không có quyền `updater:*`. CSP của webview chặn mọi kết nối khác.
- Chỉ cài bản có chữ ký minisign hợp lệ. Không tắt kiểm chữ ký, kể cả khi debug.
- Trước khi cài, nếu có thay đổi chưa lưu thì hỏi Lưu, Không lưu, Huỷ.
- Private key không bao giờ nằm trong repo, log hay chat. Claude không tạo, không đọc khóa này.

## Bảo mật (tối thiểu)

- App chạy offline. Không telemetry, không crash report, không gửi nội dung tài liệu đi đâu.
- Quyền webview tối thiểu. File dialog chỉ đọc và ghi đường dẫn người dùng chọn.

## Lệnh

- `cargo test --workspace`
- `cd app && npm run tauri dev`
- `cd app && npm run build`
- `cargo run -p bubu-cli -- roundtrip <file.docx>`: đọc rồi ghi lại, so sánh cấu trúc. Chỉ in số liệu, không in nội dung.
