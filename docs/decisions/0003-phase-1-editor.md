# 0003: Cách làm và thư viện cho Phase 1

Trạng thái: chốt. Thay phần hộp thoại chọn file trong 0002.

## Đọc, ghi .docx
- Khi lưu, Rust ghi lên bản sao của file gốc: chỉ thay phần thân, thêm style hoặc danh sách còn thiếu. Đầu trang, ảnh, ghi chú, cài đặt... giữ nguyên.
- Phần app chưa sửa được (bảng, ảnh, liên kết...) giữ nguyên dạng XML và hiện ở chế độ chỉ đọc.
- Danh sách là thuộc tính của đoạn (`numId`, cấp), giống .docx. Số thứ tự chỉ là phần hiển thị.
- Định dạng của dấu đoạn (`w:pPr/w:rPr`) nằm trong `ParagraphProps.mark`. Số thứ tự và dòng trống lấy cỡ chữ, phông, màu từ đây, giống Word.
- Áp style thì bỏ định dạng trực tiếp (phông, cỡ, màu, đậm...) phủ hơn nửa đoạn, giống Word.
- Tô sáng của .docx (`w:highlight`) chỉ có một số màu cố định. Màu tô tự chọn lưu bằng nền chữ (`w:shd`), Word hiện giống nhau.
- Bảng dán vào được đổi thành các dòng, ô cách nhau bằng tab, cho tới khi sửa được bảng.
- Style tìm theo tên tiếng Anh (`heading 1`, `Quote`) vì id đổi theo ngôn ngữ của Word.
- Giãn dòng đơn tính cố định 1,15 lần cỡ chữ để macOS và Windows giống nhau. Có thể lệch nhẹ so với Word.

## File và khôi phục
- Hộp thoại mở và lưu chạy trong Rust. Webview không có quyền `dialog` và không biết đường dẫn file. Bỏ gói npm `@tauri-apps/plugin-dialog`.
- Crate mới `bubu-storage`: ghi file một bước (không để lại file dở dang) và bản khôi phục. Bản khôi phục nằm trong thư mục dữ liệu của app, ghi sau 10 giây kể từ lần sửa, xóa khi đã lưu hoặc đã bỏ.
- Crate mới `bubu-cli`: lệnh `roundtrip`, chỉ in số liệu.

## In và xuất PDF
- Dùng webview của hệ thống: `NSPrintOperation` trên macOS, `PrintToPdf` trên Windows. Không thêm thư viện tạo PDF.
- Giới hạn: chưa in đầu trang, chân trang và ảnh. Ngắt trang có thể khác Word cho tới Phase 3.

## Cập nhật
- `requireSignedVersion` có sẵn trong `tauri-plugin-updater` và đã bật.
- Không dùng `tauri-plugin-process` như 0001 ghi: Rust khởi động lại app bằng `AppHandle::restart`, không cần thêm quyền.
- `pubkey` đang để trống. Khi còn trống, app báo chưa thiết lập và không lên mạng, còn `release.yml` dừng với lỗi.
- `createUpdaterArtifacts` nằm riêng trong `tauri.release.conf.json` để build ở máy không cần khóa.
- Bản macOS ký ad-hoc (`signingIdentity: "-"`), không cần tài khoản Apple. Lần mở đầu tiên macOS vẫn cảnh báo.

## Thư viện
- `font-kit`: danh sách phông hệ thống. `arboard`: đọc clipboard cho nút Dán.
- `objc2-*` và `webview2-com`: in và xuất PDF. Dùng cùng phiên bản với Tauri.
- `jsdom` (chỉ để test).
