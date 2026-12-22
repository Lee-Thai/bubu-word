# 0007. Khoảng cách giữa các đoạn

Trước đây app cộng "sau đoạn trên" với "trước đoạn dưới". Đo bằng Word 16 trên Mac với file mẫu thì Word không làm vậy.

## Quy tắc của Word
- Bình thường: lấy số lớn hơn của hai khoảng cách. Áp dụng cho file đời mới, file ở chế độ tương thích và đoạn trong ô bảng.
- File có `w:doNotUseHTMLParagraphAutoSpacing` trong `settings.xml` (thường từ Word đời cũ): cộng cả hai.
- `w:contextualSpacing` ("không thêm khoảng cách giữa các đoạn cùng kiểu"): đoạn có thuộc tính này bỏ khoảng cách của riêng nó về phía đoạn kề cùng kiểu. Kiểu List Paragraph của Word bật sẵn. Nếu chỉ đoạn trên bật: khoảng cách còn lại là phần "trước" của đoạn dưới vượt quá "sau" của đoạn trên.
- Giữa đoạn và bảng: không gộp.

## Cách làm
- Chỉ đổi cách hiển thị. Số liệu trong file và ô nhập ở Bố cục giữ nguyên.
- `extensions/spacing.ts` tính phần còn lại và gắn bằng decoration. Không dùng margin của CSS: margin không biết `contextualSpacing` hay cờ cộng, và khung viền cần khoảng cách là padding.

## Chưa làm
- File vừa có cờ cộng vừa dùng `beforeAutospacing`/`afterAutospacing`: Word bỏ qua khoảng cách tự động, app vẫn để 14 pt.
