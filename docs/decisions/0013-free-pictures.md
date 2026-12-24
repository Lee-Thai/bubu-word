# 0013. Ảnh đặt tự do: con dấu, chữ ký, logo

Ngày: 22/12/2026

Tiếp theo 0005. Chữ chảy vòng quanh ảnh thì không làm (xem `docs/plan.md`).

## Phạm vi
- Ảnh nằm trước hoặc sau chữ (`wp:anchor` có `wrapNone`). Hiện từ file Word, kéo để di chuyển, đổi cỡ, cắt, căn trái, giữa, phải, đổi lớp trên dưới, in, xuất PDF, lưu lại. Có cả trong đầu trang và cuối trang.
- Vẫn hiện "[Hình ảnh]" và giữ nguyên khi lưu: ảnh có chữ chảy quanh, ảnh xoay hoặc lật, EMF/WMF, ảnh VML của file cũ, ảnh đặt vị trí theo phần trăm. Đường kẻ và khung chữ xem 0015.

## Quy tắc (đo bằng Word 16 trên Mac)
- Ảnh thuộc về một chỗ trong chữ (điểm neo), nằm cùng trang với dòng chứa điểm neo.
- Không kéo ảnh vào trong trang: phần lọt ra ngoài mép giấy bị cắt.
- Ngang: `column` và `margin` đều tính từ lề chữ. `character` tính từ mép trái của chữ đứng **trước** điểm neo.
- Dọc: `paragraph` tính từ đầu đoạn, gồm cả khoảng cách trước đoạn. Đoạn bắt đầu ở trang trước thì tính từ đầu vùng chữ của trang có điểm neo. `line` tính từ đầu dòng. Căn dọc theo `paragraph` bị bỏ qua.
- Trong ô bảng, mốc ngang (trừ `character`) là vùng chữ của ô, mốc dọc `page` và `margin` là ô.
- `relativeHeight` lớn hơn thì nằm trên. Bằng nhau thì ảnh đứng sau trong tài liệu nằm trên.

## Cách làm
- Rust tính vị trí (`bubu-layout/src/floats.rs`, lệnh `place_floats`). Webview chỉ đo những gì có quanh điểm neo và đặt ảnh vào chỗ nhận được. Chạy sau khi chia trang xong.
- Trong trình soạn thảo, điểm neo là một `span` rỗng trong dòng, ảnh là phần tử con đặt tuyệt đối. Ảnh không ảnh hưởng tới dòng chữ nên không làm trang chia lại.
- WebKit báo điểm neo ở đầu đoạn vẫn nằm trên trang cũ khi cả đoạn đã sang trang mới. Vì vậy dòng của điểm neo lấy theo chữ đứng cạnh nó.
- Đoạn chỉ có ảnh tự do được coi như dòng trống, nếu không nó không sang trang mới được.
- Kéo ảnh sang chỗ khác thì điểm neo chuyển theo đoạn chữ gần nhất phía trên, để ảnh đi cùng đoạn đó khi thêm bớt chữ. Vị trí ghi lại giống Word: ngang theo `column`, dọc theo `paragraph`. Luôn còn ít nhất nửa ảnh trên giấy.
- Ảnh sau chữ vẫn chọn được bằng chuột ở chỗ không có chữ.
- In: mỗi tờ vẽ theo thứ tự đầu trang và cuối trang, ảnh sau chữ, chữ, ảnh trước chữ.
- Vị trí ảnh trong clipboard được kiểm tra trước khi nhận, vì trang web có thể đưa vào giá trị mà file không chứa được.

## Theo Word
- Ba file thử (86 + 7 + 9 trang): vị trí ảnh khớp Word trong sai số đo (2 đến 6 pt, đo trên ảnh chụp màn hình), trừ một trường hợp bên dưới.

## Khác Word
- `allowOverlap="0"` trên hai ảnh chồng nhau: Word đẩy ảnh sau sang bên cạnh, app để chồng. Thuộc tính này vẫn được giữ khi lưu.
