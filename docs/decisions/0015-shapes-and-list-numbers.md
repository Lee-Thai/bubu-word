# 0015. Hình vẽ, khung chữ và cách đặt số danh sách

Ngày: 23/12/2026

## Hình vẽ và khung chữ
- Hiện được: đường thẳng (nét liền, chấm, gạch, mũi tên), chữ nhật, chữ nhật bo góc, hình tròn và bầu dục, khung chữ, nhóm các hình này, màu theo theme. Đọc cả cách ghi mới (`wps`, `wpg`) lẫn cũ (VML), nên có cả hình trong file `.doc`.
- Chỉ xem, chọn và xoá. Chưa kéo, đổi cỡ hay sửa chữ trong khung.
- XML gốc của hình được giữ và ghi lại y nguyên. Phần đọc ra (`OpaqueInline.drawing`) chỉ để vẽ.
- Vị trí tính bằng cùng cách với ảnh tự do (0013).
- Khung có chữ chảy quanh thì đứng trong dòng, vì app không làm chữ chảy quanh. Nhờ vậy khung không che chữ, nhưng nằm khác chỗ so với Word.
- Vẫn hiện "[Hình ảnh]" và giữ nguyên khi lưu: biểu đồ, SmartArt, WordArt kiểu cũ, nhóm có ảnh bên trong, nhóm bị xoay, hình khác không có chữ. Hình khác có chữ thì hiện thành khung chữ nhật. Chữ dọc hiện thành chữ ngang.
- Gõ chữ cạnh ảnh hoặc hình thì lấy định dạng của chữ gần đó trong đoạn. Trước đây chữ mới mất cỡ và kiểu.

## Số danh sách
- Theo định nghĩa của danh sách: phông, cỡ, đậm, màu của số (`w:rPr`), căn trái, giữa, phải (`w:lvlJc`), sau số là tab, dấu cách hoặc không có gì (`w:suff`), điểm dừng tab riêng.
- Số rộng hơn chỗ thụt treo thì chữ bắt đầu ở điểm dừng tab kế tiếp, như Word.
- Độ rộng của số đo bằng canvas, ghi thành biến CSS trên đoạn. Bản in và đầu trang dùng cùng kết quả.
- So với Word 16 trên Mac bằng một file có bảy kiểu số: vị trí khớp trên ảnh chụp màn hình.
