# 0005: Hình ảnh

Ngày: 2026-12-19. Trạng thái: đã chốt.

## Quyết định

- Ảnh trong tài liệu được gọi bằng đường dẫn của nó trong file .docx (`word/media/…`). Byte của ảnh nằm ở phía Rust, không đi kèm JSON của tài liệu. Webview xin từng ảnh khi cần hiện.
- Webview hiện ảnh bằng `data:` URL. CSP không đổi. Ảnh dán vào chỉ có link hoặc đường dẫn thì bỏ, app không tự tải về.
- Chỉ sửa được ảnh nằm cùng dòng với chữ (inline), định dạng PNG, JPEG, GIF, BMP, không xoay, không lật. Ảnh nổi (chữ bao quanh), ảnh xoay, EMF/WMF, hình vẽ hiện là "[Hình ảnh]" và được giữ nguyên khi lưu. Ảnh đặt trước hoặc sau chữ đã làm ở Phase 3, xem 0013. Hình vẽ xem 0015.
- Định dạng khác (TIFF, WebP, HEIC) và ảnh JPEG có ghi chú xoay được webview vẽ lại qua canvas thành PNG hoặc JPEG rồi mới thêm vào. Rust không cần thư viện giải mã ảnh cho việc này.
- Cắt ảnh không xoá phần bị cắt: ảnh gốc vẫn nằm trong file, giống Word. Bấm "Cỡ gốc" để lấy lại.
- Khi ảnh đang được chọn mà gõ chữ hoặc Enter, chữ đi vào sau ảnh. Word thì thay ảnh bằng chữ; làm khác để không mất ảnh do gõ nhầm.

## Thư viện

Bật feature `image-data` của `arboard` để nút Dán đọc được ảnh từ clipboard. Feature này kéo theo crate `image` và các crate đi cùng.

`clipboard-win` (Windows) và `NSPasteboard` (macOS) để đọc RTF trong clipboard. `clipboard-win` đã có sẵn trong cây phụ thuộc của `arboard`.

## Dán từ Word, thả file

- Khi sao chép cả chữ lẫn ảnh, HTML của Word chỉ có đường dẫn tới ảnh. Ảnh thật nằm trong RTF đi kèm. App ghép theo thứ tự, và chỉ ghép khi số ảnh hai bên bằng nhau để không đặt nhầm ảnh. Ảnh xoay hoặc lật được vẽ lại theo đúng dáng đang thấy rồi mới thêm vào. App không mở file theo đường dẫn trong clipboard.
- Khi ⌘V nội dung từ Word, app đọc lại HTML gốc qua Rust, vì webview có thể đã bỏ ảnh ra khỏi HTML.
- `dragDropEnabled` là `false`, để webview nhận file kéo từ Finder hoặc Explorer. Cửa sổ chặn mọi file thả vào, nếu không webview sẽ mở file đó thay cho app. Chỉ nhận file ảnh thả lên trang.

## Chưa làm

- Sửa chữ mô tả ảnh (alt text). Alt text có sẵn trong file vẫn được giữ.
- Dán từ Word một đoạn có hình vẽ, biểu đồ: số ảnh không khớp nên app chỉ dán chữ và báo người dùng chép riêng từng hình.
