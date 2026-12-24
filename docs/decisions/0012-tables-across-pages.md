# 0012. Bảng nằm trên nhiều trang

Ngày: 22/12/2026

Tiếp theo 0011. Thay cho mục "Hàng của bảng chưa chia được giữa hai trang" ở đó.

## Quy tắc (đo bằng Word 16 trên Mac)
- Các hàng tiêu đề lặp lại ở đầu mỗi trang mà bảng đi tiếp. Tiêu đề không đứng một mình ở cuối trang.
- Hàng cao được chia theo từng ô, mỗi ô ngắt ở dòng của nó. Quy tắc dòng lẻ và giữ dòng áp dụng cả trong ô. Có một ô không để lại được dòng nào thì cả hàng sang trang sau.
- Không chia: hàng đặt "không tách" (`cantSplit`) và hàng có chiều cao chính xác. Hàng có chiều cao tối thiểu lớn hơn chỗ còn lại thì sang trang sau.
- Hàng "không tách" mà cao hơn cả trang thì vẫn bị chia. Tiêu đề khi đó không lặp lại nếu lặp lại thì hàng không còn vừa.
- Ngắt được giữa các hàng của một ô gộp dọc, chữ trong ô gộp chảy tiếp.
- "Giữ với đoạn sau" của cả hàng lấy theo đoạn đầu của ô đầu.
- Mỗi phần của hàng bị chia có viền và lề ô trên, dưới riêng.

## Cách làm
- Rust quyết định, như 0011 (`bubu-layout`: `rows.rs`, `pieces.rs`). Webview gửi các dòng trong từng ô. Kết quả có thêm `cuts`: ô nào ngắt ở dòng nào.
- Trong trình soạn thảo, hàng bị chia vẫn là một hàng. Mỗi ô là một vùng `float` riêng, nên đặt khe giữa hai trang vào đầu ô là chữ tự chảy qua, giống phần thân. Đoạn bắt đầu trang mới thì được đẩy xuống bằng margin.
- Hàng đang nằm trên hai trang không đo được chiều cao thật, nên gửi 0 và Rust tính lại từ các ô. Nếu không, lần chia sau ra kết quả khác lần trước.
- Tiêu đề lặp lại và đường viền ở chỗ ngắt là lớp vẽ phủ lên (`repeats.ts`), không thuộc tài liệu, không bấm vào được. Phần bảng giữa hai trang bị cắt bằng `clip-path`.
- In và PDF: mỗi tờ dựng lại đúng phần bảng của trang đó (`tableParts.ts`).
- Mỗi tờ in có `contain: size`. Nếu không, WebKit tự ngắt trang thêm bên trong tờ và đẩy các dòng bị ẩn phía trên xuống đầu giấy. Lỗi này có từ 0011, xảy ra khi phần bị ẩn cao hơn lề trên.
- Mép trên và mép dưới của bảng đo riêng (`edge`, `below`): viền 1px không chia đều cho hai phía, nên nếu coi như nhau thì mỗi bảng nhỏ hụt 1px và đoạn cuối trang bị đẩy sang trang sau.
- Khi trang chưa chia lại, trình soạn thảo chưa cuộn tới con trỏ nằm ngoài màn hình (`scroll.ts`). Nếu không, bấm Enter ở cuối một trang kết thúc sớm thì màn hình nhảy sang trang sau.
- `tblHeader` và `cantSplit` giờ là thuộc tính của hàng (`header`, `cantSplit`), không còn là XML giữ nguyên. Có nút trong tab Bảng, nhóm "Qua trang".

## Theo Word
- Ba file thử (42 trường hợp, 90 trang): 826 chỗ so sánh, khác một chỗ.
- Chỗ khác: viền 1pt ở Word dày 1,33px, WebKit làm tròn xuống 1px. Khi trang chỉ còn thiếu chưa tới 1px là hết chỗ thì app có thể giữ thêm một dòng.

## Khác Word hoặc chưa làm
- Bảng lồng trong ô không bị chia: cả bảng con sang trang sau.
- Không kéo được chiều cao của hàng đang nằm trên hai trang.
