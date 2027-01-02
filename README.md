<p align="center">
  <img src="app/src-tauri/icons/icon.png" width="128" alt="Biểu tượng Bubu Word">
</p>

<h1 align="center">Bubu Word</h1>

<p align="center">App soạn thảo văn bản Word gọn nhẹ, giao diện tiếng Việt, chạy hoàn toàn offline.</p>

Bubu Word mở, sửa và lưu file `.docx`, dành cho việc văn phòng hằng ngày: hợp đồng, biểu mẫu hành chính, đơn từ. File lưu ra giữ các định dạng cơ bản để mở lại được bằng Microsoft Word.

## Tải về

Vào trang [Releases](https://github.com/Lee-Thai/bubu-word/releases/latest) và chọn file cho máy của bạn:

| Máy | File |
|---|---|
| Windows 64-bit | `Bubu.Word_…_x64-setup.exe` |
| Mac chip Apple (M1 trở lên) | `Bubu.Word_…_aarch64.dmg` |

App chưa mua chứng chỉ của Microsoft và Apple, nên lần đầu mở có thể bị cảnh báo:

- **Windows:** bấm **More info** rồi **Run anyway**.
- **Mac:** vào **System Settings → Privacy & Security**, kéo xuống và bấm **Open Anyway**.

## Làm được gì

- **Soạn thảo:** phông chữ, cỡ chữ, màu, tô sáng, căn lề, giãn dòng, danh sách nhiều cấp, kiểu tiêu đề, sao chép định dạng, tìm và thay thế.
- **Bảng và hình:** thêm bớt hàng cột, gộp ô, viền, màu nền. Chèn ảnh, đặt con dấu và chữ ký tự do trước hoặc sau chữ.
- **Trang giấy:** chia trang thật như khi in, lề, khổ A4 và Letter, trộn trang dọc với trang ngang, đầu trang, chân trang, số trang, mục lục.
- **Thước kẻ:** thước ngang để kéo thụt dòng và đặt điểm dừng tab, thước dọc để xem vị trí trên trang.
- **Xuất và in:** xuất PDF, xuất văn bản thuần, in.
- **File `.doc` cũ:** mở được và lưu ra file `.docx` mới, file gốc giữ nguyên.
- **Lưu tự động:** có bản khôi phục riêng nếu app đóng đột ngột, không ghi đè file của bạn.

## Mở file Word bằng Bubu Word

Chuột phải vào file `.docx` hoặc `.doc`, chọn **Open with** rồi chọn **Bubu Word**. Muốn nhấp đúp là mở bằng Bubu Word thì đặt app làm mặc định:

- **Windows:** **Open with → Choose another app → Bubu Word → Always**.
- **Mac:** chọn file, bấm `Cmd + I`, ở mục **Open with** chọn Bubu Word rồi bấm **Change All…**

## Riêng tư

- Tài liệu chỉ nằm trên máy bạn. App không gửi nội dung đi đâu và không thu thập dữ liệu sử dụng.
- App chỉ dùng mạng khi bạn bấm **Trợ giúp → Kiểm tra cập nhật…**, và chỉ cài bản cập nhật có chữ ký hợp lệ.

## Chưa làm được

- Chữ chảy vòng quanh ảnh.
- Biểu đồ và SmartArt chỉ hiện ô giữ chỗ, nhưng vẫn còn nguyên khi lưu.
- Thước dọc chưa kéo được để đổi lề. Lề chỉnh ở thẻ **Bố cục**.

## Dành cho người phát triển

App viết bằng [Tauri 2](https://tauri.app) (Rust) và React, TypeScript, Vite. Cần Node.js 22 và Rust bản stable.

```bash
cd app
npm install
npm run tauri dev
```

Chạy test:

```bash
cargo test --workspace
cd app && npm test
```

| Thư mục | Nội dung |
|---|---|
| `app/` | Giao diện React và vỏ Tauri |
| `crates/` | Mô hình tài liệu, đọc và ghi `.docx`, đọc `.doc`, phân trang, lưu trữ |
| `docs/` | Kế hoạch, token thiết kế và các quyết định kỹ thuật |

---

Bubu Word là dự án cá nhân, không liên kết với Microsoft. Microsoft Word là nhãn hiệu của Microsoft Corporation.
