// All user-facing strings live here. Do not hardcode Vietnamese text in components.
export const vi = {
  app: {
    name: "Bubu Word",
  },
  document: {
    open: "Mở tài liệu…",
    openFailed: "Không mở được tài liệu.",
    empty: "Chưa có tài liệu nào. Bấm “Mở tài liệu…” để chọn một file .docx.",
  },
  editor: {
    label: "Nội dung tài liệu",
    readOnly: "Phần này được giữ nguyên khi lưu nhưng chưa sửa được trong Bubu Word.",
    sectionBreak: "Ngắt phân đoạn",
    pageBreak: "Ngắt trang",
    image: "[Hình ảnh]",
  },
} as const;
