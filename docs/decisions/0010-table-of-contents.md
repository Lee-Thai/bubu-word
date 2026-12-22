# 0010: Mục lục

Ngày: 22/12/2026

## Hành vi
- Tab Tham chiếu có: Chèn mục lục, Số cấp tiêu đề (mặc định 1 đến 3), Xoá mục lục. Không có nút Cập nhật vì mục lục tự cập nhật.
- Tự cập nhật sau khi ngừng sửa 1 giây. Lúc lưu, tự lưu và in thì cập nhật ngay. Đang gõ dở bộ gõ tiếng Việt (composition) thì chờ.
- File chỉ mở ra, chưa sửa gì, thì giữ nguyên số trang của Word, kể cả khi in.
- Nội dung mục lục luôn lấy từ tiêu đề. Gõ vào mục lục sẽ bị ghi đè, nhưng định dạng (đậm, cỡ chữ, giãn dòng) của từng cấp thì giữ.
- Bấm vào một dòng để nhảy tới tiêu đề.
- Lần tự cập nhật không tạo bước hoàn tác riêng.
- Số trang là gần đúng, dùng chung cách đo với số trang ở thanh trạng thái, cho tới khi có phân trang thật ở Phase 3.

## Mô hình
- `Block::Toc { code, sdt, entries }`. `code` là mã trường `TOC`, `entries` là các đoạn thường có liên kết tới bookmark của tiêu đề.
- Hiểu `\o \h \z \u \w \x \t \*`. Mục lục hình (`\c`), theo mục đánh dấu (`\f`), bị khoá, có bảng bên trong hoặc trường không khép kín thì giữ nguyên XML, không sửa được trong app.
- Mục lục không đổi so với file gốc thì ghi lại đúng XML cũ.
- Mục lục mới nằm trong khung "Table of Contents" của Word, nên Word hiện nút Update Table.
- `ParagraphProps.bookmark`: tên bookmark mới của tiêu đề, ghi ra thành `bookmarkStart/End`. Tiêu đề đã có bookmark `_Toc…` của Word thì dùng lại.
- Style `toc 1` đến `toc 9` và `TOC Heading` có sẵn trong app, chỉ ghi vào file khi dùng tới.

## Theo Word (đã so bằng Word 16 trên Mac)
- Word ghi style Hyperlink cho chữ trong mục lục nhưng hiện màu đen, không gạch chân. App cũng vậy.
- Nhảy tới tiêu đề thì tiêu đề lên đầu màn hình.
- Bookmark ẩn ở đầu và cuối tiêu đề: Backspace và Delete bước qua chứ không xoá (`markerKeys.ts`). Chèn mục lục ở đó không để lại dòng tiêu đề trống.
- File mẫu 7 trang do app tạo, cho Word cập nhật toàn bộ: 15/15 số trang trùng nhau.
