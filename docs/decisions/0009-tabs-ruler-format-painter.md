# 0009: Điểm dừng tab, thước kẻ và sao chép định dạng

Ngày: 22/12/2026

## Điểm dừng tab
- Mô hình: `ParagraphProps.tabs` là danh sách `{pos, align, leader}`, `pos` là twip tính từ lề trái (không phải từ chỗ thụt). `clear` xoá một điểm dừng của style. Điểm dừng lạ (`num`, vị trí không hợp lệ) giữ nguyên XML.
- Khoảng cách mặc định đọc từ `settings.xml` (`defaultTabStop`), thiếu thì 720.
- Trong trình soạn thảo, tab vẫn là một ký tự `\t` có decoration bao quanh. Vị trí đặt bằng `tab-size` trong một style sheet riêng, không sửa DOM của ProseMirror, nên không ảnh hưởng bộ gõ tiếng Việt.
- `tabs/layout.ts` đo rồi mới ghi, tối đa 4 lượt, để tài liệu dài không bị tính bố cục lại nhiều lần. Bản in đầu trang dùng chung hàm này.

## Theo Word (đã so bằng Word 16 trên Mac, 21 đoạn mẫu)
- Thụt treo là một điểm dừng, và thay cho các điểm mặc định nằm trước nó.
- Điểm dừng phải nằm ngoài lề phải: chữ kết thúc ở lề.
- Kiểu thập phân canh theo dấu phẩy. Dấu chấm là dấu phân cách hàng nghìn.
- Chữ dài hơn điểm dừng phải: chữ nối ngay sau, không nhảy sang điểm khác.
- `bar` chỉ vẽ vạch dọc, không dừng chữ. Vạch nằm bên trái chỗ thụt thì chưa hiện.

## Thước kẻ
- Bốn tay kéo: dòng đầu, các dòng sau, cả đoạn, bên phải. Bắt vào từng 0,25 cm và vào lề, giữ Alt/Option để kéo mịn. Cả lần kéo là một bước hoàn tác, Esc để bỏ.
- Bấm vào thước để đặt tab, kéo để dời, kéo ra khỏi thước để xoá. Ô vuông bên trái đổi kiểu tab. Bấm đúp vào tab, hoặc "Điểm dừng tab…" trong khoảng cách đoạn, để đặt số chính xác và ký tự dẫn.
- Trong bảng, số 0 là mép chữ của ô đang có con trỏ.

## Sao chép định dạng
- Con trỏ đứng yên hoặc chọn cả đoạn: chép cả định dạng chữ và đoạn. Chọn một phần đoạn: chỉ chép chữ.
- Bấm vào một từ thì từ đó nhận định dạng chữ, đoạn nhận định dạng đoạn.
- Chép theo hình thức nhìn thấy (style cộng định dạng riêng) và chỉ ghi phần khác với style của đoạn đích. Liên kết không bị chép và không bị mất.
- Bấm nút một lần dùng một lần. Bấm đúp dùng đến khi nhấn Esc.
- Định dạng chép từ tài liệu khác không áp dụng được, vì style và danh sách không trùng nhau.

## Chưa làm
- Điểm dừng phải nằm giữa chỗ thụt phải và lề phải: app cho chữ dừng ở chỗ thụt, Word cho ra tới điểm dừng. Chỉ thấy khi đoạn có thụt phải. Mục lục do app tạo không có thụt phải nên không bị.
