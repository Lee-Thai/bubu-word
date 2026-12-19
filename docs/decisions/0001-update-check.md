# 0001: Kiểm tra và tự cài cập nhật

Trạng thái: chốt. Tham chiếu từ bubu-excel docs/decisions/0026-update-check.md.

## Quyết định
- Có mục "Trợ giúp → Kiểm tra cập nhật…". Chỉ lên mạng khi người dùng bấm.
- Nguồn: `latest.json` trên GitHub Releases của repo này. HTTPS bắt buộc.
- Có bản mới: hiện hộp thoại với phiên bản đang dùng và phiên bản mới. Nút Để sau hoặc Cập nhật ngay.
- Cập nhật ngay: nếu có thay đổi chưa lưu thì hỏi Lưu, Không lưu, Huỷ. Sau đó tải, kiểm chữ ký, cài và khởi động lại.

## Thư viện
- `tauri-plugin-updater` 2 và `tauri-plugin-process`. Không thêm gói npm nào để làm việc này.

## Bảo mật
- Chỉ Rust gọi mạng. Webview không có quyền updater. CSP chặn kết nối khác.
- Public key trong `tauri.conf.json` (`plugins.updater.pubkey`). `requireSignedVersion: true`.
- Private key chỉ nằm trong secret của environment `release` và máy chủ dự án.
- Release tạo ở trạng thái nháp. Chủ dự án kiểm tra rồi mới publish.
- Mất khóa: bản đã cài không tự cập nhật được nữa. Phải cài tay một lần sau khi đổi khóa.

## Giới hạn đã biết
- Bản đầu tiên có nút này phải cài tay.
- Bản cài chưa ký Apple và Microsoft: macOS có thể cảnh báo khi cài lần đầu, Windows có thể hiện SmartScreen.
