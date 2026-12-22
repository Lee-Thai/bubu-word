# 0006: Liên kết, ngắt trang, đường kẻ ngang

## Liên kết

- Liên kết là thuộc tính `link` của `Run`, không phải một khối bao quanh. Chỉ liên kết bao quanh chữ thường mới thành `link`. Liên kết chứa ảnh, field hoặc bookmark giữ nguyên XML gốc.
- Kiểu ký tự Hyperlink đi cùng mark `link` trong trình soạn thảo. Gõ tiếp sau liên kết hoặc gỡ liên kết thì chữ trở lại bình thường.
- Bấm thường chỉ đặt con trỏ. Giữ ⌘ (Ctrl trên Windows) và bấm mới mở, giống Word.
- App không tự mở mạng. Rust chuyển địa chỉ cho hệ điều hành mở bằng app mặc định. Chỉ nhận `http`, `https`, `mailto`, `tel`, `ftp`; kiểm cả ở frontend lẫn ở Rust vì tài liệu có thể do người khác gửi.
- Không thêm crate. Dùng `NSWorkspace` và `ShellExecuteW` từ các crate đã có.
- Không tự biến địa chỉ thành liên kết khi đang gõ.

## Ngắt trang

- Là ký tự `\u{c}` trong `Run.text`, cùng cách với `\n` và `\t`. XML không cho phép ký tự này nên không lẫn với chữ thật.
- Chèn vào giữa đoạn thì tách đoạn: phần sau sang trang mới là một đoạn riêng. Không chèn được trong bảng.
- Trên màn hình hiện bằng nét đứt. Khi in và xuất PDF là ngắt trang thật. Trên màn hình, chữ sau dấu này cũng sang trang mới (0011).

## Đường kẻ ngang

- Là đoạn trống có viền dưới (`w:pBdr`), giống cách Word làm khi gõ `---`. Không dùng hình vẽ.
- `ParagraphProps.borders` đọc và hiện được viền của mọi đoạn, kể cả viền lấy từ style. `w:bar` giữ nguyên XML, chưa hiện.
- Word gộp các đoạn liền nhau có viền giống hệt thành một khung, chỉ vẽ đường cuối. Vì vậy đường kẻ ngang có thêm `w:between` để chèn nhiều đường liên tiếp thì đường nào cũng hiện.

## In và xuất PDF

- Nửa lề trái phải là lề của máy in, nửa còn lại là padding của trang. WebKit cắt mọi thứ in ra ngoài lề, làm mất cạnh khung quanh đoạn và mép bảng.
- Trang in có bề rộng cố định. Nếu để tự động, WebKit dàn trang hẹp hơn rồi phóng to khoảng 6,7%, cỡ 13 in ra thành 13,87.
