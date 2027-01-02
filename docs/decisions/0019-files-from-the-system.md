# 0019. Mở file từ hệ điều hành, và thước dọc

## Mở file bằng nhấp đúp hoặc "Mở bằng"
- Windows truyền đường dẫn ở tham số dòng lệnh, mỗi file một tiến trình, nên mỗi file một cửa sổ. macOS gửi file cho app đang chạy qua `RunEvent::Opened`.
- Rust giữ đường dẫn trong `WaitingFile`. Giao diện chỉ được báo là có file, rồi gọi `open_waiting_file`. Đường dẫn vẫn không bao giờ nhận từ webview.
- Lúc khởi động, có file chờ thì mở file đó, không có thì tạo tài liệu trống. File không đọc được thì báo lỗi và vẫn có tài liệu trống.
- App đang chạy (macOS): có thay đổi chưa lưu thì hỏi Lưu, Không lưu, Huỷ. File đang mở sẵn thì chỉ đưa cửa sổ lên. Chọn nhiều file thì chỉ mở file đầu, vì app có một cửa sổ.
- App khai báo mở được .docx và .doc (`fileAssociations`) để có sẵn trong "Mở bằng". Trên macOS để `rank` là `Alternate`, nên không giành mặc định của Word.
- Trên Windows, bộ cài NSIS ghi loại file vào registry của người dùng. Chưa thử trên máy thật xem có đổi app mặc định khi người dùng chưa chọn app nào không.

## Thước dọc
- Chỉ để xem: vạch cm, số 0 ở đầu vùng chữ, phần lề tô xám. Hiện cho trang có con trỏ, hoặc trang đang xem khi con trỏ đã cuộn khuất, giống số trang ở thanh trạng thái.
- Chưa làm: kéo lề trên, lề dưới và chiều cao hàng bảng như Word. Lề chỉnh ở thẻ Bố cục.
