# 0018. Chữ Hàn: phông riêng và chữ lưu tách nét

## Quyết định
- `RunProps` có thêm `font_asian`, là phông của chữ Hàn, Trung, Nhật (`w:eastAsia`). Không có nghĩa là do kiểu quyết định, và khi lưu không tự ghi thêm.
- Thuộc tính của `w:rFonts` mà mô hình không hiểu (`w:hint`, `w:eastAsiaTheme`...) giữ nguyên trong `extra`, khi lưu gộp lại thành một `w:rFonts`.
- Chọn phông trên thanh công cụ thì áp cho mọi loại chữ, kể cả chữ Hàn.
- Khi đọc file và khi dán, chữ Hàn lưu tách nét (NFD) được ghép thành âm tiết. Chữ khác giữ nguyên, kể cả dấu tiếng Việt lưu rời.

## Lý do
- Trước đây chỉ đọc `w:ascii` rồi ghi nó đè lên `w:eastAsia`, nên lưu là mất phông Hàn, kể cả ở đoạn không sửa.
- Đa số phông không ghép được nét rời nên hiện `ㅎㅏㄴ` thay vì `한`. Theo Unicode, hai cách lưu là cùng một chữ.

## Lưu ý
- Không đổi `w:eastAsiaTheme` thành tên phông: phông thật phụ thuộc ngôn ngữ của máy và của file. Trên màn hình chữ đó dùng phông Hàn mặc định của máy, file thì không đổi.
- Khác Word: Word chỉ đổi phông chữ Hàn khi phông được chọn có chữ Hàn.
- Đoạn chỉ khai báo phông Latin mà kiểu có phông Hàn riêng: file giữ đúng, màn hình dùng phông Hàn mặc định của máy.
