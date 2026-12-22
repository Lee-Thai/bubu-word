# 0008. Bố cục trang, đầu trang và chân trang

## Mô hình
- App hiển thị tài liệu như một phần (section) duy nhất: khổ giấy, lề, đầu trang lấy từ phần cuối. Số trang bắt đầu lấy từ phần đầu.
- Khi ghi, chỉ trường nào người dùng đổi mới ghi, và ghi vào mọi phần. Đầu trang không sửa thì giữ nguyên từng byte trong file.
- Trường `PAGE` và `NUMPAGES` là một loại inline riêng (`field`). Từ clipboard chỉ nhận hai mã này, vì mã khác có thể đọc file trên máy.
- Trang và đầu trang là thuộc tính của node `doc` trong trình soạn thảo, nên hoàn tác được như nội dung.

## Soạn đầu trang
- Mỗi đầu trang, chân trang là một trình soạn thảo riêng, dùng chung extension với nội dung. Mở bằng nhấp đúp vào lề hoặc nút ở tab Bố cục.
- `editorBridge.editor` là nơi đang có con trỏ, `editorBridge.body` luôn là nội dung.
- Thoát ra thì toàn bộ phần vừa gõ là một bước hoàn tác.

## PDF và in
WebKit và WebView2 không lặp được đầu trang với đúng số trang. Nên in hai lượt: lượt đầu là nội dung, biết được số trang; lượt sau là một tờ chỉ có đầu và chân trang cho mỗi trang. Rust chồng hai bản lên nhau.

Thư viện mới: `lopdf` (MIT), tắt mọi feature mặc định. Chỉ dùng trong `printing/stamp.rs`. Lớp trên đặt chế độ hoà trộn Multiply vì webview tô nền giấy màu trắng.

In trên Windows: WebView2 chỉ in được thứ nó đang hiển thị, nên bản PDF đã ghép được mở bằng app đọc PDF mặc định. File tạm nằm trong thư mục cache của app và bị xoá ở lần mở sau. Tài liệu không có đầu trang vẫn dùng hộp thoại in như cũ.

## Theo Word (đã đo bằng Word 16 trên Mac)
- Đổi hướng giấy thì lề xoay theo: dọc sang ngang, lề trên lấy lề phải, phải lấy dưới, dưới lấy trái, trái lấy trên.
- Đầu trang cao hơn lề thì đẩy nội dung xuống. Đầu trang riêng của trang đầu chỉ đẩy trang đầu.

## Chưa làm
- Màn hình vẫn là một trang dài: hiện đầu trang của trang đầu và chân trang của trang cuối. Tổng số trang trên màn hình là ước lượng, trong PDF là số thật. Phân trang thật ở phase 3.
- Đầu trang chẵn/lẻ khác nhau: đọc, hiện, sửa và giữ được, chưa có nút bật tắt.
- Chân trang riêng của trang đầu cao hơn lề thì đẩy lề dưới của mọi trang.
- Điểm dừng tab (giữa, phải) trong đầu trang: làm cùng phần thước kẻ.
