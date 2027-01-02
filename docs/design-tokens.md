# Token thiết kế

Nguồn: artifact Word Clone - Design (`design/Tokens.dc.html`). Copy các giá trị này sang `app/src/styles/tokens.css` dưới dạng CSS variable.

| Token | Giá trị | Dùng cho |
|---|---|---|
| `--color-primary` | `#2563EB` | Nút chính, tab đang chọn, thanh tiến trình |
| `--color-primary-strong` | `#1D4ED8` | Tiêu đề, chữ tab đang chọn |
| `--color-primary-on-soft` | `#1E40AF` | Chữ trên nền `--color-primary-soft` |
| `--color-primary-soft` | `#DBEAFE` | Nền nhãn, nền nút đang bật |
| `--color-bar` | `#DB2777` | Nền thanh tiêu đề, gạch dưới tab đang chọn trong menu |
| `--color-bar-strong` | `#BE185D` | Chữ tab đang chọn trong menu |
| `--color-bar-soft` | `#FCE7F3` | Nền thanh menu, mục đang trỏ trong menu |
| `--color-bar-hover` | `#FBCFE8` | Tab đang trỏ hoặc đang mở trong menu, đường kẻ dưới thanh menu |
| `--color-bar-disabled` | `#A8788F` | Tab chưa dùng được trong menu |
| `--color-surface` | `#FFFFFF` | Nền ribbon, menu, hộp thoại, chữ trên nút chính |
| `--color-surface-muted` | `#F3F4F6` | Nền app, nền hàng tiêu đề bảng |
| `--color-surface-subtle` | `#F9FAFB` | Nền khối ghi chú nhỏ |
| `--color-neutral-200` | `#E5E7EB` | Đường kẻ phân cách, nền vùng canvas |
| `--color-border` | `#D1D5DB` | Viền ô nhập, viền nút |
| `--color-border-strong` | `#9CA3AF` | Viền nút phụ, đường ngắt trang |
| `--color-text` | `#1F2937` | Chữ chính trong giao diện |
| `--color-text-secondary` | `#374151` | Chữ phụ |
| `--color-text-muted` | `#4B5563` | Nhãn, mô tả |
| `--color-text-subtle` | `#6B7280` | Phím tắt, nhãn nhóm ribbon |
| `--color-doc-text` | `#111827` | Chữ trong trang tài liệu |
| `--color-highlight` | `#FEF08A` | Highlight mặc định |
| `--color-danger` | `#DC2626` | Gạch chân màu đỏ (nút A) |
| `--color-cell-selection` | `#2563EB`, 20% | Lớp phủ ô bảng đang chọn |
| `--color-window-red` | `#FCA5A5` | Nút đóng cửa sổ |
| `--color-window-yellow` | `#FDE68A` | Nút thu nhỏ |
| `--color-window-green` | `#86EFAC` | Nút phóng to |

Ngoài bảng này, không gõ mã màu trong component.

## Token bổ sung (Phase 1)

| Nhóm | Dùng cho |
|---|---|
| `--highlight-*` | 16 màu tô sáng có sẵn của .docx. `yellow` hiển thị bằng `--color-highlight` |
| `--font-size-*`, `--space-*`, `--radius-*`, `--control-height` | Cỡ chữ, khoảng cách, bo góc, chiều cao nút. Lấy theo số đo trong mockup |
| `--shadow-page`, `--shadow-menu`, `--shadow-dialog` | Đổ bóng trang giấy, menu, hộp thoại |
