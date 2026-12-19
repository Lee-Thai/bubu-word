# 0002: Thư viện chọn cho Phase 0

Trạng thái: chốt.

## Quyết định
- Hộp thoại chọn file: `tauri-plugin-dialog` (Rust) và `@tauri-apps/plugin-dialog` (frontend). Webview chỉ có quyền `dialog:allow-open`. Đọc file vẫn do Rust làm qua command `read_docx`, nên không cấp quyền `fs` cho webview.
- Editor: TipTap 3 (`@tiptap/react`, `@tiptap/starter-kit`, `@tiptap/pm`).
- Đọc .docx: `zip` 2.x và `quick-xml` 0.37. Ghim phiên bản `quick-xml` 0.37 vì API `unescape` thay đổi ở các bản sau.
- Test frontend: `vitest`.

## Quy ước test .docx
- File .docx không được commit (đã chặn trong `.gitignore`). Test tự dựng .docx trong bộ nhớ từ dữ liệu giả bằng `zip::ZipWriter`.

## Ghi chú môi trường
- `~/.npm` trên máy dev có file thuộc root, nên `npm install` có thể báo lỗi quyền. Cách tránh: chạy với `--cache <thư mục tạm>`.
