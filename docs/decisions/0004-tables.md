# 0004: Bảng

Trạng thái: chốt. Thay hai ý về bảng trong 0003 (bảng chỉ đọc, bảng dán vào thành dòng có tab).

## Mô hình
- `Block::Table` trong `bubu-docx-model`: độ rộng cột (twip) nằm ở bảng, ô có `colSpan` và `rowSpan`. `vMerge` của .docx đổi sang `rowSpan` khi đọc và đổi ngược lại khi ghi.
- Thuộc tính app chưa dùng tới giữ nguyên XML (`extra`) và được ghi lại.
- Bảng hiếm gặp vẫn chỉ đọc, giữ nguyên XML: hàng lệch cột (`gridBefore`, `gridAfter`), hàng có theo dõi thay đổi, hàng nằm trong content control, `hMerge`, ô gộp còn chữ bị ẩn, hơn 256 cột.
- Kiểu bảng (viền, lề ô, giãn dòng) tính trong Rust. Phần chỉ áp cho hàng đầu, hàng xen kẽ... chưa hiển thị nhưng vẫn giữ khi lưu.
- Tài liệu mới có `settings.xml` với `compatibilityMode` 15. Thiếu nó Word mở ở chế độ tương thích và đặt bảng lệch ra lề.

## Soạn thảo
- Dùng `prosemirror-tables`, có sẵn trong `@tiptap/pm`. Không thêm gói npm.
- Tự viết phần thêm hàng, thêm cột và kéo viền: hàm của thư viện không giữ độ rộng cột theo twip, và thêm nhiều cột trong một bước thì tính sai vị trí.
- Viền và lề ô là decoration vì phụ thuộc vào vị trí của ô trong bảng. Bảng không viền hiện đường chấm mờ, không in ra.
- Không kiểu bảng nào đặt lề ô thì lề là 0, như Word. Lề 108 quen thuộc đến từ style "Normal Table" có trong file.
- Ô bảng không được có `position`: WebKit vẽ nền của ô đó đè lên viền. Ô đang chọn được phủ màu bằng `background-image`.
- Nút viền sáng theo đường kẻ đang thấy của các ô được chọn, hoặc của cả bảng khi chỉ đặt con trỏ. Viền chỉ có một phần thì không nút nào sáng. Chọn độ dày hay màu là đổi ngay các đường đang có; vùng chưa có viền thì giữ lại cho lần bấm nút viền kế tiếp.
- Kéo đường kẻ dưới của hàng để đổi chiều cao. Luôn lưu là "ít nhất" (`atLeast`), vì chiều cao cố định làm Word cắt mất chữ. Hàng không thấp hơn chữ bên trong.
- Bảng mới có độ rộng cột cố định. Thêm cột mà quá khổ chữ thì cả bảng thu lại cho vừa.
- Phím, theo Word đã thử trên máy: gõ đè khi chọn nhiều ô chỉ thay ô đầu; Delete làm trống ô, giữ căn lề; Backspace xóa hẳn khi chọn cả hàng, cả cột, cả bảng. Chọn vài ô lẻ thì Backspace chỉ làm trống (Word hỏi bằng hộp thoại).
- Dán xong thì con trỏ đứng sau các ô vừa dán, để gõ tiếp không đè mất.

## Focus
- WebKit cuộn về con trỏ cũ khi trang nhận lại focus, kể cả khi gọi với `preventScroll`. `focusOnClick.ts` tự trả lại vị trí cuộn.
