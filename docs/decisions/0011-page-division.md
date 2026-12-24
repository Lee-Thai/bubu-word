# 0011. Chia trang

Ngày: 22/12/2026

Thay cho phần "PDF và in" của 0008 và phần số trang gần đúng của 0010.

## Cách chia
- Webview biết chữ cao bao nhiêu và xuống dòng ở đâu, nên chỉ webview đo: chiều cao từng dòng, từng hàng của bảng (`features/editor/pages/lines.ts`, `flow.ts`). Đoạn không đổi thì không đo lại.
- Quyết định dòng nào sang trang mới là của Rust: `bubu-layout::paginate`, gọi qua lệnh `paginate`. Crate này không biết gì về webview hay .docx nên test được riêng.
- Theo quy tắc của Word: dòng lẻ đầu và cuối trang, giữ với đoạn sau, giữ các dòng cùng nhau, ngắt trang trước đoạn, dấu ngắt trang. Bốn thuộc tính của đoạn (`keepNext`, `keepLines`, `pageBreakBefore`, `widowControl`) giờ nằm trong `ParagraphProps`. Chưa có nút để chỉnh, nhưng đọc, áp dụng và ghi lại được.
- Phần giữ cùng nhau mà cao hơn một trang thì vẫn bị chia.

## Trên màn hình
- Chữ vẫn là một trình soạn thảo duy nhất. Khe giữa hai trang là các khối `float` đặt trước phần soạn thảo, chữ tự chảy vòng qua. Nhờ vậy không chèn gì vào giữa đoạn đang gõ, con trỏ và bộ gõ tiếng Việt không bị ảnh hưởng.
- Bảng không chảy vòng qua `float` được, nên chèn một hàng trống không thuộc tài liệu vào giữa hai hàng.
- Đoạn có viền trên, đoạn có số hay dấu đầu dòng và đoạn thụt treo được đẩy xuống nguyên cả đoạn khi đứng đầu trang. Số cộng với phần thụt âm rộng bằng 0, nên nếu chờ `float` đẩy thì số nằm lại trang trước.
- Trong phần soạn thảo không dùng `float` cho việc khác: `float` sau không đứng cao hơn `float` trước nó, nên sẽ rơi xuống cuối tài liệu.
- Dòng trống rộng 0 nên không bị `float` đẩy đi. CSS cho nó rộng 1px.
- Đầu trang và chân trang trên từng trang là bản sao. Bấm đúp vào trang nào thì sửa ngay tại trang đó.
- Chia lại sau mỗi lần sửa, chờ tối đa nửa giây. Lưu và in thì chia lại ngay trước đó.
- Thanh trạng thái hiện trang có con trỏ. Cuộn khỏi con trỏ thì hiện trang đang xem, như Word.

## In và PDF
- Mỗi trang trên màn hình dựng thành một tờ riêng, gồm đúng các dòng của trang đó và đầu, chân trang. Bản in vì vậy khớp màn hình từng dòng.
- Dòng bị cắt ở cuối trang được ẩn hẳn (`hideOutside.ts`), để PDF không có chữ đó hai lần.
- Chỉ in một lượt. Bỏ `lopdf` (0016 dùng lại cho việc khác) và `printing/stamp.rs`.

## Theo Word (đã so bằng Word 16 trên Mac)
- File mẫu 13 trang (tiêu đề, giãn dòng khác nhau, bảng dài, ảnh, danh sách, viền, bốn thuộc tính trên): cả 13 trang bắt đầu ở cùng một dòng.
- Khoảng cách trước đoạn bị bỏ ở đầu mọi trang trừ trang đầu, kể cả sau dấu ngắt trang. Đầu phân đoạn thì khác, xem 0016.

- Khác Word: nhiều đoạn có khung liền nhau cao hơn Word khoảng 0,1pt mỗi khung. File thử 110 khung rồi 110 mục danh sách: 5 trang đầu bắt đầu giống Word, từ trang 6 lệch một dòng, tổng số trang bằng nhau.
- Khác Word: ở đoạn căn đều hai bên, Word (chế độ tương thích 15) ép khoảng trắng một chút để nhét thêm chữ vào cuối dòng, WebKit thì không. Có đoạn dài hơn Word một dòng.
- Khác Word: file không có kiểu "Normal Table" thì Word chừa lề ô trái phải 10 twip, app để 0. File do Word tạo luôn có kiểu này nên không gặp.
- Hợp đồng giả 29 trang: tổng số trang bằng Word, 72/77 tiêu đề nằm cùng trang, 5 tiêu đề lệch một trang vì hai điểm trên.

## Chưa làm
- Hàng của bảng chia giữa hai trang, dòng tiêu đề lặp lại: đã làm, xem 0012.
- Đoạn nối tiếp (`continuous section`) và khổ giấy khác nhau trong một file: đã làm, xem 0016.
- Thu phóng khác 100% làm chữ xuống dòng hơi khác: đã sửa, xem 0017.
