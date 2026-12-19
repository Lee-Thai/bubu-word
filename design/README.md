# Thiết kế Bubu Word (tham chiếu)

Các file `.dc.html` là mockup HTML tĩnh xuất từ artifact "Word Clone - Design". Dùng để đối chiếu bố cục, khoảng cách và màu. Không copy nguyên xi vào app.

- `Main.dc.html`: màn hình soạn thảo, 1440×900. Hiện mới vẽ tab Trang chủ.
- `FileMenu.dc.html`: menu Tệp.
- `Update.dc.html`: hộp thoại có bản cập nhật.
- `About.dc.html`: thông tin ứng dụng (từ menu Trợ giúp).
- `Tokens.dc.html`: bảng màu token.
- `canvas.json`: chỉ mục canvas, chỉ dùng để biết thứ tự và vị trí các artboard.

Các artboard dùng CSS variable `var(--color-...)`. Giá trị nằm trong `../docs/design-tokens.md`.

Chưa có thiết kế: các tab Chèn, Bố cục, Xem, màn hình Page Setup, và ribbon đầy đủ cho tab Tham chiếu.
