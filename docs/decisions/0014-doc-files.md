# 0014. Mở file `.doc` cũ

Ngày: 23/12/2026

## Quyết định
- App tự đọc `.doc` của Word 97 đến 2003, không nhờ Word hay LibreOffice.
- Chỉ đọc. File gốc không bao giờ bị ghi vào: tài liệu mở từ `.doc` chưa có đường dẫn, nên bấm Lưu luôn hỏi tên file `.docx` mới (gợi ý sẵn tên cũ). Bản khôi phục cũng nhớ điều này (`old_name`).
- Crate riêng `bubu-doc`: nhận byte của `.doc`, trả về một gói `.docx` trong bộ nhớ, rồi `bubu-docx` đọc như file bình thường. Nhờ vậy sửa, lưu, in, khôi phục không cần biết tới `.doc`. Crate này không phụ thuộc crate nào khác của dự án (chỉ test mới dùng), `app/src-tauri` và `bubu-cli` gọi nó.
- Thư viện mới: `cfb` (đọc khung file OLE). `flate2` để giải nén ảnh.
- Loại file xét theo nội dung, không theo đuôi. File `.docx` bị đặt đuôi `.doc` vẫn mở được và cũng phải lưu ra tên mới.

## Đọc được
Chữ và định dạng, kiểu, đoạn, danh sách và đánh số, bảng (gộp ô, viền, nền, bảng lồng), đầu và cuối trang, khổ giấy và lề, trường số trang, mục lục, liên kết, chú thích cuối trang, dấu trang, thay đổi được theo dõi, ảnh trong dòng và ảnh đặt tự do (cắt, xoay), hình vẽ đơn giản và khung chữ.

## Không đọc được
- Bình luận, một số hình vẽ lạ như ngôi sao, đối tượng nhúng (chỉ còn ảnh của nó). App nói rõ thiếu phần nào sau khi mở.
- File có mật khẩu, file Word 95 trở về trước, RTF hay trang web đổi đuôi thành `.doc`: báo lý do, không mở.
- Phông TCVN3 (`.VnTime`) và VNI: giữ nguyên chữ và tên phông, không chuyển sang Unicode.

## Hiển thị
Hình vẽ và khung chữ được chuyển sang `.docx` và giữ khi lưu, nhưng trình soạn thảo vẫn hiện "[Hình ảnh]" như với file `.docx` (xem 0013).

## Kiểm chứng
- File do Word ghi: so với bản Word tự chuyển sang `.docx`, các phần đầu trang, khổ giấy, đánh số giống hệt; chỗ khác còn lại là cách ghi (định dạng nằm trong kiểu bảng hay ghi thẳng).
- 46.000 file bị làm hỏng ngẫu nhiên: tìm ra một lỗi dừng đột ngột ở bảng, đã sửa. 16.000 file sau khi sửa không còn lỗi, chậm nhất 0,08 giây.
- Test tự dựng file `.doc` bằng code (`crates/bubu-doc/tests/common`), không có file `.doc` nào trong repo.
