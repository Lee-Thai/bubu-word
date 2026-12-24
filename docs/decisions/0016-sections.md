# 0016. Phân đoạn: trang dọc và trang ngang trong một file

Ngày: 23/12/2026

Thay cho phần "Mô hình" của 0008 (coi cả tài liệu là một phần duy nhất).

## Mô hình
- Mỗi dấu ngắt phân đoạn là một khối ở ngoài cùng, giữ khổ giấy, lề và đầu trang của phân đoạn **kết thúc** ở đó, giống `w:sectPr` trong file. Thuộc tính `page` và `headers` của tài liệu là của phân đoạn **cuối**.
- Phân đoạn chỉ giữ đầu trang của riêng nó. Thiếu loại nào thì lấy của phân đoạn trước, giống "Link to Previous" của Word. `shared/document/sections.ts` lo phần này.
- Đầu trang nhớ phần của file mà nó được đọc từ đó (`part`), để XML giữ nguyên bên trong vẫn trỏ đúng ảnh khi chép sang phân đoạn khác.
- Trình soạn thảo tự giữ: trước và sau mỗi dấu ngắt có một đoạn, không có dấu ngắt trong bảng.

## Chia trang
- `bubu-layout::paginate` nhận danh sách phân đoạn, mỗi phân đoạn có chiều cao vùng chữ riêng, và trả về phân đoạn của từng trang.
- Mọi phân đoạn vẫn chung một trình soạn thảo, rộng bằng tờ giấy rộng nhất. Trang hẹp hơn nằm giữa. Phần trống thêm hai bên là viền trong suốt của từng khối (`pages/sides.ts`), nên con trỏ và bộ gõ không bị ảnh hưởng. Tài liệu chỉ có một loại trang thì không thêm gì.

## In và PDF
- Webview chỉ in được một khổ giấy mỗi lần. Các tờ được in ở góc trên bên trái của tờ giấy đủ lớn cho mọi trang, rồi Rust cắt từng trang của PDF về đúng khổ (`printing/sizes.rs`).
- Thư viện: thêm lại `lopdf` (MIT), tắt mọi feature mặc định. Chỉ dùng để đổi `MediaBox`. Tài liệu có một khổ giấy thì PDF được giữ nguyên, không đi qua `lopdf`.
- Hộp thoại in của macOS dùng khổ của trang đầu và tự xoay trang nằm ngang.

## Theo Word (đã so bằng Word 16 trên Mac)
- File mẫu 4 phân đoạn, 6 trang (dọc, ngang, dọc đánh số lại, liền trang với lề khác): cả 6 trang bắt đầu ở cùng một dòng, cùng đầu trang, cùng số trang.
- Khoảng cách phía trên của đoạn đầu phân đoạn vẫn được tính ở đầu trang, trừ đi khoảng cách phía dưới của đoạn trước dấu ngắt. Sau dấu ngắt trang thường thì không.
- Xoá dấu ngắt thì phần trên lấy khổ giấy của phần dưới.

## Khác Word
- Phân đoạn mới chèn không có "Trang đầu khác". Word chép cả lựa chọn này, nên trang đầu của mỗi phần mất số trang, trong khi công văn chỉ muốn bỏ ở trang đầu tiên.
- Xoá một dấu ngắt thì dấu ngắt đứng trước nó giữ nguyên kiểu (sang trang mới hay liền trang). Kiểu này lưu ở phân đoạn đứng sau dấu ngắt, nên trong Word nó đổi theo phần dưới, dù người dùng không đụng tới dấu đó.
- Xoá dấu ngắt thì đầu trang của phần trên được chuyển xuống nếu phần dưới đang dùng chung, để nội dung không biến mất.
- Phân đoạn bắt đầu ở trang chẵn hoặc lẻ: số trang nhảy đúng, nhưng không in thêm trang trắng.
- Dấu ngắt không chiếm dòng. Trong Word, dấu ngắt nằm ở đoạn trống thì đoạn đó cao một dòng.
- Phân đoạn liền trang nhưng khác khổ giấy thì sang trang mới.

## Chưa làm
- Chia cột. File có cột vẫn giữ nguyên khi lưu, nhưng hiện một cột.
